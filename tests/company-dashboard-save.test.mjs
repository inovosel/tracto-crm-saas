import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/crm-company-dashboard.js', import.meta.url), 'utf8');
const date = '2026-11-30';

function dashboardEditor(flush) {
  const listeners = new Map();
  const toasts = [];
  const writes = [];
  const submitButton = { disabled: false };
  const fields = { disabled: false };
  const alert = { textContent: '' };
  const values = { actual: '1200.15', target: '1500' };
  let rendered = 0;

  const form = {
    id: 'team-dashboard-edit',
    dataset: { edit: 'company', week: date },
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
    readStore: () => ({}),
    crmStore: { setItem: (_, data) => writes.push(JSON.parse(data)), flush },
    render() {},
    detail() {},
    newLead() {},
    crmRequestRender: () => { rendered++; form.isConnected = false; },
    toast: message => toasts.push(message),
  });

  return {
    submit: () => listeners.get('submit')({ target: form, preventDefault() {} }),
    submitButton, fields, values, alert, toasts, writes,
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
