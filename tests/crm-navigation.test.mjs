import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const navigation = readFileSync(new URL('../public/crm-navigation.js', import.meta.url), 'utf8');

test('skipping navigation focuses the main landmark without changing the route', () => {
  let click;
  let focused = false;
  let prevented = false;
  const location = { hash: '#crm/settings' };
  const main = { focus() { focused = true; } };

  runInNewContext(navigation, {
    location,
    document: {
      addEventListener(type, handler) { if (type === 'click') click = handler; },
      getElementById(id) { return id === 'crm-main' ? main : null; },
    },
    window: { addEventListener() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  });

  click({
    target: { closest: selector => selector === '[data-crm-skip]' },
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, true);
  assert.equal(focused, true);
  assert.equal(location.hash, '#crm/settings');
});
