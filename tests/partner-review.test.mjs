import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteStorage} from '../storage.mjs';
import {partnerReview,rememberPurchases} from '../partner-review.mjs';

test('invoice summaries survive reads, ignore negative and future invoices and isolate conflicting partners',async t=>{
  const database=new DatabaseSync(':memory:');
  t.after(()=>database.close());
  const db=createSqliteStorage(database,{adminEmail:'admin@example.test',adminPassword:'fixture-only-1234'});
  const now=Date.parse('2026-01-15T12:00Z');
  const data={fetchedAt:now,invoices:[{date:'2025-10-10',amount:3},{date:'2025-11-11',amount:-2},{date:'2027-01-01',amount:30}]};
  await rememberPurchases(db,'abc',data);
  await rememberPurchases(db,'abc',{fetchedAt:now-1,invoices:[]});
  const directory={version:'v',partners:new Map([['1','123']])};
  const review=(rows,time=now)=>partnerReview(db,{tracto_demo_leads:JSON.stringify(rows),tracto_tabidoo_version:'v'},directory,x=>x,time);
  const base={id:1,oib:'123',eracuniPartnerId:'abc'};
  const [single]=await review([base]);
  assert.equal(single.count,1);
  assert.equal(single.invoiceDate,'2025-10-10');
  assert.equal(single.suggest,true);
  assert.equal((await review([{...base,customerReclassifiedAt:'2026-01-14T12:00Z'}]))[0].suggest,false);
  assert.equal((await review([{...base,customerReclassifiedAt:'2025-01-14T12:00Z'}]))[0].suggest,true);
  assert.equal((await review([base],now+31*86400000))[0].suggest,false);
  const tab={...base,id:2,tabidooId:'1'};
  assert.deepEqual((await review([base,tab])).map(x=>x.suggest),[false,false]);
  assert.deepEqual((await review([base,{...tab,tabidooErpLink:{source:1}}])).map(x=>x.suggest),[false,true]);
  const [conflict]=await review([{...tab,oib:'456'}]);
  assert.equal(conflict.canCheck,false);
  assert.equal(conflict.suggest,false);
  assert.equal(conflict.count,0);
});

test('directory only collapses a verified pair without independent work on the ERP source',async()=>{
  const directory={version:'v',partners:new Map([['a','012345678']])};
  const source={id:1,country:'RS',oib:'012345678',eracuniPartnerId:'9'};
  const alias={...source,id:2,tabidooId:'a',tabidooErpLink:{source:1},status:'Kupac'};
  async function review(changes={},orders=[],extra=[]){
    const state={tracto_demo_leads:JSON.stringify([{...source,...changes},alias,...extra]),
      tracto_demo_orders:JSON.stringify(orders),tracto_tabidoo_version:'v'};
    const before=structuredClone(state);
    const rows=await partnerReview({all:async()=>[]},state,directory,x=>x);
    assert.deepEqual(state,before);
    return rows;
  }
  const [a,b]=await review();
  assert.equal(a.representedBy,'2');
  assert.equal(a.duplicate,false);
  assert.equal(a.canCheck,false);
  assert.equal(b.erpSource,'1');
  assert.equal(b.canCheck,true);
  for(const rows of [await review({sellerId:3}),await review({},[{customerId:1,status:'draft'}]),
    await review({country:'HR'}),await review({status:'Kupac'}),await review({},[],[{id:3,oib:source.oib}])]){
    assert.equal(rows[0].representedBy,undefined);
    assert.equal(rows[0].duplicate,true);
  }
  directory.version='changed';
  assert.equal((await review())[1].canCheck,false);
});
