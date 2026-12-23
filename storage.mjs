import { mkdirSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initialAdministrator, initializeSqliteAccounts } from './accounts.mjs';
import { postgresSchema, postgresWriteLock } from './postgres-schema.mjs';

const readinessQuery = 'SELECT 1 FROM snapshot WHERE id=1';

export function createSqliteStorage(database, credentials) {
  database.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,email TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS partner_sync (id INTEGER PRIMARY KEY CHECK(id=1), job TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS partner_evidence (
      partner_key TEXT PRIMARY KEY NOT NULL, checked_at BIGINT NOT NULL,
      invoice_count INTEGER NOT NULL, last_date TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS erp_gate (
      id INTEGER PRIMARY KEY CHECK(id=1), reason TEXT NOT NULL, next_at BIGINT NOT NULL, active TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS erp_calls (
      id TEXT PRIMARY KEY NOT NULL, operation TEXT NOT NULL, started_at BIGINT NOT NULL,
      duration_ms INTEGER, http_status INTEGER, outcome TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS erp_calls_recent ON erp_calls(started_at);
    CREATE TABLE IF NOT EXISTS snapshot(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,state TEXT NOT NULL);
    INSERT OR IGNORE INTO snapshot VALUES (1,0,'{}');
  `);
  initializeSqliteAccounts(database, credentials);
  database.exec(`
    CREATE TABLE IF NOT EXISTS crm_export_audit (
      id TEXT PRIMARY KEY NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id),
      revision INTEGER NOT NULL CHECK (revision >= 0),
      occurred_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS crm_export_audit_recent ON crm_export_audit(occurred_at DESC,id DESC);
    CREATE TABLE IF NOT EXISTS seller_daily_activity (
      day TEXT NOT NULL, profile_id TEXT NOT NULL, totals TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY(day,profile_id)
    );
    CREATE TABLE IF NOT EXISTS crm_import_audit (
      id TEXT PRIMARY KEY NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id),
      revision INTEGER NOT NULL CHECK (revision > 0),
      occurred_at INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('catalog', 'partners')),
      added INTEGER NOT NULL CHECK (added >= 0),
      updated INTEGER NOT NULL CHECK (updated >= 0),
      CHECK (added + updated BETWEEN 1 AND 10000)
    );
    CREATE INDEX IF NOT EXISTS crm_import_audit_recent ON crm_import_audit(occurred_at DESC,id DESC);
    CREATE TABLE IF NOT EXISTS activity_reads (
      account_id text PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      marker text NOT NULL,
      occurrences integer NOT NULL
    );
    CREATE TABLE IF NOT EXISTS catalog_media (
      id TEXT PRIMARY KEY NOT NULL,
      sku TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png','image/jpeg','image/webp','application/pdf')),
      contents TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id),
      imported_at INTEGER NOT NULL,
      position INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS catalog_media_sku ON catalog_media(sku,imported_at,position,id);
    CREATE TABLE IF NOT EXISTS catalog_media_checks (
      id TEXT PRIMARY KEY NOT NULL,
      checked_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS catalog_auto_images (
      sku text PRIMARY KEY NOT NULL,
      id text UNIQUE,
      file_name text,
      mime_type text CHECK (mime_type IN ('image/png','image/jpeg','image/webp')),
      contents text,
      checked_at bigint NOT NULL,
      retry_at bigint NOT NULL,
      from_invoice integer NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS catalog_price_lists (
      id TEXT PRIMARY KEY NOT NULL,
      reference_date TEXT NOT NULL,
      items TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id),
      imported_at INTEGER NOT NULL
    );
  `);

  database.exec('BEGIN IMMEDIATE');
  try {
    if (!database.prepare('PRAGMA table_info(crm_export_audit)').all().some(column=>column.name==='report')) {
      database.exec('ALTER TABLE crm_export_audit ADD COLUMN report TEXT');
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }

  const queries = {
    get: (sql, ...params) => database.prepare(sql).get(...params),
    all: (sql, ...params) => database.prepare(sql).all(...params),
    run: (sql, ...params) => database.prepare(sql).run(...params).changes,
  };
  let queue = Promise.resolve();
  function enqueue(operation) {
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  }
  return {
    emailKey: column => `${column} COLLATE NOCASE`,
    binaryCollation: 'BINARY',
    get: (...args) => enqueue(() => queries.get(...args)),
    all: (...args) => enqueue(() => queries.all(...args)),
    isReady: () => enqueue(() => Boolean(queries.get(readinessQuery))),
    transaction: operation => enqueue(async () => {
      database.exec('BEGIN IMMEDIATE');
      try {
        const result = await operation(queries);
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    }),
  };
}

function postgresQueries(client) {
  function query(sql, ...params) {
    let index = 0;
    const text = params.length ? sql.replaceAll('?', () => '$' + ++index) : sql;
    return client.query(text, params);
  }
  return {
    get: async (...args) => (await query(...args)).rows[0],
    all: async (...args) => (await query(...args)).rows,
    run: async (...args) => (await query(...args)).rowCount,
  };
}

async function createPostgresStorage(credentials) {
  if (!process.env.PGHOST || !process.env.PGDATABASE || !process.env.PGUSER) {
    throw new Error('Za PostgreSQL postavi PGHOST, PGDATABASE i PGUSER.');
  }
  const { Pool } = await import('pg');
  const pool = new Pool({ options: '-c search_path=pg_catalog,tracto', connectionTimeoutMillis: 5000 });
  pool.on('error', () => console.error('Prekinuta je neaktivna veza s PostgreSQL bazom.'));
  const store = {
    ...postgresQueries(pool),
    async isReady() {
      const result = await pool.query({ text: readinessQuery, query_timeout: 2000 });
      return result.rows.length > 0;
    },
    emailKey: column => `lower(${column} COLLATE "C")`,
    binaryCollation: '"C"',
    async transaction(operation) {
      const client = await pool.connect();
      let rollbackError;
      try {
        await client.query('BEGIN');
        await client.query(postgresWriteLock);
        const result = await operation(postgresQueries(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (failure) {
          rollbackError = failure;
        }
        throw error;
      } finally {
        client.release(rollbackError);
      }
    },
  };
  try {
    await store.transaction(async db => {
      await db.run(postgresSchema);
      await db.run("INSERT INTO snapshot VALUES (1,0,'{}') ON CONFLICT (id) DO NOTHING");
      if (await db.get('SELECT 1 FROM users LIMIT 1')) return;
      const { id, email, salt, hash } = initialAdministrator(credentials.adminEmail, credentials.adminPassword);
      await db.run(
        "INSERT INTO users (id,email,name,salt,hash,role,active) VALUES (?,?,'Administrator',?,?,'super_admin',1)",
        id, email, salt, hash,
      );
    });
  } catch (error) {
    await pool.end();
    throw error;
  }
  return store;
}

export function sqliteDirectory() {
  const volume = process.env.TRACTO_SQLITE_VOLUME;
  const directory = resolve(process.env.DATA_DIR || volume || './data');
  if (volume) {
    const pathWithinVolume = relative(resolve(volume),directory);
    if (pathWithinVolume === '..' || pathWithinVolume.startsWith(`..${sep}`) || isAbsolute(pathWithinVolume)) {
      throw new Error('DATA_DIR mora biti unutar putanje koja je montirana kao trajni SQLite volumen.');
    }
  }
  return directory;
}

export async function openStorage(credentials) {
  const backend = process.env.DB_BACKEND ?? 'sqlite';
  if (backend === 'postgres') return createPostgresStorage(credentials);
  if (backend !== 'sqlite') throw new Error('DB_BACKEND mora biti sqlite ili postgres.');
  const directory = sqliteDirectory();
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return createSqliteStorage(new DatabaseSync(join(directory, 'crm.sqlite')), credentials);
}
