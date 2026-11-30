import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function map() {
  const products = new Map([[1,{ cat: 'auto' }],[2,{ cat: 'horeca' }]]);
  const context = createContext({ document: { addEventListener() {} }, findProduct: id => products.get(id) });
  context.window = context;
  for (const file of ['crm-purchase-priority.js','crm-regions.js','crm-lifecycle.js','crm-turnover-map.js']) {
    runInContext(readFileSync(new URL('../public/' + file, import.meta.url), 'utf8'), context, { filename: file });
  }
  return context.TractoTurnoverMap;
}

test('turnover accepts stored date formats and rejects impossible calendar dates', () => {
  const { iso } = map();
  assert.equal(iso('2024-02-29T08:30:00Z'), '2024-02-29');
  assert.equal(iso('2026-05-14 08:30:00'), '2026-05-14');
  assert.equal(iso('14. 5. 2026.'), '2026-05-14');
  assert.equal(iso('14. 5. 2026. 08:30'), '2026-05-14');
  assert.equal(iso('2026-02-30'), '');
  assert.equal(iso('31. 4. 2026.'), '');
});

test('turnover reconciles territorial and program totals in cents using only valid order lines', () => {
  const { aggregate } = map();
  const records = [
    { id: 1, name: 'Ogledni kupac HR', country: 'HR', region: 'Zagreb' },
    { id: 2, name: 'Ogledni kupac SI', country: 'SI', region: 'Ljubljana' },
    { id: 3, name: 'Bez regije', country: 'HR' },
  ];
  const order = (id, customerId, date, items, extras = {}) => ({
    id, customerId, date, items, total: items.reduce((sum,line) => sum + line.qty*line.price, 0), ...extras,
  });
  const purchases = [
    order('hr-a',1,'2. 1. 2026.',[{ id: 1, qty: 1, price: 0.1 },{ id: 1, qty: -2, price: -3 }]),
    order('hr-b',1,'2026-01-03T08:30:00Z',[{ id: 1, qty: 1, price: 0.2 }]),
    order('si',2,'2026-01-04',[{ id: 2, qty: 2, price: 2.5 }],{ demoScenario: 'sample' }),
    order('unassigned',3,'2026-01-04',[{ id: 77, qty: 1, price: 2.75 }]),
    order('invalid-date',1,'2026-02-30',[{ id: 1, qty: 1, price: 20 }]),
    order('cancelled',1,'2026-01-04',[{ id: 1, qty: 1, price: 99 }],{ status:'stornirano' }),
    order('draft',1,'2026-01-04',[{ id: 1, qty: 1, price: 99 }],{ status:'nacrt' }),
    order('later',1,'2027-01-01',[{ id: 1, qty: 1, price: 99 }]),
  ];
  const period = { from: '2026-01-01', to:'2026-12-31' };
  const all = aggregate(records,purchases,{...period,program:'all'});
  assert.equal(all.regions.get('hr-21').amount, 0.3);
  assert.equal(all.regions.get('hr-21').buyers.size, 1);
  assert.equal(all.regions.get('hr-21').orders.size, 2);
  assert.equal(all.totals.HR.amount, 3.05);
  assert.equal(all.totals.HR.unassigned, 2.75);
  assert.equal(all.regions.get('si-8').amount, 5);
  assert.equal(all.demo, 5);
  assert.equal(all.invalid, 1);

  const auto = aggregate(records,purchases,{...period,program:'auto'});
  assert.equal(auto.totals.HR.amount, 0.3);
  assert.equal(auto.totals.SI.amount, 0);
  assert.equal(auto.demo, 0);
});
