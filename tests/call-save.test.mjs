import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

const source = new URL('../public/crm-call-save.js', import.meta.url);

function callEditor(flush) {
  const fields = { disabled: false };
  const button = { disabled: false, textContent: 'Spremi poziv' };
  const error = { textContent: '' };
  const values = { note: 'Ogledna bilješka', next: '2099-05-10' };
  const queued = [];
  const toasts = [];
  let handler;
  let closed = 0;
  const form = {
    isConnected: true,
    querySelector: selector => ({
      '[data-crm-call-fields]': fields,
      'button[type=submit]': button,
      '[role=alert]': error,
    })[selector],
    addEventListener: (_, listener) => { handler = listener; },
  };
  const context = createContext({
    FormData: function () { return Object.entries(values); },
    crmStore: { flush },
    toast: message => toasts.push(message),
  });
  runInContext(readFileSync(source, 'utf8'), context);
  context.crmBindCallSubmit(form, data => {
    if (!data.note.trim()) return;
    queued.push(data);
    return 'Poziv je spremljen.';
  }, () => { closed++; form.isConnected = false; });
  return {
    fields, button, error, values, queued, toasts,
    get closed() { return closed; },
    submit: () => handler({ preventDefault() {} }),
  };
}

test('a pending call is queued once and waits for server confirmation', async () => {
  const confirmation = Promise.withResolvers();
  const editor = callEditor(() => confirmation.promise);
  const original = editor.submit();
  const duplicate = editor.submit();
  assert.equal(editor.closed, 0);
  assert.equal(editor.button.disabled, true);
  assert.equal(editor.fields.disabled, true);
  assert.equal(editor.queued.length, 1);
  assert.deepEqual(editor.toasts, []);

  confirmation.resolve(true);
  await Promise.all([original, duplicate]);
  assert.equal(editor.closed, 1);
  assert.deepEqual(editor.toasts, ['Poziv je spremljen.']);
});

test('an unconfirmed call stays open and a retry saves the existing queue entry', async () => {
  const results = [false, true];
  const editor = callEditor(async () => results.shift());
  await editor.submit();
  assert.equal(editor.closed, 0);
  assert.equal(editor.button.textContent, 'Ponovi spremanje');
  assert.match(editor.error.textContent, /nije potvrđeno/);
  assert.equal(editor.values.note, 'Ogledna bilješka');
  assert.equal(editor.values.next, '2099-05-10');
  assert.deepEqual(editor.toasts, []);

  await editor.submit();
  assert.equal(editor.queued.length, 1);
  assert.equal(editor.closed, 1);
});

test('validation leaves the call editable and queues no incomplete entry', async () => {
  const editor = callEditor(async () => { throw new Error('no save expected'); });
  editor.values.note = ' ';
  await editor.submit();

  assert.equal(editor.queued.length, 0);
  assert.equal(editor.closed, 0);
  assert.equal(editor.fields.disabled, false);
  assert.equal(editor.button.disabled, false);
  assert.match(editor.error.textContent, /bilješku/);
});
