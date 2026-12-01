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

test('route changes focus the new heading and leave a newly opened dialog in control', () => {
  const handlers = {};
  const frames = [];
  const calls = [];
  const location = { hash: '#crm/settings' };
  const heading = { focus(options) { calls.push(options.preventScroll); } };
  let modalOpen = false;
  let hasHeading = true;
  const main = { focus() { calls.push('main'); } };

  runInNewContext(navigation, {
    location,
    document: {
      addEventListener() {},
      getElementById: () => main,
      querySelector: selector => {
        if (selector === 'dialog[open]') return modalOpen ? {} : null;
        return selector === '#crm-main h1' && hasHeading ? heading : null;
      },
    },
    window: { addEventListener(type, handler) { handlers[type] = handler; } },
    requestAnimationFrame: callback => frames.push(callback),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  });

  handlers.hashchange();
  assert.equal(calls.length, 0);
  assert.equal(frames.length, 1);
  frames.shift()();
  assert.equal(heading.tabIndex, -1);
  assert.deepEqual(calls, [true]);

  location.hash = '#crm/campaigns';
  handlers.hashchange();
  modalOpen = true;
  frames.shift()();
  assert.deepEqual(calls, [true]);

  modalOpen = false;
  handlers.hashchange();
  location.hash = '#crm/orders';
  frames.shift()();
  assert.deepEqual(calls, [true]);

  hasHeading = false;
  handlers.hashchange();
  frames.shift()();
  assert.deepEqual(calls, [true, 'main']);
});
