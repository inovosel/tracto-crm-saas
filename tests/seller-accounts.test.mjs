import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const adminEmail = 'legacy-admin@example.test';
const adminPassword = 'legacy admin test password';
const sellerPassword = 'seller test password';
const resetPassword = 'reset seller test password';
const state = { tracto_demo_leads: '[{"id":901,"name":"Synthetic customer"}]' };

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

async function isolatedCrm(t) {
  const directory = mkdtempSync(join(tmpdir(), 'tracto-account-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const databasePath = join(directory, 'crm.sqlite');
  const { legacySession, orphanSession } = seedLegacyDatabase(databasePath);
  const port = await availablePort();
  const origin = 'http://127.0.0.1:' + port;

  async function start() {
    const child = spawn(process.execPath, ['server.mjs'], {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, DATA_DIR: directory, PORT: String(port), APP_URL: origin, ADMIN_EMAIL: '', ADMIN_PASSWORD: '' },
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
  function request(path, { method = 'GET', cookie, payload, requestOrigin = origin } = {}) {
    return fetch(origin + path, {
      method,
      redirect: 'manual',
      headers: { Origin: requestOrigin, ...(cookie ? { Cookie: cookie } : {}), ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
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
    assert.deepEqual(result.account, { name: 'Administrator', role: 'super_admin' });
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
  assert.deepEqual(seller, { id: seller.id, role: 'seller', name: 'Synthetic seller', email: 'seller@example.test', active: true });
  assert.ok(seller.id);
  assert.equal((await crm.request('/api/crm/state', { cookie: crm.orphanSession })).status, 401);
  assert.equal((await crm.request(endpoint, { method: 'POST', cookie: admin, payload })).status, 409);

  const sellerRoute = endpoint + '/' + seller.id;
  const session = await crm.login(seller.email, sellerPassword);
  for (const [method, route] of [['GET', endpoint], ['POST', endpoint], ['PATCH', sellerRoute], ['DELETE', sellerRoute]]) {
    assert.equal((await crm.request(route, { method, cookie: session })).status, 403);
  }
  response = await crm.request('/api/crm/state', { cookie: session });
  const sellerState = await response.json();
  assert.deepEqual(sellerState.state, state);
  assert.deepEqual(sellerState.account, { name: 'Synthetic seller', role: 'seller' });
  assert.equal(sellerState.canManageAccounts, false);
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
