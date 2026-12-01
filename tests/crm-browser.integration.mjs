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
  'crm', 'crm/sales', 'crm/sales/4', 'crm/leads', 'crm/general-base', 'crm/general-base/distributors', 'crm/clients',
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
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: { DB_BACKEND: 'sqlite', DATA_DIR: directory, PORT: String(port), APP_URL: origin, ADMIN_EMAIL: email, ADMIN_PASSWORD: password },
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

async function signedInPage(t, language, width, account = { email, password }) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/tabidoo-data.js') {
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
  test('24 CRM routes fit narrow viewports (' + language + ')', { timeout: 60_000 }, async t => {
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

test('Super administrator manages seller access while both roles can open business records', async t => {
  const account = { email: 'browser-seller@example.test', password: randomBytes(24).toString('hex') };
  const admin = await signedInPage(t, 'en', 1280);
  await open(admin, 'crm/directory');
  await admin.getByText('Ogledna tvrtka', { exact: true }).waitFor();
  await open(admin, 'crm/admin');
  await admin.getByText('Seller accounts', { exact: true }).click();

  const add = admin.locator('#seller-accounts-panel form');
  await add.getByLabel('Full name').fill('Browser Seller');
  await add.getByLabel('Email', { exact: true }).fill(account.email);
  await add.getByLabel('Initial password').fill(account.password);
  await add.getByRole('button', { name: 'Add seller' }).click();
  const edit = admin.getByRole('button', { name: 'Edit account: Browser Seller' });
  await edit.waitFor();

  const seller = await signedInPage(t, 'en', 1280, account);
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
  await newSession.reload();
  assert.equal(new URL(newSession.url()).pathname, '/login', 'The deactivated session must redirect to login');
  await newSession.locator('#crm-login-form').waitFor();
});
