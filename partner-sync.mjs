import {randomUUID} from 'node:crypto';
import {partnerReview,recordPurchases} from './partner-review.mjs';

const gap=5000;
const read=async db=>JSON.parse((await db.get('SELECT job FROM partner_sync WHERE id=1'))?.job||'null');
const save=(db,job)=>db.run('INSERT INTO partner_sync(id,job) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET job=excluded.job',JSON.stringify(job));
const blocked=async db=>(await db.get('SELECT reason FROM erp_gate WHERE id=1'))?.reason;
const summary=job=>job?{status:job.status,total:job.queue.length,done:job.done,found:job.found,
  skipped:job.skipped,reason:job.reason,active:!!job.ticket,started:job.started} : {status:'idle'};

// Only opaque partner keys persist in the queue. Re-evaluate the current snapshot before every check.
export function createPartnerSync(storage,{directory,key,configured,load,now=Date.now,automatic=true}){
  let timer;
  async function candidates(db){
    const snapshot=await db.get('SELECT state,revision FROM snapshot WHERE id=1');
    const state=JSON.parse(snapshot.state);
    const records=JSON.parse(state.tracto_demo_leads||'[]');
    const review=await partnerReview(db,state,directory,key,now());
    const eligible=new Map();
    for(const [i,r] of records.entries()){
      const x=review[i];
      if(!x.canCheck||x.checkedAt||x.orderDate||r.lifecycle==='customer'||r.status==='Kupac'||r.demoScenario)continue;
      const partner=String(r.eracuniPartnerId).trim();
      eligible.set(key(partner),partner);
    }
    return {eligible,revision:Number(snapshot.revision)};
  }
  async function status(){
    return {...summary(await read(storage)),configured,blocked:!!await blocked(storage)};
  }
  async function control(action,limit){
    const ok=await storage.transaction(async db=>{
      let job=await read(db);
      if(action==='pause'&&job?.status==='running'){
        job.status='paused';job.reason='manual';
      }else if(action==='skip'&&job?.status==='paused'&&!job.ticket&&job.reason==='error'){
        job.done++;job.skipped++;
        job.status=job.done===job.queue.length?'complete':'paused';
        job.reason=job.status==='complete'?'':'manual';
      }else if(action==='cancel'&&job?.status==='paused'&&!job.ticket){
        job=null;
      }else{
        if(!configured||await blocked(db))return false;
        if(action==='start'&&(!job||job.status==='complete')&&[10,100,'all'].includes(limit)){
          const queue=[...(await candidates(db)).eligible.keys()].slice(0,limit==='all'?undefined:limit);
          job={queue,started:now(),done:0,skipped:0,found:0,next:Math.max(now(),job?.next||0),scope:key(''),ticket:null,
            status:queue.length?'running':'complete',reason:''};
        }else if(action==='resume'&&job?.status==='paused'&&!job.ticket&&job.scope===key('')){
          job.status='running';job.reason='';
        }else return false;
      }
      await save(db,job);
      return true;
    });
    if(ok)schedule();
    return ok;
  }
  async function claim(db){
    const job=await read(db);
    if(!job)return {};
    if(job.ticket){
      if(now()<job.deadline)return {delay:5000};
      job.status='paused';job.reason='interrupted';job.ticket=null;
      await save(db,job);
      return {};
    }
    if(job.status!=='running')return {};
    if(!configured||job.scope!==key('')||await blocked(db)){
      job.status='paused';job.reason='integration';
      await save(db,job);
      return {};
    }
    if(job.next>now())return {delay:Math.min(60000,job.next-now())};
    const {eligible:live,revision}=await candidates(db);
    while(job.done<job.queue.length&&!live.has(job.queue[job.done])){
      job.done++;job.skipped++;
    }
    if(job.done===job.queue.length){
      job.status='complete';
      await save(db,job);
      return {};
    }
    job.ticket=randomUUID();
    job.deadline=now()+120000;
    await save(db,job);
    return {ticket:job.ticket,revision,partner:live.get(job.queue[job.done])};
  }
  async function step(){
    const {ticket,partner,delay,revision}=await storage.transaction(claim);
    if(!ticket)return delay;
    // The global gateway checks this again inside its reservation transaction, after any queue delay.
    const allowed=async db=>{
      const job=await read(db);
      if(job?.ticket!==ticket||job.status!=='running'||now()>=job.deadline)return false;
      const snapshot=await db.get('SELECT revision FROM snapshot WHERE id=1');
      return Number(snapshot.revision)===revision || (await candidates(db)).eligible.has(key(partner));
    };
    let result;
    try{result=await load(partner,allowed)}catch{result={status:502}}
    return storage.transaction(async db=>{
      const job=await read(db);
      if(job?.ticket!==ticket)return;
      job.ticket=null;
      job.next=now()+gap;
      if(result.status===200){
        const data={invoices:result.invoices,fetchedAt:now()};
        const count=await recordPurchases(db,key(partner),data);
        job.done++;
        if(count)job.found++;
      }else if(job.status==='running'){
        const gate=await db.get('SELECT reason,next_at FROM erp_gate WHERE id=1');
        job.status='paused';
        job.reason=gate.reason?'integration':Number(gate.next_at)>now()+gap?'cooldown':'error';
        if(job.reason==='cooldown')job.next=Number(gate.next_at);
      }
      if(job.done===job.queue.length){job.status='complete';job.reason=''}
      await save(db,job);
      return job.status==='running'?gap:undefined;
    });
  }
  function schedule(delay=0){
    if(!automatic)return;
    clearTimeout(timer);
    timer=setTimeout(async()=>{
      try{
        const next=await step();
        if(next!=null)schedule(next);
      }catch{
        console.warn('Provjera partnera nije dovršena. Provjeri stanje sinkronizacije.');
        schedule(60000);
      }
    },delay);
    timer.unref();
  }
  schedule(2000);
  return {status,control,step};
}
