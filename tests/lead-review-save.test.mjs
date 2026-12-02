import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

test('returning a lead retries the same review and only confirms after saving', async () => {
  const date = '2026-11-30';
  const next = '2026-12-04';
  const note = 'Nazvati sljedeći tjedan';
  const record = { id: 1, lifecycle: 'lead', sellerId: '2', history: ['Prvi razgovor'] };
  const fields = { disabled: false };
  const button = { disabled: false, textContent: 'Potvrdi vraćanje' };
  const feedback = { textContent: '' };
  const form = {
    id: 'lead-review-return',
    dataset: { id: '1' },
    elements: [fields, button],
    isConnected: true,
    querySelector: selector => ({
      fieldset: fields,
      'button[type=submit]': button,
      '[role=alert]': feedback,
    })[selector],
  };
  const confirmation = Promise.withResolvers();
  const messages = [];
  let submit;
  let writes = 0;
  let flushes = 0;
  const context = createContext({
    window: {},
    document: { addEventListener(type, listener) { if (type === 'submit') submit = listener; } },
    TractoPurchasePriority: { today: () => date, day: value => Date.parse(value) },
    FormData: function () { return Object.entries(fields.disabled ? {} : { reason: 'deferred', note, next }); },
    crmStage: entry => entry.lifecycle,
    crmStore: { flush: () => ++flushes === 1 ? confirmation.promise : Promise.resolve(true) },
    leads: [record],
    save: () => { writes++; },
    closeOverlay: () => { form.isConnected = false; },
    crmRequestRender() {},
    toast: message => messages.push(message),
  });
  for (const file of ['crm-form-save.js', 'crm-lead-review.js']) {
    runInContext(readFileSync(new URL('../public/' + file, import.meta.url), 'utf8'), context, { filename: file });
  }

  const event = { target: form, preventDefault() {} };
  const first = submit(event);
  await submit(event);
  assert.equal(form.isConnected, true);
  assert.deepEqual(messages, []);
  assert.equal(writes, 1);
  assert.equal(button.disabled, true);

  confirmation.resolve(false);
  await first;
  assert.match(feedback.textContent, /nije potvrđeno/);
  assert.equal(form.isConnected, true);
  assert.equal(fields.disabled, true);
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, 'Ponovi spremanje');
  assert.equal(record.generalBaseReview.next, next);
  assert.equal(record.generalBaseReview.note, note);
  assert.equal(record.generalBaseReview.previousSeller, '2');

  await submit(event);
  assert.equal(form.isConnected, false);
  assert.equal(writes, 1);
  assert.equal(flushes, 2);
  assert.equal(record.lifecycle, 'contact');
  assert.equal(record.history.length, 2);
  assert.equal(messages.length, 1);
});
