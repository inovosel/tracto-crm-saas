import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const email = 'browser@example.test';
const password = randomBytes(24).toString('hex');
const routes = [
  'crm', 'crm/sales', 'crm/sales/4', 'crm/leads', 'crm/partners', 'crm/general-base', 'crm/general-base/distributors', 'crm/clients',
  'crm/map', 'crm/market-map', 'crm/calendar', 'crm/calls', 'crm/qualification', 'crm/requests', 'crm/orders', 'crm/quotes',
  'crm/campaigns', 'crm/products', 'crm/settings', 'crm/admin', 'crm/directory', 'crm/contacts', 'crm/branches', 'crm/activities', 'crm/import',
];
const tabidoo = {
  version: 'browser-test',
  importedAt: '2026-01-15',
  report: { counts: { partners: 1, contacts: 1, branches: 1, activities: 1 }, duplicatePartnerNames: [] },
  partners: [{ id: '31', raw: { num: '31', 'Naziv poduzeća': 'Ogledna tvrtka' } }],
  contacts: [{ id: '41', partnerId: '31', linkStatus: 'matched', raw: { num: '41', 'Ime i prezime': 'Ogledni kontakt' } }],
  branches: [{ id: '51', partnerId: '31', linkStatus: 'via-related-record', raw: { num: '51', 'Naziv(opis)': 'Ogledna poslovnica' } }],
  activities: [{ id: '61', partnerId: '31', linkStatus: 'matched', raw: { num: '61', Status: 'aktivan', 'Vrsta aktivnosti': 'Poziv', Start: '2026-01-15 10:00', 'Opis komunikacije': 'Ogledni poziv' } }],
};

let origin, directory, server, serverClosed, browser;
before(async () => {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));

  origin = 'http://127.0.0.1:' + port;
  directory = await mkdtemp(join(tmpdir(), 'tracto-browser-'));
  const googleFixture = new URL('./fixtures/google-oidc.mjs', import.meta.url);
  server = spawn(process.execPath, ['--import', googleFixture.href, 'server.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: { DB_BACKEND: 'sqlite', DATA_DIR: directory, PORT: String(port), APP_URL: origin, ADMIN_EMAIL: email, ADMIN_PASSWORD: password, CRM_THEME: 'forest',
      GOOGLE_OAUTH_CLIENT_ID: 'synthetic-browser-client', GOOGLE_OAUTH_CLIENT_SECRET: 'synthetic-browser-secret',
      ERACUNI_API_USERNAME:'browser-test', ERACUNI_API_TOKEN:'browser-test', ERACUNI_API_SECRET_KEY:'browser-test',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  serverClosed = once(server, 'close');
  await Promise.race([
    once(server.stdout, 'data', { signal: AbortSignal.timeout(10_000) }),
    serverClosed.then(([code]) => { throw new Error('CRM exited during startup: ' + code); }),
  ]);
  assert.equal((await fetch(origin + '/healthz', { signal: AbortSignal.timeout(5_000) })).status, 200);
  browser = await chromium.launch();
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    if (server) {
      server.kill();
      await serverClosed;
    }
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

async function signedInPage(t, language, width, account = { email, password }, withTabidoo = true) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (withTabidoo && url.pathname === '/tabidoo-data.js') {
      return route.fulfill({ contentType: 'application/javascript', body: 'window.TRACTO_TABIDOO=' + JSON.stringify(tabidoo) });
    }
    return route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, [], 'Browser errors'));
  page.setDefaultTimeout(7500);
  await page.goto(origin + '/login');
  await page.locator('#crm-language').selectOption(language);
  await page.locator('input[name=email]').fill(account.email);
  await page.locator('input[name=password]').fill(account.password);
  await page.locator('#crm-login-form').getByRole('button').click();
  await page.locator('.crm-refresh').waitFor();
  assert.equal(await page.locator('.crm-refresh').getAttribute('lang'), language);
  return page;
}

async function open(page, route) {
  await page.evaluate(hash => new Promise(resolve => {
    if (location.hash === hash) return resolve();
    window.addEventListener('hashchange', () => requestAnimationFrame(resolve), { once: true });
    location.hash = hash;
  }), '#' + route);
  await page.locator('#crm-main h1').first().waitFor();
}

for (const language of ['hr', 'en']) {
  test(routes.length+' CRM routes fit narrow viewports (' + language + ')', { timeout: 60_000 }, async t => {
    const page = await signedInPage(t, language, 320);
    const overflow = [];
    for (const width of [320, 360, 768]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of routes) {
        await open(page, route);
        const { clientWidth, scrollWidth } = await page.locator('html').evaluate(({ clientWidth, scrollWidth }) => ({ clientWidth, scrollWidth }));
        if (scrollWidth > clientWidth + 1) overflow.push({ route, width, clientWidth, scrollWidth });
      }
    }
    assert.deepEqual(overflow, [], 'A full page overflows horizontally');
  });
}

test('Sidebar selection slides in place and respects reduced motion', async t => {
  const page = await signedInPage(t,'hr',1280);
  const sidebar = page.locator('.sidebar');
  await page.evaluate(()=>{
    window.addEventListener('hashchange',()=>{
      document.body.dataset.activeNavAnimation =
        String(document.querySelector('.crm-nav-indicator')?.getAnimations().length || 0);
    });
  });
  const clients = sidebar.getByRole('link',{name:'Kupci',exact:true});
  await clients.click();
  await page.waitForFunction(()=>document.body.dataset.activeNavAnimation==='1');
  assert.equal(await clients.getAttribute('aria-current'),'page');
  assert.equal(await clients.evaluate(link=>getComputedStyle(link).boxShadow),'none');
  await page.locator('.crm-nav-indicator').waitFor({state:'detached'});

  await page.emulateMedia({reducedMotion:'reduce'});
  const settings = sidebar.getByRole('link',{name:'Postavke',exact:true});
  await settings.click();
  await page.waitForFunction(()=>document.body.dataset.activeNavAnimation==='0');
  assert.equal(await settings.getAttribute('aria-current'),'page');
});

test('Sidebar artwork stays on the visible panel while navigation scrolls', async t => {
  const page = await signedInPage(t,'hr',1280);
  for (const width of [1280,390]) {
    await page.setViewportSize({width,height:480});
    if (width<760) await page.getByRole('button',{name:'Izbornik',exact:true}).click();
    const sidebar = page.locator('.sidebar');
    const position = await sidebar.evaluate(panel=>{
      const scroller = panel.querySelector('.crm-sidebar-scroll');
      const lastLink = scroller.querySelector('nav > a:last-child');
      const artwork = getComputedStyle(panel,'::before');
      scroller.scrollTop = scroller.scrollHeight;
      return {
        artworkAtBottom: artwork.position==='absolute' && artwork.bottom==='0px' &&
          artwork.backgroundImage.includes('scene-1.jpg'),
        panelScroll: panel.scrollTop,
        navigationScroll: scroller.scrollTop,
        lastLinkVisible: lastLink.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom,
      };
    });
    assert.equal(position.artworkAtBottom,true);
    assert.equal(position.panelScroll,0);
    assert.ok(position.navigationScroll>0);
    assert.equal(position.lastLinkVisible,true);
  }
});

test('Partner import has one navigation link with and without Tabidoo data', async t => {
  for (const withTabidoo of [false,true]) {
    const page = await signedInPage(t,'hr',1280,undefined,withTabidoo);
    const link = page.locator('.sidebar').getByRole('link',{name:'Uvoz podataka',exact:true});
    assert.equal(await page.locator('.sidebar a[href="#crm/import"]').count(),1);
    const directory=page.locator('[data-nav-group="directory"]');
    await directory.locator('summary').click();
    assert.equal(await directory.locator('a[href="#crm/branches"], a[href="#crm/activities"]').count(),withTabidoo?2:0);
    await link.click();
    await page.getByRole('heading',{name:'Uvoz partnera'}).waitFor();
    assert.equal(await link.getAttribute('aria-current'),'page');
    assert.equal(await page.getByText('Referentni imenik trenutačno nije dostupan.').count(),0);
  }
});

test('Keyboard focus follows navigation and returns after closing a dialog', async t => {
  const page = await signedInPage(t, 'hr', 1280);
  const focusHeading = hash => page.waitForFunction(hash => location.hash === hash && document.activeElement.matches('#crm-main h1'), hash);
  const settings = page.locator('.sidebar').getByRole('link', { name: 'Postavke', exact: true });
  await settings.press('Enter');
  await focusHeading('#crm/settings');
  await page.locator('.sidebar').getByRole('link', { name: 'Potencijalni kupci', exact: true }).press('Enter');
  await focusHeading('#crm/leads');
  await page.goBack();
  await focusHeading('#crm/settings');
  await page.goForward();
  await focusHeading('#crm/leads');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Izbornik', exact: true }).press('Enter');
  await page.locator('[data-nav-group="sales"] summary').press('Enter');
  await page.getByRole('dialog', { name: 'CRM izbornik' }).getByRole('link', { name: 'Prodaja i narudžbe', exact: true }).press('Enter');
  await focusHeading('#crm/orders');
  const create = page.locator('#crm-main [data-action=neworder]').first();
  await create.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Nova narudžba kupca' });
  await dialog.waitFor();
  assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await create.evaluate(el => el === document.activeElement));
});

test('Keyboard can scroll a wide table and skips the scroll area when it fits', async t => {
  const page = await signedInPage(t, 'en', 320);
  await open(page, 'crm/directory');
  const table = page.locator('.tabidoo-table .tablewrap').first();
  await page.waitForFunction(() => document.querySelector('.tabidoo-table .tablewrap')?.tabIndex === 0);
  assert.match(await table.getAttribute('aria-label'), /scrollable table/i);
  await table.evaluate(el => {
    const previous = document.createElement('button');
    previous.textContent = 'Previous keyboard control';
    el.before(previous);
    previous.focus();
  });
  await page.keyboard.press('Tab');
  assert.ok(await table.evaluate(el => el === document.activeElement));
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.activeElement.scrollLeft > 0);
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.waitForFunction(() => {
    const el = document.querySelector('.tabidoo-table .tablewrap');
    return el.scrollWidth <= el.clientWidth && !el.hasAttribute('tabindex');
  });
});

test('admin sections fit mobile screens and retain unsaved form input when switching', async t=>{
  const page=await signedInPage(t,'hr',390);
  await open(page,'crm/admin');
  const sections=page.locator('[data-admin-select]');
  await page.locator('[data-seller-new]').click();
  await page.locator('#admin-new-account input[name=name]').fill('Probno ime');
  await page.locator('[data-seller-new]').click();
  await page.locator('[data-seller-new]').click();
  for(const key of ['plans','rules','questions','news','erp','history','team']){
    await sections.selectOption(key);
    await page.locator('#admin-view-'+key).waitFor();
    assert.equal(await page.locator('[role=tabpanel]:visible').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),key);
  }
  assert.equal(await page.locator('#admin-new-account input[name=name]').inputValue(),'Probno ime');
});

test('Super administrator manages seller access while both roles can open business records', async t => {
  const account = { email: 'browser-seller@example.test', password: randomBytes(24).toString('hex') };
  const admin = await signedInPage(t, 'en', 1280);
  await open(admin, 'crm/directory');
  await admin.getByText('Ogledna tvrtka', { exact: true }).waitFor();
  await open(admin, 'crm/admin');
  await admin.getByRole('heading',{name:'Seller accounts'}).waitFor();
  const team=admin.getByRole('tab',{name:'Team',exact:true});
  await team.press('ArrowRight');
  await admin.locator('#team-week').waitFor();
  await team.click();

  const add = admin.locator('#seller-accounts-panel [data-seller-account-form]');
  const fourth=admin.locator('[data-profile-toggle="4"][data-active="true"]');
  const toggle=admin.locator('[data-profile-toggle="4"]');
  await toggle.click();
  await fourth.waitFor({state:'detached'});
  await toggle.click();
  await fourth.waitFor();
  await admin.getByRole('button',{name:'Add seller',exact:true}).click();
  assert.equal(await add.locator('[name=salesProfileId]').inputValue(),'new');
  await add.getByLabel('Full name').fill('Browser Seller');
  await add.getByLabel('Email', { exact: true }).fill(account.email);
  await add.getByLabel('Initial password').fill(account.password);
  await add.getByRole('button', { name: 'Save account' }).click();
  const edit = admin.getByRole('button', { name: 'Edit account: Browser Seller' });
  await edit.waitFor();
  const fifth=admin.locator('[data-admin-seller-name="5"]');
  await fifth.waitFor({state:'attached'});
  assert.equal(await fifth.textContent(),'Browser Seller');

  const seller = await signedInPage(t, 'en', 1280, account);
  await open(seller, 'crm/settings');
  assert.equal(await seller.locator('[data-settings-tab]').count(),3);
  assert.equal(await seller.locator('[data-eracuni-panel],[data-crm-export-history]').count(),0);
  await seller.locator('[data-settings-tab=data]').click();
  await seller.locator('[data-crm-export=saved]').waitFor();
  await open(seller, 'crm/directory');
  await seller.getByText('Ogledna tvrtka', { exact: true }).waitFor();
  await open(seller, 'crm/admin');
  assert.equal(await seller.locator('#seller-accounts-panel, [data-account-activity]').count(), 0);

  const dialog = admin.getByRole('dialog', { name: 'Edit seller account' });
  const newPassword = randomBytes(24).toString('hex');
  await edit.click();
  await dialog.getByLabel('New password (optional)', { exact: true }).fill(newPassword);
  await dialog.getByRole('button', { name: 'Save account' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await seller.reload();
  assert.equal(new URL(seller.url()).pathname, '/login', 'The previous session must redirect to login');
  await seller.locator('#crm-login-form').waitFor();

  const newSession = await signedInPage(t, 'en', 1280, { ...account, password: newPassword });
  await edit.click();
  await dialog.getByRole('checkbox', { name: 'Active account' }).uncheck();
  await dialog.getByRole('button', { name: 'Save account' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await fifth.waitFor({state:'detached'});
  await newSession.reload();
  assert.equal(new URL(newSession.url()).pathname, '/login', 'The deactivated session must redirect to login');
  await newSession.locator('#crm-login-form').waitFor();
});

test('A saved quote prints the full offer and converts only accepted items after a retry', async t => {
  const page = await signedInPage(t, 'hr', 1280);
  const buyer = 'Ogledni kupac za ponudu';
  const delivery = { label: 'Skladište', address: 'Ogledna adresa 15, 10000 Zagreb' };
  const stateUrl = origin + '/api/crm/state';
  const products = [
    { code: 'TLAMGC11', quantity: '2', base: '10', discount: '20' },
    { code: 'TLA1105', quantity: '3', base: '10', discount: '0' },
  ];

  async function save(button, matchesDocument, status = 200) {
    const [response] = await Promise.all([
      page.waitForResponse(response => {
        const request = response.request();
        if (response.url() !== stateUrl || request.method() !== 'PUT') return false;
        const { state } = request.postDataJSON();
        const document = JSON.parse(state.tracto_sales_documents_v1 || '[]').find(document => document.id === id);
        return document && matchesDocument(document);
      }),
      button.click(),
    ]);
    assert.equal(response.status(), status);
  }

  async function savedDocument(id) {
    const response = await page.request.get(stateUrl);
    assert.equal(response.status(), 200);
    const { state } = await response.json();
    return JSON.parse(state.tracto_sales_documents_v1).find(document => document.id === id);
  }

  await open(page, 'crm/quotes');
  await page.locator('#crm-main [data-action=sales-new-quote]').click();
  const draft = page.locator('#sales-order-draft');
  const id = await draft.getAttribute('data-id');
  assert.equal(await draft.locator('#order-product-results button').count(),0);
  assert.ok(await draft.evaluate(form=>form.querySelector('#order-product-search').getBoundingClientRect().top <
    form.querySelector('#sales-delivery-fields').getBoundingClientRect().top));
  await draft.getByLabel('Naziv kupca').fill(buyer);
  await draft.getByLabel('Naziv lokacije').fill(delivery.label);
  await draft.getByLabel('Puna adresa dostave').fill(delivery.address);
  for (const product of products) {
    await draft.getByLabel('Pretraži artikle').fill(product.code);
    await draft.locator('#order-product-results').getByText(product.code, { exact: true }).click();
    const line = draft.locator('.sales-draft-line').filter({ hasText: product.code });
    await line.getByLabel('Količina').fill(product.quantity);
    await line.getByLabel('Jed. cijena bez PDV-a (€)').fill(product.base);
    await line.getByLabel('Rabat (%)').fill(product.discount);
  }
  await save(draft.getByRole('button', { name: 'Spremi nacrt ponude' }), document => document.quoteOnly);

  const preview = page.locator('#sales-document-preview');
  await save(preview.getByRole('button', { name: 'Označi kao poslanu' }), document => Boolean(document.quote.sentAt));
  const original = await savedDocument(id);
  assert.equal(original.quoteOnly, true);
  assert.ok(original.quote.sentAt);
  assert.deepEqual(original.items.map(item => [item.code, item.quantity, item.netPrice]), [
    ['TLAMGC11', 2, 8],
    ['TLA1105', 3, 10],
  ]);

  const [print] = await Promise.all([
    page.context().waitForEvent('page'),
    preview.getByRole('button', { name: 'Ispis / PDF' }).click(),
  ]);
  await print.getByRole('heading', { name: 'Informativna ponuda' }).waitFor();
  await print.waitForFunction(() => {
    const logo = document.querySelector('.quote-print-header img');
    return logo?.complete && logo.naturalWidth > 0 && !document.getElementById('quote-print-button').disabled;
  });
  assert.match(await print.locator('.quote-print-total').textContent(), /46,00/);
  await print.getByText(delivery.address, { exact: true }).waitFor();
  const pdf = await print.pdf({ format: 'A4' });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  await print.close();

  const items = preview.locator('[data-quote-item]');
  await items.nth(1).uncheck();
  await page.route(stateUrl, route => route.fulfill({ status: 503 }), { times: 1 });
  const converted = document => document.quoteOnly === false;
  await save(preview.getByRole('button', { name: 'Pretvori u narudžbu kupca' }), converted, 503);
  await preview.getByRole('alert').filter({ hasText: 'Pretvorba ponude nije potvrđena' }).waitFor();
  assert.equal(await items.nth(0).isChecked(), true);
  assert.equal(await items.nth(1).isChecked(), false);
  assert.equal((await savedDocument(id)).quoteOnly, true);

  await save(preview.getByRole('button', { name: 'Ponovi spremanje pretvorbe' }), converted);
  await preview.getByText(/Lokalni nacrt/).waitFor();
  const order = await savedDocument(id);
  assert.equal(order.quoteOnly, false);
  assert.deepEqual(order.items, [original.items[0]]);
  assert.deepEqual(order.deliverySnapshot, delivery);
  assert.deepEqual(order.quote.content.items, original.items);
});

test('Palette selection previews each palette and persists through sign-out and sign-in', async t => {
  const page = await signedInPage(t, 'en', 320);
  const primary = () => page.locator('html').evaluate(el => getComputedStyle(el).getPropertyValue('--crm-theme-primary').trim());
  assert.equal(await primary(), '#12664f');

  await open(page, 'crm/settings');
  const palettes = page.getByRole('group', { name: 'Color palette' });
  const selected = palettes.getByRole('radio', { name: 'Installation default' });
  const tracto = palettes.getByRole('radio', { name: 'TRACTO' });
  const indigo = palettes.getByRole('radio', { name: 'Indigo' });
  assert.equal(await selected.isChecked(), true);
  assert.equal(await palettes.locator('[data-palette-preview=indigo]').evaluate(el =>
    getComputedStyle(el).getPropertyValue('--crm-theme-primary').trim()), '#4847a3');

  await selected.press('ArrowRight');
  assert.equal(await tracto.isChecked(), true);
  assert.equal(await primary(), '');
  await indigo.check();
  assert.equal(await primary(), '#4847a3');

  await page.goto(origin + '/logout');
  await page.getByRole('button', { name: 'Confirm sign-out' }).click();
  await page.locator('#crm-login-form').waitFor();
  assert.equal(await primary(), '#4847a3');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(password);
  await page.locator('#crm-login-form').getByRole('button').click();
  await page.locator('.crm-refresh').waitFor();
  await open(page, 'crm/settings');
  assert.equal(await indigo.isChecked(), true);

  await selected.check();
  assert.equal(await primary(), '#12664f');
  await page.reload();
  await page.locator('.crm-refresh').waitFor();
  assert.equal(await selected.isChecked(), true);
});

test('Google account settings links an account that can sign in after logout', async t => {
  const page = await signedInPage(t, 'en', 390);
  await open(page, 'crm/settings');
  const panel = page.getByRole('region', { name: 'Google sign-in' });
  await panel.getByText('Your Google account is not linked.', { exact: true }).waitFor();
  await panel.getByRole('link', { name: 'Link Google account' }).click();
  const field = page.getByLabel('Current CRM password');
  const submit = page.getByRole('button', { name: 'Link Google account' });
  const settings = origin + '/auth/google/settings';

  await field.fill('incorrect synthetic password');
  const [incorrect] = await Promise.all([
    page.waitForResponse(response => response.url() === settings && response.request().method() === 'POST'),
    submit.click(),
  ]);
  assert.equal((await incorrect.request().allHeaders()).origin, origin);
  assert.equal(incorrect.status(), 401);
  await page.getByRole('alert').filter({ hasText: 'Incorrect CRM password.' }).waitFor();

  async function completeGoogleFlow(path, action) {
    let authorization;
    await page.route(path, async route => {
      // Capture the real response before Chromium can follow it to Google.
      const response = await route.fetch({ maxRedirects: 0 });
      assert.equal(response.status(), 303);
      authorization = new URL(response.headers().location);
      await route.fulfill({ response, status: 200, body: '' });
    }, { times: 1 });
    await action();
    assert.equal(authorization.origin, 'https://accounts.google.com');
    const code = Buffer.from(JSON.stringify({
      sub: 'synthetic-browser-user', email, email_verified: true, nonce: authorization.searchParams.get('nonce'),
    })).toString('base64url');
    const callback = new URL(authorization.searchParams.get('redirect_uri'));
    callback.search = new URLSearchParams({ code, state: authorization.searchParams.get('state') });
    await page.goto(callback.href);
  }

  await field.fill(password);
  await completeGoogleFlow(settings, () => submit.click());
  await page.getByText('Your Google account is linked.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Unlink Google account' }).isVisible(), false);
  await page.getByRole('link', { name: 'Back to settings' }).click();
  await panel.getByText('Your Google account is linked.', { exact: true }).waitFor();

  await page.goto(origin + '/logout');
  await page.getByRole('button', { name: 'Confirm sign-out' }).click();
  await page.locator('#crm-login-form').waitFor();
  await completeGoogleFlow(origin + '/auth/google/start', () =>
    page.getByRole('button', { name: 'Sign in with Google' }).click());
  await page.locator('.crm-refresh').waitFor();
  await open(page, 'crm/settings');
  await panel.getByRole('link', { name: 'Manage Google sign-in' }).waitFor();
});

test('e-računi partners are committed only after reviewing the import', async t => {
  const page = await signedInPage(t,'hr',1280);
  const endpoint = origin+'/api/admin/e-racuni/partners';
  assert.equal((await page.request.post(endpoint)).status(), 403);
  await open(page,'crm/import');
  const panel = page.locator('[data-flex-import]');
  const [response] = await Promise.all([
    page.waitForResponse(endpoint),
    panel.getByRole('button',{name:'Dohvati sve partnere iz e-računa'}).click(),
  ]);
  assert.equal(response.status(),200);
  const {partners} = await response.json();
  assert.equal(partners.length,101);
  assert.deepEqual(partners[0],{name:'Ogledni ERP partner',email:'erp-partner@example.test',eracuniPartnerId:'browser-partner'});
  await panel.getByText('Ogledni ERP partner',{exact:true}).waitFor();
  await panel.getByLabel('Redci pregleda').selectOption('1');
  await panel.getByText('Ogledni ERP partner 101',{exact:true}).waitFor();
  const savedPartner = async () => {
    const {state} = await (await page.request.get(origin+'/api/crm/state')).json();
    return JSON.parse(state.tracto_demo_leads || '[]').find(row=>row.eracuniPartnerId==='browser-partner');
  };
  assert.equal(await savedPartner(),undefined);
  await panel.getByRole('button',{name:'Potvrdi uvoz valjanih redaka'}).click();
  await panel.getByText('Spremljeno: 101 novih, 0 ažuriranih zapisa.',{exact:true}).waitFor();
  assert.equal((await savedPartner()).lifecycle,'contact');
  const history=await (await page.request.get(origin+'/api/admin/crm-imports')).json();
  assert.ok(history.imports.some(row=>row.kind==='partners'&&row.added===101&&row.updated===0));
});

test('server retrieves a missing photo while the CRM tab is closed, without importing PDFs',async t=>{
  const page=await signedInPage(t,'hr',1280);
  const api=page.context().request;
  const endpoint=origin+'/api/crm/catalog-images';
  assert.equal((await fetch(endpoint)).status,401);
  const stateUrl=origin+'/api/crm/state';
  const snapshot=await (await api.get(stateUrl)).json();
  const product={id:77004,sku:'000104',name:'Automatic picture',cat:'uncategorized',erp:[{name:'productCode',value:'000104'}]};
  const records=JSON.parse(snapshot.state.tracto_crm_products_v1||'[]');
  const response=await api.put(stateUrl,{headers:{Origin:origin},data:{
    revision:snapshot.revision,state:{...snapshot.state,tracto_crm_products_v1:JSON.stringify([...records,product])},
    imports:[{kind:'catalog',added:1,updated:0}]
  }});
  assert.equal(response.status(),200);
  await page.close();
  let photo;
  for(let n=0;n<30&&!photo;n++){
    await new Promise(resolve=>setTimeout(resolve,500));
    photo=(await (await api.get(endpoint)).json()).images.find(file=>file.sku===product.sku);
  }
  assert.equal(photo?.mimeType,'image/png');
  const file=await api.get(origin+'/api/crm/catalog-media/'+photo.id);
  assert.equal(file.status(),200);
  assert.equal(file.headers()['content-type'],'image/png');
  const after=await (await api.get(stateUrl)).json();
  assert.equal(after.revision,snapshot.revision+1);
  assert.equal(after.catalogMedia.filter(x=>x.sku===product.sku).length,1);
  const reopened=await signedInPage(t,'hr',1280);
  await open(reopened,'crm/products');
  await reopened.fill('#crm-catalog-query','000104');
  await reopened.locator('.product img[src="/api/crm/catalog-media/'+photo.id+'"]').waitFor();
  await reopened.getByText('Upravljanje katalogom',{exact:true}).click();
  await reopened.locator('[data-auto-images]').waitFor();
});

test('e-računi catalog is committed only after reviewing the import', async t => {
  const page = await signedInPage(t,'hr',1280);
  const fields = Object.entries({productCode:'000099',name:'Ogledni ERP artikl',status:'inactive',unit:'kom',currency:'EUR',grossPrice:'9.85123',barCode:'090909'})
    .map(([name,value])=>({name,value}));
  await page.route('**/api/admin/e-racuni/catalog', route =>
    route.fulfill({ json:{result:'ready',products:[fields]} }));
  await open(page,'crm/products');
  await page.getByText('Upravljanje katalogom',{exact:true}).click();
  const imports = page.getByRole('heading',{name:'Uvoz i nadopuna proizvoda'});
  await imports.waitFor();
  await page.getByRole('button',{name:'Dohvati iz e-računa'}).click();
  const row=page.getByRole('row').filter({hasText:'000099 · Ogledni ERP artikl'});
  await row.waitFor();
  const priceOption=page.getByRole('checkbox',{name:'Primijeni grossPrice na CRM cijenu bez PDV-a'});
  assert.equal(await priceOption.isChecked(),false);
  assert.doesNotMatch(await row.innerText(),/9,85123/);
  await priceOption.focus();
  await page.keyboard.press('Space');
  assert.equal(await priceOption.isChecked(),true);
  assert.equal(await priceOption.evaluate(input=>input===document.activeElement),true);
  assert.match(await row.innerText(),/9,85123/);
  const catalog = async () => {
    const {state} = await (await page.request.get(origin+'/api/crm/state')).json();
    return JSON.parse(state.tracto_crm_products_v1 || '[]');
  };
  assert.equal((await catalog()).some(product=>product.sku==='000099'),false);
  await page.getByRole('button',{name:'Potvrdi uvoz valjanih redaka'}).click();
  await page.getByText('Uvezeno: 1 novih, 0 ažuriranih artikala.',{exact:true}).waitFor();
  const imported = (await catalog()).find(product=>product.sku==='000099');
  assert.equal(imported.cat,'uncategorized');
  assert.equal(imported.price,9.85123);
  assert.deepEqual(imported.erp,fields);

  await page.reload();
  await page.getByRole('searchbox',{name:'Pretraži proizvode'}).fill('000099');
  const product=page.locator('.product').filter({hasText:'Ogledni ERP artikl'});
  await product.locator('.product-open').first().click();
  const dialog=page.getByRole('dialog',{name:'Detalji proizvoda'});
  const mediaButton=dialog.getByRole('button',{name:'Uvezi slike i privitke iz e-računa'});
  const result=page.waitForResponse(r=>r.url().endsWith('/api/admin/e-racuni/catalog-media')&&r.request().method()==='POST');
  await mediaButton.click();
  const response=await result;
  if(response.status()===429){
    assert.equal((await response.json()).result,'busy');
    await dialog.getByText('Dohvat je u tijeku. Pokušaj ponovno.').waitFor();
    await page.waitForTimeout(Number(response.headers()['retry-after'])*1000);
    await mediaButton.click();
  }
  // The background worker may already have saved the photo. Verify both files below.
  await dialog.getByText(/^Dodane datoteke \([12]\)\.$/).waitFor({timeout:15000});
  const filename=dialog.getByRole('link',{name:'manual.pdf'});
  const href=await filename.getAttribute('href');
  const pdf=await page.request.get(origin+href);
  assert.equal(pdf.status(),200);
  assert.match(pdf.headers()['content-disposition'],/^attachment;/);
  assert.equal((await fetch(origin+href)).status,401);
  await page.reload();
  await page.getByRole('searchbox',{name:'Pretraži proizvode'}).fill('000099');
  assert.match(await product.locator('img').getAttribute('src'),/^\/api\/crm\/catalog-media\//);

  await product.locator('.product-open').first().click();
  await dialog.getByText('Cjenik e-računa',{exact:true}).click();
  await dialog.getByText('Cjenik još nije spremljen.').waitFor();
  await dialog.getByLabel('Datum za dohvat cjenika').fill('2026-12-02');
  await dialog.getByRole('button',{name:'Uvezi cjenik u EUR'}).click();
  await dialog.getByText('Cjenik je spremljen.').waitFor();
  await dialog.getByRole('cell',{name:/16,01001/}).waitFor();
  const priceEndpoint = origin+'/api/crm/catalog-price-list';
  assert.equal((await fetch(priceEndpoint+'?id='+imported.id)).status,401);
  assert.equal((await catalog()).find(row=>row.sku==='000099').price,9.85123);
  await page.reload();
  await page.getByRole('searchbox',{name:'Pretraži proizvode'}).fill('000099');
  await product.locator('.product-open').first().click();
  await dialog.getByText('Cjenik e-računa',{exact:true}).click();
  await dialog.getByRole('cell',{name:/16,01001/}).waitFor();
  await dialog.getByLabel('Datum za dohvat cjenika').fill('2026-12-03');
  await page.waitForTimeout(1500);
  await dialog.getByRole('button',{name:'Uvezi cjenik u EUR'}).click();
  await dialog.getByText('e-računi nemaju cjenik za odabrani datum.').waitFor();
  await dialog.getByRole('cell',{name:/16,01001/}).waitFor();
});

test('bulk ERP media import resumes without repeating successful or empty articles', async t => {
  const page = await signedInPage(t,'hr',1280);
  const patches = ['000101','000102','000103'].map((sku,index)=>({
    id:73000+index, sku, name:'Ogledni skupni artikl '+sku, cat:'uncategorized',
    erp:[{name:'productCode',value:sku}],
  }));
  const snapshot = await (await page.request.get(origin+'/api/crm/state')).json();
  const response = await page.request.put(origin+'/api/crm/state',{
    headers:{Origin:origin},
    data:{revision:snapshot.revision,state:{...snapshot.state,tracto_crm_products_v1:JSON.stringify(patches)}},
  });
  assert.equal(response.status(),200);
  await open(page,'crm/products');
  await page.getByText('Upravljanje katalogom',{exact:true}).click();
  const endpoint = origin+'/api/admin/e-racuni/catalog-media';
  assert.equal((await fetch(endpoint)).status,401);
  const pending = async () => (await (await page.request.get(endpoint)).json()).products;
  assert.deepEqual(await pending(),patches.map(({id})=>id));
  const requests = [];
  page.on('response',res=>{
    const req=res.request();
    if(req.url()===endpoint && req.method()==='POST' && res.status()!==429)requests.push(req.postDataJSON().id);
  });
  const start = page.getByRole('button',{name:'Pokreni skupni uvoz'});
  const first = page.waitForResponse(res=>res.url()===endpoint && res.request().method()==='POST' && res.ok());
  await start.click();
  await first;
  await page.getByRole('button',{name:'Pauziraj uvoz'}).click();
  await page.getByText('Skupni uvoz je pauziran.').waitFor();
  assert.deepEqual(await pending(),[73001,73002]);
  assert.deepEqual(requests,[73000]);

  await start.click();
  await page.getByText('Skupni uvoz je prekinut. Pokušaj ponovno.').waitFor();
  assert.deepEqual(await pending(),[73002]);
  assert.deepEqual(requests,[73000,73001,73002]);

  await page.reload();
  await page.getByText('Upravljanje katalogom',{exact:true}).click();
  await start.click();
  await page.getByText('Skupni uvoz je završen.').waitFor();
  assert.deepEqual(await pending(),[]);
  assert.deepEqual(requests,[73000,73001,73002,73002]);
});

test('confirmed demo removal keeps accounts and does not seed demo again', async t => {
  const page = await signedInPage(t,'en',1280);
  const hideDemo = page.getByRole('button',{name:'Remove demo data'});
  await hideDemo.waitFor();
  await hideDemo.click();
  const dialog = page.getByRole('dialog',{name:'Remove demo data'});
  await dialog.getByRole('button',{name:'Confirm removal'}).click();
  await page.waitForFunction(() => window.crmDemo?.enabled === false && window.crmBooting === false);
  assert.equal(await hideDemo.count(),0);
  const saved = await (await page.request.get(origin+'/api/crm/state')).json();
  assert.equal(saved.account.role,'super_admin');
  assert.equal(JSON.parse(saved.state.tracto_demo_leads).some(record=>record.demoScenario),false);
  await page.reload();
  await page.waitForFunction(() => window.crmDemo?.enabled === false && window.crmBooting === false);
  assert.equal(await hideDemo.count(),0);
});

test('admin links an existing profile and retains team management on mobile',async t=>{
  const page=await signedInPage(t,'en',390);
  await open(page,'crm/admin');
  const profile=page.locator('[data-admin-profile] select');
  const submit=page.locator('[data-admin-profile] button');
  await profile.selectOption('1');
  await submit.click();
  const day=page.locator('#seller-accounts-panel a[href="#crm/sales/1"]');
  await day.waitFor();
  assert.equal(await page.locator('.sidebar a[href="#crm/sales/1"]').count(),1);
  await page.reload();
  await day.waitFor();
  assert.equal(await profile.inputValue(),'1');
  await page.locator('[data-seller-new]').waitFor();
  await profile.selectOption('');
  await submit.click();
  await day.waitFor({state:'detached'});
  await page.locator('[data-profile-toggle="1"]').waitFor();
});

test('Sidebar groups preserve routes, reveal the active page and keep one group open', async t=>{
  const page=await signedInPage(t,'en',1280);
  await open(page,'crm');
  const nav=page.locator('.sidebar nav');
  const targets=await nav.locator('a').evaluateAll(links=>links.map(a=>a.hash.slice(1)).sort());
  assert.deepEqual(targets,routes.filter(r=>!['crm/sales/4','crm/contacts'].includes(r)).sort());
  assert.equal(await nav.locator('details[open]').count(),0);
  await nav.locator('[data-nav-group="sales"] summary').press('Enter');
  await nav.locator('[data-nav-group="maps"] summary').press('Space');
  assert.equal(await nav.locator('details[open]').count(),1);
  await nav.locator('a[href="#crm/map"]').click();
  await nav.locator('[data-nav-group="maps"][open] a[aria-current="page"]').waitFor();
  await page.reload();
  await nav.locator('[data-nav-group="maps"][open] a[aria-current="page"]').waitFor();
  await page.setViewportSize({width:390,height:540});
  await page.locator('[data-crm-nav-open]').click();
  await nav.locator('[data-nav-group="directory"] summary').click();
  await page.waitForFunction(()=>{
    const group=document.querySelector('[data-nav-group="directory"][open]');
    return group && group.getBoundingClientRect().bottom<=innerHeight+1;
  });
});

test('Customer workspace keeps ownership, activities, costs and quality records across reloads',async t=>{
  const page=await signedInPage(t,'hr',1280);
  await page.evaluate(()=>window.crmStore.flush());
  const snapshot=await (await page.request.get(origin+'/api/crm/state')).json();
  const records=JSON.parse(snapshot.state.tracto_demo_leads||'[]');
  const products=JSON.parse(snapshot.state.tracto_crm_products_v1||'[]');
  products.push({id:9900102,name:'Test proizvod',sku:'CLEAN',img:'test-clean.svg',cat:'uncategorized'});
  await page.route(origin+'/assets/test-clean.svg',route=>route.fulfill({contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="15"/></svg>'}));
  const customer={id:9900101,name:'Test kupac',lifecycle:'customer',status:'Kupac',history:[],phone:'0123456',eracuniPartnerId:'fixture',sellerId:'1'};
  const saved=await page.request.put(origin+'/api/crm/state',{headers:{Origin:origin},
    data:{revision:snapshot.revision,state:{...snapshot.state,tracto_crm_products_v1:JSON.stringify(products),tracto_demo_leads:JSON.stringify([...records,customer])}}});
  assert.equal(saved.status(),200);
  const unknown=await page.request.post(origin+'/api/crm/customer-invoices',{
    headers:{Origin:origin},data:{id:'missing',buyerDocumentID:'fixture'}
  });
  assert.equal(unknown.status(),404);
  await page.reload();
  await page.goto(origin+'/crm.html#crm/partner/'+customer.id);
  const tab=key=>page.locator('[data-cx-tab="'+key+'"]').click();
  const save=async(kind,fields)=>{
    await page.locator('[data-cx-edit="'+kind+'"]:visible').first().click();
    const form=page.locator('[data-cx-form="'+kind+'"]');
    for (const [name,value] of Object.entries(fields)) await form.locator('[name="'+name+'"]').fill(value);
    await form.locator('[type=submit]').click();
    await form.waitFor({state:'detached'});
  };
  await save('profile',{person:'Test osoba',name:'Test izmjena'});
  await page.locator('#team-assign-record select').selectOption('2');
  await page.locator('#team-assign-record button').click();
  await page.locator('.cx-owner').filter({hasText:'2'}).waitFor();
  await save('task',{title:'Ponovno nazovi'});
  await save('meeting',{title:'Dogovor o cijenama'});
  await tab('quality');
  await save('test',{title:'Uzorak X',qty:'2',note:'Rezultat uzorka'});
  await save('complaint',{title:'Oštećenje'});
  await tab('strategy');
  await save('competitor',{title:'Konkurent A',category:'Program',replacement:'Proizvod Y'});
  await save('plan',{title:'Plan A',category:'Program',target:'500'});
  await tab('documents');
  await save('contract',{title:'Ugovor A'});
  await tab('finance');
  await save('invoice',{cost:'65',expense:'15'});
  await page.reload();
  await page.locator('#cx-summary').getByText('35%',{exact:true}).waitFor();
  assert.equal(await page.locator('h1').first().textContent(),'Test izmjena');
  await page.setViewportSize({width:320,height:844});
  for (const [key,label] of Object.entries({summary:'35%',profile:'Test osoba',purchases:'Test proizvod',activity:'Ponovno nazovi',documents:'Ugovor A',finance:'INV-TEST',quality:'Rezultat uzorka',strategy:'Proizvod Y'})) {
    await page.locator('[data-cx-select]').selectOption(key);
    await page.locator('#cx-'+key).getByText(label).first().waitFor();
    if (key==='purchases') {
      const row=page.locator('.cx-item summary').first();
      const signal=row.locator('.cx-cycle [data-reorder=unknown]');
      await signal.waitFor();
      assert.equal(await signal.getAttribute('aria-label'),'Bez procjene');
      assert.equal(await signal.textContent(),'');
      assert.equal(await row.locator(':scope > span').count(),3);
      const photo=page.locator('.cx-thumb img').first();
      await photo.scrollIntoViewIfNeeded();
      await photo.evaluate(img=>img.decode());
      assert.equal(await photo.getAttribute('src'),'assets/test-clean.svg');
      await photo.click();
      await page.locator('.cx-item[open] table').first().waitFor();
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),key);
  }
  await open(page,'crm/calendar');
  await page.getByText('Dogovor o cijenama').first().waitFor();
  await open(page,'crm/calls');
  await page.getByText('Ponovno nazovi').first().waitFor();
});

test('manual ERP link retains product content and identity through reload', async t=>{
  const page=await signedInPage(t,'hr',1280);
  const fields=Object.entries({documentID:'123456789',productCode:'ERP-TRY',name:'Test ERP',currency:'EUR',purchasePrice:'2'})
    .map(([name,value])=>({name,value}));
  await page.route('**/api/admin/e-racuni/catalog',route=>route.fulfill({json:{
    result:'ready',products:[fields],stock:{at:'2026-12-13T00:00:00Z',quantities:[['ERP-TRY',5]]}
  }}));
  await open(page,'crm/products');
  const content=()=>page.evaluate(()=>{
    const {id,img,cat,description}=findProduct(38902);
    return {id,img,cat,description};
  });
  const before=await content();
  await page.getByText('Upravljanje katalogom',{exact:true}).click();
  await page.locator('[data-product-import-eracuni]').click();
  await page.locator('[data-sync-edit="0"]').click();
  await page.locator('[data-sync-search]').fill('TLAMGC11');
  await page.locator('[data-link="38902"]').click();
  await page.locator('[data-product-import-commit]').click();
  await page.getByText('Uvezeno: 0 novih, 1 ažuriranih artikala.',{exact:true}).waitFor();
  await page.reload();
  await page.waitForFunction(()=>typeof findProduct==='function'&&findProduct(38902)?.sku==='ERP-TRY');
  assert.deepEqual(await content(),before);
  assert.equal(await page.evaluate(()=>findProduct(38902).erpStock),5);
  assert.deepEqual(await page.evaluate(()=>findProduct(38902).previousSkus),['TLAMGC11']);
  await page.selectOption('#crm-catalog-source','erp');
  await page.fill('#crm-catalog-query','TLAMGC11');
  const product=page.locator('.product').filter({hasText:'Test ERP'});
  await product.locator('.product-open').first().click();
  const dialog=page.getByRole('dialog',{name:'Detalji proizvoda'});
  assert.match(await dialog.innerText(),/Zaliha 5/);
  assert.doesNotMatch(await dialog.innerText(),/Javna snimka/);
  await page.keyboard.press('Escape');
  await page.selectOption('#crm-catalog-source','local');
  assert.equal(await product.count(),0);
});

test('activity bell clears on open, survives reload and shows only subsequent activities',async t=>{
  const page=await signedInPage(t,'hr',1280);
  const stateUrl=origin+'/api/crm/state';
  const save=async rows=>{
    const {revision,state}=await (await page.request.get(stateUrl)).json();
    const response=await page.request.put(stateUrl,{headers:{Origin:origin},
      data:{revision,state:{...state,tracto_demo_activities:JSON.stringify(rows)}}});
    assert.equal(response.status(),200);
    await page.reload();
    await page.locator('.crm-notifications').waitFor();
  };
  const rows=Array.from({length:31},(_,i)=>({text:'Activity '+i,date:'2026-12-14'}));
  await save(rows);
  const badge=page.locator('.crm-notifications b');
  assert.equal(await badge.innerText(),'31');
  const read=()=>page.waitForResponse(r=>r.url().endsWith('/api/crm/activities/read'));
  const ack=read();
  await page.locator('.crm-notifications').click();
  assert.equal((await ack).status(),200);
  assert.equal(await badge.count(),0);
  await page.locator('[data-older-activities]').click();
  assert.equal(await page.locator('.timeline-item').filter({hasText:'Activity 30'}).count(),1);
  await page.reload();
  await page.locator('.crm-notifications').waitFor();
  assert.equal(await badge.count(),0);
  await save([rows[0],...rows]);
  assert.equal(await badge.innerText(),'1');
  await open(page,'crm/sales');
  await page.route('**/api/crm/activities/read',route=>route.fulfill({status:503,json:{}}),{times:1});
  await page.locator('.crm-notifications').click();
  await page.getByText('Status čitanja nije spremljen. Osvježi stranicu i pokušaj ponovno.',{exact:true}).waitFor();
  assert.equal(await badge.innerText(),'1');
  await page.keyboard.press('Escape');
  const second=read();
  await page.locator('[data-crm-ui="notifications"]:not(.crm-notifications)').first().click();
  assert.equal((await second).status(),200);
  assert.equal(await badge.count(),0);
});

test('settings sections keep edits, switch language and open ERP tools on narrow screens',async t=>{
  const page=await signedInPage(t,'hr',320);
  await open(page,'crm/settings');
  const tab=key=>page.locator('[data-settings-tab="'+key+'"]');
  assert.equal(await page.locator('[data-settings-tab]').count(),4);
  for(const width of [280,320,360,375,390,430]){
    await page.setViewportSize({width,height:720});
    const layout=await page.locator('[data-settings-tab]').evaluateAll(tabs=>tabs.map(tab=>{
      const {left,right}=tab.getBoundingClientRect();
      return {left,right:window.visualViewport.width-right,overflow:tab.scrollWidth-tab.clientWidth};
    }));
    assert.ok(layout.every(x=>x.left>=16&&x.right>=16&&x.overflow<=1),JSON.stringify({width,layout}));
  }
  await page.setViewportSize({width:320,height:844});
  await tab('account').press('ArrowDown');
  assert.equal(await tab('erp').getAttribute('aria-selected'),'true');
  await tab('erp').press('ArrowLeft');
  const interval=page.locator('#rules [name=callDays]');
  await interval.fill('52');
  await tab('erp').click();
  await page.locator('[data-eracuni-check]').waitFor();
  await page.locator('.settings-setup summary').filter({hasText:'Postavljanje na serveru'}).click();
  await page.getByText('ERACUNI_API_TOKEN',{exact:true}).waitFor();
  for(const key of ['erp','rules','data','account']){
    await tab(key).click();
    assert.equal(await page.getByRole('tabpanel').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),key);
  }
  await page.selectOption('#crm-language','en');
  await page.getByRole('tab',{name:/Follow-up rules/}).click();
  assert.equal(await interval.inputValue(),'52');
  await tab('rules').press('End');
  await page.locator('[data-crm-export-history-load]').click();
  await page.locator('[data-crm-export-history-load]:enabled').waitFor();
  await tab('erp').click();
  await page.locator('[data-settings-catalog]').click();
  await page.locator('.crm-catalog-management[open] [data-product-import-eracuni]').waitFor();
  await open(page,'crm/settings');
  await tab('erp').click();
  await page.locator('#settings-view-erp a[href="#crm/import"]').click();
  await page.locator('[data-flex-eracuni]').waitFor();
});

test('product table filters before paging, reorders and saves layout independently of search',async t=>{
  const page=await signedInPage(t,'hr',1360);
  await open(page,'crm/products');
  const view=mode=>page.locator('[data-ct-view="'+mode+'"]');
  const header=id=>page.locator('[data-ct-head="'+id+'"]');
  const rows=page.locator('.ct-grid tbody tr');
  const menu=page.locator('dialog.ct-menu[open]');
  const names=()=>page.locator('[data-ct-head]').evaluateAll(nodes=>nodes.map(el=>el.dataset.ctHead));
  assert.equal(await view('cards').getAttribute('aria-pressed'),'true');
  await view('table').click();
  assert.equal(await rows.count(),20);
  await page.selectOption('[data-ct-size]','10');
  assert.equal(await rows.count(),10);
  await header('price').click();
  await menu.locator('[data-ct-sort="-1"]').click();
  const prices=()=>page.locator('.ct-price').evaluateAll(nodes=>nodes.map(el=>Number(el.textContent.replace(/[^\d,]/g,'').replace(',','.'))));
  const first=await prices();
  assert.deepEqual(first,[...first].sort((a,b)=>b-a));
  await page.locator('[data-crm-catalog-step="1"]').click();
  assert.ok((await prices())[0]<=first.at(-1));
  await header('price').click();
  await menu.locator('input[name=a]').fill('60');
  await menu.locator('input[name=b]').fill('40');
  await menu.locator('.ct-primary').click();
  assert.equal(await menu.count(),1);
  await menu.locator('input[name=a]').fill('40,01');
  await menu.locator('input[name=b]').fill('50');
  await menu.locator('.ct-primary').click();
  const filtered=await prices();
  assert.ok(filtered.length>0&&filtered.every(price=>price>=40.01&&price<=50));
  await header('sku').click();
  await menu.locator('select').selectOption('equals');
  await menu.locator('[name=a]').fill('TLA1105');
  await menu.locator('.ct-primary').click();
  assert.equal(await rows.count(),1);
  await view('cards').click();
  assert.equal(await page.locator('.product').count(),1);
  await view('table').click();
  await page.locator('[data-crm-catalog-reset]').click();
  assert.equal(await rows.count(),10);
  await page.click('[data-ct-clear=sort]');
  await header('sku').dragTo(header('brand'));
  assert.deepEqual((await names()).slice(0,3),['name','brand','sku']);
  await header('stock').click();
  await menu.locator('[data-ct-hide]').click();
  assert.ok(!(await names()).includes('stock'));
  await page.click('.ct-toolbar [data-ct-columns]');
  await menu.locator('[value=ean]').check();
  await menu.locator('.ct-primary').click();
  const layout=await names();
  assert.ok(layout.includes('ean'));
  await page.reload();
  await header('name').waitFor();
  assert.deepEqual(await names(),layout);
  assert.equal(await rows.count(),10);
  await page.setViewportSize({width:320,height:780});
  await header('name').press('Enter');
  await menu.locator('[data-ct-move="1"]').click();
  assert.deepEqual((await names()).slice(0,2),['brand','name']);
  await header('name').click();
  const rect=await menu.boundingBox();
  assert.ok(rect.x>=0&&rect.x+rect.width<=320);
  await page.keyboard.press('Escape');
  await rows.first().locator('.ct-open').click();
  await page.getByRole('dialog',{name:'Detalji proizvoda'}).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
});

test('catalog cart preserves quantities until a quote draft is saved',async t=>{
  const page=await signedInPage(t,'hr',1280);
  await open(page,'crm/products');
  const card=page.locator('[data-basket-card]').first();
  const id=await card.getAttribute('data-basket-card');
  const badge=page.locator('.crm-cart-trigger b');
  await card.locator('[data-basket=add]').click();
  assert.equal(await badge.textContent(),'1');
  await card.locator('[data-basket=more]').click();
  assert.equal(await card.locator('input').inputValue(),'2');
  await page.reload();
  await page.locator('.crm-cart-trigger').click();
  const line=page.locator('[data-basket-line="'+id+'"] input');
  const largerText=await page.addStyleTag({content:'html {font-size:125%}'});
  assert.equal(await line.evaluate(el=>getComputedStyle(el).fontSize),'20px');
  assert.ok(await page.locator('#crm-overlay-dialog .drawer').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  await largerText.evaluate(el=>el.remove());
  await line.fill('3.5');
  await line.press('Tab');
  await page.locator('[data-basket=quote]').click();
  const form=page.locator('#sales-order-draft');
  assert.equal(await form.getAttribute('data-mode'),'quote');
  assert.equal(await form.locator('[data-sales-qty]').inputValue(),'3.5');
  await page.locator('#crm-overlay-dialog .close').click();
  await page.setViewportSize({width:320,height:844});
  assert.equal(await badge.textContent(),'1');
  await page.locator('.crm-cart-trigger').click();
  assert.ok(await page.locator('#crm-overlay-dialog .drawer').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  await page.locator('[data-basket=quote]').click();
  await form.locator('input[name=name]').fill('Cart test');
  await form.locator('[data-crm-base]').fill('10');
  await form.locator('[type=submit]').click();
  await page.locator('#sales-document-preview').waitFor();
  assert.equal(await badge.textContent(),'0');
});

test('Customer workspace distinguishes pending invoices, failure and confirmed empty results',async t=>{
  const page=await signedInPage(t,'hr',1280);
  await page.evaluate(()=>window.crmStore.flush());
  const snapshot=await (await page.request.get(origin+'/api/crm/state')).json();
  const records=JSON.parse(snapshot.state.tracto_demo_leads||'[]');
  const customer={id:9900115,name:'Spori dohvat',lifecycle:'customer',status:'Kupac',history:[],eracuniPartnerId:'fixture'};
  const saved=await page.request.put(origin+'/api/crm/state',{headers:{Origin:origin},
    data:{revision:snapshot.revision,state:{...snapshot.state,tracto_demo_leads:JSON.stringify([...records,customer])}}});
  assert.equal(saved.status(),200);
  let requests=0;
  const first=Promise.withResolvers(),second=Promise.withResolvers();
  await page.route(origin+'/api/crm/customer-invoices',route=>{
    requests++;
    (requests===1?first:second).resolve(route);
  });
  await page.reload();
  await open(page,'crm/partner/'+customer.id);
  for(const [tab,section] of [['summary','summary'],['purchases','buy'],['documents','invoices'],['finance','finance']]){
    await page.locator('[data-cx-tab="'+tab+'"]').click();
    const panel=page.locator('[data-cx-'+section+'][aria-busy=true]');
    await panel.locator('.cx-loading').first().waitFor();
    assert.doesNotMatch(await panel.innerText(),/€|Nema zapisa|Nema izdanih/);
  }
  assert.equal(requests,1);
  await page.setViewportSize({width:320,height:780});
  await page.emulateMedia({reducedMotion:'reduce'});
  const shape=page.locator('[data-cx-finance] .cx-loading').first();
  assert.equal(await shape.evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await (await first.promise).fulfill({status:503,json:{result:'unavailable'}});
  await page.locator('[data-cx-finance][aria-busy=false]').waitFor();
  assert.equal(await page.locator('.cx-loading,.cx-chart').count(),0);
  assert.match(await page.locator('[data-cx-buy]').textContent(),/Dohvat računa nije uspio/);
  const retry=page.waitForRequest(origin+'/api/crm/customer-invoices');
  await page.locator('[data-cx-refresh]').click();
  await retry;
  await shape.waitFor();
  assert.equal(requests,2);
  await (await second.promise).fulfill({json:{invoices:[]}});
  await page.locator('[data-cx-finance][aria-busy=false]').waitFor();
  assert.match(await page.locator('[data-cx-finance]').innerText(),/Nema izdanih računa/);
  assert.equal(await page.locator('.cx-loading').count(),0);
});

test('Lead workspace logs activity under the signed-in seller and retains lead status',async t=>{
  const page=await signedInPage(t,'hr',1280);
  await page.evaluate(()=>window.crmStore.flush());
  const headers={Origin:origin};
  const link=await page.request.patch(origin+'/api/admin/my-sales-profile',{headers,data:{salesProfileId:'new'}});
  assert.equal(link.status(),200);
  const {salesProfileId}=await link.json();
  const snapshot=await (await page.request.get(origin+'/api/crm/state')).json();
  const records=JSON.parse(snapshot.state.tracto_demo_leads||'[]');
  const lead={id:9900118,name:'Test potencijalni',lifecycle:'lead',status:'Novi',history:[],sellerId:'1',eracuniPartnerId:'fixture'};
  const saved=await page.request.put(origin+'/api/crm/state',{headers,
    data:{revision:snapshot.revision,state:{...snapshot.state,tracto_demo_leads:JSON.stringify([...records,lead])}}});
  assert.equal(saved.status(),200);
  let invoiceCalls=0;
  await page.route('**/api/crm/customer-invoices',route=>{invoiceCalls++;return route.fulfill({json:{invoices:[]}})});
  await page.reload();
  await open(page,'crm/partner/'+lead.id);
  const tab=key=>page.locator('[data-cx-tab="'+key+'"]').click();
  assert.equal(await page.locator('[data-cx-tab]').count(),8);
  await page.locator('#partner-process-title').waitFor();
  await page.locator('[data-review-lead]').waitFor();
  await page.locator('.partner-card-actions [data-action=call]').click();
  await page.locator('#callform [name=note]').fill('Provjera');
  await page.locator('#callform [name=outcome]').selectOption('Treba ponudu');
  await page.locator('#callform [type=submit]').click();
  await page.locator('#callform').waitFor({state:'detached'});
  await page.locator('.partner-card-actions [data-cx-edit=task]').click();
  const task=page.locator('[data-cx-form=task]');
  await task.locator('[name=title]').fill('Poslati specifikaciju');
  await task.locator('[name=status]').selectOption('done');
  await task.locator('[type=submit]').click();
  await task.waitFor({state:'detached'});
  await tab('activity');
  await page.locator('#cx-activity').getByText('Poslati specifikaciju').first().waitFor();
  assert.equal(invoiceCalls,0);
  await open(page,'crm/sales');
  const stats=page.locator('[data-seller-today="'+salesProfileId+'"]');
  await stats.locator('[data-count=calls]').waitFor();
  assert.equal(await stats.locator('[data-count=calls]').textContent(),'1');
  assert.equal(await stats.locator('[data-count=tasks]').textContent(),'1');
  await stats.click();
  await page.locator('.team-seller-focus [data-count=calls]').waitFor();
  await page.setViewportSize({width:360,height:800});
  await open(page,'crm/partner/'+lead.id);
  await page.locator('[data-cx-select]').selectOption('activity');
  await page.locator('#cx-activity').getByText('Poslati specifikaciju').first().waitFor();
  assert.equal(await page.locator('[data-lifecycle=make-customer]').count(),1);
  assert.equal(invoiceCalls,0);
});

test('staging notice is visible only in the test environment on mobile',async t=>{
  const page=await signedInPage(t,'hr',360);
  const label=page.getByText('STAGING',{exact:true});
  assert.equal(await label.count(),0);
  await page.route('**/api/crm/state',async route=>{
    if(route.request().method()!=='GET')return route.continue();
    const response=await route.fetch();
    await route.fulfill({response,json:{...await response.json(),staging:true}});
  });
  await page.reload();
  await label.waitFor();
  await open(page,'crm/sales');
  await label.waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
});
