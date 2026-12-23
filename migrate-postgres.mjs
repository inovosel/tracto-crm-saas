import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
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
    const userColumns = db.prepare('PRAGMA table_info(users)').all();
    if (!userColumns.some(column => column.name === 'sales_profile_id')) {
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
    const googleSubject = userColumns.some(column => column.name === 'google_subject') ? 'google_subject' : 'NULL AS google_subject';
    const users = db.prepare('SELECT id,email,name,salt,hash,role,active,sales_profile_id,' + googleSubject + ' FROM users').all();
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
    const activityReads = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='activity_reads'").get()
      ? db.prepare('SELECT account_id,marker,occurrences FROM activity_reads').all() : [];
    const media = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='catalog_media'").get()
      ? db.prepare('SELECT id,sku,file_name,mime_type,contents,actor_id,imported_at,position FROM catalog_media').all() : [];
    const mediaChecks = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='catalog_media_checks'").get()
      ? db.prepare('SELECT id,checked_at FROM catalog_media_checks').all() : [];
    const autoImages = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='catalog_auto_images'").get()
      ? db.prepare('SELECT sku,id,file_name,mime_type,contents,checked_at,retry_at,from_invoice FROM catalog_auto_images').all() : [];
    const priceLists = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='catalog_price_lists'").get()
      ? db.prepare('SELECT id,reference_date,items,actor_id,imported_at FROM catalog_price_lists').all() : [];
    const profiles = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='sales_profiles'").get()
      ? db.prepare('SELECT id,active FROM sales_profiles ORDER BY id').all() : [];
    const sellerActivity=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='seller_daily_activity'").get()
      ? db.prepare('SELECT day,profile_id,totals,updated_at FROM seller_daily_activity').all() : [];
    return { snapshot, users, profiles, sellerActivity, audit: auditQuery.all(), exports, imports, accountSessions, activityReads, media, mediaChecks, autoImages, priceLists };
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

function migrationTables({ sellerActivity, snapshot, users, profiles, audit, exports, imports, accountSessions, activityReads, media, mediaChecks, autoImages, priceLists }) {
  return [
    ['snapshot', ['id', 'revision', 'state'], snapshot],
    ['seller_daily_activity',['day','profile_id','totals','updated_at'],sellerActivity],
    ['sales_profiles', ['id','active'], profiles],
    ['users', ['id', 'email', 'name', 'salt', 'hash', 'role', 'active', 'sales_profile_id', 'google_subject'], users],
    ['seller_account_audit', ['id', 'actor_id', 'seller_id', 'action', 'occurred_at'], audit],
    ['account_session_audit', ['id', 'account_id', 'action', 'occurred_at'], accountSessions],
    ['crm_export_audit', ['id', 'actor_id', 'revision', 'occurred_at', 'report'], exports],
    ['crm_import_audit', ['id', 'actor_id', 'revision', 'occurred_at', 'kind', 'added', 'updated'], imports],
    ['activity_reads', ['account_id','marker','occurrences'], activityReads],
    ['catalog_media', ['id', 'sku', 'file_name', 'mime_type', 'contents', 'actor_id', 'imported_at', 'position'], media],
    ['catalog_media_checks', ['id', 'checked_at'], mediaChecks],
    ['catalog_auto_images', ['sku','id','file_name','mime_type','contents','checked_at','retry_at','from_invoice'], autoImages],
    ['catalog_price_lists', ['id', 'reference_date', 'items', 'actor_id', 'imported_at'], priceLists],
  ];
}

const psqlEnv = { ...process.env, PGCLIENTENCODING: 'UTF8', PGCONNECT_TIMEOUT: '5' };

function csvRow(columns, row) {
  return columns.map(column => {
    const value = row[column];
    return value === null ? '' : '"' + String(value).replaceAll('"', '""') + '"';
  }).join(',') + '\n';
}

async function verifyParity(tables) {
  const source = createHash('sha256');
  const target = createHash('sha256');
  const args = ['-Xqw', '-v', 'ON_ERROR_STOP=1', '-c', 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'];
  // Both sides use the same CSV representation and order IDs by their UTF-8 bytes.
  for (const [name, columns, rows] of tables) {
    source.update(name + '\n');
    const ordered = rows.map(row => ({ row, key: Buffer.from(String(row[columns[0]])) }));
    ordered.sort((a, b) => Buffer.compare(a.key, b.key));
    for (const { row } of ordered) source.update(csvRow(columns, row));
    args.push('-c', '\\echo ' + name, '-c',
      `COPY (SELECT ${columns.join(',')} FROM tracto.${name} ORDER BY convert_to(${columns[0]}::text, 'UTF8'))
        TO STDOUT WITH (FORMAT csv, FORCE_QUOTE *)`);
  }
  source.update('sessions\n"0"\n');
  args.push('-c', '\\echo sessions', '-c',
    'COPY (SELECT count(*) FROM tracto.sessions) TO STDOUT WITH (FORMAT csv, FORCE_QUOTE *)',
    '-c', 'COMMIT');
  const psql = spawn('psql', args, { env: psqlEnv, stdio: ['ignore', 'pipe', 'ignore'] });
  psql.stdout.on('data', chunk => target.update(chunk));
  const [code] = await once(psql, 'close');
  if (code !== 0) throw new Error('Provjeri vezu i ovlasti čitanja PostgreSQL baze.');
  if (source.digest('hex') !== target.digest('hex')) {
    throw new Error('Sadržaj SQLite kopije ne podudara se s ciljnom PostgreSQL bazom ili tablica sesija nije prazna.');
  }
}

const args = process.argv.slice(2);
const verify = args[0] === '--verify';
const [file, ...extra] = verify ? args.slice(1) : args;
try {
  if (!file || extra.length || !process.env.PGDATABASE || !process.env.PGUSER || !process.env.PGHOST) {
    throw new Error('Postavi PGHOST, PGDATABASE i PGUSER te zadaj SQLite kopiju. Za provjeru nakon prijenosa dodaj --verify prije putanje.');
  }
  const backup = loadBackup(file);
  const tables = migrationTables(backup);
  if (verify) {
    await verifyParity(tables);
    console.log('Provjereni sadržaj SQLite kopije i PostgreSQL baze se podudara. Tablica sesija je prazna.');
  } else {
    const { snapshot, users, audit, exports, imports, accountSessions } = backup;
    const sql = [
      schema,
      ...tables.map(([table, columns, rows]) => tableCopy(table, columns, rows)),
      `SELECT setval(pg_get_serial_sequence('tracto.seller_account_audit', 'id'), COALESCE(MAX(id), 1), COUNT(*) > 0)
       FROM tracto.seller_account_audit;
       COMMIT;`,
    ].join('\n');
    const importResult = spawnSync('psql', ['-Xqw', '-v', 'ON_ERROR_STOP=1', '-f', '-'], {
      env: psqlEnv,
      input: sql,
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    if (importResult.error?.code === 'ENOENT') throw new Error('Instaliraj PostgreSQL klijent psql i dodaj ga u PATH.');
    if (importResult.status !== 0) {
      throw new Error('PostgreSQL prijenos nije potvrđen. Provjeri vezu, ovlasti, praznu ciljnu bazu i integritet kopije.');
    }
    console.log(`Uvezeno je poslovno stanje revizije ${snapshot[0].revision}, ${users.length} računa i ${audit.length + exports.length + imports.length + accountSessions.length} audit zapisa.`);
  }
} catch (error) {
  const detail = error.code === 'ENOENT'
    ? 'Instaliraj PostgreSQL klijent psql i dodaj ga u PATH.'
    : error.message;
  console.error((verify ? 'Provjera prijenosa nije dovršena. ' : 'Probna migracija na PostgreSQL nije dovršena. ') + detail);
  process.exitCode = 1;
}
