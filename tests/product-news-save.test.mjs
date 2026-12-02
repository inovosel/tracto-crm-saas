import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

test('manual product creation waits for confirmation and retries the same catalog item', async () => {
  const values = { sku: '00042', name: 'Ogledni proizvod', cat: 'auto', brand: 'TRACLAB', price: '' };
  const fields = { disabled: false };
  const button = { disabled: false, textContent: 'Spremi novi proizvod' };
  const error = { textContent: '' };
  const form = {
    id: 'news-new-product',
    dataset: {},
    isConnected: true,
    elements: [fields, button],
    querySelector: selector => ({
      fieldset: fields,
      'button[type=submit]': button,
      '[role=alert]': error,
    })[selector],
  };
  const writes = [];
  const notices = [];
  const confirmation = Promise.withResolvers();
  let flushes = 0;
  let submit;
  const catalogIndex = new Map();
  const context = createContext({
    window: { crmIsAdmin: true },
    document: { addEventListener(type, handler) { if (type === 'submit') submit = handler; } },
    FormData: function () { return Object.entries(fields.disabled ? {} : values); },
    catalogIndex,
    readStore: (_, fallback) => writes.at(-1) ?? fallback,
    crmStore: {
      setItem(_, raw) {
        const records = JSON.parse(raw);
        writes.push(records);
        for (const record of records) catalogIndex.set(record.id, record);
      },
      flush: () => ++flushes === 1 ? confirmation.promise : Promise.resolve(true),
    },
    render() {},
    closeOverlay: () => { form.isConnected = false; },
    crmRequestRender() {},
    toast: message => notices.push(message),
  });
  for (const filename of ['crm-form-save.js', 'crm-product-news.js']) {
    runInContext(readFileSync(new URL('../public/' + filename, import.meta.url), 'utf8'), context);
  }
  const event = { target: form, preventDefault() {} };

  const pending = submit(event);
  assert.equal(form.isConnected, true);
  assert.equal(button.disabled, true);
  assert.deepEqual(notices, []);

  confirmation.resolve(false);
  await pending;
  assert.match(error.textContent, /nije potvrđeno/);
  assert.equal(fields.disabled, true);
  assert.equal(button.disabled, false);

  await submit(event);
  assert.equal(form.isConnected, false);
  assert.equal(notices.length, 1);
  assert.equal(flushes, 2);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0].sku, '00042');
  assert.equal(writes[0][0].price, null);
  assert.ok(writes[0][0].catalogAddedAt);
});
