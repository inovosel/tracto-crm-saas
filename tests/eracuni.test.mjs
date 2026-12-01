import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createERacuniCatalog, createERacuniCheck } from '../eracuni.mjs';

const config = {
  ERACUNI_API_USERNAME: 'synthetic&user',
  ERACUNI_API_SECRET_KEY: 'synthetic-secret',
  ERACUNI_API_TOKEN: 'synthetic-token',
  ERACUNI_PROBE_PRODUCT_CODE: 'T&"01',
};
const success = '<response status="ok"><Product><productCode>T&amp;"01</productCode></Product></response>';
const xml = (value, status = 200) => new Response(value, { status, headers: { 'Content-Type': 'text/xml; charset=utf-8' } });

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
