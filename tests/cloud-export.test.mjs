import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/cloud-crm.js', import.meta.url), 'utf8');
const key = 'tracto_demo_leads';

async function startExport(exportRequest) {
  const window = {};
  const feedback = {};
  let click;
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
  runInNewContext(source, {
    window, Blob, AbortSignal,
    URL: { createObjectURL(blob) { file = blob; return 'blob:fixture'; } },
    location: { hash: '#crm' },
    render: ready,
    document: {
      addEventListener(event, listener) { if (event === 'click') click = listener; },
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
    async copy() { await click({ target: button }); return JSON.parse(await file.text()); },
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
