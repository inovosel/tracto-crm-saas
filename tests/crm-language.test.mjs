import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = new URL('../public/crm-language.js', import.meta.url);

function setup(saved) {
  const writes = [];
  const labels = [{ dataset: { crmText: 'Postavke' } }];
  const regions = [{}];
  const attributes = [];
  const listeners = new Map();
  const window = {};
  runInNewContext(readFileSync(source, 'utf8'), {
    window,
    localStorage: {
      getItem: () => saved,
      setItem: (key, value) => writes.push([key, value]),
    },
    document: {
      addEventListener: (type, handler) => listeners.set(type, handler),
      querySelectorAll: selector => ({
        '[data-crm-text]': labels, '[data-crm-lang]': regions, '[data-crm-aria]': attributes,
      })[selector] || [],
    },
  });
  return { locale: window.TractoCrmLanguage, writes, labels, regions, listeners };
}

test('CRM language defaults to Croatian and restores valid browser preferences', () => {
  assert.equal(setup(null).locale.current(), 'hr');
  assert.equal(setup('invalid').locale.text('Postavke'), 'Postavke');
  assert.equal(setup('en').locale.text('Postavke'), 'Settings');
  assert.equal(setup('en').locale.text('Neprevedeno'), 'Neprevedeno');
});

test('changing CRM language updates annotated text in place and saves only a local preference', () => {
  const { locale, writes, labels, regions, listeners } = setup(null);
  const change = listeners.get('change');
  const select = { id: 'crm-language', value: 'en' };
  change({ target: select });
  assert.equal(locale.current(), 'en');
  assert.equal(labels[0].textContent, 'Settings');
  assert.equal(regions[0].lang, 'en');
  assert.deepEqual(writes, [['tracto_crm_language', 'en']]);
  select.value = 'hr';
  change({ target: select });
  assert.equal(labels[0].textContent, 'Postavke');
  assert.equal(regions[0].lang, 'hr');
});
