import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function script(filename) {
  return readFileSync(new URL('../public/' + filename, import.meta.url), 'utf8');
}

function salesRules({ now, record, settings = {} }) {
  const context = createContext({
    document: { addEventListener() {} },
    location: { hash: '#crm/admin' },
    TractoPurchasePriority: {
      today: () => now,
      day: value => value && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null,
    },
    crmStage: entry => entry.stage,
    readStore: key => key === 'tracto_company_dashboard_v1' ? settings : {},
    leads: [record],
    call() {},
    crmRequestRender() {},
  });
  context.window = context;
  runInContext(script('crm-sales-process.js'), context);
  runInContext(script('crm-priority-rules.js'), context);
  return context;
}

test('qualification and sent quote deadlines count working days across the weekend', () => {
  const record = { id: 1, stage: 'lead', salesProcessOpenedAt: '2026-11-27' };
  const { TractoSalesProcess: process } = salesRules({ now: '2026-11-30', record });
  const docs = [{ quote: { sentAt: '2026-11-27' } }];
  const tasks = process.inspect(record, process.rules(), docs).tasks;
  assert.equal(tasks.find(task => task.kind === 'qualify').due, '2026-12-01');
  assert.equal(tasks.find(task => task.kind === 'followup').due, '2026-12-04');

  const configured = { ...process.rules(), qualify: 1 };
  assert.equal(process.inspect(record, configured).tasks[0].due, '2026-11-30');
});

test('task priority changes at configured thresholds and respects the scope', () => {
  const record = { id: 1, stage: 'lead', done: true, nextDate: '2026-11-30', lastLoggedCallDay: '2026-11-26' };
  const priority = (now, rule = {}) => salesRules({
    now, record, settings: { priorityRules: { contact: rule } },
  }).TractoPriorityRules.forRecords([record])[0];

  assert.equal(priority('2026-11-26').done, true);
  assert.equal(priority('2026-11-27').priority, 'Srednji');
  assert.equal(priority('2026-11-30').priority, 'Visok');
  assert.equal(priority('2026-11-30', { red: 1 }).priority, 'Srednji');
  assert.equal(priority('2026-12-01', { red: 1 }).priority, 'Visok');
  assert.equal(priority('2026-11-30', { scope: 'customer' }).done, true);
  assert.equal(priority('2026-11-30', { scope: 'off' }).done, true);
});

function settingsForm(flush) {
  const input = { disabled: false, value: '3' };
  const notApplicable = { disabled: true };
  const submit = { disabled: false };
  const error = { textContent: '' };
  const writes = [];
  const form = {
    dataset: {},
    elements: [input, notApplicable, submit],
    isConnected: true,
    querySelector: () => error,
  };
  const context = createContext({ crmStore: { flush } });
  runInContext(script('crm-form-save.js'), context);
  return {
    input, notApplicable, submit, error, writes,
    disconnect: () => { form.isConnected = false; },
    save: () => context.crmConfirmFormSave(form, () => writes.push(input.value)),
  };
}

test('shared settings forms wait for a write and retain the input and disabled states after rejection', async () => {
  const pending = Promise.withResolvers();
  const editor = settingsForm(() => pending.promise);
  const first = editor.save();
  assert.equal(await editor.save(), false);
  assert.equal(editor.input.disabled, true);
  assert.equal(editor.submit.disabled, true);
  assert.deepEqual(editor.writes, ['3']);
  pending.resolve(false);

  assert.equal(await first, false);
  assert.equal(editor.input.value, '3');
  assert.equal(editor.input.disabled, false);
  assert.equal(editor.submit.disabled, false);
  assert.equal(editor.notApplicable.disabled, true);
  assert.match(editor.error.textContent, /nije potvrđeno/);
});

test('confirmed writes can update only the form that is still visible', async () => {
  const pending = Promise.withResolvers();
  const editor = settingsForm(() => pending.promise);
  const submission = editor.save();
  editor.disconnect();
  pending.resolve(true);
  assert.equal(await submission, false);
  assert.equal(editor.error.textContent, '');

  const active = settingsForm(async () => true);
  assert.equal(await active.save(), true);
});
