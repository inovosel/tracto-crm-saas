import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function editor(kind) {
  const status = { textContent: '' };
  const error = { textContent: '' };
  const summary = { textContent: 'Cijena i rabat' };
  const base = { disabled: false, value: '80' };
  const discount = { disabled: false, value: '10.5' };
  const month = { disabled: false, value: '150.25' };
  const button = { disabled: false };
  const form = {
    id: kind === 'plan' ? 'customer-monthly-plan' : '',
    dataset: { partnerPrice: '21', id: '9', year: '2027' },
    isConnected: true,
    elements: Object.assign(kind === 'plan' ? [month,button] : [base,discount,button], { base, discount }),
    checkValidity: () => true,
    matches: selector => selector === '[data-partner-price]' && kind === 'price',
    closest: selector => selector === '.partner-products'
      ? { dataset: { partnerId: '9' } } : { querySelector: () => summary },
    querySelector: selector => selector === '[data-partner-price-status]' ? status : error,
  };
  const writes = [];
  const messages = [];
  const records = [{ id: 9, lifecycle: 'customer', name: 'Ogledni kupac' }];
  const submits = [];
  const confirmations = [false, true];
  let renders = 0;
  const context = createContext({
    categories: [],
    TractoBaseActivityGroups: [],
    baseProducts: [],
    TractoCustomerGroups: { groups: {} },
    TractoCustomerSales: {},
    TractoPurchasePriority: { today: () => '2026-11-30', day: date => Date.parse(date) },
    setInterval() {},
    location: { hash: '#crm' },
    document: {
      addEventListener(type, handler) { if (type === 'submit') submits.push(handler); },
      querySelector: () => null,
    },
    FormData: function () { return { get: key => key === 'month-0' ? month.value : '' }; },
    leads: records,
    crmStage: record => record.lifecycle,
    readStore: () => writes.at(-1) ?? records,
    crmStore: {
      setItem(_, raw) { writes.push(JSON.parse(raw)); },
      async flush() { return confirmations.shift(); },
    },
    crmProductPricing: {
      read: (basePrice, discountRate) => ({ basePrice: Number(basePrice), discountRate: Number(discountRate), netPrice: 71.6 }),
      display: () => '71,60 €',
    },
    findProduct: id => id === 21,
    render() {},
    detail() {},
    crmRequestRender() { renders++; },
    toast: message => messages.push(message),
  });
  context.window = context;
  for (const file of ['crm-form-save.js','crm-customer-sales-ui.js','crm-partner-card.js']) {
    runInContext(readFileSync(new URL('../public/' + file, import.meta.url), 'utf8'), context, { filename: file });
  }
  return {
    status, error, summary, month, base, discount, writes, messages,
    get renders() { return renders; },
    submit: () => Promise.all(submits.map(handler => handler({ target: form, preventDefault() {} }))),
  };
}

test('partner pricing keeps the entered terms and summary when saving fails', async () => {
  const form = editor('price');
  await form.submit();
  assert.equal(form.summary.textContent, 'Cijena i rabat');
  assert.equal(form.status.textContent, '');
  assert.match(form.error.textContent, /nije potvrđeno/);
  assert.equal(form.base.value, '80');
  assert.equal(form.discount.value, '10.5');

  await form.submit();
  assert.match(form.summary.textContent, /71,60/);
  assert.match(form.status.textContent, /spremljeni/);
  assert.deepEqual(form.writes.at(-1)[0].productPricing[21], { basePrice: 80, discountRate: 10.5 });
});

test('monthly plan preserves a blank month and confirms only after retry', async () => {
  const form = editor('plan');
  await form.submit();
  assert.equal(form.renders, 0);
  assert.deepEqual(form.messages, []);
  assert.match(form.error.textContent, /nije potvrđeno/);
  assert.equal(form.month.value, '150.25');

  await form.submit();
  assert.equal(form.renders, 1);
  assert.equal(form.messages.length, 1);
  assert.deepEqual(form.writes.at(-1)[0].salesPlan[2027], [150.25,...Array(11).fill(null)]);
});
