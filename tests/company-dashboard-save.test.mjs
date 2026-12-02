import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/crm-company-dashboard.js', import.meta.url), 'utf8');
const date = '2026-11-30';

function dashboardEditor(flush, formId = 'team-dashboard-edit') {
  const listeners = new Map();
  const toasts = [];
  const writes = [];
  const submitButton = { disabled: false };
  const fields = { disabled: false };
  const alert = { textContent: '' };
  const values = { actual: '1200.15', target: '1500', sellerId: '2' };
  const owner = { disabled: false, focus() {}, get value() { return values.sellerId; } };
  const records = [{ id: 1, sellerId: '1', name: 'Ogledni kupac' }];
  let rendered = 0;

  const form = {
    id: formId,
    dataset: { id: '1', edit: 'company', week: date },
    elements: { sellerId: owner },
    closest: () => null,
    isConnected: true,
    querySelector: selector => ({
      'button[type=submit]': submitButton,
      '[data-team-dashboard-fields]': fields,
      '[role=alert]': alert,
    })[selector],
  };
  runInNewContext(source, {
    window: { crmIsAdmin: true },
    document: { addEventListener: (name, handler) => listeners.set(name, handler) },
    location: { hash: '#crm/admin' },
    TractoPurchasePriority: { today: () => date, day: value => Date.parse(value) },
    FormData: function () { return { get: name => values[name] }; },
    readStore: key => key === 'tracto_demo_leads' ? records : {},
    leads: records,
    $: () => owner,
    crmStore: { setItem: (_, data) => writes.push(JSON.parse(data)), flush },
    render() {},
    detail() {},
    newLead() {},
    crmRequestRender: () => { rendered++; form.isConnected = false; },
    toast: message => toasts.push(message),
  });

  return {
    submit: () => listeners.get('submit')({ target: form, preventDefault() {} }),
    submitButton, fields, owner, values, alert, toasts, writes,
    get rendered() { return rendered; },
  };
}

test('dashboard waits for confirmation and prevents a duplicate submission', async () => {
  const confirmation = Promise.withResolvers();
  const editor = dashboardEditor(() => confirmation.promise);
  const first = editor.submit();
  const duplicate = editor.submit();

  assert.equal(editor.submitButton.disabled, true);
  assert.equal(editor.fields.disabled, true);
  assert.equal(editor.rendered, 0);
  assert.deepEqual(editor.toasts, []);
  assert.equal(editor.writes.length, 1);
  assert.deepEqual(editor.writes[0].weeks[date].company, { actual: 1200.15, target: 1500 });

  confirmation.resolve(true);
  await Promise.all([first, duplicate]);
  assert.equal(editor.rendered, 1);
  assert.deepEqual(editor.toasts, ['Tjedni podaci su spremljeni.']);
});

test('dashboard keeps the entered values when the server rejects the write', async () => {
  const editor = dashboardEditor(async () => false);
  await editor.submit();

  assert.equal(editor.rendered, 0);
  assert.deepEqual(editor.toasts, []);
  assert.match(editor.alert.textContent, /nije potvrđeno/);
  assert.equal(editor.values.actual, '1200.15');
  assert.equal(editor.fields.disabled, false);
  assert.equal(editor.submitButton.disabled, false);
});


test('partner owner assignment stays open with the selected owner if the write is rejected', async () => {
  const editor = dashboardEditor(async () => false, 'team-assign-record');
  await editor.submit();

  assert.equal(editor.rendered, 0);
  assert.deepEqual(editor.toasts, []);
  assert.match(editor.alert.textContent, /nije potvrđeno/);
  assert.equal(editor.owner.value, '2');
  assert.equal(editor.owner.disabled, false);
  assert.equal(editor.submitButton.disabled, false);
});

test('partner owner assignment confirms one write after the server accepts it', async () => {
  const confirmation = Promise.withResolvers();
  const editor = dashboardEditor(() => confirmation.promise, 'team-assign-record');
  const first = editor.submit();
  const duplicate = editor.submit();

  assert.equal(editor.submitButton.disabled, true);
  assert.equal(editor.owner.disabled, true);
  assert.deepEqual(editor.toasts, []);
  assert.deepEqual(editor.writes, [[{ id: 1, sellerId: '2', name: 'Ogledni kupac' }]]);

  confirmation.resolve(true);
  await Promise.all([first, duplicate]);
  assert.equal(editor.rendered, 1);
  assert.deepEqual(editor.toasts, ['Vlasnik zapisa je spremljen.']);
});

test('dashboard resolves linked names before stored profile labels and generic names', () => {
  const window = { crmSellerNames: { '4': 'Igor' } };
  runInNewContext(source, {
    window,
    location: { hash: '' },
    document: { addEventListener() {} },
    readStore: () => ({ names: { '4': 'Interno ime profila' } }),
    TractoPurchasePriority: { today: () => date, day: value => Date.parse(value) },
    render() {},
    detail() {},
    newLead() {},
  });
  assert.equal(window.crmSellerName('4'), 'Igor');
  assert.equal(window.crmSellerName('3'), 'Prodavatelj 3');
  window.crmSellerNames = {};
  assert.equal(window.crmSellerName('4'), 'Interno ime profila');
});
