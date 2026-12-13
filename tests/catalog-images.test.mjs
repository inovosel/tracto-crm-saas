import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteStorage } from '../storage.mjs';
import { createImageWorker, missingImages, bundledProducts } from '../catalog-images.mjs';

const photo={fileName:'first.png',mimeType:'image/png',contents:'YWJj'};
const pdf={fileName:'manual.pdf',mimeType:'application/pdf',contents:'eHl6'};
function fixture(t,skus){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const storage=createSqliteStorage(db,{adminEmail:'admin@example.org',adminPassword:'long-enough-for-tests'});
  const write=rows=>db.prepare('UPDATE snapshot SET revision=revision+1,state=? WHERE id=1')
    .run(JSON.stringify({tracto_crm_products_v1:JSON.stringify(rows)}));
  write(skus.map((sku,i)=>({sku,id:i+1})));
  let time=1800000000000;
  const calls=[];
  const worker=fn=>createImageWorker({storage,base:[],now:()=>time,readMedia:async sku=>{
    calls.push(sku);
    return fn(sku);
  }});
  return {db,worker,write,calls,advance:ms=>time+=ms};
}

test('photo candidates respect local photos, variant inheritance and leading zeros',()=>{
  assert.ok(bundledProducts().length);
  const base=[{id:1,img:'photo',sku:'A',variants:[{id:2,sku:'B'}]}];
  const patches=[{id:2,sku:'B2'},{id:3,sku:'0001'},{id:4,sku:'0001'},
    {id:5,sku:'wrong',erp:[{name:'productCode',value:'different'}]},{id:6,sku:'a\nb'}];
  assert.deepEqual([...missingImages(base,patches)],['0001']);
});

test('photo worker resumes after restart and retries empty results only after seven days',async t=>{
  const {db,worker,advance,calls}=fixture(t,['001','002','003']);
  db.prepare('INSERT INTO catalog_media_checks VALUES(?,?)').run('003',1800000000000);
  const fetch=sku=>({status:200,files:sku==='001'?[pdf,photo,{...photo,fileName:'extra.png'}]:[pdf]});
  await worker(fetch).step();
  await worker(fetch).step();
  await worker(fetch).step();
  assert.deepEqual(calls,['001','002']);
  assert.equal(db.prepare('SELECT file_name FROM catalog_auto_images WHERE id IS NOT NULL').get().file_name,'first.png');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM catalog_auto_images WHERE id IS NOT NULL').get().n,1);
  advance(7*86400000);
  await worker(fetch).step();
  assert.deepEqual(calls,['001','002','002']);
});

test('failed and busy requests can recover and a concurrent edit cannot be overwritten',async t=>{
  const {db,worker,advance,calls,write}=fixture(t,['X']);
  await worker(()=>({status:429})).step();
  await worker(()=>({status:503})).step();
  await worker(()=>assert.fail()).step();
  advance(3600000);
  const job=worker(()=>{
    write([{id:1,sku:'X',img:'manual.png'}]);
    return {status:200,files:[photo]};
  });
  await job.step();
  await job.step();
  assert.deepEqual(calls,['X','X','X']);
  assert.equal(db.prepare('SELECT id FROM catalog_auto_images').get().id,null);
});


test('invoice-only SKUs survive restart and existing catalog photos are skipped',async t=>{
  const {db,worker,calls,write}=fixture(t,[]);
  write([{id:1,sku:'NEW',img:'saved.png',previousSkus:['OLD']}]);
  const first=worker(()=>assert.fail());
  const rows=[{title:'not stored',items:[{sku:'NEW'},{sku:'OLD'},{sku:'00Z'},{sku:'00Z'}]}];
  await first.rememberInvoices(rows);
  await first.rememberInvoices(rows);
  first.stop();
  const next=worker(()=>({status:200,files:[photo]}));
  await next.step();
  await next.step();
  assert.deepEqual(calls,['00Z']);
  assert.equal(db.prepare("SELECT file_name FROM catalog_auto_images WHERE sku='00Z'").get().file_name,'first.png');
});

test('manual import takes priority and removes completed articles from the automatic queue',async t=>{
  const {db,worker,calls,advance}=fixture(t,['A','B']);
  const job=worker(()=>({status:200,files:[photo]}));
  await job.step();
  job.manual();
  db.prepare('INSERT INTO catalog_media_checks VALUES(?,?)').run('B',1800000000000);
  assert.equal(await job.step(),45000);
  advance(45000);
  await job.step();
  assert.deepEqual(calls,['A']);
  assert.equal(job.status().waiting,1);
});
