import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

function panelFor(window) {
  window.crmSellerOptions ??= () => '';
  const source = readFileSync(new URL('../public/crm-seller-accounts.js', import.meta.url), 'utf8');
  runInNewContext(source, { window, esc: value => String(value ?? ''), document: { addEventListener() {} } });
  return window.TractoSellerAccounts.panel();
}

test('account controls use the dedicated permission, independent from business admin features', () => {
  assert.equal(panelFor({ crmIsAdmin: true, crmCanManageAccounts: false }), '');
  const adminPanel = panelFor({ crmIsAdmin: true, crmCanManageAccounts: true });
  assert.match(adminPanel, /Računi prodavatelja/);
  assert.match(adminPanel, /Dodaj prodavatelja/);
  assert.match(adminPanel, /Povijest korisničkih računa/);
  assert.match(adminPanel, /autocomplete="new-password"/);
  assert.match(adminPanel, /role="status"/);
  assert.match(adminPanel, /<form[^>]+method="post"/);
});

test('the form offers existing sales profiles and an explicit unlinked choice', () => {
  const adminPanel = panelFor({
    crmCanManageAccounts: true,
    crmSellerOptions: () => '<option value="2">Postojeći prodajni profil</option>',
  });
  assert.match(adminPanel, /<select name="salesProfileId">/);
  assert.match(adminPanel, /Bez prodajnog profila/);
  assert.match(adminPanel, /Postojeći prodajni profil/);
});
