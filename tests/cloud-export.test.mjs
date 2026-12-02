import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const languageSource = readFileSync(new URL('../public/crm-language.js', import.meta.url), 'utf8');
const source = readFileSync(new URL('../public/cloud-crm.js', import.meta.url), 'utf8');
const key = 'tracto_demo_leads';

async function startExport(exportRequest, preferredLanguage = 'hr') {
  const window = {};
  const feedback = { dataset: {} };
  const listeners = new Map();
  let file;
  let ready;
  const rendered = new Promise(resolve => { ready = resolve; });
  const button = {
    dataset: { crmExport: 'saved' },
    closest(selector) {
      return selector === '[data-crm-export-controls]' ? { querySelector: () => feedback } : this;
    },
  };
  const nodes = {
    '#cloud-status': {},
    '#cloud-tools': {},
    '#cloud-import': { addEventListener() {} },
    '#cloud-scripts': { dataset: { scripts: '' } },
  };
  runInNewContext(languageSource + '\n' + source, {
    window, Blob, AbortSignal,
    localStorage: { getItem: () => preferredLanguage, setItem() {} },
    URL: { createObjectURL(blob) { file = blob; return 'blob:fixture'; } },
    location: { hash: '#crm' },
    render: ready,
    document: {
      addEventListener(event, listener) {
        if (!listeners.has(event)) listeners.set(event, []);
        listeners.get(event).push(listener);
      },
      querySelectorAll: selector => selector === '[data-crm-text]' && feedback.dataset.crmText ? [feedback] : [],
      querySelector: selector => nodes[selector],
      createElement: () => ({ click() {} }),
    },
    fetch: url => url === '/api/crm/state'
      ? Promise.resolve({ ok: true, json: async () => ({ state: { [key]: '[1]' }, revision: 1 }) })
      : exportRequest(url),
    addEventListener() {}, setTimeout() {}, clearTimeout() {}, queueMicrotask() {},
  });
  await rendered;
  return {
    edit: value => window.crmStore.setItem(key, value),
    async copy() {
      await listeners.get('click')[0]({ target: button });
      return JSON.parse(await file.text());
    },
    changeLanguage: value => listeners.get('change').forEach(listener => listener({ target: { id:'crm-language', value } })),
    get feedback() { return feedback.textContent; },
  };
}

test('recovery export preserves unsaved edits without calling the server', async () => {
  let requests = 0;
  const client = await startExport(() => { requests++; throw Error('unexpected server call'); });
  client.edit('[1,2]');
  assert.deepEqual(await client.copy(), { format: 'tracto-crm-v1', state: { [key]: '[1,2]' } });
  assert.equal(requests, 0);
  assert.match(client.feedback, /iz preglednika/);
});

test('server failure still allows a copy from the browser', async () => {
  const client = await startExport(async url => {
    assert.equal(url, '/api/crm/exports');
    throw Error('offline');
  });
  assert.deepEqual(await client.copy(), { format: 'tracto-crm-v1', state: { [key]: '[1]' } });
  assert.match(client.feedback, /nije evidentiran/);
});

test('backup feedback can switch languages while a server copy is being prepared', async () => {
  let complete;
  const client = await startExport(() => new Promise(resolve => { complete = resolve; }), 'en');
  const copy = client.copy();
  assert.equal(client.feedback, 'Preparing the JSON backup…');
  client.changeLanguage('hr');
  assert.equal(client.feedback, 'Priprema JSON kopije…');
  complete({
    ok: true,
    headers: new Headers({ 'Content-Type': 'application/json' }),
    blob: async () => new Blob([JSON.stringify({ format:'tracto-crm-v1', state:{ [key]:'[2]' } })]),
  });
  assert.deepEqual(await copy, { format:'tracto-crm-v1', state:{ [key]:'[2]' } });
  client.changeLanguage('en');
  assert.equal(client.feedback, 'The database JSON backup is ready.');
});
