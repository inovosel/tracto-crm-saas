import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createAccounts } from '../accounts.mjs';

const root = new URL('../', import.meta.url);

function psql(query) {
  const result = spawnSync('psql', ['-XqAtw', '-v', 'ON_ERROR_STOP=1', '-c', query], {
    encoding: 'utf8', timeout: 5000,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.trim();
}

function migrate(file) {
  return spawnSync(process.execPath, ['migrate-postgres.mjs', file], {
    cwd: root, encoding: 'utf8', timeout: 15_000,
  });
}

test('PostgreSQL rehearsal rolls back failures and preserves the SQLite snapshot and accounts', { timeout: 25_000 }, t => {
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
  const state = JSON.stringify({ tracto_demo_leads: JSON.stringify([{ id: 71, name: 'Županija\tA\r\n\\.', sellerId: '2' }]) });
  db.prepare('INSERT INTO snapshot VALUES (1,23,?)').run(state);
  const accounts = createAccounts(db, { adminEmail: 'pilot-admin@example.test', adminPassword: 'synthetic admin password' });
  const actor = db.prepare("SELECT id FROM users WHERE role='super_admin'").get();
  const seller = accounts.addSeller(actor, {
    name: 'Čaša \tSkladište\r\n\\.', email: 'pilot-seller@example.test', password: 'synthetic seller password', salesProfileId: '2',
  });
  accounts.updateSeller(actor, seller.id, { active: false });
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
    cwd: root, env: { ...process.env, DATA_DIR: directory }, encoding: 'utf8', timeout: 5000,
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
  assert.equal(psql('SELECT count(*) FROM tracto.sessions'), '0');
  assert.notEqual(migrate(backupFile).status, 0);
  assert.equal(psql('SELECT count(*) FROM tracto.users'), '2');
  assert.equal(psql("SELECT nextval(pg_get_serial_sequence('tracto.seller_account_audit','id'))"), '4');
});
