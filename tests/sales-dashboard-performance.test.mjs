import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

function dashboard(){
  const ctx=createContext({
    document:{addEventListener(){}},matchMedia:()=>({addEventListener(){}}),
    render(){},crmRequestRender(){}
  });
  ctx.window=ctx;
  for(const name of ['crm-regions','crm-lifecycle','crm-purchase-priority','crm-contact-map']){
    runInContext(readFileSync(new URL('../public/'+name+'.js',import.meta.url),'utf8'),ctx);
  }
  return ctx;
}

test('map resolves each contact once and keeps counts for every region including unassigned',()=>{
  const ctx=dashboard(),{TractoRegions:regions,TractoContactMap:map}=ctx;
  const territory=regions.territory;
  let calls=0;
  regions.territory=r=>{calls++;return territory(r)};
  ctx.crmContactRecord=r=>r;
  const rows=Array.from({length:2460},(_,i)=>({
    id:i,region:['Zagreb','Ljubljana','Budapest','Unknown'][i%4],
    lifecycle:['customer','contact','lead'][i%3],done:i%5===0,
    territoryId:i%7===0?'hr-1':undefined
  }));
  const counts=map.aggregate(rows);
  assert.equal(calls,rows.length);
  assert.equal(Object.values(counts).reduce((n,c)=>n+c.all,0),rows.length);
  assert.ok(counts.review.all>0);
  for(const {id,name} of regions.entries){
    assert.equal(territory({region:name}),id);
    assert.deepEqual(counts[id],map.summarize(rows.filter(r=>territory(r)===id)));
  }
});

test('dashboard order index preserves ID and ambiguous name matching, dates and manual reminders',()=>{
  const {TractoPurchasePriority:priority,TractoCRM:crm}=dashboard();
  const records=[{id:1,name:'A'},{id:2,name:'A',lastPurchaseDate:'2025-11-30'},{id:3,name:'B'}];
  const orders=[{customerId:'1'},{customer:'A'},{customer:'b'},{customerId:2,status:'draft'},
    {customerId:3,date:'2027-01-01'}].map(o=>({date:'2026-03-01',total:3,items:[{qty:1,price:3}],...o}));
  const read=()=>records.map(r=>priority.lastPurchase(r,orders,records,crm,'2026-03-10'));
  const expected=read();
  assert.deepEqual(expected,['2026-03-01','2025-11-30','2026-03-01']);
  let calls=0;
  const resolve=crm.resolveOrder;
  crm.resolveOrder=(...args)=>{calls++;return resolve(...args)};
  assert.throws(()=>priority.withOrderIndex(orders,records,crm,()=>{
    assert.deepEqual(read(),expected);
    assert.deepEqual(read(),expected);
    throw Error('interrupted render');
  }),/interrupted render/);
  assert.equal(calls,4);
  orders[0].customerId=2;
  assert.deepEqual(read(),[null,'2026-03-01','2026-03-01']);
});
