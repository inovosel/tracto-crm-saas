import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createAccounts } from '../accounts.mjs';
import { createSqliteStorage } from '../storage.mjs';

const root = new URL('../', import.meta.url);

function psql(query) {
  const result = spawnSync('psql', ['-XqAtw', '-v', 'ON_ERROR_STOP=1', '-c', query], {
    encoding: 'utf8', timeout: 5000,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.trim();
}

function migrate(file, ...options) {
  return spawnSync(process.execPath, ['migrate-postgres.mjs', ...options, file], {
    cwd: root, encoding: 'utf8', timeout: 15_000,
  });
}

async function startCrm(t) {
  const directory = mkdtempSync(join(tmpdir(), 'tracto-pg-unused-'));
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: {
      ...process.env, DB_BACKEND: 'postgres', PORT: String(port), APP_URL: origin,
      ADMIN_EMAIL: '', ADMIN_PASSWORD: '', DATA_DIR: directory,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(child, 'exit');
  let timer;
  t.after(async () => {
    child.kill();
    await exited;
    rmSync(directory, { recursive: true, force: true });
  });
  try {
    await Promise.race([
      once(child.stdout, 'data'),
      exited.then(([code]) => { throw new Error('CRM stopped before starting: ' + code); }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('CRM startup timeout')), 7000); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  assert.equal(existsSync(join(directory, 'crm.sqlite')), false, 'PostgreSQL must not open a SQLite database');
  return (path, options = {}) => fetch(origin + path, {
    ...options, redirect: 'manual', headers: { Origin: origin, ...options.headers },
  });
}

test('PostgreSQL rehearsal rolls back failures and serves migrated CRM data', { timeout: 25_000 }, async t => {
  assert.ok(process.env.PGHOST && process.env.PGDATABASE && process.env.PGUSER,
    'Set PGHOST, PGDATABASE and PGUSER for a disposable, empty PostgreSQL database.');
  const directory = mkdtempSync(join(tmpdir(), 'tracto-pg-fixture-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'crm.sqlite');
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE sessions(token TEXT PRIMARY KEY,email TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE snapshot(id INTEGER PRIMARY KEY,revision INTEGER NOT NULL,state TEXT NOT NULL);
  `);
  const state = JSON.stringify({
    tracto_demo_leads: JSON.stringify([{ id: 71, name: 'Županija\tA\r\n\\.', sellerId: '2' }]),
    tracto_crm_products_v1: JSON.stringify([{id:7,sku:'0007',erp:[{name:'productCode',value:'0007'}]}]),
  });
  db.prepare('INSERT INTO snapshot VALUES (1,23,?)').run(state);
  const storage = createSqliteStorage(db, {
    adminEmail: 'pilot-admin@example.test', adminPassword: 'synthetic admin password',
  });
  const accounts = createAccounts(storage);
  const actor = db.prepare("SELECT id FROM users WHERE role='super_admin'").get();
  db.prepare('INSERT INTO crm_export_audit (id,actor_id,revision,occurred_at) VALUES (?,?,?,?)')
    .run('synthetic-export', actor.id, 23, 1730000000000);
  db.prepare('INSERT INTO crm_export_audit (id,actor_id,revision,occurred_at,report) VALUES (?,?,?,?,?)')
    .run('synthetic-report',actor.id,23,1730000000001,JSON.stringify({kind:'orders',format:'csv',rowCount:3}));
  db.prepare('INSERT INTO crm_import_audit (id,actor_id,revision,occurred_at,kind,added,updated) VALUES (?,?,?,?,?,?,?)')
    .run('synthetic-import',actor.id,22,1729999999999,'partners',1,2);
  db.prepare('INSERT INTO activity_reads VALUES(?,?,?)').run(actor.id,'synthetic',2);
  const autoId='e'.repeat(64);
  db.prepare('INSERT INTO catalog_auto_images VALUES(?,?,?,?,?,?,?,1)')
    .run('0010',autoId,'image.png','image/png','YWJj',1730000000000,0);
  for(const sku of ['0009','0008'])db.prepare('INSERT INTO catalog_auto_images(sku,checked_at,retry_at) VALUES(?,?,?)')
    .run(sku,1730000000000,1730000000010);
  const mediaId='f'.repeat(64);
  const pdf='%PDF-1.7\nSynthetic fixture\n%%EOF';
  db.prepare('INSERT INTO catalog_media(id,sku,file_name,mime_type,contents,actor_id,imported_at,position) VALUES (?,?,?,?,?,?,?,?)')
    .run(mediaId,'0007','Tehnički list.pdf','application/pdf',Buffer.from(pdf).toString('base64'),actor.id,1730000000000,0);
  db.prepare('INSERT INTO catalog_media_checks(id,checked_at) VALUES (?,?)').run('0007',1730000000000);
  const priceList = {date:'2026-12-02',items:[{grossPrice:'9.85123',productPriceListCurrency:'EUR'}],importedAt:1730000000000};
  db.prepare('INSERT INTO catalog_price_lists(id,reference_date,items,actor_id,imported_at) VALUES (?,?,?,?,?)')
    .run('0007',priceList.date,JSON.stringify(priceList.items),actor.id,priceList.importedAt);
  const seller = await accounts.addSeller(actor, {
    name: 'Čaša \tSkladište\r\n\\.', email: 'pilot-seller@example.test', password: 'synthetic seller password', salesProfileId: '2',
  });
  await accounts.updateSeller(actor, seller.id, { active: false });
  const googleSubject = 'a'.repeat(64);
  await storage.transaction(async transaction => {
    assert.equal(await accounts.changeGoogleLink(transaction, await accounts.googleAccount(actor.id, transaction), googleSubject), true);
  });
  const accessEvent = { id:'synthetic-login', account_id:actor.id, action:'login', occurred_at:1729999999990 };
  db.prepare('INSERT INTO account_session_audit VALUES (?,?,?,?)').run(...Object.values(accessEvent));
  const sourceUsers = db.prepare('SELECT * FROM users ORDER BY email').all().map(row => ({ ...row }));
  const sourceAudit = db.prepare('SELECT * FROM seller_account_audit ORDER BY id').all().map(row => ({ ...row }));

  db.exec('PRAGMA foreign_keys=OFF');
  db.prepare('UPDATE seller_account_audit SET actor_id=? WHERE id=1').run('nonexistent');
  const rejected = migrate(file);
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /PostgreSQL/);
  assert.equal(psql("SELECT to_regnamespace('tracto') IS NULL"), 't');
  db.prepare('UPDATE seller_account_audit SET actor_id=? WHERE id=1').run(actor.id);

  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run('synthetic-session', seller.email, Date.now() + 60_000);
  const liveCopy = migrate(file);
  assert.notEqual(liveCopy.status, 0);
  assert.match(liveCopy.stderr, /bez aktivnih sesija/);
  const backupFile = join(directory, 'backup.sqlite');
  const backup = spawnSync(process.execPath, ['db-backup.mjs', 'create', backupFile], {
    cwd: root, env: { ...process.env, DB_BACKEND: 'sqlite', DATA_DIR: directory }, encoding: 'utf8', timeout: 5000,
  });
  assert.equal(backup.status, 0, backup.stderr || backup.error?.message);
  assert.equal(db.prepare('SELECT count(*) AS count FROM sessions').get().count, 1);

  const result = migrate(backupFile);
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  assert.match(result.stdout, /2 računa/);
  const snapshot = JSON.parse(psql('SELECT row_to_json(snapshot) FROM tracto.snapshot'));
  assert.deepEqual(snapshot, { id: 1, revision: 23, state });
  assert.deepEqual(JSON.parse(psql('SELECT json_agg(users ORDER BY email) FROM tracto.users')), sourceUsers);
  assert.deepEqual(JSON.parse(psql('SELECT json_agg(a ORDER BY id) FROM tracto.seller_account_audit a')), sourceAudit);
  assert.deepEqual(JSON.parse(psql('SELECT row_to_json(a) FROM tracto.account_session_audit a')), accessEvent);
  assert.equal(psql('SELECT count(*) FROM tracto.sessions'), '0');
  assert.equal(psql('SELECT occurrences FROM tracto.activity_reads'),'2');
  assert.equal(psql("SELECT checked_at FROM tracto.catalog_media_checks WHERE id='0007'"),'1730000000000');

  const checked = migrate(backupFile, '--verify');
  assert.equal(checked.status, 0, checked.stderr || checked.error?.message);
  assert.match(checked.stdout, /sadržaj.*podudara/);

  psql(`UPDATE tracto.users SET name='synthetic wrong name' WHERE email='pilot-seller@example.test'`);
  const mismatch = migrate(backupFile, '--verify');
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /ne podudara/);
  assert.doesNotMatch(mismatch.stderr + mismatch.stdout, /synthetic wrong name|pilot-seller|Čaša/);
  assert.equal(psql(`SELECT name FROM tracto.users WHERE email='pilot-seller@example.test'`), 'synthetic wrong name');
  psql(`UPDATE tracto.users SET name=convert_from(decode('${Buffer.from(seller.name).toString('hex')}','hex'),'UTF8')
    WHERE email='pilot-seller@example.test'`);

  psql(`INSERT INTO tracto.sessions VALUES ('health-check-token','pilot-seller@example.test',1)`);
  const unexpectedSession = migrate(backupFile, '--verify');
  assert.equal(unexpectedSession.status, 1);
  assert.match(unexpectedSession.stderr, /ne podudara/);
  assert.doesNotMatch(unexpectedSession.stderr + unexpectedSession.stdout, /health-check-token/);
  psql('DELETE FROM tracto.sessions');
  assert.equal(migrate(backupFile, '--verify').status, 0);
  assert.notEqual(migrate(backupFile).status, 0);
  assert.equal(psql('SELECT count(*) FROM tracto.users'), '2');
  assert.equal(psql("SELECT nextval(pg_get_serial_sequence('tracto.seller_account_audit','id'))"), String(sourceAudit.at(-1).id + 1));

  const request = await startCrm(t);
  async function login(email, password, expected = 303) {
    const response = await request('/login', { method: 'POST', body: new URLSearchParams({ email, password }) });
    assert.equal(response.status, expected);
    return response.headers.get('set-cookie')?.split(';')[0];
  }
  function api(path, cookie, method = 'GET', payload) {
    return request(path, {
      method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
  }
  const admin = await login('pilot-admin@example.test', 'synthetic admin password');
  const accountHistory = await (await api('/api/admin/account-activity', admin)).json();
  assert.ok(accountHistory.activity.some(entry => entry.action === accessEvent.action && entry.occurredAt === accessEvent.occurred_at));
  const date = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zagreb',year:'numeric',month:'2-digit',day:'2-digit'})
    .format(accessEvent.occurred_at);
  const cursor = Buffer.from(JSON.stringify([accessEvent.occurred_at+1,0,accessEvent.id])).toString('base64url');
  const filteredHistory = await (await api(
    `/api/admin/account-activity?action=login&from=${date}&to=${date}&cursor=${cursor}`,admin)).json();
  assert.deepEqual(filteredHistory,{
    activity:[{action:'login',actorName:'Administrator',accountName:'Administrator',occurredAt:accessEvent.occurred_at}],
    nextCursor:null,
  });
  await login(seller.email, 'synthetic seller password', 401);
  const initial = await (await api('/api/crm/state', admin)).json();
  assert.equal(initial.revision, 23);
  assert.deepEqual(initial.state, JSON.parse(state));
  assert.deepEqual(await (await api('/api/crm/catalog-price-list?id=7',admin)).json(),{priceList});
  assert.deepEqual(initial.catalogMedia,[{id:mediaId,sku:'0007',fileName:'Tehnički list.pdf',mimeType:'application/pdf'},
    {id:autoId,sku:'0010',fileName:'image.png',mimeType:'image/png'}]);
  const downloaded=await api('/api/crm/catalog-media/'+mediaId,admin);
  assert.match(downloaded.headers.get('content-disposition'),/^attachment;/);
  assert.equal(await downloaded.text(),pdf);
  const migratedHistory = await (await api('/api/admin/crm-exports', admin)).json();
  assert.deepEqual(migratedHistory.exports, [
    {actorName:'Administrator',occurredAt:1730000000001,kind:'orders',format:'csv',rowCount:3},
    {actorName:'Administrator',revision:23,occurredAt:1730000000000},
  ]);
  const migratedImports = await (await api('/api/admin/crm-imports', admin)).json();
  assert.deepEqual(migratedImports.imports, [
    {actorName:'Administrator',revision:22,occurredAt:1729999999999,kind:'partners',added:1,updated:2},
  ]);
  const sellerPath = '/api/admin/sellers/' + seller.id;
  assert.equal((await api(sellerPath, admin, 'PATCH', { active: true })).status, 200);
  const session = await login(seller.email, 'synthetic seller password');
  const sellerState = await (await api('/api/crm/state', session)).json();
  assert.deepEqual(await (await api('/api/crm/catalog-price-list?id=7',session)).json(),{priceList});
  assert.equal((await api('/api/crm/catalog-price-list',session,'POST',{id:7,date:'2026-12-02'})).status,403);
  assert.deepEqual(sellerState.account, { name: seller.name, role: 'seller', salesProfileId: '2' });
  assert.equal(sellerState.canManageAccounts, false);
  assert.equal((await api('/api/admin/sellers', session)).status, 403);
  assert.equal((await api('/api/admin/account-activity', session)).status, 403);
  const updated = { revision: 23, state: { ...initial.state, tracto_demo_activities: '[]' } };
  const concurrent = await Promise.all([
    api('/api/crm/state', session, 'PUT', updated), api('/api/crm/state', admin, 'PUT', updated),
  ]);
  assert.deepEqual(concurrent.map(response => response.status).sort(), [200, 409]);
  assert.equal((await api(sellerPath, admin, 'PATCH', { email: 'changed@example.test' })).status, 200);
  assert.equal((await api('/api/crm/state', session)).status, 401);
  const renamed = await login('changed@example.test', 'synthetic seller password');
  assert.equal((await api('/api/crm/state', renamed)).status, 200);
  const copy = await api('/api/crm/exports', renamed, 'POST');
  assert.equal(copy.status, 200);
  assert.deepEqual(await copy.json(), { format: 'tracto-crm-v1', state: updated.state });
  const history = await (await api('/api/admin/crm-exports', admin)).json();
  assert.deepEqual(history.exports.map(row => [row.actorName,row.revision]), [[seller.name,24], ['Administrator',undefined], ['Administrator',23]]);
  assert.equal(psql('SELECT revision FROM tracto.snapshot'), '24');
  assert.equal((await api('/logout', renamed, 'POST')).status, 303);
  const accountActivity = await (await api('/api/admin/account-activity', admin)).json();
  assert.equal(accountActivity.activity.filter(entry => entry.accountName === seller.name && entry.action === 'logout').length, 1);
  assert.deepEqual(JSON.parse(psql('SELECT json_agg(action ORDER BY id) FROM tracto.seller_account_audit')),
    [...sourceAudit.map(entry => entry.action), 'reactivated', 'updated']);
});
