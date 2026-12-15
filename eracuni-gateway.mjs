import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {SaxesParser} from 'saxes';

const limits=new Map([
  ['ProductGetByCode',128*1024],['ProductList',5*1024**2],['PartnerList',24*1024**2],
  ['ProductImageList',16*1024**2],['ProductPriceListGet',1024**2],
  ['WarehouseGetArticleStockQuantity',5*1024**2],['SalesInvoiceList',24*1024**2]
]);
const denied=/onemogućen|deaktiviran|disabled|account locked|access denied|unauthorized|authentication failed|(?:invalid|incorrect|wrong|bad)\s+(?:api |user )?(?:login|username|name|password|credentials|token|secret|key)|(?:zaporka|lozinka|pogrešn\w* korisničko ime)/iu;
const day=86400000;
function classify(status,bytes){
  if(status===401||status===403)return 'auth';
  if(status===429)return 'rate';
  const text=bytes.toString('utf8').trimStart();
  let state,description='';
  try{
    if(text.startsWith('{')){
      const data=JSON.parse(text).response;
      state=data?.status;
      description=String(data?.description??'');
    }else{
      // Only inspect the envelope. Never classify arbitrary customer or article text as a login error.
      const parser=new SaxesParser();
      let depth=0,inError=false;
      parser.on('doctype',()=>{throw Error()});
      parser.on('opentag',tag=>{
        depth++;
        if(depth===1&&tag.name==='response')state=tag.attributes.status;
        if(depth===2&&tag.name==='error'){inError=true;description+=tag.attributes.description||''}
      });
      parser.on('text',part=>{if(inError)description+=part.slice(0,1024)});
      parser.on('closetag',()=>{if(depth--===2)inError=false});
      parser.write(text.slice(0,16384));
    }
  }catch{return 'invalid'}
  if(state==='error'&&denied.test(description))return 'auth';
  if(state==='error'&&/too many requests|rate limit/i.test(description))return 'rate';
  if(state==='error'&&/#noDocumentsFound\b/.test(description))return 'empty';
  if(status>=400||state==='error')return 'error';
  return state==='ok'?'ok':'invalid';
}

export async function createGateway(storage,{fetchImpl=globalThis.fetch,now=Date.now,sleep=wait,startPaused=false}={}){
  const read=db=>db.get('SELECT * FROM erp_gate WHERE id=1');
  const prune=db=>db.run('DELETE FROM erp_calls WHERE started_at<?',now()-7*day);
  await storage.transaction(async db=>{
    await db.run("INSERT INTO erp_gate(id,reason,next_at,active) VALUES(1,?,0,'') ON CONFLICT(id) DO NOTHING",startPaused?'manual':'');
    await prune(db);
  });
  // Also expire records during long idle periods (for example after an account lock).
  const cleanup=setInterval(()=>storage.transaction(prune).catch(()=>console.warn('Čišćenje API evidencije nije uspjelo.')),3600000);
  cleanup.unref();
  let tail=Promise.resolve(),queued=0;
  async function reserve(operation,signal,probe,allowed){
    for(;;){
      const id=randomUUID();
      const ticket=await storage.transaction(async db=>{
        signal.throwIfAborted();
        const gate=await read(db);
        if(Boolean(gate.reason)!==probe)throw Error('paused');
        const remaining=Number(gate.next_at)-now();
        if(gate.active){
          if(remaining>0)return {delay:Math.min(remaining,1500)};
          // An interrupted process must not retry a possibly rejected login after restart.
          await db.run("UPDATE erp_calls SET outcome='interrupted' WHERE id=?",gate.active);
          await db.run("UPDATE erp_gate SET reason='interrupted',active='' WHERE id=1");
          return {interrupted:true};
        }
        if(remaining>0)return {delay:Math.min(remaining,1500)};
        if(allowed&&!await allowed(db))throw Error('cancelled');
        const start=now();
        await db.run('UPDATE erp_gate SET active=?,next_at=? WHERE id=1',id,start+65000);
        await db.run("INSERT INTO erp_calls(id,operation,started_at,outcome) VALUES(?,?,?,'pending')",id,operation,start);
        await prune(db);
        return {id,start};
      });
      if(ticket.interrupted)throw Error('interrupted');
      if(!ticket.delay)return ticket;
      await sleep(ticket.delay,undefined,{signal});
    }
  }
  async function perform(operation,url,opts,probe,allowed){
    const signal=AbortSignal.any([opts.signal,AbortSignal.timeout(50000)].filter(Boolean));
    const {id,start}=await reserve(operation,signal,probe,allowed);
    let response,outcome='network',interval=1500;
    try{
      signal.throwIfAborted();
      response=await fetchImpl(url,{...opts,signal});
      const chunks=[];
      let size=0;
      for await(const part of response.body||[]){
        size+=part.length;
        if(size>limits.get(operation)){outcome='oversize';throw Error('oversize')}
        chunks.push(part);
      }
      const bytes=Buffer.concat(chunks);
      outcome=classify(response.status,bytes);
      if(outcome==='rate'){
        const retry=response.headers.get('retry-after');
        const delay=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-now();
        interval=Math.max(60000,Math.min(day,delay||0));
      }
      return new Response(bytes.length?bytes:null,{headers:response.headers,status:response.status});
    }catch(error){
      if([401,403].includes(response?.status))outcome='auth';
      else if(response?.status===429){outcome='rate';interval=60000}
      else if(signal.aborted)outcome='timeout';
      throw error;
    }finally{
      const end=now();
      await storage.transaction(async db=>{
        await db.run('UPDATE erp_calls SET duration_ms=?,http_status=?,outcome=? WHERE id=?',Math.max(0,end-start),response?.status??null,outcome,id);
        await db.run("UPDATE erp_gate SET active='',next_at=?,reason=CASE WHEN ?='auth' THEN 'auth' ELSE reason END WHERE id=1 AND active=?",end+interval,outcome,id);
      });
    }
  }
  function transport(operation,probe=false,allowed=null){
    if(!limits.has(operation)||(probe&&operation!=='ProductGetByCode'))throw Error('Unknown method');
    return (url,opts)=>{
      if(queued>=16)return Promise.reject(Error('busy'));
      queued++;
      const task=tail.then(()=>perform(operation,url,opts,probe,allowed)).finally(()=>queued--);
      tail=task.catch(()=>{});
      return task;
    };
  }
  async function control(reason){
    if(!['manual',''].includes(reason))throw Error('Invalid control');
    await storage.transaction(async db=>{
      await db.run('UPDATE erp_gate SET reason=? WHERE id=1',reason);
    });
  }
  async function report(){
    const gate=await read(storage);
    const totals=await storage.get("SELECT count(*) AS calls, sum(CASE WHEN outcome IN ('ok','empty','pending') THEN 0 ELSE 1 END) AS errors, avg(duration_ms) AS mean FROM erp_calls WHERE started_at>=?",now()-day);
    const recent=await storage.all('SELECT operation,started_at,duration_ms,http_status,outcome FROM erp_calls WHERE started_at>=? ORDER BY started_at DESC LIMIT 30',now()-7*day);
    return {reason:gate.reason,queued,calls:Number(totals.calls),errors:Number(totals.errors),mean:Math.round(Number(totals.mean)),
      recent:recent.map(r=>({...r,started_at:Number(r.started_at)}))};
  }
  return {transport,report,control,reason:async()=>(await read(storage)).reason};
}

export function cachedInvoices(load,now=Date.now){
  const cache=new Map(),pending=new Map();
  let hits=0,bytes=0;
  const drop=key=>{bytes-=cache.get(key).size;cache.delete(key)};
  function expire(){
    for(const [key,value] of cache)if(now()-value.at>=300000)drop(key);
  }
  const timer=setInterval(expire,60000);
  timer.unref();
  async function read(key,force=false){
    expire();
    const saved=cache.get(key);
    if(!force&&saved){hits++;return {...saved.data,cached:true,fetchedAt:saved.at}}
    if(pending.has(key))return pending.get(key);
    const task=load(key).then(data=>{
      if(data.status!==200)return data;
      const at=now(),size=Buffer.byteLength(JSON.stringify(data));
      if(cache.has(key))drop(key);
      if(size<=8*1024**2){
        while(bytes+size>16*1024**2||cache.size>=100)drop(cache.keys().next().value);
        cache.set(key,{data,at,size});bytes+=size;
      }
      return {...data,cached:false,fetchedAt:at};
    }).finally(()=>pending.delete(key));
    pending.set(key,task);
    return task;
  }
  return {read,hits:()=>hits};
}
