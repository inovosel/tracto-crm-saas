import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteStorage} from '../storage.mjs';
import {createGateway} from '../eracuni-gateway.mjs';
import {createERacuniInvoices} from '../eracuni.mjs';
import {createPartnerSync} from '../partner-sync.mjs';
import {partnerReview} from '../partner-review.mjs';

const env={ERACUNI_API_USERNAME:'test',ERACUNI_API_SECRET_KEY:'test',ERACUNI_API_TOKEN:'test'};
async function fixture(t,respond,n=13){
  const database=new DatabaseSync(':memory:');
  t.after(()=>database.close());
  const store=createSqliteStorage(database,{adminEmail:'admin@example.test',adminPassword:'fixture-only-1234'});
  const records=Array.from({length:n},(_,i)=>({id:i,eracuniPartnerId:String(i+1)}));
  records.push({id:40,eracuniPartnerId:'40',status:'Kupac'},{id:41,eracuniPartnerId:'41',oib:'333'},
    {id:42,eracuniPartnerId:'42',oib:'333'},{id:43,tabidooId:'9',eracuniPartnerId:'43'},{id:44});
  const save=()=>store.transaction(db=>db.run('UPDATE snapshot SET state=? WHERE id=1',JSON.stringify({tracto_demo_leads:JSON.stringify(records)})));
  await save();
  let time=Date.parse('2026-01-01T10:00Z');
  const now=()=>time,advance=ms=>time+=ms,key=id=>'key-'+id;
  const calls=[];
  const gate=await createGateway(store,{now,sleep:async ms=>advance(ms),fetchImpl:async(url,opts)=>{
    const id=JSON.parse(opts.body).parameters.buyerDocumentID;
    calls.push(id);
    return respond?respond(id,calls.length):Response.json({response:{status:'ok',result:[]}});
  }});
  const worker=()=>createPartnerSync(store,{now,key,automatic:false,configured:true,
    load:(id,allowed)=>createERacuniInvoices(env,gate.transport('SalesInvoiceList',false,allowed))(id)});
  return {store,worker,gate,calls,now,advance,records,save,key};
}

test('sync runs once per DB across workers, respects spacing, skips changed links and resumes after restart',async t=>{
  const {worker,gate,calls,records,save,advance}=await fixture(t);
  const a=worker(),b=worker();
  await a.step();
  assert.equal((await a.status()).status,'idle');
  assert.equal(await a.control('start',10),true);
  assert.equal(await b.control('start','all'),false);
  await Promise.all([a.step(),b.step()]);
  assert.deepEqual(calls,['1']);
  advance(4999);await b.step();
  assert.equal(calls.length,1);
  records[1].eracuniPartnerId='changed';
  await save();
  advance(1);await worker().step();
  assert.deepEqual(calls,['1','3']);
  assert.equal((await b.status()).skipped,1);
  await a.control('pause');advance(6000);await b.step();
  assert.equal(calls.length,2);
  await b.control('resume');
  for(let i=0;i<8;i++){await a.step();advance(6000)}
  assert.equal((await b.status()).status,'complete');
  assert.equal(calls.length,9);
  await a.control('start','all');
  assert.equal((await a.status()).total,4);
  await gate.control('manual');await a.step();
  assert.equal((await a.status()).status,'paused');
  assert.equal(await a.control('resume'),false);
  assert.equal(await b.control('cancel'),true);
  assert.equal((await a.status()).status,'idle');
});
test('auth denial stops the job and the global gateway, with no silent retries',async t=>{
  const {worker,gate,calls,advance}=await fixture(t,()=>new Response('denied',{status:403}));
  const sync=worker();
  await sync.control('start',100);
  await sync.step();advance(90000);await worker().step();
  assert.equal(await gate.reason(),'auth');
  assert.equal((await sync.status()).reason,'integration');
  assert.deepEqual(calls,['1']);
});
test('rate limit pauses until explicit resume and honors the shared cooldown',async t=>{
  const {worker,now,calls,advance}=await fixture(t,(_,i)=>i===1?new Response('',{status:429,headers:{'retry-after':'90'}}):Response.json({response:{status:'ok',result:[]}}));
  const sync=worker(),before=now();
  await sync.control('start',10);await sync.step();
  assert.equal((await sync.status()).status,'paused');
  await sync.control('resume');
  assert.equal(await sync.step(),60000);
  assert.equal(calls.length,1);
  advance(90000);await sync.step();
  assert.equal(now()-before,90000);
  assert.deepEqual(calls,['1','1']);
});
test('invoice checks save only evidence and leave CRM records untouched',async t=>{
  const {worker,store,now,key}=await fixture(t,id=>Response.json({response:{status:'ok',result:[
    {buyerDocumentID:id,status:'IssuedInvoice',documentID:'secret-doc',date:'2025-01-01',paymentDueDate:'2025-02-01',
      documentCurrency:'EUR',documentAmount:'125',amountLeftToBePaid:'0',totalNetAmount:'100'}
  ]}}),1);
  const state=async()=>JSON.parse((await store.get('SELECT state FROM snapshot WHERE id=1')).state);
  const before=await state();
  const sync=worker();
  await sync.control('start','all');await sync.step();
  assert.equal((await sync.status()).found,1);
  assert.deepEqual(await state(),before);
  assert.equal((await partnerReview(store,before,null,key,now()))[0].suggest,true);
  assert.doesNotMatch(JSON.stringify(await store.all('SELECT * FROM partner_evidence')),/secret-doc/);
});
test('a failed record can be skipped without approving or dropping other partners',async t=>{
  const {worker,advance,calls}=await fixture(t,(_,i)=>i===1?new Response('failure',{status:502}):Response.json({response:{status:'ok',result:[]}}),2);
  const sync=worker();
  await sync.control('start',10);
  assert.equal(await sync.control('skip'),false);
  await sync.step();
  assert.equal((await sync.status()).reason,'error');
  assert.equal(await sync.control('skip'),true);
  assert.equal(await sync.control('resume'),true);
  advance(5000);
  await sync.step();
  assert.deepEqual(calls,['1','2']);
  assert.equal((await sync.status()).skipped,1);
});
test('a restart during an unconfirmed request pauses without retrying the partner',async t=>{
  const {worker,store,advance,calls}=await fixture(t);
  const sync=worker();
  await sync.control('start',10);
  const job=JSON.parse((await store.get('SELECT job FROM partner_sync WHERE id=1')).job);
  job.ticket='orphan';job.deadline=1;
  await store.transaction(db=>db.run('UPDATE partner_sync SET job=?',JSON.stringify(job)));
  advance(120000);
  await worker().step();
  assert.equal((await sync.status()).reason,'interrupted');
  assert.equal(calls.length,0);
});
test('a queued check cannot start after an administrator pauses the batch',async t=>{
  const {store,now,key}=await fixture(t);
  let ready,release;
  const waiting=new Promise(resolve=>ready=resolve);
  const resume=new Promise(resolve=>release=resolve);
  let sent=0;
  const gate=await createGateway(store,{now,fetchImpl:async()=>{sent++;return new Response('')}});
  const sync=createPartnerSync(store,{now,key,automatic:false,configured:true,
    load:async(id,allowed)=>{
      ready();await resume;
      return gate.transport('SalesInvoiceList',false,allowed)('https://example.invalid',{});
    }});
  await sync.control('start',10);
  const task=sync.step();
  await waiting;
  await sync.control('pause');
  release();
  await task;
  assert.equal(sent,0);
  assert.equal((await sync.status()).status,'paused');
  assert.equal((await sync.status()).done,0);
});
