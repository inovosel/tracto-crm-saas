import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function editor(kind) {
  const settings = { program: 'auto', customerGroup: 'Ručne autopraonice', territoryId: 'hr-17' };
  const record = { id: 42, region: 'Zagreb', zone: 'A', lifecycle: 'contact', history: ['Izvorni unos'] };
  const fields = { disabled: false };
  const button = { disabled: false };
  const alert = { textContent: '' };
  const form = {
    id: kind === 'group' ? 'customer-group-edit' : 'crm-territory-edit',
    dataset: { id: '42' },
    elements: Object.assign([fields,button], { territoryId: { get value() { return settings.territoryId; } } }),
    isConnected: true,
    querySelector: selector => ({
      fieldset: fields, '[role=alert]': alert, 'button[type=submit]': button,
    })[selector],
  };
  const results = [false,true];
  const handlers = [];
  const writes = [];
  const messages = [];
  const opened = [];
  const context = createContext({
    document: {
      addEventListener(type, handler) { if (type === 'submit') handlers.push(handler); },
      querySelector: () => null,
    },
    leads: [record],
    TractoCustomerGroups: { groups: { auto: { label: 'TRACLAB', sections: { washing: [settings.customerGroup] } } } },
    TractoRegions: { entries: [{ id: 'hr-17' }] },
    FormData: function () { return Object.entries(fields.disabled ? {} : settings); },
    esc: value => value,
    save() { writes.push(JSON.parse(JSON.stringify(record))); },
    crmStore: { flush: async () => results.shift() },
    crmRequestRender() {},
    detail: id => opened.push(id),
    toast: message => messages.push(message),
  });
  context.window = context;
  for (const file of ['crm-form-save.js','crm-customer-groups.js','crm-regions-ui.js']) {
    runInContext(readFileSync(new URL('../public/' + file, import.meta.url), 'utf8'), context, { filename: file });
  }
  return {
    record, fields, alert, settings, writes, messages, opened,
    submit: () => Promise.all(handlers.map(handler => handler({ target: form, preventDefault() {} }))),
  };
}

test('classification retries once and records one history entry after a failed save', async () => {
  const crm = editor('group');
  await crm.submit();
  assert.match(crm.alert.textContent, /nije potvrđeno/);
  assert.equal(crm.fields.disabled,true);
  assert.deepEqual(crm.messages, []);
  assert.deepEqual(crm.opened, []);

  await crm.submit();
  assert.equal(crm.writes.length, 1);
  assert.equal(crm.record.customerGroup, 'Ručne autopraonice');
  assert.equal(crm.record.segment, crm.record.customerGroup);
  assert.equal(crm.record.history.length, 2);
  assert.equal(crm.record.lifecycle, 'contact');
  assert.deepEqual(crm.opened, [42]);
});

test('territory waits for confirmation while preserving the original location and zone', async () => {
  const crm = editor('territory');
  await crm.submit();
  assert.match(crm.alert.textContent, /nije potvrđeno/);
  assert.deepEqual(crm.opened, []);
  assert.equal(crm.record.region, 'Zagreb');
  assert.equal(crm.record.zone, 'A');

  await crm.submit();
  assert.equal(crm.record.territoryId, 'hr-17');
  assert.equal(crm.record.region, 'Zagreb');
  assert.deepEqual(crm.opened, [42]);
});
