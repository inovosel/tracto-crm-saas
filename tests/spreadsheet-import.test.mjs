import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function load(filename, globals = {}) {
  const source = readFileSync(new URL('../public/' + filename, import.meta.url), 'utf8');
  const context = createContext({
    document: { addEventListener() {} },
    catalogIndex: new Map(),
    baseProducts: [],
    products: [],
    readStore: () => [],
    render() {},
    ...globals,
  });
  context.window = context;
  if (filename !== 'crm-spreadsheets.js') {
    runInContext(readFileSync(new URL('../public/crm-spreadsheets.js', import.meta.url), 'utf8'), context);
  }
  runInContext(source, context);
  return context;
}

test('partner import reconciles a formatted OIB without treating it as a conflicting identifier', () => {
  const { TractoFlexImport } = load('crm-flex-import.js');
  const existing = { id: 9, name: 'Ogledna tvrtka', oib: '1234-567 8901', email: 'info@example.test', phone: '0001' };
  const mapping = { name: 0, oib: 1, email: 2, phone: 3 };
  const [update] = TractoFlexImport.prepare(
    [['Ogledna tvrtka', '12345678901', '', '0002']], mapping, [existing], true,
  );
  assert.equal(update.action, 'Ažuriraj');
  assert.equal(update.target.id, 9);
  assert.equal(update.changes.phone, '0002');
  assert.ok(!Object.hasOwn(update.changes, 'email'));

  const [conflict] = TractoFlexImport.prepare(
    [['Ogledna tvrtka', '12345678902', 'info@example.test', '0003']], mapping, [existing], true,
  );
  assert.equal(conflict.action, 'Preskoči');
  assert.match(conflict.error, /Različit OIB/);
});

test('e-računi partner import reconciles repeat imports and uses strong matches over shared email', () => {
  const { TractoFlexImport } = load('crm-flex-import.js');
  const existing = [
    { id: 8, name: 'Linked', eracuniPartnerId: '0008' },
    { id: 9, name: 'Company', oib: '12345678901', email: 'shared@example.test' },
    { id: 10, name: 'Another company', oib: '22345678901', email: 'shared@example.test' },
  ];
  const partners = [
    { name: 'Renamed in ERP', eracuniPartnerId: '0008', phone: '123' },
    { name: 'Company', eracuniPartnerId: '0009', oib: '12345678901', email: 'shared@example.test' },
    { name: 'Another company', eracuniPartnerId: '0010', oib: '22345678901', email: 'shared@example.test' },
    { name: 'No address', eracuniPartnerId: '0011' },
  ];
  const preview = TractoFlexImport.prepare(partners, null, existing);
  assert.equal(preview.map(item => item.action).join(','), 'Ažuriraj,Ažuriraj,Ažuriraj,Dodaj');
  assert.equal(preview[0].target.id, 8);
  assert.equal(preview[0].changes.phone, '123');
  assert.equal(preview[0].changes.name, undefined);
  assert.equal(preview[1].changes.eracuniPartnerId, '0009');
  const saved = preview.map(item => ({ ...item.target, ...item.changes }));
  const repeat = TractoFlexImport.prepare(partners, null, saved);
  assert.ok(repeat.every(item => item.action === 'Bez promjene'));
});

test('e-računi partner import flags competing matches instead of overwriting the same contact', () => {
  const { TractoFlexImport } = load('crm-flex-import.js');
  const existing = [{ id: 9, name: 'Company', email: 'info@example.test' }];
  const partners = ['0007', '0008'].map(eracuniPartnerId => ({
    name: 'Company', email: 'info@example.test', eracuniPartnerId,
  }));
  const preview = TractoFlexImport.prepare(partners, null, existing);
  assert.ok(preview.every(item => item.action === 'Preskoči'));
});

test('product import retains leading zeros, skips duplicate codes, and respects the overwrite option', () => {
  const { TractoProductImport } = load('crm-product-import.js');
  const existing = { id: 3, sku: '0007', name: 'Ogledni artikl', price: 10 };
  const input = [['0007', '', '12,50'], ['0007', '', '19']];
  const mapping = { sku: 0, name: 1, price: 2 };

  const defaultPreview = TractoProductImport.prepare(input, mapping, [existing]);
  assert.equal(defaultPreview[0].record.sku, '0007');
  assert.equal(defaultPreview[0].action, 'Bez promjene');
  assert.equal(defaultPreview[1].action, 'Preskoči');

  const [overwrite] = TractoProductImport.prepare(input, mapping, [existing], true);
  assert.equal(overwrite.action, 'Ažuriraj');
  assert.equal(overwrite.target.id, 3);
  assert.equal(overwrite.changes.price, 12.5);
  assert.ok(!Object.hasOwn(overwrite.changes, 'name'));
});

test('e-računi prices are opt-in and an unusable price does not skip the article', () => {
  const { TractoProductImport } = load('crm-product-import.js');
  const input = [['01', 'EUR'], ['02', 'HRK'], ['03', 'Missing currency'], ['04', 'Invalid price'], ['05', 'Zero price']];
  const mapping = { sku: 0, name: 1 };
  const erp = [
    { currency: 'EUR', grossPrice: '12.34567', retailPrice: '15.43' },
    { currency: 'HRK', grossPrice: '99.12' },
    { grossPrice: '10.99' },
    { currency: 'EUR', grossPrice: '13.1.5', retailPrice: '13.15' },
    { currency: 'EUR', grossPrice: '0.00000' },
  ].map(fields => Object.entries(fields).map(([name,value]) => ({ name,value })));
  const existing = [{ id: 1, sku: '01', name: 'Existing product', price: 4 }];
  const preview = (overwrite, useErpPrice) => TractoProductImport.prepare(input, mapping, existing, overwrite, erp, useErpPrice);

  assert.equal(preview(true, false)[0].changes.price, undefined);
  assert.equal(preview(false, true)[0].changes.price, undefined);
  const plan = preview(true, true);
  assert.equal(plan[0].changes.price, 12.34567);
  for (const index of [1,2,3]) {
    assert.equal(plan[index].action, 'Dodaj');
    assert.equal(plan[index].record.price, undefined);
    assert.equal(plan[index].record.erp, erp[index]);
  }
  assert.equal(plan[4].changes.price, 0);
});

test('an unconfirmed import retains the preview and retry does not queue another batch', async () => {
  const first = Promise.withResolvers();
  const results = [first.promise, Promise.resolve(true)];
  const { TractoSpreadsheets } = load('crm-spreadsheets.js', {
    crmStore: { flush: () => results.shift() },
  });
  const messages = [];
  const accepted = [];
  let writes = 0;
  const importer = TractoSpreadsheets.importCommit(
    message => messages.push(message),
    summary => accepted.push(summary),
  );
  const plan = () => ({ write: () => { writes++; }, added: 1, updated: 2 });
  const saving = importer.confirm(plan);
  assert.equal(importer.locked, true);
  assert.equal(importer.saving, true);
  await importer.confirm(plan);
  assert.equal(writes, 1);
  assert.deepEqual(accepted, []);

  first.resolve(false);
  await saving;
  assert.equal(importer.saving, false);
  assert.equal(importer.locked, true);
  assert.match(messages.at(-1), /nije potvrđeno/);
  await importer.confirm(plan);
  assert.equal(writes, 1);
  assert.equal(importer.locked, false);
  assert.equal(accepted[0].added, 1);
  assert.equal(accepted[0].updated, 2);
});

const erpFields=values=>Object.entries(values).map(([name,value])=>({name,value}));

test('ERP sync keeps catalogue content and CRM identity, tracks stock and respects manual overrides',()=>{
  const {syncPlan}=load('crm-product-import.js').TractoProductImport;
  const local={id:3,sku:'004',name:'Old',brand:'Old',price:13,img:'web.webp',description:'Original',cat:'parts',subcategory:'Pumps'};
  const erp=erpFields({documentID:'A',productCode:'004',name:'New',brand:'Brand',unit:'kom',description:'ERP',grossPrice:'15.09',currency:'EUR',purchasePrice:'9'});
  const opts={prices:true,stock:{at:'2026-12-13',quantities:[['004',0]]}};
  const [first]=syncPlan([erp],[local],opts);
  assert.equal(first.target,local);
  assert.equal(first.via,'SKU');
  const result={...local,...first.changes};
  for(const field of ['img','description','cat','subcategory','id'])assert.equal(result[field],local[field]);
  assert.equal(result.name,'New');
  assert.equal(result.price,15.09);
  assert.equal(result.erpStock,0);
  assert.equal(syncPlan([erp],[result],opts)[0].action,'Bez promjene');
  const edited={...result,price:8,name:'Custom'};
  const [again]=syncPlan([erp],[edited],opts);
  assert.equal(again.changes.name,undefined);
  assert.equal(again.changes.price,undefined);
  assert.equal(syncPlan([erp],[edited],{...opts,replaceManual:true})[0].changes.price,15.09);
  const [renamed]=syncPlan([erpFields({documentID:'A',productCode:'099',name:'Renamed'})],[result]);
  assert.equal(renamed.via,'ID');
  assert.equal(renamed.changes.sku,'099');
  assert.equal(renamed.changes.previousSkus[0],'004');
});

test('ERP matching uses valid GTINs and prevents ambiguous or competing links',()=>{
  const {syncPlan}=load('crm-product-import.js').TractoProductImport;
  const web={id:9,sku:'OLD',ean:'4006381333931',img:'original.jpg'};
  const a=erpFields({productCode:'NEW',barCode:web.ean,name:'ERP'});
  const b=erpFields({productCode:'B',name:'B'});
  assert.equal(syncPlan([a],[web])[0].via,'EAN');
  assert.equal(syncPlan([a],[{...web,ean:'4006381333932'}])[0].action,'Dodaj');
  const candidate={...web,id:12,sku:'NEXT'};
  assert.equal(syncPlan([a],[web,candidate])[0].action,'Preskoči');
  assert.equal(syncPlan([a],[web,candidate],{links:new Map([[0,'9']])})[0].target.id,9);
  assert.ok(syncPlan([a,b],[web],{links:new Map([[1,'9']])}).every(x=>x.action==='Preskoči'));
  assert.ok(syncPlan([a,a],[web]).every(x=>x.action==='Preskoči'));
  const erp={id:55,sku:'B',erp:b};
  const [copy]=syncPlan([b],[web,erp],{links:new Map([[0,'9']])});
  assert.equal(copy.target.id,55);
  assert.equal(copy.changes.img,'original.jpg');
  assert.equal(copy.changes.catalogEnrichmentId,9);
});

test('linking a variant never replaces the parent or assigns ERP metadata to siblings',()=>{
  const parent={id:1,sku:'ABC',img:'web.jpg',variants:[{id:1,sku:'ABC'},{id:2,sku:'ABC'},{id:3,sku:'C'}]};
  const patches=[{id:2,sku:'ABC',erp:erpFields({productCode:'ABC'}),name:'Variant'}];
  const ctx=load('crm-product-import.js',{baseProducts:[parent],readStore:()=>patches});
  assert.equal(parent.id,1);
  assert.equal(ctx.catalogIndex.get(2).img,'web.jpg');
  assert.equal(ctx.catalogIndex.get(2).name,'Variant');
  patches.push({id:1,sku:'AAA',erp:erpFields({productCode:'AAA'}),erpStock:5});
  ctx.TractoProductImport.apply();
  assert.equal(ctx.catalogIndex.get(3).erp,undefined);
  assert.equal(ctx.catalogIndex.get(3).erpStock,undefined);
});

test('explicitly resolved duplicate codes stay linked by ERP ID without taking over a different SKU',()=>{
  const {syncPlan}=load('crm-product-import.js').TractoProductImport;
  const erp=erpFields({documentID:'123',productCode:'AA',name:'ERP'});
  const catalog=[{id:1,sku:'AA'},{id:2,sku:'AA'},{id:3,sku:'BB'}];
  assert.equal(syncPlan([erp],catalog)[0].action,'Preskoči');
  const [picked]=syncPlan([erp],catalog,{links:new Map([[0,'2']])});
  Object.assign(catalog[1],picked.changes);
  assert.equal(syncPlan([erp],catalog)[0].action,'Bez promjene');
  const renamed=erpFields({documentID:'123',productCode:'BB',name:'ERP'});
  assert.equal(syncPlan([renamed],catalog)[0].action,'Preskoči');
});

test('ERP refresh targets the original partner and skips a conflicting Tabidoo tax number',()=>{
  const {TractoFlexImport}=load('crm-flex-import.js',{TRACTO_TABIDOO:{partners:[{id:'a',raw:{OIB:'01234567896'}}]}});
  const erp={id:2,name:'Demo',eracuniPartnerId:'11',oib:'01234567896'};
  const alias={...erp,id:1,tabidooId:'a',tabidooErpLink:{source:2}};
  const [update]=TractoFlexImport.prepare([{...erp,phone:'123'}],null,[alias,erp]);
  assert.equal(update.target.id,2);
  assert.equal(update.action,'Ažuriraj');
  const [skip]=TractoFlexImport.prepare([{...erp,oib:'111',email:'shared'}],null,[{id:1,tabidooId:'a',email:'shared'}]);
  assert.equal(skip.action,'Preskoči');
});

test('new Tabidoo links require matching directory tax, country and company in ERP preview',()=>{
  const {TractoFlexImport}=load('crm-flex-import.js',{TRACTO_TABIDOO:{partners:[{id:'a',raw:{OIB:'012345678'}}]}});
  const old={id:3,name:'Žito d.o.o.',tabidooId:'a',country:'RS'};
  const partner={eracuniPartnerId:'42',name:'Zito DOO',country:'RS',oib:'012345678'};
  const preview=(patch={},rows=[old])=>TractoFlexImport.prepare([{...partner,...patch}],null,rows,true)[0];
  assert.equal(preview().target.id,3);
  assert.equal(preview().changes.oib,'012345678');
  assert.equal(preview().action,'Ažuriraj');
  for(const item of [preview({country:'HR'}),preview({country:''}),preview({name:'Other'}),
    preview({},[{...old,country:''}]),preview({},[old,{id:5,oib:partner.oib}])])
    assert.equal(item.action,'Preskoči');
  assert.equal(old.eracuniPartnerId,undefined);
});
