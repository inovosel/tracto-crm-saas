import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/crm-sales-documents.js', import.meta.url), 'utf8');
const originalAddress = { label: 'Testno skladište', address: 'Izvorna testna adresa' };
const otherAddress = { label: 'Drugo skladište', address: 'Novija testna adresa' };
const today = '2026-11-29';

function draft() {
  return {
    id: 'synthetic-quote-001',
    buyer: { name: 'Testni kupac' },
    items: [
      { code: 'TEST-1', name: 'Prvi artikl', quantity: 1, netPrice: 17.5 },
      { code: 'TEST-2', name: 'Drugi artikl', quantity: 1, netPrice: 9.25 },
    ],
    note: 'Sintetička ponuda',
    deliverySnapshot: originalAddress,
    quote: { date: today },
    quoteOnly: true,
    demoScenario: true,
  };
}

function sentWithoutAddress(record) {
  const { buyer, items, note } = record;
  record.quote = { date: today, sentAt: today, content: { buyer, items, note } };
  return record;
}

function loadDocument(initial) {
  let records = JSON.stringify([initial]);
  let preview;
  let print;
  const listeners = new Map();
  const get = () => JSON.parse(records)[0];
  runInNewContext(source, {
    document: { addEventListener: (name, listener) => listeners.set(name, listener) },
    window: {
      TractoDelivery: { summary: record => record.deliverySnapshot?.address ?? '' },
      open: () => ({
        document: {
          open() {},
          close() {},
          write: html => { print = html; },
          querySelector: () => ({ addEventListener() {} }),
        },
      }),
    },
    location: { hash: '#crm', href: 'http://localhost:8088/crm.html' },
    URL,
    readStore: () => JSON.parse(records),
    crmStore: { setItem: (_, value) => { records = value; } },
    render() {},
    renderOrders() {},
    renderOrderDraft() {},
    updateOrderResults() {},
    newOrder() {},
    crmRequestRender() {},
    openOverlay: (_, html) => { preview = html; },
    toast() {},
    esc: value => String(value ?? ''),
    money: String,
    fetch: async () => ({ ok: false }),
    leads: [],
    TractoPurchasePriority: { today: () => today },
    $: selector => selector === '#sales-document-preview'
      ? { querySelectorAll: () => [{ value: '0' }] }
      : null,
  });
  return {
    get,
    setAddress: deliverySnapshot => { records = JSON.stringify([{ ...get(), deliverySnapshot }]); },
    get preview() { return preview; },
    get print() { return print; },
    click(action) {
      return listeners.get('click')({
        target: {
          closest: selector => selector === '[data-sales-doc]'
            ? { dataset: { salesDoc: action, id: initial.id } }
            : null,
        },
      });
    },
  };
}

test('sending a new offer freezes its delivery address in the preview and printout', () => {
  const editor = loadDocument({ ...draft(), quoteOnly: false });
  editor.click('mark-sent-quote');
  assert.deepEqual(editor.get().quote.content.deliverySnapshot, originalAddress);
  editor.setAddress(otherAddress);
  editor.click('quote');
  editor.click('print-quote');
  assert.match(editor.preview, /Izvorna testna adresa/);
  assert.match(editor.print, /Izvorna testna adresa/);
  assert.doesNotMatch(editor.print, /Novija testna adresa/);
});

test('partial acceptance restores the known address for a legacy standalone offer', () => {
  const editor = loadDocument(sentWithoutAddress(draft()));
  editor.click('quote');
  assert.match(editor.preview, /Izvorna testna adresa/);
  editor.click('convert-quote');
  const order = editor.get();
  assert.equal(order.quoteOnly, false);
  assert.deepEqual(order.items.map(item => item.code), ['TEST-1']);
  assert.deepEqual(order.quote.content.items.map(item => item.code), ['TEST-1', 'TEST-2']);
  assert.deepEqual(order.quote.content.deliverySnapshot, originalAddress);
  editor.click('print-quote');
  assert.match(editor.print, /Izvorna testna adresa/);
});

test('an offer explicitly saved without delivery must stay without delivery', () => {
  const editor = loadDocument({ ...draft(), quoteOnly: false, deliverySnapshot: null });
  editor.click('mark-sent-quote');
  assert.equal(editor.get().quote.content.deliverySnapshot, null);
  editor.setAddress(otherAddress);
  editor.click('print-quote');
  assert.doesNotMatch(editor.print, /Novija testna adresa/);
});

test('a legacy converted offer with an unknown address cannot inherit a later order address', () => {
  const initial = sentWithoutAddress({ ...draft(), quoteOnly: false, deliverySnapshot: otherAddress });
  initial.quote.convertedAt = today;
  const editor = loadDocument(initial);
  editor.click('quote');
  editor.click('print-quote');
  assert.doesNotMatch(editor.preview, /Novija testna adresa/);
  assert.doesNotMatch(editor.print, /Novija testna adresa/);
  assert.equal(Object.hasOwn(editor.get().quote.content, 'deliverySnapshot'), false);
});

test('an existing explicit empty address overrides the legacy standalone fallback', () => {
  const initial = sentWithoutAddress(draft());
  initial.quote.content.deliverySnapshot = null;
  const editor = loadDocument(initial);
  editor.click('quote');
  editor.click('print-quote');
  assert.doesNotMatch(editor.preview, /Izvorna testna adresa/);
  assert.doesNotMatch(editor.print, /Izvorna testna adresa/);
});

test('a legacy snapshot without a send date cannot inherit a mutable draft address', () => {
  const initial = sentWithoutAddress(draft());
  delete initial.quote.sentAt;
  const editor = loadDocument(initial);
  editor.click('quote');
  editor.click('print-quote');
  assert.doesNotMatch(editor.preview, /Izvorna testna adresa/);
  assert.doesNotMatch(editor.print, /Izvorna testna adresa/);
});
