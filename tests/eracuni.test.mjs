import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createERacuniStock, createERacuniCatalog, createERacuniCheck, createERacuniMedia, createERacuniPartners, createERacuniPriceList } from '../eracuni.mjs';

const config = {
  ERACUNI_API_USERNAME: 'synthetic&user',
  ERACUNI_API_SECRET_KEY: 'synthetic-secret',
  ERACUNI_API_TOKEN: 'synthetic-token',
  ERACUNI_PROBE_PRODUCT_CODE: 'T&"01',
};
const success = '<response status="ok"><Product><productCode>T&amp;"01</productCode></Product></response>';
const xml = (value, status = 200) => new Response(value, { status, headers: { 'Content-Type': 'text/xml; charset=utf-8' } });

test('PartnerList returns the full list and only the CRM contact fields', async () => {
  const partner = `<Partner><documentID>00&amp;7</documentID><companyName>Primjer d.o.o.</companyName>
    <firstName>Ana</firstName><lastName>Primjer</lastName><personalID>12345678901</personalID>
    <eMail>invalid,contact@example.com,office@example.com</eMail>
    <Addresses><Address><type>Delivery</type><street>Adresa dostave 1</street></Address>
    <Address><type>Primary</type><street>Ilica 1</street><postalCode>10000</postalCode>
    <city>Zagreb</city><country>HR</country><telephone>0123456</telephone></Address></Addresses>
    <dateOfBirth>2000-01-01</dateOfBirth><BankAccounts><BankAccount><IBAN>PRIVATE</IBAN></BankAccount></BankAccounts>
    </Partner>`;
  const load = createERacuniPartners(config, (_, options) => {
    assert.match(options.body, /<method name="PartnerList"\/>/);
    assert.match(options.body, /username="synthetic&amp;user"/);
    assert.equal(options.redirect, 'error');
    return xml('<response status="ok">'+partner+'<Partner><documentID>8</documentID><firstName>Ime</firstName><lastName>Prezime</lastName></Partner>'.repeat(1100)+'</response>');
  });
  const report = await load();
  assert.equal(report.status, 200);
  assert.equal(report.partners.length, 1101);
  assert.deepEqual(report.partners[0], {
    eracuniPartnerId:'00&7', name:'Primjer d.o.o.', oib:'12345678901', person:'Ana Primjer',
    email:'contact@example.com', phone:'0123456', businessAddress:'Ilica 1, 10000 Zagreb', region:'Zagreb', country:'HR',
  });
  assert.deepEqual(report.partners[1], {eracuniPartnerId:'8',name:'Ime Prezime'});
});

test('PartnerList rejects non-lists and provider denial without leaking the response', async () => {
  const load = (body,status) => createERacuniPartners(config,()=>xml(body,status))();
  assert.deepEqual(await load('<response status="ok"/>'), { status:200, result:'ready', partners:[] });
  assert.deepEqual(await load('<response status="ok"><Unexpected/></response>'), { status:502, result:'invalid_response' });
  assert.deepEqual(await load('<response status="error"><error description="Access denied"/></response>',500),
    { status:502, result:'provider_rejected' });
});

test('ProductPriceListGet retrieves EUR entries for a date and retains decimal precision', async () => {
  const load = createERacuniPriceList(config, (_,options)=>{
    assert.match(options.body, /<method name="ProductPriceListGet">/);
    assert.match(options.body, /name="productCode" value="00&amp;7"/);
    assert.match(options.body, /name="priceListCurrency" type="String" value="EUR"/);
    assert.match(options.body, /name="priceListDate" type="Date" value="2026-12-02"/);
    return xml('<response status="ok"><PriceListItem><grossPrice>160.01000</grossPrice><retailPrice>200.01250</retailPrice><productPriceListCurrency>EUR</productPriceListCurrency><validFrom>2026-01-01</validFrom></PriceListItem></response>');
  });
  assert.deepEqual(await load('00&7','2026-12-02'),{
    status:200,result:'ready',items:[{grossPrice:'160.01000',retailPrice:'200.01250',productPriceListCurrency:'EUR',validFrom:'2026-01-01'}],
  });
});

test('ProductPriceListGet rejects invalid dates, rejects malformed data, and distinguishes missing cjenik from denial', async () => {
  const load = (body,status) => createERacuniPriceList(config,()=>xml(body,status));
  assert.deepEqual(await createERacuniPriceList(config,()=>assert.fail('requested invalid date'))('0007','2026-02-29'),
    {status:422,result:'invalid_date'});
  const error = description => `<response status="error"><error description="${description}"/></response>`;
  for (const message of ['H5h@2026-12-02T16:10:32:No price list exists for product 0007.','Use of price list for this product is disabled.']) {
    assert.deepEqual(await load(error(message),500)('0007','2026-12-02'),{status:200,result:'no_price_list'});
  }
  assert.deepEqual(await load(error('Access denied'),500)('0007','2026-12-02'),{status:502,result:'provider_rejected'});
  assert.deepEqual(await load('<response status="ok"><PriceListItem><productPriceListCurrency>HRK</productPriceListCurrency><grossPrice>1</grossPrice></PriceListItem></response>')('0007','2026-12-02'),
    {status:502,result:'invalid_response'});
});

test('ProductImageList keeps supported image and PDF bytes and ignores mislabeled and unsupported files', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=';
  const pdf = Buffer.from('%PDF-1.7\nSynthetic fixture\n%%EOF').toString('base64');
  const files = [ ['photo.png',png], ['manual.pdf',pdf], ['fake.png',Buffer.from('<html>').toString('base64')], ['vector.svg',png], ['broken.png',png+'!'] ];
  const response = '<response status="ok"><Product><Attachments>' + files.map(([name,contents]) =>
    `<Attachment><fileName>${name}</fileName><contents encoding="BASE64">${contents}</contents></Attachment>`).join('') + '</Attachments></Product></response>';
  const load = createERacuniMedia(config, (_, options) => {
    assert.match(options.body, /<method name="ProductImageList">/);
    assert.match(options.body, /value="0007&amp;&quot;A"/);
    assert.equal(options.redirect, 'error');
    return xml(response);
  });
  const result = await load('0007&"A');
  assert.deepEqual(result, { status:200, result:'ready', files:[
    { fileName:'photo.png', mimeType:'image/png', contents:png },
    { fileName:'manual.pdf', mimeType:'application/pdf', contents:pdf },
  ], skipped:3 });
});

test('ProductImageList differentiates no attachments from malformed XML and refuses invalid product codes', async () => {
  const load = (body,status) => createERacuniMedia(config, () => xml(body,status));
  assert.deepEqual(await load('<response status="error"><error description="Product does not have attachments."/></response>',500)('07'),
    { status:200, result:'ready', files:[], skipped:0 });
  assert.deepEqual(await load('<!DOCTYPE response><response status="ok"/>')('07'), { status:502, result:'invalid_response' });
  assert.deepEqual(await createERacuniMedia(config, () => assert.fail('requested invalid code'))('bad\ncode'), { status:422, result:'invalid_code' });
});

test('ProductImageList recognizes the live no-attachments message without swallowing denied requests', async () => {
  const load = (description,status=500) => createERacuniMedia(config, () =>
    xml(`<response status="error"><error description="${description}"/></response>`,status))('0007');
  const absent = 'H5h@2026-12-02T19:22:19:Artikal: 0007 does not have any attachments.';
  assert.deepEqual(await load(absent), {status:200,result:'ready',files:[],skipped:0});
  assert.deepEqual(await load('Access denied: insufficient privileges.'), {status:502,result:'provider_rejected'});
  assert.deepEqual(await load(absent,403), {status:502,result:'provider_rejected'});
});

test('the provider check reads one configured SKU and returns only its result', async () => {
  const check = createERacuniCheck(config, async (url, options) => {
    assert.equal(url, 'https://eurofaktura.com/WebServicesHR/API');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.match(options.body, /username="synthetic&amp;user"/);
    assert.match(options.body, /secretKey="synthetic-secret"/);
    assert.match(options.body, /token="synthetic-token"/);
    assert.match(options.body, /<method name="ProductGetByCode">/);
    assert.match(options.body, /name="productCode" value="T&amp;&quot;01"/);
    assert.doesNotMatch(options.body, /SalesOrder|md5pass|buyer/);
    return xml(success);
  });
  assert.deepEqual(await check(), { status: 200, result: 'verified' });
});

test('an incomplete probe never sends a request', async () => {
  const check = createERacuniCheck({ ...config, ERACUNI_API_TOKEN: '' }, () => assert.fail('unexpected request'));
  assert.deepEqual(await check(), { status: 503, result: 'not_configured' });
});

test('the probe does not report success for provider errors or invalid responses', async () => {
  const rejected = createERacuniCheck(config, () => xml('<response status="error"><error description="synthetic-secret"/></response>'));
  assert.deepEqual(await rejected(), { status: 502, result: 'provider_rejected' });
  for (const response of [
    () => xml('<response status="ok"><Product><productCode>different</productCode></Product></response>'),
    () => xml('<!DOCTYPE response [<!ENTITY inserted "T&amp;&quot;01">]>' + success),
    () => xml(success + 'malformed'),
    () => xml(' '.repeat(140_000) + success),
    () => new Response(success, { headers: { 'Content-Type': 'text/html' } }),
  ]) {
    const check = createERacuniCheck(config, response);
    assert.deepEqual(await check(), { status: 502, result: 'invalid_response' });
  }
  const limited = createERacuniCheck(config, () => xml('', 429));
  assert.deepEqual(await limited(), { status: 503, result: 'unavailable' });
  const interrupted = createERacuniCheck(config, async () => { throw new Error('synthetic-token'); });
  assert.deepEqual(await interrupted(), { status: 503, result: 'unavailable' });
});

test('provider HTTP 500 errors distinguish rejected login and missing product from an outage', async () => {
  const rejected = createERacuniCheck(config, () => xml(
    '<response status="error"><error description="Neispravno korisničko ime ili zaporka: synthetic-secret"/></response>', 500,
  ));
  assert.deepEqual(await rejected(), { status: 502, result: 'credentials_rejected' });

  const refused = createERacuniCheck(config, () => xml(
    '<response status="error"><error description="Can not find product for code: synthetic-sku"/></response>', 500,
  ));
  assert.deepEqual(await refused(), { status: 502, result: 'product_not_found' });

  const outage = createERacuniCheck(config, () => new Response('<h1>Unavailable</h1>', {
    status: 500, headers: { 'Content-Type': 'text/html' },
  }));
  assert.deepEqual(await outage(), { status: 503, result: 'unavailable' });
});

test('concurrent and repeated checks share a bounded provider request', async () => {
  let release;
  let calls = 0;
  const check = createERacuniCheck(config, () => {
    calls++;
    return new Promise(resolve => { release = resolve; });
  });
  const pending = [check(), check()];
  assert.equal(calls, 1);
  release(xml(success));
  const result = { status: 200, result: 'verified' };
  assert.deepEqual(await Promise.all(pending), [result, result]);
  assert.deepEqual(await check(), result);
  assert.equal(calls, 1);
});

test('a saved order item uses its own code, rate limit and inactive-product result', async () => {
  let release;
  let calls = 0;
  const check = createERacuniCheck(config, (_, options) => {
    calls++;
    assert.match(options.body, /name="productCode" value="007&amp;A"/);
    assert.doesNotMatch(options.body, /SalesOrder|buyer|netPrice/);
    return new Promise(resolve => { release = resolve; });
  });
  const first = check('007&A');
  const duplicate = check('007&A');
  assert.deepEqual(await check('another-item'), { status: 429, result: 'busy' });
  assert.deepEqual(await check('bad\ncode'), { status: 422, result: 'invalid_code' });
  release(xml('<response status="ok"><Product><productCode>007&amp;A</productCode><status>inactive</status></Product></response>'));
  const disabled = { status: 200, result: 'product_inactive' };
  assert.deepEqual(await first, disabled);
  assert.deepEqual(await duplicate, disabled);
  assert.deepEqual(await check('007&A'), disabled);
  assert.equal(calls, 1);
});

test('ProductList requests the full catalog and retains code, status and nested product fields', async () => {
  const catalog = createERacuniCatalog({ ...config, ERACUNI_PROBE_PRODUCT_CODE: '' }, (url, options) => {
    assert.equal(url, 'https://eurofaktura.com/WebServicesHR/API');
    assert.match(options.body, /<method name="ProductList"\/>/);
    assert.doesNotMatch(options.body, /<parameter/);
    return xml('<response status="ok"><Product><productCode>001</productCode><status>inactive</status><pack type="box"><size>6</size></pack></Product><Product><productCode>002</productCode></Product></response>');
  });
  const result = await catalog();
  assert.equal(result.status, 200);
  assert.deepEqual(result.products.map(product => product[0].value), ['001','002']);
  assert.deepEqual(result.products[0].slice(1), [
    { name:'status', value:'inactive' },
    { name:'pack', value:'', attributes:{type:'box'}, children:[{name:'size',value:'6'}] },
  ]);
});

test('ProductList rejects malformed catalogs without returning a partial import', async () => {
  for (const body of [
    '<!DOCTYPE response><response status="ok"/>',
    '<response status="ok"><Product><productCode>first</productCode></Product><Product/></response>',
    '<response status="ok"><unknown/></response>',
  ]) {
    const catalog = createERacuniCatalog(config, () => xml(body));
    assert.deepEqual(await catalog(), { status: 502, result: 'invalid_response' });
  }
});

test('warehouse totals keep zero, negative stock and leading zeroes, rejecting incomplete or ambiguous results', async ()=>{
  const read=(rows)=>createERacuniStock(config,async (_url,request)=>{
    const {method,parameters}=JSON.parse(request.body);
    assert.equal(method,'WarehouseGetArticleStockQuantity');
    assert.equal(parameters.queryType,'cumulativeForAllWarehouses');
    return Response.json({response:{status:'ok',result:rows.map(([productCode,quantityOnStock])=>({
      StockQuantityInfo:{productCode,quantityOnStock}
    }))}});
  })();
  const result=await read([['0001',0],['item','-2.5']]);
  assert.deepEqual(result.quantities,[['0001',0],['ITEM',-2.5]]);
  assert.equal(await read([['a','4'],['A','6']]),null);
  assert.equal(await read([['a','']]),null);
  assert.equal(await createERacuniStock(config,async()=>new Response('',{status:503}))(),null);
});
