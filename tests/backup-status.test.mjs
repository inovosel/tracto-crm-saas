import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const command = fileURLToPath(new URL('../scripts/check-backup.sh', import.meta.url));

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'tracto backup status ')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return {
    check: (options = []) => spawnSync('bash', [command, 'tracto', root, '1440', ...options], { encoding: 'utf8' }),
    publish(directory, filename = 'crm.sqlite') {
      const backup = join(root, directory);
      mkdirSync(backup);
      const contents = 'disposable archive bytes';
      const archive = join(backup, filename);
      writeFileSync(archive, contents);
      const digest = createHash('sha256').update(contents).digest('hex');
      writeFileSync(join(backup, 'SHA256SUMS'), digest + '  ' + filename + '\n');
      return { backup, archive };
    },
  };
}

test('backup check selects the newest completed backup for the exact instance', t => {
  const { check, publish } = fixture(t);
  publish('tracto-client-20261130T020000Z-aaaa01');
  publish('.pending-tracto-20261130T020000Z-aaaa01');
  assert.match(check().stderr, /Nema dovršene kopije/);
  publish('tracto-20261128T020000Z-aaaa01');
  const { backup } = publish('tracto-20261129T020000Z-aaaa01');
  const checked = check();
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(checked.stdout.trim(), backup);
});

test('backup check fails for an old or damaged newest backup even if an older copy is intact', t => {
  const { check, publish } = fixture(t);
  publish('tracto-20261128T020000Z-aaaa01');
  const { archive } = publish('tracto-20261129T020000Z-aaaa01');
  const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  utimesSync(archive, old, old);
  const stale = check();
  assert.equal(stale.status, 1, stale.stderr);
  assert.match(stale.stderr, /starija/);
  writeFileSync(archive, 'damaged');
  const corrupt = check();
  assert.equal(corrupt.status, 1, corrupt.stderr);
  assert.match(corrupt.stderr, /SHA-256/);
  assert.equal(corrupt.stdout, '');
});

test('backup check validates PostgreSQL when selected', t => {
  const { check, publish } = fixture(t);
  const { backup } = publish('tracto-20261129T020000Z-aaaa01', 'crm.dump');
  const checked = check(['--postgres']);
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(checked.stdout.trim(), backup);
  assert.notEqual(check().status, 0);
});
