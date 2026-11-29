import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

function panelFor(window) {
  const source = readFileSync(new URL('../public/crm-seller-accounts.js', import.meta.url), 'utf8');
  runInNewContext(source, { window, esc: value => String(value ?? ''), document: { addEventListener() {} } });
  return window.TractoSellerAccounts.panel();
}

test('account controls use the dedicated permission, independent from business admin features', () => {
  assert.equal(panelFor({ crmIsAdmin: true, crmCanManageAccounts: false }), '');
  const adminPanel = panelFor({ crmIsAdmin: true, crmCanManageAccounts: true });
  assert.match(adminPanel, /Računi prodavatelja/);
  assert.match(adminPanel, /Dodaj prodavatelja/);
  assert.match(adminPanel, /autocomplete="new-password"/);
  assert.match(adminPanel, /role="status"/);
  assert.match(adminPanel, /<form[^>]+method="post"/);
});
