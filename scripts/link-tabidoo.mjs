import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const check=(condition,message)=>{if(!condition)throw new Error(message)};
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clean=value=>String(value??'').trim().toUpperCase().replace(/^HR/,'').replace(/[\s.-]/g,'');
export function valid(oib){
  if(!/^\d{11}$/.test(oib)||oib==='00000000000')return false;
  let n=10;
  for(const digit of oib.slice(0,10))n=((n+Number(digit))%10||10)*2%11;
  return (11-n)%10===Number(oib[10]);
}
export function plan(state,directory){
  check(directory.version&&directory.version===state.tracto_tabidoo_version,'Nesklad verzije Tabidoo imenika.');
  const rows=JSON.parse(state.tracto_demo_leads);
  const raw=new Map(directory.partners.map(p=>[String(p.id),clean(p.raw?.OIB)]));
  check(raw.size===directory.partners.length&&raw.size,'Duplikat ili prazan imenik.');
  check(new Set(rows.map(r=>String(r.id))).size===rows.length&&rows.every(r=>r.id!=null),'Neispravni CRM ID-evi.');
  const tab=rows.filter(r=>r.tabidooId);
  const tax=r=>raw.get(String(r.tabidooId));
  const sources=rows.filter(r=>r.eracuniPartnerId);
  const byTax=Map.groupBy(sources,r=>clean(r.oib));
  const byId=Map.groupBy(sources,r=>String(r.eracuniPartnerId));
  const targets=Map.groupBy(tab,tax);
  const pairs=[],counts={},review=[];
  for(const r of tab){
    const oib=tax(r),matches=byTax.get(oib)||[],s=matches[0];
    let reason;
    if(oib&&clean(r.oib)&&oib!==clean(r.oib))reason='nesklad';
    else if(r.eracuniPartnerId)reason=oib?'povezano':'nepotvrdeno';
    else if(!oib)reason='bezOIB';
    else if(!valid(oib))reason='nevaljanOIB';
    else if(!s)reason='bezPara';
    else if(matches.length!==1||s.tabidooId||targets.get(oib).length!==1||
      byId.get(String(s.eracuniPartnerId)).length!==1||s.tabidooErpLink||'tabidooErpLink' in r||
      !String(s.eracuniPartnerId).trim())reason='viseMogucnosti';
    else {
      reason='zaPovezivanje';
      pairs.push({id:r.id,tabidooId:r.tabidooId,source:s.id,erp:s.eracuniPartnerId,
        identity:digest([oib,r.name,s.name]),before:Object.hasOwn(r,'eracuniPartnerId')?[r.eracuniPartnerId]:[],
        customer:r.status==='Kupac'||r.lifecycle==='customer'});
    }
    counts[reason]=(counts[reason]||0)+1;
    if(['nesklad','viseMogucnosti','nepotvrdeno'].includes(reason))review.push({id:r.id,reason});
  }
  return {rows,counts,review,pairs,token:digest([directory.version,pairs])};
}
export function change(rows,pairs,batch,undo=false){
  const updates=new Map(pairs.map(p=>[p.id,p]));
  let changed=0;
  const next=rows.map(r=>{
    const p=updates.get(r.id);
    if(!p)return r;
    check(r.tabidooId===p.tabidooId,'Promijenjen Tabidoo ID.');
    changed++;
    if(!undo){
      check(!r.eracuniPartnerId&&!r.tabidooErpLink,'Veza već postoji.');
      return {...r,eracuniPartnerId:p.erp,tabidooErpLink:{source:p.source,batch}};
    }
    check(r.eracuniPartnerId===p.erp&&r.tabidooErpLink?.batch===batch&&r.tabidooErpLink.source===p.source,'Veza je naknadno izmijenjena.');
    const copy={...r};
    delete copy.tabidooErpLink;
    delete copy.eracuniPartnerId;
    if(p.before.length)copy.eracuniPartnerId=p.before[0];
    return copy;
  });
  check(changed===pairs.length,'Promijenjen skup zapisa.');
  return next;
}
export function directory(file){
  const source=readFileSync(file,'utf8').trim();
  return JSON.parse(source.replace(/^window\.TRACTO_TABIDOO\s*=\s*/,'').replace(/;$/,''));
}
async function run([mode='preview',arg,file]){
  if(mode==='offline'){
    const {counts,review,pairs,token}=plan(JSON.parse(readFileSync(arg,'utf8')).state,directory(file));
    console.log({counts,review,customers:pairs.filter(p=>p.customer).length,token});
    return;
  }
  check(['preview','apply','undo'].includes(mode)&&process.env.DB_BACKEND==='postgres','Potreban je produkcijski PostgreSQL.');
  const {Client}=await import('pg');
  const db=new Client({connectionTimeoutMillis:5000});
  await db.connect();
  try{
    await db.query(mode==='preview'?'BEGIN READ ONLY':'BEGIN');
    await db.query("SET LOCAL lock_timeout='5s'");
    if(mode!=='preview')await db.query('SELECT pg_advisory_xact_lock(193219213, 1)');
    const {state:original,revision}=(await db.query('SELECT state,revision FROM tracto.snapshot WHERE id=1'+(mode==='preview'?'':' FOR UPDATE'))).rows[0];
    const state=JSON.parse(original);
    const undo=mode==='undo';
    let rows,pairs,batch;
    if(undo){
      check(/^[a-f0-9-]{36}$/.test(arg),'Neispravan ID serije.');
      batch=arg;
      const saved=JSON.parse(readFileSync('/app/data/links-'+batch+'.json','utf8'));
      check(saved.batch===batch,'Neispravna kopija.');
      pairs=saved.pairs;
      rows=JSON.parse(state.tracto_demo_leads);
    }else{
      const result=plan(state,directory('/app/public/tabidoo-data.js'));
      ({rows,pairs}=result);
      console.log(result.counts,'Kupci za povezivanje:',pairs.filter(p=>p.customer).length);
      console.log('Za provjeru (CRM ID):',result.review);
      if(mode==='preview'||!pairs.length){
        if(pairs.length)console.log('Potvrda plana:',result.token);
        await db.query('ROLLBACK');
        return;
      }
      check(arg===result.token,'Plan je promijenjen. Ponovi pregled.');
      batch=randomUUID();
      writeFileSync('/app/data/links-'+batch+'.json',JSON.stringify({batch,revision,date:new Date(),pairs}),{flag:'wx',mode:0o600,flush:true});
      console.log('Kopija veza u CRM volumenu. ID serije:',batch);
    }
    state.tracto_demo_leads=JSON.stringify(change(rows,pairs,batch,undo));
    const updated=JSON.stringify(state);
    const saved=await db.query('UPDATE tracto.snapshot SET state=$1,revision=revision+1 WHERE id=1 AND revision=$2 RETURNING revision,state',[updated,revision]);
    check(saved.rowCount===1&&saved.rows[0].state===updated,'Provjera upisa nije uspjela.');
    await db.query('COMMIT');
    console.log(undo?'Poništeno':'Povezano',pairs.length,'Revizija',saved.rows[0].revision,'Serija',batch);
  }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error}
  finally{await db.end()}
}
if((process.argv[1]==='-'&&process.argv[2]==='--tracto')||import.meta.url===pathToFileURL(process.argv[1]||'').href){
  run(process.argv.slice(process.argv[1]==='-'?3:2)).catch(e=>{
    console.error('Prekinuto.',e.code|| (e instanceof SyntaxError?'Neispravan JSON.':e.message));
    process.exitCode=1;
  });
}
