import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function load(filename, globals = {}) {
  const source = readFileSync(new URL('../public/' + filename, import.meta.url), 'utf8');
  const context = createContext({
    document: { addEventListener() {} },
    catalogIndex: new Map(),
    baseProducts: [],
    products: [],
    readStore: () => [],
    render() {},
    ...globals,
  });
  context.window = context;
  if (filename !== 'crm-spreadsheets.js') {
    runInContext(readFileSync(new URL('../public/crm-spreadsheets.js', import.meta.url), 'utf8'), context);
  }
  runInContext(source, context);
  return context;
}

test('partner import reconciles a formatted OIB without treating it as a conflicting identifier', () => {
  const { TractoFlexImport } = load('crm-flex-import.js');
  const existing = { id: 9, name: 'Ogledna tvrtka', oib: '1234-567 8901', email: 'info@example.test', phone: '0001' };
  const mapping = { name: 0, oib: 1, email: 2, phone: 3 };
  const [update] = TractoFlexImport.prepare(
    [['Ogledna tvrtka', '12345678901', '', '0002']], mapping, [existing], true,
  );
  assert.equal(update.action, 'Ažuriraj');
  assert.equal(update.target.id, 9);
  assert.equal(update.changes.phone, '0002');
  assert.ok(!Object.hasOwn(update.changes, 'email'));

  const [conflict] = TractoFlexImport.prepare(
    [['Ogledna tvrtka', '12345678902', 'info@example.test', '0003']], mapping, [existing], true,
  );
  assert.equal(conflict.action, 'Preskoči');
  assert.match(conflict.error, /Različit OIB/);
});

test('product import retains leading zeros, skips duplicate codes, and respects the overwrite option', () => {
  const { TractoProductImport } = load('crm-product-import.js');
  const existing = { id: 3, sku: '0007', name: 'Ogledni artikl', price: 10 };
  const input = [['0007', '', '12,50'], ['0007', '', '19']];
  const mapping = { sku: 0, name: 1, price: 2 };

  const defaultPreview = TractoProductImport.prepare(input, mapping, [existing]);
  assert.equal(defaultPreview[0].record.sku, '0007');
  assert.equal(defaultPreview[0].action, 'Bez promjene');
  assert.equal(defaultPreview[1].action, 'Preskoči');

  const [overwrite] = TractoProductImport.prepare(input, mapping, [existing], true);
  assert.equal(overwrite.action, 'Ažuriraj');
  assert.equal(overwrite.target.id, 3);
  assert.equal(overwrite.changes.price, 12.5);
  assert.ok(!Object.hasOwn(overwrite.changes, 'name'));
});

test('an unconfirmed import retains the preview and retry does not queue another batch', async () => {
  const first = Promise.withResolvers();
  const results = [first.promise, Promise.resolve(true)];
  const { TractoSpreadsheets } = load('crm-spreadsheets.js', {
    crmStore: { flush: () => results.shift() },
  });
  const messages = [];
  const accepted = [];
  let writes = 0;
  const importer = TractoSpreadsheets.importCommit(
    message => messages.push(message),
    summary => accepted.push(summary),
  );
  const plan = () => ({ write: () => { writes++; }, added: 1, updated: 2 });
  const saving = importer.confirm(plan);
  assert.equal(importer.locked, true);
  assert.equal(importer.saving, true);
  await importer.confirm(plan);
  assert.equal(writes, 1);
  assert.deepEqual(accepted, []);

  first.resolve(false);
  await saving;
  assert.equal(importer.saving, false);
  assert.equal(importer.locked, true);
  assert.match(messages.at(-1), /nije potvrđeno/);
  await importer.confirm(plan);
  assert.equal(writes, 1);
  assert.equal(importer.locked, false);
  assert.equal(accepted[0].added, 1);
  assert.equal(accepted[0].updated, 2);
});
