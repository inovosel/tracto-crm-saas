import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sqliteDirectory } from './storage.mjs';

function assertMissing(file, message) {
  try {
    lstatSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw new Error(message);
}

function verifyAndClearSessions(file) {
  const copy = new DatabaseSync(file);
  try {
    copy.exec('PRAGMA trusted_schema=OFF');
    const check = copy.prepare('PRAGMA integrity_check').all();
    if (check.length !== 1 || check[0].integrity_check !== 'ok') {
      throw new Error('Integritet baze nije potvrđen.');
    }
    const tables = copy.prepare("SELECT count(*) AS count FROM sqlite_schema WHERE type='table' AND name IN ('snapshot','users','sessions')").get();
    if (tables.count !== 3) throw new Error('Kopija nema shemu TRACTO CRM baze.');
    copy.prepare('SELECT email, salt, hash FROM users LIMIT 0').all();
    copy.prepare('SELECT token, email, expires FROM sessions LIMIT 0').all();
    const snapshot = copy.prepare('SELECT revision, state FROM snapshot WHERE id=1').get();
    const state = snapshot && JSON.parse(snapshot.state);
    if (!Number.isSafeInteger(snapshot?.revision) || snapshot.revision < 0 ||
        !state || typeof state !== 'object' || Array.isArray(state)) {
      throw new Error('Kopija nema valjano poslovno stanje.');
    }
    copy.exec('PRAGMA secure_delete=ON; DELETE FROM sessions');
  } finally {
    copy.close();
  }
}

function copyDatabase(source, destination) {
  const temporary = mkdtempSync(join(dirname(destination), '.tracto-sqlite-'));
  try {
    const staged = join(temporary, 'copy.sqlite');
    const database = new DatabaseSync(source, { readOnly: true });
    try {
      database.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF');
      database.prepare('VACUUM INTO ?').run(staged);
    } finally {
      database.close();
    }
    verifyAndClearSessions(staged);
    chmodSync(staged, 0o600);
    linkSync(staged, destination);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

const [command, file, ...extra] = process.argv.slice(2);

try {
  if (process.env.DB_BACKEND === 'postgres') {
    throw new Error('Ovaj je alat za SQLite. Za PostgreSQL koristi pg_dump i pg_restore.');
  }
  if (!file || extra.length || !['create', 'restore'].includes(command)) {
    throw new Error('Uporaba: node db-backup.mjs create|restore PUTANJA_DO_KOPIJE');
  }
  const dataDirectory = sqliteDirectory();
  const database = join(dataDirectory, 'crm.sqlite');
  const backup = resolve(file);
  if (command === 'create') {
    assertMissing(backup, 'Datoteka sigurnosne kopije već postoji.');
    copyDatabase(database, backup);
    console.log('SQLite kopija je izrađena i provjerena.');
  } else {
    mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      assertMissing(database + suffix, 'Obnova zahtijeva prazan odredišni SQLite direktorij.');
    }
    copyDatabase(backup, database);
    console.log('SQLite kopija je obnovljena. Korisnici se trebaju ponovno prijaviti.');
  }
} catch (error) {
  console.error('SQLite kopija ili obnova nije dovršena. ' + error.message);
  process.exitCode = 1;
}
