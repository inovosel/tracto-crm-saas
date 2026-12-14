import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteStorage} from '../storage.mjs';
import {cachedInvoices,createGateway} from '../eracuni-gateway.mjs';
import {createERacuniInvoices,createERacuniCheck} from '../eracuni.mjs';

const env={ERACUNI_API_USERNAME:'private-user',ERACUNI_API_SECRET_KEY:'private-key',ERACUNI_API_TOKEN:'private-token',ERACUNI_PROBE_PRODUCT_CODE:'TEST'};
const opts=()=>({signal:AbortSignal.timeout(2000),body:'private-user private-token'});
function setup(t,fetchImpl){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const store=createSqliteStorage(db,{adminEmail:'admin@example.test',adminPassword:'fixture-only-1234'});
  let time=1700000000000;
  const now=()=>time;
  const advance=ms=>{time+=ms};
  const gateway=(options={})=>createGateway(store,{now,fetchImpl,sleep:async ms=>advance(ms),...options});
  return {store,gateway,advance,now};
}
test('methods share one slot through body completion, wait after completion, log only metadata',async t=>{
  const starts=[];
  let active=0,peak=0;
  const {gateway,advance,now,store}=setup(t,async()=>{
    starts.push(now());peak=Math.max(peak,++active);
    return new Response(new ReadableStream({async start(c){
      await new Promise(resolve=>setImmediate(resolve));
      advance(120);active--;
      c.enqueue(Buffer.from('<response status="ok"><Product>private-name disabled</Product></response>'));c.close();
    }}));
  });
  const api=await gateway();
  await Promise.all(['ProductImageList','ProductGetByCode','SalesInvoiceList'].map(op=>api.transport(op)('fixture',opts())));
  assert.equal(peak,1);
  assert.deepEqual(starts.map(n=>n-starts[0]),[0,1620,3240]);
  const report=await api.report();
  assert.equal(report.calls,3);
  assert.equal(report.mean,120);
  assert.equal(report.errors,0);
  assert.doesNotMatch(JSON.stringify(await store.all('SELECT * FROM erp_calls')),/private/);
  advance(8*86400000);
  await gateway();
  assert.deepEqual(await store.all('SELECT * FROM erp_calls'),[]);
});
test('disabled account stops already queued calls, persists across restart and requires a separate probe',async t=>{
  let count=0;
  const {gateway}=setup(t,async()=>++count===1?
    new Response('<response status="error"><error description="private-user korisnički pristup trenutno je onemogućen."/></response>',{status:500}):
    new Response('<response status="ok"><Product><productCode>TEST</productCode></Product></response>',{headers:{'Content-Type':'text/xml'}}));
  const api=await gateway();
  const result=await Promise.allSettled(['PartnerList','ProductImageList','ProductList'].map(op=>api.transport(op)('fixture',opts())));
  assert.equal(count,1);
  assert.equal(result[1].status,'rejected');
  const next=await gateway();
  assert.equal(await next.reason(),'auth');
  await assert.rejects(next.transport('SalesInvoiceList')('fixture',opts()));
  assert.equal((await next.report()).recent[0].outcome,'auth');
  const probe=createERacuniCheck(env,next.transport('ProductGetByCode',true));
  assert.equal((await probe()).result,'verified');
  assert.equal(count,2);
});
test('JSON credential denials and HTTP 401/403 block the complete integration',async t=>{
  const {gateway}=setup(t,async()=>Response.json({response:{status:'error',description:'Invalid credentials: private-user'}},{status:500}));
  const api=await gateway();
  const read=createERacuniInvoices(env,api.transport('SalesInvoiceList'));
  await read('private-id');
  assert.equal(await api.reason(),'auth');
  for(const status of [401,403]){
    await api.control('');
    const next=await gateway({fetchImpl:async()=>new Response(null,{status})});
    await next.transport('ProductList')('fixture',opts());
    assert.equal(await next.reason(),'auth');
  }
  assert.doesNotMatch(JSON.stringify(await api.report()),/private/);
});
test('rate limit cooldown is shared across instances, not counted as authentication failure',async t=>{
  const {gateway,now}=setup(t,async()=>new Response(null,{status:429,headers:{'Retry-After':'90'}}));
  const start=now(),api=await gateway();
  await api.transport('ProductList')('fixture',opts());
  assert.equal(await api.reason(),'');
  await (await gateway()).transport('PartnerList')('fixture',opts());
  assert.equal(now()-start,90000);
});
test('cold start pause and interrupted requests fail closed',async t=>{
  let calls=0;
  const {gateway,store}=setup(t,async()=>{calls++});
  const api=await gateway({startPaused:true});
  await assert.rejects(api.transport('ProductList')('fixture',opts()));
  await api.control('');
  await store.transaction(db=>db.run("UPDATE erp_gate SET active='interrupted'"));
  await assert.rejects(api.transport('ProductList')('fixture',opts()));
  assert.equal(await api.reason(),'interrupted');
  assert.equal(calls,0);
});
test('invoice cache coalesces same buyer, isolates buyers, supports manual refresh and expires',async()=>{
  let calls=0,now=1;
  const cache=cachedInvoices(async key=>{calls++;return key==='err'?{status:502}:{status:200,invoices:[key]}},()=>now);
  await Promise.all([cache.read('a'),cache.read('a')]);
  assert.equal(calls,1);
  assert.equal((await cache.read('a')).cached,true);
  assert.deepEqual((await cache.read('b')).invoices,['b']);
  assert.equal((await cache.read('a',true)).cached,false);
  now+=300000;
  assert.equal((await cache.read('a')).cached,false);
  await cache.read('err');await cache.read('err');
  assert.equal(calls,6);
  assert.equal(cache.hits(),1);
});

test('each split invoice period goes through the same gateway and appears in usage',async t=>{
  const {gateway}=setup(t,async(url,{body})=>{
    const params=JSON.parse(body).parameters;
    return Response.json({response:{status:'ok',result:params.dateFrom?[]:Array(500).fill({})}});
  });
  const api=await gateway();
  const read=createERacuniInvoices(env,api.transport('SalesInvoiceList'));
  assert.equal((await read('buyer')).status,200);
  const report=await api.report();
  assert.equal(report.calls,3);
  assert.deepEqual(report.recent.map(r=>report.recent[0].started_at-r.started_at),[0,1500,3000]);
});
