import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { postgresSchema, postgresWriteLock } from './postgres-schema.mjs';

const schema = `
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '5s';
${postgresWriteLock};
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
  ) THEN
    RAISE EXCEPTION 'Target database is not empty';
  END IF;
END
$$;
CREATE SCHEMA tracto;
${postgresSchema}`;

function loadBackup(file) {
  const db = new DatabaseSync(resolve(file), { readOnly: true });
  try {
    db.exec('PRAGMA trusted_schema=OFF; BEGIN');
    if (!db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'sales_profile_id')) {
      throw new Error('Otvori staru kopiju u trenutačnoj SQLite verziji CRM-a pa izradi novu kopiju.');
    }
    if (db.prepare('SELECT 1 FROM sessions LIMIT 1').get()) {
      throw new Error('Izradi SQLite sigurnosnu kopiju bez aktivnih sesija.');
    }
    const snapshot = db.prepare('SELECT id, revision, state FROM snapshot').all();
    let state;
    try {
      if (snapshot.length === 1 && typeof snapshot[0].state === 'string') state = JSON.parse(snapshot[0].state);
    } catch {
      throw new Error('SQLite kopija nema valjano poslovno stanje.');
    }
    if (snapshot[0]?.id !== 1 || !Number.isSafeInteger(snapshot[0].revision) || snapshot[0].revision < 0 ||
        !state || typeof state !== 'object' || Array.isArray(state) ||
        Object.values(state).some(value => typeof value !== 'string')) {
      throw new Error('SQLite kopija nema valjano poslovno stanje.');
    }
    const users = db.prepare('SELECT id,email,name,salt,hash,role,active,sales_profile_id FROM users').all();
    if (!users.some(user => user.role === 'super_admin' && user.active === 1)) {
      throw new Error('SQLite kopija nema aktivan račun super administratora.');
    }
    const auditQuery = db.prepare('SELECT id,actor_id,seller_id,action,occurred_at FROM seller_account_audit');
    auditQuery.setReadBigInts(true);
    let exports = [];
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='crm_export_audit'").get()) {
      const hasReport = db.prepare('PRAGMA table_info(crm_export_audit)').all().some(column=>column.name==='report');
      const exportQuery = db.prepare('SELECT id,actor_id,revision,occurred_at,'+
        (hasReport?'report':'NULL AS report')+' FROM crm_export_audit');
      exportQuery.setReadBigInts(true);
      exports = exportQuery.all();
    }
    let imports = [];
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='crm_import_audit'").get()) {
      const importQuery = db.prepare('SELECT id,actor_id,revision,occurred_at,kind,added,updated FROM crm_import_audit');
      importQuery.setReadBigInts(true);
      imports = importQuery.all();
    }
    let accountSessions = [];
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='account_session_audit'").get()) {
      const sessionQuery = db.prepare('SELECT id,account_id,action,occurred_at FROM account_session_audit');
      sessionQuery.setReadBigInts(true);
      accountSessions = sessionQuery.all();
    }
    return { snapshot, users, audit: auditQuery.all(), exports, imports, accountSessions };
  } finally {
    db.close();
  }
}

function copyValue(value) {
  if (value === null) return '\\N';
  const text = String(value);
  if (text.includes('\0')) throw new Error('SQLite kopija sadrži znak koji PostgreSQL ne može spremiti.');
  return text.replaceAll('\\', '\\\\').replaceAll('\t', '\\t').replaceAll('\n', '\\n').replaceAll('\r', '\\r');
}

function tableCopy(table, columns, rows) {
  const payload = rows.map(row => columns.map(column => copyValue(row[column])).join('\t'));
  return [`COPY tracto.${table} (${columns.join(',')}) FROM STDIN;`, ...payload, '\\.', ''].join('\n');
}

const [file, ...extra] = process.argv.slice(2);
try {
  if (!file || extra.length || !process.env.PGDATABASE || !process.env.PGUSER || !process.env.PGHOST) {
    throw new Error('Postavi PGHOST, PGDATABASE i PGUSER za praznu probnu PostgreSQL bazu i zadaj SQLite kopiju.');
  }
  const { snapshot, users, audit, exports, imports, accountSessions } = loadBackup(file);
  const sql = [
    schema,
    tableCopy('snapshot', ['id', 'revision', 'state'], snapshot),
    tableCopy('users', ['id', 'email', 'name', 'salt', 'hash', 'role', 'active', 'sales_profile_id'], users),
    tableCopy('seller_account_audit', ['id', 'actor_id', 'seller_id', 'action', 'occurred_at'], audit),
    tableCopy('account_session_audit', ['id', 'account_id', 'action', 'occurred_at'], accountSessions),
    tableCopy('crm_export_audit', ['id', 'actor_id', 'revision', 'occurred_at', 'report'], exports),
    tableCopy('crm_import_audit', ['id', 'actor_id', 'revision', 'occurred_at', 'kind', 'added', 'updated'], imports),
    `SELECT setval(pg_get_serial_sequence('tracto.seller_account_audit', 'id'), COALESCE(MAX(id), 1), COUNT(*) > 0)
     FROM tracto.seller_account_audit;
     COMMIT;`,
  ].join('\n');
  const importResult = spawnSync('psql', ['-Xqw', '-v', 'ON_ERROR_STOP=1', '-f', '-'], {
    env: { ...process.env, PGCLIENTENCODING: 'UTF8', PGCONNECT_TIMEOUT: '5' },
    input: sql,
    stdio: ['pipe', 'ignore', 'ignore'],
  });
  if (importResult.error?.code === 'ENOENT') throw new Error('Instaliraj PostgreSQL klijent psql i dodaj ga u PATH.');
  if (importResult.status !== 0) {
    throw new Error('PostgreSQL prijenos nije potvrđen. Provjeri vezu, ovlasti, praznu ciljnu bazu i integritet kopije.');
  }
  console.log(`Uvezeno je poslovno stanje revizije ${snapshot[0].revision}, ${users.length} računa i ${audit.length + exports.length + imports.length + accountSessions.length} audit zapisa.`);
} catch (error) {
  console.error('Probna migracija na PostgreSQL nije dovršena. ' + error.message);
  process.exitCode = 1;
}
