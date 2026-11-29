import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/crm-eracuni-admin.js', import.meta.url), 'utf8');

function mount({ configured, fetch }) {
  const window = { crmCanManageAccounts: true, crmERacuniConfigured: configured };
  let click;
  let nodes;
  function render() {
    const markup = window.TractoERacuniAdmin.panel();
    nodes = Object.fromEntries(['[data-eracuni-check]', '[data-eracuni-status-title]', '[data-eracuni-status-text]']
      .map(selector => [selector, { textContent: '', disabled: false }]));
    return markup;
  }
  runInNewContext(source, {
    window, fetch,
    document: {
      addEventListener(_, listener) { click = listener; },
      querySelector: () => ({ querySelector: selector => nodes[selector] }),
    },
  });
  return {
    render,
    get status() { return nodes['[data-eracuni-status-title]'].textContent; },
    click: () => click({ target: { closest: () => nodes['[data-eracuni-check]'] } }),
  };
}

test('the admin panel explains missing settings before any request', () => {
  const ui = mount({ configured: false, fetch: () => assert.fail('unexpected request') });
  assert.match(ui.render(), /Veza nije postavljena/);
  assert.match(ui.render(), /<section[^>]+aria-labelledby="eracuni-settings-heading"/);
  assert.match(ui.render(), /<h2 id="eracuni-settings-heading">e-računi<\/h2>/);
  for (const name of ['ERACUNI_API_USERNAME', 'ERACUNI_API_SECRET_KEY', 'ERACUNI_API_TOKEN', 'ERACUNI_PROBE_PRODUCT_CODE']) {
    assert.match(ui.render(), new RegExp(name));
  }
});

test('a check stays visible when the admin panel is redrawn during the request', async () => {
  let reply;
  const ui = mount({ configured: true, fetch: () => new Promise(resolve => { reply = resolve; }) });
  assert.match(ui.render(), /Veza još nije provjerena/);
  const check = ui.click();
  assert.match(ui.render(), /Provjera veze je u tijeku/);
  reply({ status: 200, json: async () => ({ result: 'verified' }) });
  await check;
  assert.match(ui.status, /Veza je potvrđena/);
  assert.match(ui.render(), /Veza je potvrđena/);
});

test('the admin panel explains which settings to check after a provider login rejection', async () => {
  const ui = mount({ configured: true, fetch: async () => ({
    status: 502, json: async () => ({ result: 'credentials_rejected' }),
  }) });
  ui.render();
  await ui.click();
  assert.equal(ui.status, 'e-računi nisu prihvatili API prijavu');
  assert.match(ui.render(), /API korisničko ime i API tajni ključ/);
});
