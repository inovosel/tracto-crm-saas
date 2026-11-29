import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const sourceDir = process.env.CRM_SOURCE_DIR || fileURLToPath(new URL('../', import.meta.url));
const source = readFileSync(join(sourceDir, 'public/crm-delivery-addresses.js'), 'utf8');

function deferred() {
  let resolve;
  const promise = new Promise(settle => { resolve = settle; });
  return { promise, resolve };
}

function createEditor(flush) {
  const listeners = new Map();
  const record = { id: 1, deliveryAddress: 'Stara adresa' };
  const alert = { textContent: '' };
  const button = { disabled: false };
  const address = { value: 'Nova adresa' };
  const saved = [];
  const toasts = [];
  let closed = 0;
  let renders = 0;
  const row = {
    dataset: { addressId: 'location-1' },
    querySelector: selector => selector.includes('locationAddress') ? address : { value: 'Skladište' }
  };
  const form = {
    id: 'delivery-locations',
    dataset: { id: '1' },
    isConnected: true,
    querySelectorAll: () => [row],
    querySelector: selector => selector.includes('alert') ? alert : button
  };
  const crmStore = { flush };
  runInNewContext(source, {
    window: { crmStore },
    crmStore,
    document: { addEventListener: (event, handler) => listeners.set(event, handler) },
    leads: [record],
    render() {},
    save: () => saved.push(record.deliveryAddress),
    closeOverlay: () => { closed++; form.isConnected = false; },
    crmRequestRender: () => { renders++; },
    toast: message => toasts.push(message)
  }, { filename: 'crm-delivery-addresses.js' });

  return {
    address, alert, saved, toasts,
    get closed() { return closed; },
    get renders() { return renders; },
    submit: () => listeners.get('submit')({ target: form, submitter: button, preventDefault() {} })
  };
}

test('delivery address shows success only after the store confirms the save', async () => {
  const confirmation = deferred();
  const editor = createEditor(() => confirmation.promise);
  const submission = editor.submit();

  assert.equal(editor.closed, 0, 'the editor stays open while the write is pending');
  assert.deepEqual(editor.toasts, [], 'no success toast while the write is pending');
  assert.deepEqual(editor.saved, ['Nova adresa']);

  confirmation.resolve(true);
  await submission;
  assert.equal(editor.closed, 1);
  assert.equal(editor.renders, 1);
  assert.deepEqual(editor.toasts, ['Adrese dostave spremljene.']);
});

test('an unconfirmed delivery address keeps the form open and supports an edited retry', async () => {
  const confirmations = [false, true];
  const editor = createEditor(async () => confirmations.shift());

  await editor.submit();
  assert.equal(editor.closed, 0, 'a failed write must not close the editor');
  assert.deepEqual(editor.toasts, []);
  assert.match(editor.alert.textContent, /\S/);
  assert.equal(editor.address.value, 'Nova adresa');

  editor.address.value = 'Dopunjena nova adresa';
  await editor.submit();
  assert.deepEqual(editor.saved, ['Nova adresa', 'Dopunjena nova adresa']);
  assert.equal(editor.closed, 1);
  assert.deepEqual(editor.toasts, ['Adrese dostave spremljene.']);
});

test('a duplicate submit while delivery addresses are saving does not start another write', async () => {
  const confirmation = deferred();
  const editor = createEditor(() => confirmation.promise);
  const firstSubmission = editor.submit();
  const duplicateSubmission = editor.submit();

  assert.deepEqual(editor.saved, ['Nova adresa']);
  confirmation.resolve(true);
  await Promise.all([firstSubmission, duplicateSubmission]);
  assert.equal(editor.closed, 1);
  assert.deepEqual(editor.toasts, ['Adrese dostave spremljene.']);
});
