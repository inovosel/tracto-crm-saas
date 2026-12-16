import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function directory(leads=[],orders=[]) {
  const formValues = { name: 'Ogledna tvrtka', person: 'Ogledna osoba', region: 'Zagreb' };
  const fieldset = { disabled: false };
  const alert = { textContent: '' };
  const submit = { disabled: false, textContent: 'Spremi u imenik' };
  const form = {
    id: 'new-directory-contact', dataset: {}, isConnected: true, elements: [fieldset, submit],
    querySelector: selector => ({
      fieldset, '[role=alert]': alert, 'button[type=submit]': submit,
    })[selector],
  };
  const location = { hash: '#crm/directory' };
  const handlers = {};
  const writes = [];
  const messages = [];
  const results = [false, true];
  const context = createContext({
    location, leads, orders, activities: [],
    TractoPurchasePriority: { today: () => '2026-11-30' },
    document: { addEventListener: (type, handler) => { handlers[type] = handler; } },
    FormData: function () { return Object.entries(fieldset.disabled ? {} : formValues); },
    crmStore: { flush: async () => results.shift() },
    addOrder() { return {id: 88,total: 20,items:[{qty:1,price:20}]}; },
    newLead() {},
    closeOverlay() { form.isConnected = false; },
    crmRequestRender() {},
    save() { writes.push(JSON.parse(JSON.stringify(leads))); },
    toast: message => messages.push(message),
  });
  context.window = context;
  for (const file of ['crm-form-save.js','crm-lifecycle.js']) {
    runInContext(readFileSync(new URL('../public/' + file, import.meta.url), 'utf8'), context, { filename: file });
  }
  return {
    form, fieldset, alert, writes, messages, location, leads, formValues, context,
    submit: () => handlers.submit({ target: form, preventDefault() {} }),
    click: button => handlers.click({ target: { closest: () => button } }),
  };
}

test('retrying a new directory contact saves one contact and keeps its identifier', async () => {
  const crm = directory();
  await crm.submit();
  assert.equal(crm.form.isConnected, true);
  assert.match(crm.alert.textContent, /nije potvrđeno/);
  assert.equal(crm.fieldset.disabled, true);
  assert.equal(crm.writes.length, 1);
  assert.deepEqual(crm.messages, []);
  const [record] = crm.writes[0];
  assert.equal(record.lifecycle, 'contact');
  assert.equal(record.person, 'Ogledna osoba');

  await crm.submit();
  assert.equal(crm.form.isConnected, false);
  assert.equal(crm.writes.length, 1);
  assert.equal(crm.leads.length, 1);
  assert.equal(crm.leads[0].id, record.id);
  assert.equal(crm.messages.length, 1);
});

test('a failed conversion keeps the directory open and retries without duplicating history', async () => {
  const crm = directory();
  crm.leads.push({ id: 42, name: 'Ogledna tvrtka', lifecycle: 'contact', history: ['Izvorni zapis'] });
  const button = { dataset: { lifecycle: 'make-lead', id: '42' }, disabled: false, isConnected: true };
  await crm.click(button);
  assert.equal(crm.location.hash, '#crm/directory');
  assert.equal(button.disabled, false);

  await crm.click(button);
  assert.equal(crm.location.hash, '#crm/leads');
  assert.equal(crm.writes.length, 1);
  assert.equal(crm.leads[0].id, 42);
  assert.equal(crm.leads[0].lifecycle, 'lead');
  assert.equal(crm.leads[0].history.length, 2);
});

for(const next of ['lead','contact']){
  test('customer to '+next+' keeps history on retry and reload until a new purchase',async()=>{
    const oldOrder={id:11,customerId:42,total:10,items:[{qty:1,price:10}]};
    const original={id:42,name:'Demo',lifecycle:'customer',status:'Kupac',firstOrderId:11,
      sellerId:'2',eracuniPartnerId:'99',customerJournal:[{kind:'meeting'}],history:['Before']};
    const crm=directory([original],[oldOrder]);
    crm.form.id='change-customer-stage';
    crm.form.dataset.id='42';
    Object.assign(crm.formValues,{stage:next,reason:'Test'});
    await crm.submit();
    assert.equal(crm.form.isConnected,true);
    assert.equal(crm.fieldset.disabled,true);
    await crm.submit();
    assert.equal(crm.form.isConnected,false);
    assert.equal(crm.writes.length,1);
    assert.equal(crm.context.activities.length,1);
    assert.equal(crm.location.hash,next==='lead'?'#crm/leads':'#crm/directory');
    const loaded=directory(crm.writes[0],[oldOrder]);
    const [record]=loaded.leads;
    assert.equal(loaded.writes.length,0);
    assert.equal(loaded.context.crmStage(record),next);
    assert.equal(record.status,next==='lead'?'Novi':'Kontakt');
    assert.equal(record.done,next==='contact');
    assert.equal(record.sellerId,'2');
    assert.equal(record.eracuniPartnerId,'99');
    assert.deepEqual(record.customerJournal,[{kind:'meeting'}]);
    assert.match(record.history[0],/Test/);
    assert.equal(record.history[1],'Before');
    loaded.context.addOrder('Demo',[],null,42);
    assert.equal(loaded.context.crmStage(record),'customer');
    assert.equal(record.firstOrderId,11);
    assert.equal(record.customerReclassifiedAt,undefined);
  });
}

test('invalid or stale customer change cannot modify a record',async()=>{
  const crm=directory([{id:42,status:'Kupac'}]);
  crm.form.id='change-customer-stage';
  crm.form.dataset.id='42';
  crm.formValues.stage='invalid';
  await crm.submit();
  crm.formValues.stage='lead';
  crm.leads[0].status='Kontakt';
  await crm.submit();
  assert.equal(crm.writes.length,0);
  assert.equal(crm.context.activities.length,0);
});
