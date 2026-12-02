import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

const settings = {
  dailyResults: {
    '2026-01-03': { 1: { sales: 0.1, offers: 2 }, 2: { sales: 10 } },
    '2026-01-04': { 1: { sales: 0.2, newSales: null }, 2: { newSales: 0 } },
    '2026-03-08': { 1: { newSales: 14, offers: 0 }, 2: { offers: 1 } },
    '2026-02-30': { 1: { sales: 1000, offers: 6 } },
    '2025-01-01': { 1: { sales: 999, offers: 1 } },
  },
};

function monthlyRevenue() {
  const context = createContext({
    document: { addEventListener() {} },
    readStore: () => settings,
    esc: value => String(value ?? ''),
  });
  context.window = context;
  for (const file of ['crm-purchase-priority.js','crm-monthly-revenue.js']) {
    runInContext(readFileSync(new URL('../public/' + file, import.meta.url), 'utf8'), context, { filename: file });
  }
  return context.TractoMonthlyRevenue;
}

test('monthly totals distinguish recorded zero from an absent metric and use cents', () => {
  const { monthData } = monthlyRevenue();
  const [january,february,march] = monthData(settings,{id:'1'},2026);
  assert.equal(january.sales,0.3);
  assert.equal(january.newSales,null);
  assert.equal(january.offers,2);
  assert.equal(february.sales,null);
  assert.equal(february.offers,null);
  assert.equal(march.sales,null);
  assert.equal(march.newSales,14);
  assert.equal(march.offers,0);

  const [teamJanuary] = monthData(settings,null,2026);
  assert.equal(teamJanuary.sales,10.3);
  assert.equal(teamJanuary.newSales,0);
  assert.equal(teamJanuary.offers,2);
  const [previous] = monthData(settings,{id:'1'},2025);
  assert.equal(previous.sales,999);
});
