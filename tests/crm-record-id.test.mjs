import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = new URL('../public/crm-record-id.js', import.meta.url);

function generate(crypto) {
  const module = readFileSync(source, 'utf8');
  return runInNewContext(module + '\ncrmRecordId()', { crypto });
}

test('CRM record IDs use the native UUID generator when available', () => {
  const expected = '2a4feb03-7745-4321-8e01-95e422759acc';
  assert.equal(generate({ randomUUID: () => expected }), expected);
});

test('CRM record IDs keep the UUIDv4 format over ordinary HTTP', () => {
  const id = generate({ getRandomValues: webcrypto.getRandomValues.bind(webcrypto) });
  assert.match(id, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-)4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  const fixed = generate({ getRandomValues: bytes => bytes.fill(0xff) });
  assert.equal(fixed, 'ffffffff-ffff-4fff-bfff-ffffffffffff');
});
