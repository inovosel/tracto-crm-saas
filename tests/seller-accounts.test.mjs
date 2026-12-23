import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const adminEmail = 'legacy-admin@example.test';
const adminPassword = 'legacy admin test password';
const sellerPassword = 'seller test password';
const resetPassword = 'reset seller test password';
const state = { tracto_demo_leads: '[{"id":901,"name":"Synthetic customer","sellerId":"2","brandOwners":{"traclab":"2"}}]' };

async function availablePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

function seedLegacyDatabase(path) {
  const db = new DatabaseSync(path);
  const token = randomBytes(32).toString('hex');
  const orphan = randomBytes(32).toString('hex');
  const salt = randomBytes(16).toString('hex');
  try {
    db.exec(`
      CREATE TABLE users(email TEXT PRIMARY KEY,salt TEXT NOT NULL,hash TEXT NOT NULL);
      CREATE TABLE sessions(token TEXT PRIMARY KEY,email TEXT NOT NULL,expires INTEGER NOT NULL);
      CREATE TABLE snapshot(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,state TEXT NOT NULL);
    `);
    db.prepare('INSERT INTO users VALUES(?,?,?)').run(adminEmail, salt, scryptSync(adminPassword, salt, 64).toString('hex'));
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'), adminEmail, Date.now() + 60_000);
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(orphan).digest('hex'), 'seller@example.test', Date.now() + 60_000);
    db.prepare('INSERT INTO snapshot VALUES(1,7,?)').run(JSON.stringify(state));
    return { legacySession: 'tracto_session=' + token, orphanSession: 'tracto_session=' + orphan };
  } finally {
    db.close();
  }
}

async function isolatedCrm(t, seed = seedLegacyDatabase, env = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'tracto-account-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const databasePath = join(directory, 'crm.sqlite');
  const { legacySession, orphanSession } = seed(databasePath);
  const port = await availablePort();
  const origin = 'http://127.0.0.1:' + port;

  async function start() {
    const child = spawn(process.execPath, ['server.mjs'], {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, DB_BACKEND: 'sqlite', DATA_DIR: directory, PORT: String(port), APP_URL: origin, ADMIN_EMAIL: '', ADMIN_PASSWORD: '', ERACUNI_API_TOKEN: '', GOOGLE_OAUTH_CLIENT_ID: '', GOOGLE_OAUTH_CLIENT_SECRET: '', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let errorOutput = '';
    child.stderr.on('data', chunk => { errorOutput += chunk; });
    const exited = once(child, 'exit');
    const stop = async () => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill();
        await exited;
      }
    };
    let timer;
    try {
      await Promise.race([
        new Promise(resolve => {
          child.stdout.on('data', chunk => { if (chunk.toString().includes('TRACTO CRM:')) resolve(); });
        }),
        exited.then(() => { throw new Error(errorOutput || 'CRM stopped before startup'); }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('CRM startup timeout')), 5000); }),
      ]);
    } catch (error) {
      await stop();
      throw error;
    } finally {
      clearTimeout(timer);
    }
    return stop;
  }

  let stop = await start();
  t.after(stop);
  function request(path, { method = 'GET', cookie, payload, form, requestOrigin = origin } = {}) {
    const content = form ? new URLSearchParams(form) : payload === undefined ? undefined : JSON.stringify(payload);
    return fetch(origin + path, {
      method,
      redirect: 'manual',
      headers: { Origin: requestOrigin, ...(cookie ? { Cookie: cookie } : {}), ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: content,
    });
  }
  async function login(email, password, expected = 303) {
    const result = await fetch(origin + '/login', {
      method: 'POST',
      redirect: 'manual',
      headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email, password }),
    });
    assert.equal(result.status, expected);
    return result.headers.get('set-cookie')?.split(';')[0];
  }
  return {
    databasePath, legacySession, orphanSession, request, login,
    async restart() {
      await stop();
      stop = await start();
      t.after(stop);
    },
  };
}

test('a legacy administrator survives repeated migration with its session and business data intact', async t => {
  const crm = await isolatedCrm(t);
  for (let run = 0; run < 2; run++) {
    const response = await crm.request('/api/crm/state', { cookie: crm.legacySession });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.canManageAccounts, true);
    assert.deepEqual(result.account, { name: 'Administrator', role: 'super_admin', salesProfileId: null });
    assert.equal(result.revision, 7);
    assert.deepEqual(result.state, state);
    const signedIn = await crm.login(adminEmail, adminPassword);
    assert.ok(signedIn);
    if (run === 0) await crm.restart();
  }
});

test('only a super admin manages sellers and app data remains shared', async t => {
  const crm = await isolatedCrm(t);
  const endpoint = '/api/admin/sellers';
  const admin = await crm.login(adminEmail, adminPassword);
  const payload = { name: 'Synthetic seller', email: ' SELLER@Example.TEST ', password: sellerPassword };
  assert.equal((await crm.request(endpoint)).status, 401);
  let response = await crm.request(endpoint, { cookie: admin });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sellers: [] });
  assert.equal((await crm.request(endpoint, { method: 'POST', cookie: admin, payload, requestOrigin: 'https://example.test' })).status, 403);
  assert.equal((await crm.request(endpoint, { method: 'POST', cookie: admin, payload: { ...payload, role: 'super_admin' } })).status, 400);
  response = await crm.request(endpoint, { method: 'POST', cookie: admin, payload });
  assert.equal(response.status, 201);
  const { seller } = await response.json();
  assert.deepEqual(seller, { id: seller.id, role: 'seller', name: 'Synthetic seller', email: 'seller@example.test', active: true, salesProfileId: null });
  assert.ok(seller.id);
  assert.equal((await crm.request('/api/crm/state', { cookie: crm.orphanSession })).status, 401);
  assert.equal((await crm.request(endpoint, { method: 'POST', cookie: admin, payload })).status, 409);

  const sellerRoute = endpoint + '/' + seller.id;
  const session = await crm.login(seller.email, sellerPassword);
  for (const [method, route] of [['GET', endpoint], ['POST', endpoint], ['PATCH', sellerRoute], ['DELETE', sellerRoute]]) {
    assert.equal((await crm.request(route, { method, cookie: session })).status, 403);
  }
  const checkRoute = '/api/admin/e-racuni/check';
  assert.equal((await crm.request(checkRoute, { method: 'POST' })).status, 401);
  assert.equal((await crm.request(checkRoute, { method: 'POST', cookie: session })).status, 403);
  assert.equal((await crm.request(checkRoute, { method: 'GET', cookie: admin })).status, 405);
  assert.equal((await crm.request(checkRoute, { method: 'POST', cookie: admin, requestOrigin: 'https://example.test' })).status, 403);
  const disabledProbe = await crm.request(checkRoute, { method: 'POST', cookie: admin });
  assert.equal(disabledProbe.status, 503);
  assert.deepEqual(await disabledProbe.json(), { result: 'not_configured' });
  const usage='/api/admin/e-racuni/usage';
  assert.equal((await crm.request(usage,{cookie:session})).status,403);
  const pause={method:'POST',payload:{action:'pause'}};
  assert.equal((await crm.request(usage,{...pause,cookie:session})).status,403);
  assert.equal((await crm.request(usage,{...pause,cookie:admin,requestOrigin:'https://example.test'})).status,403);
  assert.equal((await crm.request(usage,{...pause,cookie:admin})).status,200);
  assert.equal((await crm.request(usage,{method:'POST',cookie:admin,payload:{action:'resume'}})).status,503);
  const usageData=await (await crm.request(usage,{cookie:admin})).json();
  assert.equal(usageData.reason,'manual');
  assert.equal(usageData.calls,0);
  response = await crm.request('/api/crm/state', { cookie: session });
  const sellerState = await response.json();
  assert.deepEqual(sellerState.state, state);
  assert.deepEqual(sellerState.account, { name: 'Synthetic seller', role: 'seller', salesProfileId: null });
  assert.equal(sellerState.canManageAccounts, false);
  assert.equal(Object.hasOwn(sellerState, 'eracuniCheckConfigured'), false);
  const adminState = await (await crm.request('/api/crm/state', { cookie: admin })).json();
  assert.equal(adminState.eracuniCheckConfigured, false);
  assert.equal(sellerState.isAdmin, true);
  assert.equal((await crm.request('/api/crm/state', { method: 'PUT', cookie: session, payload: { revision: 7, state } })).status, 200);

  assert.equal((await crm.request(sellerRoute, { method: 'PATCH', cookie: admin, payload: { active: false }, requestOrigin: 'https://example.test' })).status, 403);
  response = await crm.request(sellerRoute, { method: 'PATCH', cookie: admin, payload: { active: false } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).seller.active, false);
  assert.equal((await crm.request('/api/crm/state', { cookie: session })).status, 401);
  await crm.login(seller.email, sellerPassword, 401);

  assert.equal((await crm.request(sellerRoute, { method: 'PATCH', cookie: admin, payload: { active: true } })).status, 200);
  const secondSession = await crm.login(seller.email, sellerPassword);
  const newEmail = 'renamed@example.test';
  response = await crm.request(sellerRoute, { method: 'PATCH', cookie: admin, payload: { name: 'Renamed seller', email: newEmail, password: resetPassword } });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).seller, { ...seller, name: 'Renamed seller', email: newEmail });
  assert.equal((await crm.request('/api/crm/state', { cookie: secondSession })).status, 401);
  await crm.login(seller.email, sellerPassword, 401);
  await crm.login(newEmail, sellerPassword, 401);
  assert.ok(await crm.login(newEmail, resetPassword));
  assert.equal((await crm.request('/api/crm/state', { cookie: admin })).status, 200);

  const db = new DatabaseSync(crm.databasePath, { readOnly: true });
  try {
    const entries = db.prepare('SELECT actor_id, seller_id, action FROM seller_account_audit ORDER BY id').all();
    assert.deepEqual(entries.map(item => item.action), ['created', 'deactivated', 'reactivated', 'updated']);
    assert.ok(entries.every(item => item.actor_id && item.actor_id !== seller.id && item.seller_id === seller.id));
  } finally {
    db.close();
  }
});

test('order readiness checks the shared saved draft without changing it or sending it', async t => {
  const crm = await isolatedCrm(t);
  const admin = await crm.login(adminEmail, adminPassword);
  const email = 'readiness-seller@example.test';
  const created = await crm.request('/api/admin/sellers', {
    method: 'POST', cookie: admin, payload: { name: 'Readiness seller', email, password: sellerPassword },
  });
  assert.equal(created.status, 201);
  const seller = await crm.login(email, sellerPassword);
  const complete = {
    id: 'order-valid', buyer: { name: 'Synthetic buyer', taxNumber: '00000000000', street: 'Test 1',
      postalCode: '10000', city: 'Zagreb', country: 'HR' },
    items: [{ code: '00042', quantity: 2, netPrice: 8.75 }],
  };
  const incomplete = { id: 'order-invalid', buyer: { name: 'Synthetic buyer', country: 'SI' },
    items: [{ code: '', quantity: 0, netPrice: -1 }] };
  const stored = { ...state, tracto_sales_documents_v1: JSON.stringify([
    complete, incomplete, { ...complete, id: 'quote', quoteOnly: true },
    { ...complete, id: 'demo', demoScenario: true }, { ...complete, id: 'remote', remote: { id: 'sent' } },
  ]) };
  assert.equal((await crm.request('/api/crm/state', { method: 'PUT', cookie: seller, payload: { revision: 7, state: stored } })).status, 200);
  const path = id => '/api/e-racuni/orders/' + id + '/readiness';
  assert.equal((await crm.request(path(complete.id))).status, 401);
  for (const cookie of [admin, seller]) {
    const response = await crm.request(path(complete.id), { cookie });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ready: true, issues: [] });
  }
  const incompleteResponse = await crm.request(path(incomplete.id), { cookie: seller });
  assert.equal(incompleteResponse.status, 200);
  const report = await incompleteResponse.json();
  assert.equal(report.ready, false);
  assert.equal(report.issues.length, 4);
  assert.match(report.issues.join(' '), /OIB/);
  assert.match(report.issues.join(' '), /Stavka 1/);
  for (const id of ['absent', 'quote', 'demo', 'remote']) {
    assert.equal((await crm.request(path(id), { cookie: seller })).status, 404);
  }
  assert.equal((await crm.request(path(complete.id), { method: 'POST', cookie: seller })).status, 405);
  const itemPath = (id, number = 1) => '/api/e-racuni/orders/' + id + '/items/' + number + '/check';
  const itemOptions = { method: 'POST', cookie: seller, payload: { expectedCode: '00042' } };
  assert.equal((await crm.request(itemPath(complete.id), { method: 'POST', payload: itemOptions.payload })).status, 401);
  assert.equal((await crm.request(itemPath(complete.id), { cookie: seller })).status, 405);
  assert.equal((await crm.request(itemPath(complete.id), { ...itemOptions, requestOrigin: 'https://example.test' })).status, 403);
  assert.equal((await crm.request(itemPath(complete.id), { ...itemOptions, payload: { expectedCode: 'wrong' } })).status, 409);
  assert.equal((await crm.request(itemPath('quote'), itemOptions)).status, 404);
  assert.equal((await crm.request(itemPath(complete.id, 2), itemOptions)).status, 404);
  const itemProbe = await crm.request(itemPath(complete.id), itemOptions);
  assert.equal(itemProbe.status, 503);
  assert.deepEqual(await itemProbe.json(), { result: 'not_configured' });
  assert.equal((await crm.request('/api/e-racuni/order', { method: 'POST', cookie: seller })).status, 503);
  const after = await (await crm.request('/api/crm/state', { cookie: seller })).json();
  assert.equal(after.revision, 8);
  assert.deepEqual(after.state, stored);
});

test('both roles can export the same updated business data without account details', { timeout: 10_000 }, async t => {
  const crm = await isolatedCrm(t);
  const admin = await crm.login(adminEmail, adminPassword);
  const email = 'export-seller@example.test';
  const created = await crm.request('/api/admin/sellers', {
    method: 'POST', cookie: admin, payload: { name: 'Export seller', email, password: sellerPassword },
  });
  assert.equal(created.status, 201);
  const seller = await crm.login(email, sellerPassword);
  const initial = await (await crm.request('/api/crm/state', { cookie: seller })).json();
  const leads = JSON.parse(initial.state.tracto_demo_leads);
  leads[0].name = 'Updated synthetic customer';
  const updated = { ...initial.state, tracto_demo_leads: JSON.stringify(leads) };
  const saved = await crm.request('/api/crm/state', {
    method: 'PUT', cookie: seller, payload: { revision: initial.revision, state: updated },
  });
  assert.equal(saved.status, 200);

  assert.equal((await crm.request('/api/crm/exports', { method: 'POST' })).status, 401);
  assert.equal((await crm.request('/api/crm/exports', { method: 'POST', cookie: seller, requestOrigin: 'https://example.test' })).status, 403);
  assert.equal((await crm.request('/api/crm/exports', { cookie: seller })).status, 405);
  assert.equal((await crm.request('/api/admin/crm-exports', { cookie: seller })).status, 403);
  const languageSource = readFileSync(new URL('../public/crm-language.js', import.meta.url), 'utf8');
  const cloudSource = readFileSync(new URL('../public/cloud-crm.js', import.meta.url), 'utf8');
  const source = languageSource + '\n' + cloudSource;
  for (const [role, cookie] of [['super_admin', admin], ['seller', seller]]) {
    const response = await crm.request('/api/crm/state', { cookie });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.account.role, role);
    let exportClick;
    let downloaded;
    const link = { click() { downloaded = this.download; } };
    const feedback = { dataset: {} };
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
    let file;
    let ready;
    const rendered = new Promise(resolve => { ready = resolve; });
    runInNewContext(source, {
      Blob, AbortSignal,
      URL: { createObjectURL(blob) { file = blob; return 'blob:synthetic'; } },
      window: {},
      document: {
        querySelector: selector => nodes[selector], createElement: () => link,
        addEventListener(name, listener) { if (name === 'click') exportClick = listener; },
      },
      location: { hash: '#crm' },
      fetch: async (url, options) => {
        if (url === '/api/crm/state') return { ok: true, json: async () => data };
        assert.equal(url, '/api/crm/exports');
        assert.equal(options.method, 'POST');
        return crm.request(url, { method: options.method, cookie });
      },
      render: ready,
      addEventListener() {},
      setTimeout() {},
    });
    await rendered;
    await exportClick({ target: button });
    assert.equal(downloaded, 'tracto-crm-kopija.json');
    assert.match(file.type, /^application\/json(?:;|$)/);
    assert.deepEqual(JSON.parse(await file.text()), { format: 'tracto-crm-v1', state: updated });
    assert.match(feedback.textContent, /JSON kopija iz baze/);
  }
  const history = await crm.request('/api/admin/crm-exports', { cookie: admin });
  assert.equal(history.status, 200);
  const { exports } = await history.json();
  assert.deepEqual(exports.map(row => row.actorName).sort(), ['Administrator', 'Export seller']);
  assert.ok(exports.every(row => row.revision === 8 && Number.isSafeInteger(row.occurredAt)));
  assert.ok(exports.every(row => Object.keys(row).sort().join(',') === 'actorName,occurredAt,revision'));
  assert.equal((await (await crm.request('/api/crm/state', { cookie: admin })).json()).revision, 8);
});

test('sales report export records only declared metadata and restricts history to super admins', async t => {
  const crm = await isolatedCrm(t);
  const admin = await crm.login(adminEmail, adminPassword);
  const email = 'report-seller@example.test';
  assert.equal((await crm.request('/api/admin/sellers', {
    method:'POST', cookie:admin, payload:{name:'Report seller',email,password:sellerPassword},
  })).status,201);
  const seller = await crm.login(email,sellerPassword);
  const endpoint = '/api/crm/exports/report';
  const report = {kind:'quotes',format:'xlsx',rowCount:7};
  assert.equal((await crm.request(endpoint,{method:'POST',payload:report})).status,401);
  assert.equal((await crm.request(endpoint,{method:'POST',cookie:seller,payload:{...report,buyer:'Private'}})).status,400);
  assert.equal((await crm.request(endpoint,{method:'POST',cookie:seller,payload:{...report,rowCount:0}})).status,400);
  assert.equal((await crm.request(endpoint,{method:'POST',cookie:seller,payload:report})).status,204);
  assert.equal((await crm.request('/api/admin/crm-exports',{cookie:seller})).status,403);
  const {exports} = await (await crm.request('/api/admin/crm-exports',{cookie:admin})).json();
  assert.deepEqual(exports.map(({occurredAt,...entry})=>entry),[{actorName:'Report seller',...report}]);
});

test('catalog export history records variant row counts for CSV and Excel', async t => {
  const crm = await isolatedCrm(t);
  const admin = await crm.login(adminEmail, adminPassword);
  const email = 'catalog-export-seller@example.test';
  assert.equal((await crm.request('/api/admin/sellers', {
    method: 'POST', cookie: admin, payload: { name: 'Catalog seller', email, password: sellerPassword },
  })).status, 201);
  const seller = await crm.login(email, sellerPassword);
  const endpoint = '/api/crm/exports/report';
  const catalog = { kind: 'catalog', rowCount: 23 };
  for (const format of ['csv', 'xlsx']) {
    const payload = { ...catalog, format };
    assert.equal((await crm.request(endpoint, { method: 'POST', cookie: seller, payload })).status, 204);
  }
  assert.equal((await crm.request(endpoint, { method: 'POST', cookie: seller,
    payload: { ...catalog, format: 'csv', filename: 'private-catalog.csv' } })).status, 400);
  assert.equal((await crm.request('/api/admin/crm-exports', { cookie: seller })).status, 403);
  const { exports } = await (await crm.request('/api/admin/crm-exports', { cookie: admin })).json();
  const entries = exports.map(({ occurredAt, ...entry }) => entry).sort((a, b) => a.format.localeCompare(b.format));
  assert.deepEqual(entries, ['csv', 'xlsx'].map(format => ({ actorName: 'Catalog seller', ...catalog, format })));
  assert.equal((await (await crm.request('/api/crm/state', { cookie: admin })).json()).revision, 7);
});

test('import audit belongs to the committed revision and contains only metadata', async t => {
  const crm = await isolatedCrm(t);
  const admin = await crm.login(adminEmail, adminPassword);
  const email = 'import-audit-seller@example.test';
  assert.equal((await crm.request('/api/admin/sellers', {
    method: 'POST', cookie: admin, payload: { name: 'Import seller', email, password: sellerPassword },
  })).status, 201);
  const seller = await crm.login(email, sellerPassword);
  const endpoint = '/api/admin/crm-imports';
  const metadata = { kind: 'catalog', added: 1, updated: 0 };
  const nextState = { ...state, tracto_crm_products_v1: '[{"id":600,"sku":"PRIVATE-FIXTURE"}]' };
  const write = payload => crm.request('/api/crm/state', { method: 'PUT', cookie: seller, payload });

  assert.equal((await crm.request(endpoint)).status, 401);
  assert.equal((await crm.request(endpoint, { cookie: seller })).status, 403);
  assert.equal((await write({ revision: 7, state: nextState, imports: [{ ...metadata, filename: 'private.xlsx' }] })).status, 400);
  assert.equal((await write({ revision: 7, state: nextState, imports: [{ ...metadata, added: 10001 }] })).status, 400);
  assert.equal((await write({ revision: 7, state, imports: [metadata] })).status, 400);
  assert.equal((await write({ revision: 6, state: nextState, imports: [metadata] })).status, 409);
  const database = new DatabaseSync(crm.databasePath);
  try {
    database.exec(`CREATE TRIGGER reject_import_audit BEFORE INSERT ON crm_import_audit
      BEGIN SELECT RAISE(ABORT, 'synthetic audit failure'); END;`);
    assert.equal((await write({ revision: 7, state: nextState, imports: [metadata] })).status, 500);
    const current = await (await crm.request('/api/crm/state', { cookie: admin })).json();
    assert.equal(current.revision, 7);
    assert.deepEqual(current.state, state);
    database.exec('DROP TRIGGER reject_import_audit');
  } finally {
    database.close();
  }
  assert.equal((await write({ revision: 7, state: nextState, imports: [metadata] })).status, 200);
  assert.equal((await write({ revision: 7, state: nextState, imports: [metadata] })).status, 409);
  assert.equal((await write({ revision: 8, state: nextState })).status, 200);

  const { imports } = await (await crm.request(endpoint, { cookie: admin })).json();
  assert.equal(imports.length, 1);
  const [{ occurredAt, ...entry }] = imports;
  assert.ok(Number.isSafeInteger(occurredAt));
  assert.deepEqual(entry, { actorName: 'Import seller', revision: 8, ...metadata });
  assert.equal((await (await crm.request('/api/crm/state', { cookie: admin })).json()).revision, 9);
});

test('an admin can link and transfer one existing profile without changing CRM ownership', async t => {
  const crm = await isolatedCrm(t);
  const admin = await crm.login(adminEmail, adminPassword);
  const endpoint = '/api/admin/sellers';
  const first = { name: 'First synthetic seller', email: 'first@example.test', password: sellerPassword };
  const second = { name: 'Second synthetic seller', email: 'second@example.test', password: sellerPassword };
  const create = payload => crm.request(endpoint, { method: 'POST', cookie: admin, payload });
  const update = (id, payload, cookie = admin) => crm.request(endpoint + '/' + id, { method: 'PATCH', cookie, payload });

  assert.equal((await create({ ...first, salesProfileId: '5' })).status, 400);
  assert.equal((await create({ ...first, salesProfileId: 2 })).status, 400);
  let response = await create({ ...first, salesProfileId: '2' });
  assert.equal(response.status, 201);
  const { seller: owner } = await response.json();
  assert.equal(owner.salesProfileId, '2');
  assert.equal((await create({ ...second, salesProfileId: '2' })).status, 409);

  const firstCookie = await crm.login(first.email, sellerPassword);
  async function sharedState(cookie, expectedProfile) {
    const result = await (await crm.request('/api/crm/state', { cookie })).json();
    assert.equal(result.account.salesProfileId, expectedProfile);
    assert.equal(result.canManageAccounts, false);
    assert.deepEqual(result.state, state);
    assert.equal(result.revision, 7);
  }
  await sharedState(firstCookie, '2');
  for (const cookie of [admin, firstCookie]) {
    const loaded = await (await crm.request('/api/crm/state', { cookie })).json();
    assert.deepEqual(loaded.sellerNames, { '2': first.name });
  }
  assert.equal((await crm.request(endpoint, { cookie: firstCookie })).status, 403);

  assert.equal((await update(owner.id, { salesProfileId: '3' }, firstCookie)).status, 403);

  response = await create(second);
  assert.equal(response.status, 201);
  const { seller: nextOwner } = await response.json();
  assert.equal((await update(owner.id, { active: false })).status, 200);
  assert.equal((await update(nextOwner.id, { salesProfileId: '2' })).status, 409);
  response = await update(owner.id, { salesProfileId: null });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).seller.salesProfileId, null);
  assert.equal((await update(nextOwner.id, { salesProfileId: '2' })).status, 200);
  const secondCookie = await crm.login(second.email, sellerPassword);
  await sharedState(secondCookie, '2');
  await crm.restart();
  await sharedState(secondCookie, '2');
  assert.equal((await update(nextOwner.id, { salesProfileId: '3' })).status, 200);
  await sharedState(secondCookie, '3');
  const moved = await (await crm.request('/api/crm/state', { cookie: secondCookie })).json();
  assert.deepEqual(moved.sellerNames, { '3': second.name });


  const db = new DatabaseSync(crm.databasePath, { readOnly: true });
  try {
    const audit = db.prepare('SELECT action FROM seller_account_audit ORDER BY id').all();
    assert.deepEqual(audit.map(row => row.action), [
      'created', 'profile_linked', 'created', 'deactivated', 'profile_unlinked', 'profile_linked', 'profile_changed',
    ]);
  } finally {
    db.close();
  }
});

test('upgrading a database with existing seller accounts leaves their profiles unlinked', async t => {
  const crm = await isolatedCrm(t, path => {
    const sessions = seedLegacyDatabase(path);
    const db = new DatabaseSync(path);
    try {
      const salt = randomBytes(16).toString('hex');
      const passwordHash = scryptSync(sellerPassword, salt, 64).toString('hex');
      db.exec(`
        ALTER TABLE users RENAME TO previous_users;
        CREATE TABLE users(id TEXT PRIMARY KEY NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL);
        INSERT INTO users SELECT 'existing-admin', email, 'Administrator', salt, hash, 'super_admin', 1 FROM previous_users;
        DROP TABLE previous_users;
      `);
      db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?,1)').run(
        'existing-seller', 'existing-seller@example.test', 'Existing seller', salt, passwordHash, 'seller'
      );
    } finally {
      db.close();
    }
    return sessions;
  });
  const sellerCookie = await crm.login('existing-seller@example.test', sellerPassword);
  const ownState = await (await crm.request('/api/crm/state', { cookie: sellerCookie })).json();
  assert.deepEqual(ownState.account, { name: 'Existing seller', role: 'seller', salesProfileId: null });
  const response = await crm.request('/api/admin/sellers', { cookie: crm.legacySession });
  assert.equal(response.status, 200);
  const { sellers } = await response.json();
  assert.equal(sellers[0].id, 'existing-seller');
  assert.equal(sellers[0].salesProfileId, null);
  assert.deepEqual(ownState.state, state);
});

function backupCommand(directory, command, file) {
  return spawnSync(process.execPath, ['db-backup.mjs', command, file], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, DB_BACKEND: 'sqlite', DATA_DIR: directory },
    encoding: 'utf8',
    timeout: 5000,
  });
}

test('an online SQLite backup restores data, accounts and audit without old sessions', { timeout: 15_000 }, async t => {
  const crm = await isolatedCrm(t);
  const directory = dirname(crm.databasePath);
  const file = join(directory, 'CRM backup.sqlite');
  const admin = await crm.login(adminEmail, adminPassword);
  const email = 'backup-seller@example.test';
  const created = await crm.request('/api/admin/sellers', {
    method: 'POST', cookie: admin,
    payload: { name: 'Backup seller', email, password: sellerPassword, salesProfileId: '2' },
  });
  assert.equal(created.status, 201);
  const seller = await crm.login(email, sellerPassword);
  const stored = { ...state, tracto_demo_activities: '[{"text":"Synthetic WAL update"}]' };
  const saved = await crm.request('/api/crm/state', {
    method: 'PUT', cookie: seller, payload: { revision: 7, state: stored },
  });
  assert.equal(saved.status, 200);
  assert.ok(statSync(crm.databasePath + '-wal').size > 0);

  const backup = backupCommand(directory, 'create', file);
  assert.equal(backup.status, 0, backup.stderr);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const bytes = readFileSync(file);
  assert.notEqual(backupCommand(directory, 'create', file).status, 0);
  assert.deepEqual(readFileSync(file), bytes);
  assert.notEqual(backupCommand(directory, 'restore', file).status, 0);
  assert.equal((await crm.request('/api/crm/state', { cookie: seller })).status, 200);

  const restored = await isolatedCrm(t, path => {
    const result = backupCommand(dirname(path), 'restore', file);
    assert.equal(result.status, 0, result.stderr);
    return {};
  });
  assert.equal((await restored.request('/api/crm/state', { cookie: seller })).status, 401);
  assert.equal((await restored.request('/api/crm/state', { cookie: admin })).status, 401);
  const restoredSeller = await restored.login(email, sellerPassword);
  const loaded = await (await restored.request('/api/crm/state', { cookie: restoredSeller })).json();
  assert.deepEqual(loaded.state, stored);
  assert.equal(loaded.revision, 8);
  assert.equal(loaded.account.salesProfileId, '2');
  assert.ok(await restored.login(adminEmail, adminPassword));
  const db = new DatabaseSync(restored.databasePath, { readOnly: true });
  try {
    assert.deepEqual(db.prepare('SELECT action FROM seller_account_audit ORDER BY id').all().map(row => row.action),
      ['created', 'profile_linked']);
  } finally {
    db.close();
  }
});

test('restore rejects an invalid copy and a destination with SQLite sidecars', t => {
  const directory = mkdtempSync(join(tmpdir(), 'tracto-restore-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const badCopy = join(directory, 'invalid.sqlite');
  const target = join(directory, 'crm.sqlite');
  writeFileSync(badCopy, 'Invalid database');
  const invalid = backupCommand(directory, 'restore', badCopy);
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /SQLite|baza/);
  assert.equal(existsSync(target), false);

  const sidecar = target + '-wal';
  writeFileSync(sidecar, 'existing WAL');
  const occupied = backupCommand(directory, 'restore', badCopy);
  assert.notEqual(occupied.status, 0);
  assert.match(occupied.stderr, /prazan|prazni/);
  assert.equal(readFileSync(sidecar, 'utf8'), 'existing WAL');
  assert.equal(existsSync(target), false);
});

test('Docker SQLite startup and restore reject directories outside the persistent volume', t => {
  const directory = mkdtempSync(join(tmpdir(), 'tracto-volume-guard-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const volume = join(directory, 'data');
  const outside = join(directory, 'data-outside');
  const nested = join(volume, 'tenant');
  const archive = join(directory, 'backup.sqlite');
  const cwd = new URL('../', import.meta.url);
  const env = { ...process.env, DB_BACKEND: 'sqlite', TRACTO_SQLITE_VOLUME: volume, DATA_DIR: outside };
  const options = { cwd, env, encoding: 'utf8', timeout: 5000 };
  const bootstrap = [
    '--input-type=module', '-e',
    "import { openStorage } from './storage.mjs'; await openStorage({ adminEmail:'volume@example.test', adminPassword:'test-only-volume-password' });",
  ];
  const refused = spawnSync(process.execPath, bootstrap, options);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /DATA_DIR.*trajni SQLite volumen/);
  assert.equal(existsSync(outside), false);

  const seeded = spawnSync(process.execPath, bootstrap, { ...options, env: { ...env, DATA_DIR: nested } });
  assert.equal(seeded.status, 0, seeded.stderr);
  assert.equal(existsSync(join(nested, 'crm.sqlite')), true);

  const backup = spawnSync(process.execPath, ['db-backup.mjs', 'create', archive],
    { ...options, env: { ...env, DATA_DIR: nested } });
  assert.equal(backup.status, 0, backup.stderr);

  const restore = spawnSync(process.execPath, ['db-backup.mjs', 'restore', archive], options);
  assert.notEqual(restore.status, 0);
  assert.match(restore.stderr, /DATA_DIR.*trajni SQLite volumen/);
  assert.equal(existsSync(outside), false);
});

test('readiness reports an unavailable database state without exposing or changing CRM data', async t => {
  const crm = await isolatedCrm(t);
  const health = await crm.request('/healthz');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('cache-control'), 'private, no-store');
  assert.equal(health.headers.get('set-cookie'), null);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const head = await crm.request('/healthz', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const post = await crm.request('/healthz', { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');

  const database = new DatabaseSync(crm.databasePath);
  t.after(() => database.close());
  database.exec('DELETE FROM snapshot WHERE id=1');
  assert.equal((await crm.request('/login')).status, 200);
  const unavailable = await crm.request('/healthz', { cookie: crm.legacySession });
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { status: 'unavailable' });
  assert.equal(database.prepare('SELECT count(*) AS rows FROM snapshot').get().rows, 0);

  database.prepare('INSERT INTO snapshot VALUES (1,7,?)').run(JSON.stringify(state));
  const recovered = await crm.request('/healthz');
  assert.equal(recovered.status, 200);
  assert.deepEqual(await recovered.json(), { status: 'ok' });
});

test('the account activity log is private and records one successful login and logout without secrets', async t => {
  const crm = await isolatedCrm(t);
  const path = '/api/admin/account-activity';
  assert.equal((await crm.request(path)).status, 401);

  const admin = await crm.login(adminEmail, adminPassword);
  const email = 'activity-seller@example.test';
  assert.equal((await crm.request('/api/admin/sellers', {
    method: 'POST', cookie: admin, payload: { name: 'Ogledni prodavatelj', email, password: sellerPassword },
  })).status, 201);
  await crm.login(email, 'wrong password', 401);
  const seller = await crm.login(email, sellerPassword);
  assert.equal((await crm.request(path, { cookie: seller })).status, 403);
  const logoutResponses = await Promise.all(Array.from({length:2}, () =>
    crm.request('/logout', { method: 'POST', cookie: seller })));
  assert.deepEqual(logoutResponses.map(response => response.status), [303,303]);
  assert.equal((await crm.request('/api/crm/state', { cookie: seller })).status, 401);
  assert.equal((await crm.request(path, { method: 'POST', cookie: admin })).status, 405);

  const response = await crm.request(path, { cookie: admin });
  assert.equal(response.status, 200);
  const { activity } = await response.json();
  assert.equal(activity.length, 4);
  const sellerEvents = activity.filter(entry => entry.accountName === 'Ogledni prodavatelj');
  assert.deepEqual(sellerEvents.map(entry => entry.action).sort(), ['created','login','logout']);
  assert.equal(sellerEvents.find(entry => entry.action === 'created').actorName, 'Administrator');
  assert.equal(sellerEvents.find(entry => entry.action === 'logout').actorName, 'Ogledni prodavatelj');
  for (const entry of activity) {
    assert.deepEqual(Object.keys(entry).sort(), ['accountName','action','actorName','occurredAt']);
    assert.ok(Number.isSafeInteger(entry.occurredAt));
  }

  const database = new DatabaseSync(crm.databasePath, { readOnly: true });
  try {
    const rows = database.prepare('SELECT * FROM account_session_audit').all();
    assert.equal(rows.length, 3);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['account_id','action','id','occurred_at']);
    const file = join(dirname(crm.databasePath), 'Account activity backup.sqlite');
    const backup = backupCommand(dirname(crm.databasePath), 'create', file);
    assert.equal(backup.status, 0, backup.stderr);
    const restoredDirectory = join(dirname(crm.databasePath), 'activity-restore');
    const restore = backupCommand(restoredDirectory, 'restore', file);
    assert.equal(restore.status, 0, restore.stderr);
    const copy = new DatabaseSync(join(restoredDirectory,'crm.sqlite'), { readOnly: true });
    try {
      assert.equal(copy.prepare('SELECT count(*) AS count FROM sessions').get().count, 0);
      assert.deepEqual(copy.prepare('SELECT * FROM account_session_audit ORDER BY id').all(),
        database.prepare('SELECT * FROM account_session_audit ORDER BY id').all());
    } finally {
      copy.close();
    }
  } finally {
    database.close();
  }
});

test('account history returns only the latest 50 events from both sources', async t => {
  const crm = await isolatedCrm(t);
  const database = new DatabaseSync(crm.databasePath);
  const start = 1700000000000;
  try {
    const { id } = database.prepare("SELECT id FROM users WHERE role='super_admin'").get();
    const sessionEvent = database.prepare('INSERT INTO account_session_audit VALUES (?,?,?,?)');
    const managementEvent = database.prepare('INSERT INTO seller_account_audit(actor_id,seller_id,action,occurred_at) VALUES (?,?,?,?)');
    for (let index=0; index<60; index++) {
      if (index%2) sessionEvent.run('fixture-'+index, id, 'login', start+index);
      else managementEvent.run(id, id, 'updated', start+index);
    }
  } finally {
    database.close();
  }
  const response = await crm.request('/api/admin/account-activity', { cookie: crm.legacySession });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const { activity } = await response.json();
  assert.equal(activity.length, 50);
  assert.equal(activity[0].occurredAt, start+59);
  assert.equal(activity.at(-1).occurredAt, start+10);
  assert.deepEqual(activity.slice(0,2).map(entry => entry.action), ['login','updated']);
});

test('account history applies event and Zagreb date filters before paging', async t => {
  const crm = await isolatedCrm(t);
  const db = new DatabaseSync(crm.databasePath);
  const beforeDay = Date.parse('2026-03-28T22:59:59.999Z');
  const dayStart = beforeDay+1;
  const nextDay = Date.parse('2026-03-29T22:00:00Z');
  const firstWithinDay = dayStart+5;
  const lastWithinDay = nextDay-1;
  try {
    const {id} = db.prepare("SELECT id FROM users WHERE role='super_admin'").get();
    const event = db.prepare('INSERT INTO account_session_audit VALUES (?,?,?,?)');
    const change = db.prepare('INSERT INTO seller_account_audit(actor_id,seller_id,action,occurred_at) VALUES (?,?,?,?)');
    for (let index=0; index<55; index++) {
      event.run('older-'+String(index).padStart(2,'0'),id,'login',firstWithinDay+index);
      change.run(id,id,'updated',lastWithinDay+index);
    }
    event.run('before',id,'login',beforeDay);
    event.run('after',id,'login',nextDay);
  } finally {
    db.close();
  }
  const path='/api/admin/account-activity';
  const auth={cookie:crm.legacySession};
  const filtered=path+'?action=login&from=2026-03-29&to=2026-03-29';
  const response=await crm.request(filtered,auth);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  const {activity,nextCursor}=await response.json();
  assert.equal(activity.length,50);
  assert.equal(activity[0].occurredAt,firstWithinDay+54);
  assert.ok(activity.every(entry=>entry.action==='login' && entry.occurredAt>=dayStart && entry.occurredAt<nextDay));
  assert.ok(nextCursor);
  const older=await (await crm.request(filtered+'&cursor='+encodeURIComponent(nextCursor),auth)).json();
  assert.deepEqual(older.activity.map(entry=>entry.occurredAt),[4,3,2,1,0].map(offset=>firstWithinDay+offset));
  assert.equal(older.nextCursor,null);
  for (const query of ['?action=unknown','?from=2026-02-30','?from=2026-03-30&to=2026-03-29','?cursor=invalid']) {
    assert.equal((await crm.request(path+query,auth)).status,400);
  }
});


test('the configured CRM palette is available before login and supports HEAD', async t => {
  const crm = await isolatedCrm(t, undefined, { CRM_THEME: 'forest' });
  const stylesheet = await crm.request('/crm-theme.css');
  assert.equal(stylesheet.status, 200);
  assert.match(stylesheet.headers.get('content-type'), /^text\/css/);
  const css = await stylesheet.text();
  assert.match(css, /^:root:not\(\[data-crm-palette\]\) \{\s*--crm-theme-primary:\s*#12664f/);
  assert.match(css, /:root\[data-crm-palette="indigo"\]/);
  assert.match(css, /\[data-palette-preview="default"\] \{\s*--crm-theme-primary:\s*#12664f/);
  const login = await crm.request('/login');
  assert.match(await login.text(), /href="\/crm-theme\.css"/);
  const head = await crm.request('/crm-theme.css', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const authenticated = await crm.request('/crm.html', { cookie: await crm.login(adminEmail, adminPassword) });
  assert.match(await authenticated.text(), /href="\/crm-theme\.css"/);
});

test('an unknown CRM palette uses the default without reflecting the configuration', async t => {
  const crm = await isolatedCrm(t, undefined, { CRM_THEME: 'unknown;} html { display:none }' });
  const stylesheet = await crm.request('/crm-theme.css');
  assert.equal(stylesheet.status, 200);
  const css = await stylesheet.text();
  assert.doesNotMatch(css, /:root:not\(\[data-crm-palette\]\)|unknown|display:none/);
  assert.match(css, /\[data-palette-preview="default"\] \{\s*--crm-theme-primary:\s*#087cf0/);
});


test('the login and logout screens can load their language controls without exposing the CRM', async t => {
  const crm = await isolatedCrm(t);
  const login = await crm.request('/login');
  const loginHtml = await login.text();
  assert.match(loginHtml, /id="crm-language"/);
  assert.doesNotMatch(loginHtml, /\/auth\/google\/start/);
  assert.equal((await crm.request('/auth/google/start', { method: 'POST' })).status, 404);
  assert.match(loginHtml, /name="password"[^>]+autocomplete="current-password"/);
  assert.match(loginHtml, /src="\/crm-appearance\.js\?v=1"/);
  const appearance = await crm.request('/crm-appearance.js?v=1');
  assert.equal(appearance.status, 200);
  assert.match(appearance.headers.get('content-type'), /^text\/javascript/);
  const language = await crm.request('/crm-language.js?v=full-i18n-1');
  assert.equal(language.status, 200);
  assert.match(language.headers.get('content-type'), /^text\/javascript/);
  const logout = await crm.request('/logout');
  assert.match(await logout.text(), /data-crm-text="Potvrdi odjavu"/);
  assert.equal((await crm.request('/crm.html')).status, 303);
  assert.equal((await crm.request('/api/crm/state')).status, 401);
  const failure = await fetch(login.url, {
    method: 'POST',
    headers: { Origin: new URL(login.url).origin },
    body: new URLSearchParams({ email:adminEmail, password:'synthetic incorrect password', language:'en' }),
  });
  assert.equal(failure.status, 401);
  assert.match((await failure.json()).error, /Incorrect email or password/);
});

test('browser login errors keep the form, escape the email and never reflect the password', async t => {
  const crm = await isolatedCrm(t);
  const {url} = await crm.request('/login');
  const submit = (origin = new URL(url).origin) => fetch(url, {
    method:'POST', headers:{Origin:origin,Accept:'text/html,application/xhtml+xml'},
    body:new URLSearchParams({email:'a"><script>@example.test',password:'wrong-secret'}),
  });
  const denied = await submit('https://other.example.test');
  assert.equal(denied.status,403);
  assert.match(await denied.text(),/id="crm-login-form"/);
  const failure = await submit();
  assert.equal(failure.status,401);
  assert.match(failure.headers.get('content-type'),/^text\/html/);
  const html = await failure.text();
  assert.match(html,/role="alert"/);
  assert.match(html,/Pogrešan e-mail ili lozinka/);
  assert.match(html,/value="a&quot;&gt;&lt;script&gt;@example.test"/);
  assert.doesNotMatch(html,/wrong-secret/);
  for(let i=1;i<10;i++) await (await submit()).text();
  const limited=await submit();
  assert.equal(limited.status,429);
  assert.match(await limited.text(),/10 minuta/);
});

test('Google sign-in requires explicit account linking and preserves CRM role and session rules', async t => {
  const crm = await isolatedCrm(t, undefined, {
    GOOGLE_OAUTH_CLIENT_ID: 'synthetic-google-client',
    GOOGLE_OAUTH_CLIENT_SECRET: 'synthetic-google-secret',
    NODE_OPTIONS: '--import=' + new URL('./fixtures/google-oidc.mjs', import.meta.url).href,
  });
  const googleSettings = '/auth/google/settings';
  const googleStart = '/auth/google/start';
  const googleCallback = '/auth/google/callback';
  const sessionCookie = response => response.headers.getSetCookie().find(value => value.startsWith('tracto_session='))?.split(';')[0];
  const sellerEmail = 'google-seller@example.test';
  const admin = await crm.login(adminEmail, adminPassword);
  const added = await crm.request('/api/admin/sellers', {
    method: 'POST', cookie: admin, payload: { name: 'Google Seller', email: sellerEmail, password: sellerPassword },
  });
  assert.equal(added.status, 201);
  const { seller: account } = await added.json();
  const seller = await crm.login(sellerEmail, sellerPassword);
  const accountState = async cookie => (await crm.request('/api/crm/state', { cookie })).json();
  assert.equal((await accountState(seller)).googleSsoLinked, false);

  async function begin(path, cookie) {
    const response = await crm.request(path, { method: 'POST', cookie,
      ...(cookie ? { form: { action: 'link', password: sellerPassword } } : {}) });
    assert.equal(response.status, 303);
    const target = new URL(response.headers.get('location'));
    assert.equal(target.origin, 'https://accounts.google.com');
    assert.equal(target.searchParams.get('scope'), 'openid email');
    assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(new URL(target.searchParams.get('redirect_uri')).pathname, googleCallback);
    const flowCookie = response.headers.getSetCookie()[0];
    assert.match(flowCookie, /HttpOnly; SameSite=Lax; Max-Age=300/);
    return { target, cookie: flowCookie.split(';')[0] };
  }

  function finish(flow, { crmCookie, state, ...claims } = {}) {
    const code = Buffer.from(JSON.stringify({
      sub: 'synthetic-subject-1', email: sellerEmail, email_verified: true, nonce: flow.target.searchParams.get('nonce'), ...claims,
    })).toString('base64url');
    const params = new URLSearchParams({ state: state ?? flow.target.searchParams.get('state'), code });
    return crm.request(googleCallback + '?' + params, { cookie: [flow.cookie, crmCookie].filter(Boolean).join('; ') });
  }

  const login = await crm.request('/login');
  assert.match(await login.text(), /Prijavi se Google računom/);
  assert.equal((await crm.request(googleStart, { method: 'POST', requestOrigin: 'https://other.example.test' })).status, 403);
  assert.equal((await crm.request(googleSettings, { cookie: seller })).headers.get('referrer-policy'), 'same-origin');
  assert.equal((await crm.request(googleSettings, { method: 'POST', cookie: seller, requestOrigin: 'null', form: { action: 'link', password: sellerPassword } })).status, 403);
  const incorrect = await crm.request(googleSettings, { method: 'POST', cookie: seller, form: { action: 'link', password: 'wrong' } });
  assert.equal(incorrect.status, 401);
  assert.equal(incorrect.headers.get('referrer-policy'), 'same-origin');
  const unlinked = await finish(await begin(googleStart));
  assert.equal(unlinked.status, 400);
  assert.match(await unlinked.text(), /Prijavi se CRM lozinkom i provjeri Google vezu u Postavkama/);

  const mismatched = await begin(googleSettings, seller);
  assert.equal((await finish(mismatched, { crmCookie: seller, state: 'wrong' })).status, 400);
  assert.equal((await finish(mismatched, { crmCookie: seller, nonce: 'wrong' })).status, 400);
  assert.equal((await finish(await begin(googleSettings, seller), { crmCookie: seller, email: adminEmail })).status, 400);
  assert.equal((await finish(await begin(googleSettings, seller), { crmCookie: seller, email_verified: false })).status, 400);
  const link = await begin(googleSettings, seller);
  let response = await finish(link, { crmCookie: seller });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), googleSettings);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal((await finish(link, { crmCookie: seller })).status, 400);

  await crm.restart();
  response = await finish(await begin(googleStart));
  assert.equal(response.status, 303);
  const googleSession = sessionCookie(response);
  assert.ok(googleSession);
  const info = await accountState(googleSession);
  assert.equal(info.googleSsoLinked, true);
  assert.equal((await accountState(admin)).googleSsoLinked, false);
  assert.equal(info.account.role, 'seller');
  assert.equal(info.canManageAccounts, false);
  assert.equal((await crm.request('/api/admin/sellers', { cookie: googleSession })).status, 403);

  const staleLink = await crm.request(googleSettings, {
    method: 'POST', cookie: seller, form: { action: 'link', password: sellerPassword },
  });
  assert.equal(staleLink.status, 303);
  assert.equal(staleLink.headers.get('location'), googleSettings);
  assert.equal((await accountState(googleSession)).googleSsoLinked, true);

  response = await crm.request(googleSettings, { method: 'POST', cookie: googleSession, form: { action: 'unlink', password: sellerPassword } });
  assert.equal(response.status, 303);
  assert.equal((await crm.request('/api/crm/state', { cookie: googleSession })).status, 401);
  assert.equal((await finish(await begin(googleStart))).status, 400);

  const newPasswordSession = await crm.login(sellerEmail, sellerPassword);
  assert.equal((await finish(await begin(googleSettings, newPasswordSession), { crmCookie: newPasswordSession })).status, 303);
  assert.equal((await crm.request('/api/admin/sellers/' + account.id, {
    method: 'PATCH', cookie: admin, payload: { active: false },
  })).status, 200);
  assert.equal((await finish(await begin(googleStart))).status, 400);
  const history = await (await crm.request('/api/admin/account-activity?action=google_unlinked', { cookie: admin })).json();
  assert.equal(history.activity.length, 2);
});

test('demo removal is restricted to super administrators and preserves edited results and real records', async t => {
  const crm = await isolatedCrm(t, undefined, { CRM_DEMO_MODE:'empty', CRM_CATALOG_BASE:'empty' });
  const admin = await crm.login(adminEmail, adminPassword);
  const api = '/api/crm/state';
  const remove = '/api/admin/demo-data';
  const first = await (await crm.request(api, {cookie:admin})).json();
  assert.deepEqual(first.demo, {enabled:false,present:false});
  assert.equal(first.bundledCatalog,false);
  const email = 'demo-test-seller@example.test';
  const created = await crm.request('/api/admin/sellers', {
    method:'POST', cookie:admin, payload:{name:'Synthetic Seller',email,password:sellerPassword},
  });
  assert.equal(created.status, 201);
  const seller = await crm.login(email,sellerPassword);
  const dashboard = {
    processDemo:{state:'active',day:'2026-01-19',week:'2026-01-19',metrics:{sales:10},previousDaily:{sales:5}},
    dailyResults:{'2026-01-19':{3:{sales:15,demoScenario:'seller3-process-demo-v1'}}},
    weeks:{'2026-01-19':{results:{3:{actual:{sales:21},targets:{sales:99}}}}},
    productNewsDemoV1:{items:[{id:10}]},
  };
  const real = {id:901,name:'Synthetic customer'};
  const state = {
    tracto_demo_leads:JSON.stringify([real,{id:5,demoScenario:'legacy-demo-leads-v1'}]),
    tracto_sales_documents_v1:JSON.stringify([{id:'order'},{id:'demo',demoScenario:'seller3-process-demo-v1'}]),
    tracto_company_dashboard_v1:JSON.stringify(dashboard),
  };
  assert.equal((await crm.request(api,{method:'PUT',cookie:admin,payload:{revision:first.revision,state}})).status,200);
  assert.equal((await crm.request(remove,{method:'DELETE',cookie:seller})).status,403);
  const removed = await crm.request(remove,{method:'DELETE',cookie:admin});
  assert.equal(removed.status,200);
  assert.deepEqual(await removed.json(),{removed:2});
  const final = await (await crm.request(api,{cookie:seller})).json();
  assert.deepEqual(final.demo,{enabled:false,present:false});
  assert.deepEqual(JSON.parse(final.state.tracto_demo_leads),[real]);
  assert.deepEqual(JSON.parse(final.state.tracto_sales_documents_v1),[{id:'order'}]);
  const after = JSON.parse(final.state.tracto_company_dashboard_v1);
  assert.deepEqual(after.dailyResults['2026-01-19'][3],{sales:5});
  assert.deepEqual(after.weeks,dashboard.weeks);
  assert.equal(after.productNewsDemoV1,undefined);
  assert.equal((await crm.request(remove,{method:'DELETE',cookie:admin})).status,200);
  assert.equal((await (await crm.request(api,{cookie:seller})).json()).revision,final.revision);
});

test('catalog and partner retrieval are restricted to super administrators', async t => {
  const crm = await isolatedCrm(t, undefined, {ERACUNI_API_TOKEN:''});
  const admin = await crm.login(adminEmail,adminPassword);
  const email = 'catalog-access-seller@example.test';
  const created = await crm.request('/api/admin/sellers',{
    method:'POST',cookie:admin,payload:{name:'Synthetic Seller',email,password:sellerPassword},
  });
  assert.equal(created.status,201);
  const seller = await crm.login(email,sellerPassword);
  for (const endpoint of ['/api/admin/e-racuni/catalog','/api/admin/e-racuni/partners']) {
    assert.equal((await crm.request(endpoint,{method:'POST'})).status,401);
    assert.equal((await crm.request(endpoint,{method:'POST',cookie:admin})).status,503);
    assert.equal((await crm.request(endpoint,{method:'POST',cookie:seller})).status,403);
  }
});

test('additional sales profiles are unique, reversible and restricted to administrators', async t => {
  const crm = await isolatedCrm(t);
  const admin = await crm.login(adminEmail, adminPassword);
  const create = email => crm.request('/api/admin/sellers', { cookie: admin, method: 'POST',
    payload: { email, name: email.split('@')[0], password: sellerPassword, salesProfileId: 'new' } });
  const results = await Promise.all(['five@example.test','six@example.test'].map(create));
  const sellers = await Promise.all(results.map(async response => (await response.json()).seller));
  assert.deepEqual(sellers.map(s => s.salesProfileId).sort(), ['5','6']);
  const roster = async () => (await (await crm.request('/api/crm/state',{cookie:admin})).json()).salesProfiles;
  const toggle = (id, active, cookie=admin) => crm.request('/api/admin/sales-profiles/'+id,{cookie,method:'PATCH',payload:{active}});
  const user = await crm.login(sellers[0].email,sellerPassword);
  assert.equal((await toggle('1',false,user)).status,403);
  const addProfile = cookie => crm.request('/api/admin/sales-profiles',{cookie,method:'POST'});
  assert.equal((await addProfile(user)).status,403);
  assert.equal((await (await addProfile(admin)).json()).profileId,'7');
  assert.equal((await toggle('5',false)).status,409);
  assert.equal((await toggle('1',false)).status,200);
  assert.equal((await roster()).find(p=>p.id==='1').active,false);
  assert.equal((await toggle('1',true)).status,200);
  for (const active of [false,true]) {
    const response = await crm.request('/api/admin/sellers/'+sellers[0].id,{cookie:admin,method:'PATCH',payload:{active}});
    assert.equal(response.status,200);
    assert.equal((await roster()).find(p=>p.id===sellers[0].salesProfileId).active,active);
  }
});

test('SQLite upgrades the four-profile constraint without losing account links, sessions or audit rows', async t => {
  const crm = await isolatedCrm(t, path => {
    const sessions = seedLegacyDatabase(path);
    const db = new DatabaseSync(path);
    try {
      db.exec(`
        ALTER TABLE users RENAME TO previous_users;
        CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL,
          sales_profile_id TEXT CHECK(sales_profile_id IS NULL OR (role='seller' AND sales_profile_id IN ('1','2','3','4'))),
          google_subject TEXT);
        CREATE UNIQUE INDEX users_sales_profile_id ON users(sales_profile_id);
        INSERT INTO users SELECT 'admin',email,'Admin',salt,hash,'super_admin',1,NULL,NULL FROM previous_users;
        INSERT INTO users SELECT 'seller','linked@example.test','Linked',salt,hash,'seller',1,'4','google-id' FROM previous_users;
        DROP TABLE previous_users;
        CREATE TABLE seller_account_audit(id INTEGER PRIMARY KEY,actor_id TEXT REFERENCES users(id),
          seller_id TEXT REFERENCES users(id),action TEXT,occurred_at INTEGER);
        INSERT INTO seller_account_audit VALUES(1,'admin','seller','created',1);
      `);
    } finally { db.close(); }
    return sessions;
  });
  const result = await (await crm.request('/api/crm/state',{cookie:crm.legacySession})).json();
  assert.equal(result.sellerNames['4'],'Linked');
  assert.deepEqual(result.state,state);
  const db = new DatabaseSync(crm.databasePath);
  try {
    assert.equal(db.prepare('SELECT seller_id FROM seller_account_audit').get().seller_id,'seller');
    assert.equal(db.prepare("SELECT google_subject FROM users WHERE id='seller'").get().google_subject,'google-id');
    db.exec("UPDATE users SET sales_profile_id='5' WHERE id='seller'");
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { db.close(); }
});

test('admin can link, change and release only their own profile without losing privileges',async t=>{
  const crm=await isolatedCrm(t);
  const admin=await crm.login(adminEmail,adminPassword);
  const save=(salesProfileId,cookie=admin,extra={})=>crm.request('/api/admin/my-sales-profile',{
    cookie,method:'PATCH',payload:{salesProfileId,...extra}
  });
  const stateFor=async cookie=>(await crm.request('/api/crm/state',{cookie})).json();
  const email='profile-seller@example.test';
  await crm.request('/api/admin/sellers',{cookie:admin,method:'POST',
    payload:{name:'Existing',email,password:sellerPassword,salesProfileId:'2'}});
  const seller=await crm.login(email,sellerPassword);
  assert.equal((await save('1',seller)).status,403);
  assert.equal((await save('1',admin,{role:'seller'})).status,400);
  assert.equal((await save('2')).status,409);
  assert.equal((await save('1')).status,200);
  assert.equal((await stateFor(seller)).sellerNames['1'],'Administrator');
  assert.equal((await save('2')).status,409);
  assert.equal((await stateFor(admin)).account.salesProfileId,'1');
  assert.deepEqual(await (await save('new')).json(),{salesProfileId:'5'});
  const linked=await stateFor(admin);
  assert.equal(linked.canManageAccounts,true);
  assert.deepEqual(linked.account,{role:'super_admin',name:'Administrator',salesProfileId:'5'});
  assert.equal(linked.sellerNames['1'],undefined);
  assert.equal((await save(null)).status,200);
  assert.equal((await stateFor(admin)).salesProfiles.find(p=>p.id==='5').linked,undefined);
  const db=new DatabaseSync(crm.databasePath);
  try {
    assert.deepEqual(db.prepare('SELECT action FROM seller_account_audit WHERE actor_id=seller_id ORDER BY id').all().map(row=>row.action),
      ['profile_linked','profile_changed','profile_unlinked']);
  } finally { db.close(); }
});

test('activity read status is per account and cannot mark unseen revisions as read',async t=>{
  const crm=await isolatedCrm(t);
  const admin=await crm.login(adminEmail,adminPassword);
  const email='reader@example.test';
  const created=await crm.request('/api/admin/sellers',{cookie:admin,method:'POST',
    payload:{name:'Reader',email,password:sellerPassword}});
  assert.equal(created.status,201);
  const seller=await crm.login(email,sellerPassword);
  const get=async cookie=>(await crm.request('/api/crm/state',{cookie})).json();
  const original=await get(admin);
  const state={...original.state,tracto_demo_activities:JSON.stringify([{text:'First',date:'today'}])};
  assert.equal((await crm.request('/api/crm/state',{method:'PUT',cookie:admin,payload:{revision:original.revision,state}})).status,200);
  const revision=original.revision+1;
  const read=(cookie,rev)=>crm.request('/api/crm/activities/read',{method:'POST',cookie,payload:{revision:rev,count:1}});
  assert.equal((await read(undefined,revision)).status,401);
  assert.equal((await read(seller,revision-1)).status,409);
  assert.equal((await read(seller,revision)).status,200);
  assert.equal((await get(seller)).readActivities,1);
  assert.equal((await get(admin)).readActivities,0);
  assert.equal((await get(admin)).revision,revision);
});

test('partner review is local, admin approval checks current revision, preserves CRM data and ignores drafts',async t=>{
  const crm=await isolatedCrm(t);
  const admin=await crm.login(adminEmail,adminPassword);
  const email='partners@example.test';
  await crm.request('/api/admin/sellers',{cookie:admin,method:'POST',payload:{email,name:'Test seller',password:sellerPassword}});
  const seller=await crm.login(email,sellerPassword);
  const sync='/api/admin/partners/sync';
  assert.equal((await crm.request(sync,{cookie:seller})).status,403);
  assert.equal((await crm.request(sync,{cookie:seller,method:'POST',payload:{action:'start',limit:10}})).status,403);
  assert.equal((await crm.request(sync,{cookie:admin,method:'POST',payload:{action:'start',limit:500}})).status,422);
  assert.equal((await (await crm.request(sync,{cookie:admin})).json()).status,'idle');
  const url='/api/crm/partners/review';
  assert.equal((await crm.request(url)).status,401);
  const stateUrl='/api/crm/state';
  const get=async (path,cookie=admin)=>(await crm.request(path,{cookie})).json();
  const post=(id,revision,cookie=admin,action='approve')=>crm.request(url,{cookie,method:'POST',payload:{action,revision,id}});
  const initial=await get(stateUrl);
  const record=JSON.parse(initial.state.tracto_demo_leads)[0];
  const order={customerId:901,total:25,date:'2025-01-03',items:[{qty:1,price:25}]};
  const data={...initial.state,tracto_demo_leads:JSON.stringify([{...record,history:['before']},{id:902,name:'Draft'}]),
    tracto_demo_orders:JSON.stringify([order,{...order,customerId:902,status:'draft'}])};
  assert.equal((await crm.request(stateUrl,{cookie:admin,method:'PUT',payload:{revision:initial.revision,state:data}})).status,200);
  const {revision,rows}=await get(url,seller);
  assert.deepEqual(rows.map(x=>x.suggest),[true,false]);
  assert.equal((await post('901',revision,seller)).status,403);
  assert.equal((await post('901',revision,seller,'check')).status,403);
  assert.equal((await post('902',revision)).status,409);
  assert.equal((await post('901',revision-1)).status,409);
  const approval=await post('901',revision);
  assert.equal(approval.status,200);
  const delta=await approval.json();
  assert.equal(delta.record.status,'Kupac');
  assert.match(delta.activity.text,/Potvrđen status kupca/);
  assert.equal((await post('901',revision)).status,409);
  const saved=await get(stateUrl);
  const updated=JSON.parse(saved.state.tracto_demo_leads)[0];
  assert.equal(updated.status,'Kupac');
  assert.equal(updated.sellerId,record.sellerId);
  assert.equal(updated.history[1],'before');
  assert.equal(saved.state.tracto_demo_orders,data.tracto_demo_orders);
  assert.equal((await get(url)).rows[0].suggest,false);
});

test('daily CRM actions belong to the actor, include quote transitions and ignore rejected saves',async t=>{
  const crm=await isolatedCrm(t);
  const admin=await crm.login(adminEmail,adminPassword);
  const route='/api/crm/seller-activity';
  const email='metrics@example.test';
  const created=await crm.request('/api/admin/sellers',{cookie:admin,method:'POST',
    payload:{name:'Sales',password:sellerPassword,email,salesProfileId:'3'}});
  assert.equal(created.status,201);
  const cookie=await crm.login(email,sellerPassword);
  const save=(revision,state)=>crm.request('/api/crm/state',{cookie,method:'PUT',payload:{revision,state}});
  const report=async()=>await (await crm.request(route,{cookie:admin})).json();
  const next={...state,tracto_sales_documents_v1:JSON.stringify([{id:'q',quoteOnly:true,quote:{date:'2026-03-01'}}]),
    tracto_demo_activities:JSON.stringify([{callId:'1',recordId:901,text:'private'}])};
  assert.equal((await save(7,next)).status,200);
  assert.equal((await save(7,next)).status,409);
  const sent={...next,tracto_sales_documents_v1:JSON.stringify([{id:'q',quoteOnly:true,quote:{sentAt:'2026-03-01'}}])};
  assert.equal((await save(8,sent)).status,200);
  assert.equal((await save(9,sent)).status,200);
  assert.equal((await save(10,{...sent,tracto_sales_documents_v1:JSON.stringify([{id:'q',quote:{sentAt:'2026-03-01',convertedAt:'2026-03-01'}}])})).status,200);
  const {profiles}=await report();
  assert.deepEqual(Object.keys(profiles),['3']);
  for(const field of ['calls','offers','sent','orders'])assert.equal(profiles[3][field],1,field);
  assert.equal(JSON.stringify(profiles).includes('private'),false);
});
