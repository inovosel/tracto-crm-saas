import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

function loadEnglish(files, globals) {
  const window = { crmIsAdmin: true };
  const ctx = createContext({
    window,
    document: { addEventListener() {} },
    location: { hash: '#crm/settings' },
    localStorage: { getItem: () => 'en' },
    esc: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;').replaceAll('"', '&quot;'),
    ...globals,
  });
  for (const name of ['crm-language', 'crm-language-catalog', ...files]) {
    const source = readFileSync(new URL('../public/'+name+'.js', import.meta.url), 'utf8');
    runInContext(source,ctx,{filename:name+'.js'});
  }
  return ctx;
}

test('English product catalogue localizes controls and retains authored facet and product data', () => {
  const ctx = loadEnglish(['crm-spreadsheets', 'crm-catalog'], {
    products: [{ name:'Naziv proizvoda', brand:'Brend', subcategory:'Podkategorija', cat:'auto' }],
    catalogMatches: () => true,
    catalogCategories: () => [{ id:'auto', name:'Autopraonice' }],
    productCard: product => '<article>'+product.name+'</article>',
  });
  const result = runInContext('renderCrmCatalog()',ctx);
  assert.match(result, /aria-label="Product catalogue"/);
  assert.match(result, /aria-label="Product categories"/);
  assert.match(result, /Car washes/);
  assert.match(result, /1 of 1 product/);
  assert.match(result, /Export products/);
  assert.match(result, /Download Excel/);
  assert.match(result, /<option value="Brend"[^>]*>Brend<\/option>/);
  assert.match(result, /<option value="Podkategorija"[^>]*>Podkategorija<\/option>/);
  assert.match(result, /<article>Naziv proizvoda<\/article>/);
});

test('English marketing shows translated campaign states without changing campaign names', () => {
  const campaign = {
    id:'test-campaign', name:'Kampanje', mode:'sales', active:true,
    start:'2026-11-01',end:'2026-12-30',
    targets:[{ id:'1', name:'Tvrtka', seller:'1' }],
  };
  const ctx = loadEnglish(['crm-campaigns'], {
    TractoPurchasePriority: { today: () => '2026-12-01' },
    categories: [],
    leads: [],
    readStore: () => [campaign],
    renderCampaigns: () => '',
  });
  const result = runInContext('renderCampaigns()',ctx);
  const sellerPanel = ctx.window.TractoCampaigns.panel({ id:'1' });
  assert.match(result, /Campaigns and promotions/);
  assert.match(result, /Sales campaign · Active/);
  assert.match(result, /Open campaign/);
  assert.match(result, /<strong>Kampanje<\/strong>/);
  assert.match(sellerPanel, /Mark notification as read/);
  assert.match(sellerPanel, />Tvrtka<\/a>/);
  assert.equal(campaign.mode,'sales');
});


test('English subcategory labels reuse the bundled taxonomy without changing their filter values', () => {
  const builtIn = { name:'Pjena', brand:'TRACLAB', subcategory:'Lužnata aktivna pjena', cat:'auto' };
  const custom = { name:'Alkaline Active Foam', brand:'Brend', subcategory:'Korisnički naziv', cat:'auto' };
  const ctx = loadEnglish(['catalog-data', 'catalog-en', 'crm-spreadsheets', 'crm-catalog'], {
    products: [builtIn,custom],
    catalogMatches: () => true,
    catalogCategories: () => [{ id:'auto', name:'Autopraonice' }],
    productCard: product => '<article>'+product.name+'</article>',
  });
  const result = runInContext('renderCrmCatalog()',ctx);
  assert.match(result, /<option value="Lužnata aktivna pjena"[^>]*>Alkaline Active Foam<\/option>/);
  assert.match(result, /<option value="Korisnički naziv"[^>]*>Korisnički naziv<\/option>/);
  assert.match(result, /<article>Pjena<\/article>/);
  assert.match(result, /<article>Alkaline Active Foam<\/article>/);
  assert.equal(runInContext("crmCatalogTaxonomyLabel('Dodatna oprema i održavanje')",ctx),'Additional Equipment & Maintenance');
  assert.equal(runInContext("crmCatalogTaxonomyLabel('Prašci za pranje')",ctx),'Powder Detergent');
  assert.equal(runInContext("crmCatalogTaxonomyLabel('Šampon za četke')",ctx),'Shampoo for Rollovers and Tunnels');
  assert.equal(runInContext("crmCatalogState.subcategory='Lužnata aktivna pjena'; crmCatalogResults().matches[0].name",ctx),'Pjena');
});
