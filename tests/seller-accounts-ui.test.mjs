import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const languageSource = readFileSync(new URL('../public/crm-language.js', import.meta.url), 'utf8');
const accountSource = readFileSync(new URL('../public/crm-seller-accounts.js', import.meta.url), 'utf8');
const source = languageSource + '\n' + accountSource;

function panelFor(window, language = 'hr') {
  window.crmSellerOptions ??= () => '';
  runInNewContext(source, {
    window, esc: value => String(value ?? ''), document: { addEventListener() {} },
    localStorage: { getItem: () => language },
  });
  return window.TractoSellerAccounts.panel()+window.TractoSellerAccounts.activityPanel();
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

test('admin shows the linked account name and restores the profile label after unlinking', async () => {
  const label = { dataset: { adminSellerName: '4' }, textContent: 'Prodavatelj 4' };
  const option = { value: '4', textContent: 'Prodavatelj 4', selected: true };
  const status = { dataset: {} };
  const list = {};
  const section = {
    isConnected: true,
    querySelector: selector => selector === '[data-seller-account-status]' ? status : selector === '[data-unlinked-profiles]' ? {} : list,
    querySelectorAll: () => [option],
  };
  const window = { crmCanManageAccounts: true, crmSalesProfiles: [{id:'4',active:true}] };
  window.crmSellerName = id => window.crmSellerNames?.[id] || 'Prodavatelj ' + id;
  const document = {
    addEventListener() {},
    getElementById: () => section,
    querySelectorAll: () => [label],
  };
  let sellers = [{ id: 'seller', salesProfileId: '4', name: 'Igor <Test>', active: true }];
  runInNewContext(source, {
    window, document, AbortController, esc: value => String(value ?? '').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    fetch: async () => ({ ok: true, headers: new Headers({ 'Content-Type': 'application/json' }), json: async () => ({ sellers, profiles:window.crmSalesProfiles }) }),
  });

  await window.TractoSellerAccounts.load();
  assert.equal(window.crmSellerNames['4'], 'Igor <Test>');
  assert.equal(label.textContent, 'Igor <Test>');
  assert.equal(option.textContent, 'Igor <Test>');
  assert.equal(option.value, '4');
  assert.equal(option.selected, true);
  assert.match(list.innerHTML, /<strong>Igor &lt;Test&gt;<\/strong>/);

  sellers = [{ ...sellers[0], name: 'Igor Novi' }];
  await window.TractoSellerAccounts.load();
  assert.equal(label.textContent, 'Igor Novi');
  sellers = [{ ...sellers[0], salesProfileId: null }];
  await window.TractoSellerAccounts.load();
  assert.equal(label.textContent, 'Prodavatelj 4');
  assert.equal(option.textContent, 'Prodavatelj 4');
});

test('English account controls preserve profile and activity option values', () => {
  const panel = panelFor({ crmCanManageAccounts: true }, 'en');
  assert.match(panel, /lang="en"/);
  assert.match(panel, /Seller accounts/);
  assert.match(panel, /Initial password/);
  assert.match(panel, /Account activity/);
  assert.match(panel, /value=""[^>]*>No sales profile<\/option>/);
  assert.match(panel, /value="profile_linked"[^>]*>Sales profile linked<\/option>/);
  assert.match(panel, /aria-label="Account activity filters"/);
});
