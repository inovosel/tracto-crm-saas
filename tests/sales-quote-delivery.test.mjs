import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const localeSource = readFileSync(new URL('../public/crm-language.js', import.meta.url), 'utf8');
const coreLocale = readFileSync(new URL('../public/crm-language-core.js', import.meta.url), 'utf8');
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

function loadDocument(initial, flush = async () => true, options = {}) {
  let records = JSON.stringify([initial]);
  let preview;
  let print;
  let closes = 0;
  let writes = 0;
  const messages = [];
  const requests = [];
  const listeners = new Map();
  const get = () => JSON.parse(records)[0];
  const context = {
    localStorage: { getItem: () => options.language ?? 'hr' },
    document: { addEventListener(name, listener) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(listener);
    } },
    window: {
      TractoSpreadsheets: { exportPanel: () => '' },
      TractoDelivery: { snapshot: () => null, summary: record => record.deliverySnapshot?.address ?? '' },
      open: () => ({ location: { replace() {} } }),
    },
    location: { hash: '#crm', href: 'http://localhost:8088/crm.html' },
    URL: class extends URL {
      static createObjectURL(blob) { print = blob.html; return 'blob:http://localhost:8088/quote-test'; }
      static revokeObjectURL() {}
    },
    Blob: class { constructor(parts) { this.html = parts.join(''); } },
    AbortController,
    setTimeout: options.setTimeout || (() => {}),
    readStore: () => JSON.parse(records),
    crmStore: { flush, setItem: (_, value) => { records = value; writes++; } },
    render() {},
    renderOrders() {},
    heading: title => '<h1>' + title + '</h1>',
    crmNormalizeSearch: value => String(value ?? '').toLowerCase(),
    orders: [],
    renderOrderDraft() {},
    updateOrderResults() {},
    newOrder() {},
    crmRequestRender() {},
    openOverlay: (_, html) => { preview = html; },
    closeOverlay() { closes++; },
    toast(message) { messages.push(message); },
    FormData: function (form) { return Object.entries(form.values); },
    orderDraft: [{ id: 1 }],
    findProduct: () => ({ sku: 'TEST-1', name: 'Testni artikl' }),
    esc: value => String(value ?? ''),
    money: String,
    navigator: {},
    fetch: options.fetch || (async url => { requests.push(url); return { ok: false }; }),
    leads: [],
    TractoPurchasePriority: { today: () => today },
    $: selector => selector === '#sales-document-preview'
      ? { querySelectorAll: () => [{ value: '0' }] }
      : null,
  };
  runInNewContext([localeSource,coreLocale,source].join('\n'), context);
  return {
    get,
    ordersPage: () => context.renderOrders(),
    searchKinds: () => Array.from(context.window.TractoSalesSearch.entries(), item => item.kind),
    messages, requests,
    get closes() { return closes; },
    get writes() { return writes; },
    setAddress: deliverySnapshot => { records = JSON.stringify([{ ...get(), deliverySnapshot }]); },
    setItemCode(index, code) {
      const next=get();
      next.items[index].code=code;
      records=JSON.stringify([next]);
    },
    get preview() { return preview; },
    get print() { return print; },
    click(action, button = {}) {
      return Promise.all(listeners.get('click').map(listener => listener({
        target: {
          closest: selector => selector === '[data-sales-doc]'
            ? Object.assign(button,{ dataset: { salesDoc: action, id: initial.id } })
            : null,
        },
      })));
    },
    submit(form) {
      return Promise.all(listeners.get('submit').map(listener => listener({ target: form, preventDefault() {} })));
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

test('partial acceptance restores the known address for a legacy standalone offer', async () => {
  const editor = loadDocument(sentWithoutAddress(draft()));
  editor.click('quote');
  assert.match(editor.preview, /Izvorna testna adresa/);
  await editor.click('convert-quote');
  const order = editor.get();
  assert.equal(order.quoteOnly, false);
  assert.deepEqual(order.items.map(item => item.code), ['TEST-1']);
  assert.deepEqual(order.quote.content.items.map(item => item.code), ['TEST-1', 'TEST-2']);
  assert.deepEqual(order.quote.content.deliverySnapshot, originalAddress);
  editor.click('print-quote');
  assert.match(editor.print, /Izvorna testna adresa/);
});

test('a rejected conversion keeps the accepted item selection and retries the same write', async () => {
  const confirmation = [false, true];
  const editor = loadDocument(draft(), async () => confirmation.shift());
  await editor.click('quote');
  await editor.click('convert-quote');

  assert.equal(editor.writes, 1);
  assert.match(editor.preview, /Pretvorba ponude nije potvrđena/);
  assert.match(editor.preview, /Ponovi spremanje pretvorbe/);
  assert.match(editor.preview, /data-quote-item value="0"[^>]*checked/);
  assert.doesNotMatch(editor.preview, /data-quote-item value="1"[^>]*checked/);
  assert.deepEqual(editor.messages, []);
  assert.deepEqual(editor.requests, []);
  assert.deepEqual(editor.searchKinds(), ['quotes']);

  await editor.click('convert-quote');
  assert.equal(editor.writes, 1);
  assert.equal(editor.get().quoteOnly, false);
  assert.deepEqual(editor.get().items.map(item => item.code), ['TEST-1']);
  assert.match(editor.preview, /Lokalni nacrt/);
  assert.ok(editor.messages.includes('Ponuda je pretvorena u narudžbu kupca.'));
});

test('a converted standalone offer transfers the sent delivery snapshot', async () => {
  const initial = sentWithoutAddress(draft());
  initial.quote.content.deliverySnapshot = originalAddress;
  initial.deliverySnapshot = otherAddress;
  const editor = loadDocument(initial);
  await editor.click('quote');
  await editor.click('convert-quote');

  assert.deepEqual(editor.get().deliverySnapshot, originalAddress);
  assert.deepEqual(editor.get().quote.content.deliverySnapshot, originalAddress);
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

function draftForm(initial, mode = 'order') {
  const controls = {
    '[data-sales-error]': { textContent: '' },
    '[data-sales-draft-fields]': { disabled: false },
    'button[type=submit]': { disabled: false },
  };
  return {
    id: 'sales-order-draft',
    isConnected: true,
    dataset: { id: initial.id, mode, showOnSave: String(mode === 'quote') },
    values: {
      customerId: '', name: 'Testni kupac', taxNumber: '', street: '', postalCode: '', city: '',
      country: 'HR', note: 'Izmijenjena napomena', 'qty-1': '2', 'base-1': '7.50', 'discount-1': '0',
    },
    querySelector: key => controls[key],
  };
}

test('an order draft waits for confirmed storage and ignores duplicate submits', async () => {
  const initial = { ...draft(), quoteOnly: false };
  let confirm;
  const editor = loadDocument(initial, () => new Promise(resolve => { confirm = resolve; }));
  const form = draftForm(initial);
  const submit = editor.submit(form);
  assert.equal(form.querySelector('button[type=submit]').disabled, true);
  assert.equal(editor.closes, 0);
  assert.deepEqual(editor.messages, []);
  await editor.submit(form);
  assert.equal(editor.writes, 1);
  confirm(true);
  await submit;
  assert.equal(editor.closes, 1);
  assert.deepEqual(editor.messages, ['Nacrt narudžbe je spremljen.']);
});

test('an unconfirmed quote stays open and can be edited before retrying', async () => {
  const initial = draft();
  const results = [false, true];
  const editor = loadDocument(initial, async () => results.shift());
  const form = draftForm(initial, 'quote');
  await editor.submit(form);
  assert.deepEqual(editor.messages, []);
  assert.equal(editor.preview, undefined);
  assert.equal(editor.closes, 0);
  assert.equal(form.querySelector('[data-sales-draft-fields]').disabled, false);
  assert.match(form.querySelector('[data-sales-error]').textContent, /Spremanje nacrta nije potvrđeno/);
  form.values.note = 'Ponovljeni unos';
  await editor.submit(form);
  assert.equal(editor.get().note, 'Ponovljeni unos');
  assert.match(editor.preview, /Ponovljeni unos/);
  assert.deepEqual(editor.messages, ['Nacrt ponude je spremljen.']);
});

test('quote printing loads its styles and print control from a dedicated document', async () => {
  const editor = loadDocument(draft());
  await editor.click('print-quote');
  assert.match(editor.print, /<link rel="stylesheet" href="http:\/\/localhost:8088\/crm-sales-documents\.css/);
  assert.match(editor.print, /<script defer src="http:\/\/localhost:8088\/crm-quote-print\.js/);
  assert.match(editor.print, /Informativna ponuda/);
});

test('batch item checks group repeated codes and stop before another request when the saved draft changes', async () => {
  const initial = draft();
  initial.quoteOnly = false;
  initial.demoScenario = false;
  initial.items = ['TEST-1','TEST-2','TEST-1','TEST-3'].map(code => ({code,name:code,quantity:1,netPrice:10}));
  const results = initial.items.map(() => ({textContent:''}));
  const feedback = {textContent:''};
  const controls = [{disabled:false}];
  const preview = {
    isConnected:true,
    querySelector: () => feedback,
    querySelectorAll: selector => selector.includes('role=status') ? results : controls,
  };
  const button = {closest: () => preview,textContent:'Provjeri sve šifre'};
  const requests = [];
  const outcomes = ['verified','verified','busy','draft_changed'];
  let saves = 0;
  const editor = loadDocument(initial, async () => { saves++; return true; }, {
    setTimeout: callback => queueMicrotask(callback),
    fetch: async (url, options) => {
      requests.push([url,JSON.parse(options.body)]);
      return {json:async () => ({result:outcomes.shift()})};
    },
  });

  await editor.click('check-all-item-codes',button);
  assert.equal(saves,1);
  assert.equal(editor.writes,0);
  assert.deepEqual(requests.map(([url,body])=>[url.split('/').at(-2),body]), [
    ['1',{expectedCode:'TEST-1'}], ['3',{expectedCode:'TEST-1'}],
    ['2',{expectedCode:'TEST-2'}], ['2',{expectedCode:'TEST-2'}],
  ]);
  assert.match(results[1].textContent,/Ponovno učitaj nacrt/);
  assert.equal(results[3].textContent,'');
  assert.match(feedback.textContent,/2 od 4/);
  assert.equal(button.textContent,'Provjeri sve šifre');
  assert.equal(controls[0].disabled,false);
});

test('retrying unresolved draft codes preserves prior confirmed lines and invalidates changed codes', async () => {
  const order = {...draft(), quoteOnly:false, demoScenario:false};
  order.items = ['ACTIVE','MISSING'].map(code => ({code,name:code,quantity:1,netPrice:10}));
  const statuses = order.items.map(() => ({textContent:''}));
  const feedback = {textContent:''};
  const retry = {hidden:true};
  const preview = {
    isConnected:true,
    querySelector: selector => selector.includes('retry-wrap') ? retry : feedback,
    querySelectorAll: selector => selector.includes('role=status') ? statuses : [],
  };
  const button = {closest: () => preview,textContent:'Provjeri sve šifre'};
  const calls = [];
  const editor = loadDocument(order, async () => true, {
    fetch: async (url, options) => {
      const {expectedCode}=JSON.parse(options.body);
      calls.push(expectedCode);
      const result=expectedCode==='ACTIVE'?'verified':'product_not_found';
      return {json:async () => ({result})};
    },
  });

  await editor.click('check-all-item-codes',button);
  await editor.click('order');
  assert.match(editor.preview,/Artikl je pronađen u e-računima/);
  assert.match(editor.preview,/Artikl pod ovom šifrom nije pronađen/);
  await editor.click('retry-item-codes',button);
  assert.deepEqual(calls,['ACTIVE','MISSING','MISSING']);

  editor.setItemCode(0,'CHANGED');
  await editor.click('order');
  assert.doesNotMatch(editor.preview,/Artikl je pronađen u e-računima/);
  assert.match(editor.preview,/Artikl pod ovom šifrom nije pronađen/);
});

test('the English order list translates status labels and keeps their filter values', () => {
  const ui = loadDocument({ ...draft(), quoteOnly: false }, undefined, { language: 'en' });
  const html = ui.ordersPage();
  assert.match(html, /lang="en"/);
  assert.match(html, /Customer orders/);
  assert.match(html, /1 of 1 order/);
  assert.match(html, /value="draft"[^>]*>Local draft<\/option>/);
  assert.match(html, /data-sales-doc="order"[^>]*>Open<\/button>/);
  assert.match(html, /Testni kupac/);
});

test('the English quote printout localizes its headings and preserves the customer name', async () => {
  const ui = loadDocument({ ...draft(), buyer: { name: 'Kupac' } }, undefined, { language:'en' });
  await ui.click('print-quote');
  assert.match(ui.print, /<html lang="en">/);
  assert.match(ui.print, /<h1>Indicative quote<\/h1>/);
  assert.match(ui.print, /<h2>Customer<\/h2><strong>Kupac<\/strong>/);
});
