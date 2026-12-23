// Aggregate only confirmed CRM changes. No customer data or free-form notes in this table.
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zagreb'});
export const salesDay=now=>calendar.format(now);
function rows(value){
  try{
    const list=JSON.parse(value||'[]');
    return Array.isArray(list)?list.filter(x=>x&&typeof x==='object'&&!x.demoScenario):[];
  }catch{return []}
}
const indexed=list=>new Map(list.filter(x=>x?.id!=null).map(x=>[String(x.id),x]));
const different=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);

export function activityDelta(before,after){
  const counts={calls:0,offers:0,sent:0,orders:0,contacts:0,meetings:0,tasks:0,other:0};
  const calls=new Set();
  if(before.tracto_demo_activities!==after.tracto_demo_activities){
    const seen=new Set(rows(before.tracto_demo_activities).map(a=>a.callId));
    for(const a of rows(after.tracto_demo_activities)){
      if(!a.callId||seen.has(a.callId))continue;
      seen.add(a.callId);
      calls.add(String(a.recordId));
      counts.calls++;
    }
  }
  for(const key of ['tracto_demo_leads','tracto_demo_orders','tracto_sales_documents_v1']){
    if(before[key]===after[key])continue;
    const previous=indexed(rows(before[key]));
    for(const [id,item] of indexed(rows(after[key]))){
      const old=previous.get(id);
      previous.delete(id);
      if(!different(old,item))continue;
      if(key==='tracto_demo_leads'){
        if(!old){counts.contacts++;continue}
        const prior=indexed(Array.isArray(old.customerJournal)?old.customerJournal:[]);
        let classified=calls.has(id);
        for(const [entryId,entry] of indexed(Array.isArray(item.customerJournal)?item.customerJournal:[])){
          const earlier=prior.get(entryId);
          if(!different(earlier,entry))continue;
          if(entry.kind==='meeting'&&entry.status==='done'&&earlier?.status!=='done')counts.meetings++;
          else if(entry.kind==='task'&&entry.status==='done'&&earlier?.status!=='done')counts.tasks++;
          else counts.other++;
          classified=true;
        }
        if(!classified)counts.other++;
      }else if(key==='tracto_demo_orders'){
        if(!old)counts.orders++;
        else counts.other++;
      }else{
        let classified=false;
        if(item.quote&&!old?.quote){counts.offers++;classified=true}
        if(item.quote?.sentAt&&!old?.quote?.sentAt){counts.sent++;classified=true}
        if(!item.quoteOnly&&(!old||old.quoteOnly)){counts.orders++;classified=true}
        if(!classified&&!item.attempted)counts.other++;
        else if(item.remote&&!old?.remote)counts.other++;
      }
    }
    counts.other+=previous.size;
  }
  // A single save can also update derived fields alongside a call or document.
  const auxiliary=['tracto_requests','tracto_general_base_checks_v1','tracto_crm_campaigns_v1','tracto_crm_products_v1','tracto_crm_qualification_v1','tracto_company_dashboard_v1'];
  if(!Object.values(counts).some(Boolean)&&auxiliary.some(key=>before[key]!==after[key]&&
    [before[key],after[key]].some(value=>value&&!['[]','{}','null'].includes(value))))counts.other++;
  return counts;
}

export async function recordSellerActivity(db,actor,before,after,now=Date.now()){
  const profile=actor.salesProfileId;
  if(!profile)return;
  const delta=activityDelta(before,after);
  if(!Object.values(delta).some(Boolean))return;
  const day=salesDay(now);
  const old=await db.get('SELECT totals FROM seller_daily_activity WHERE day=? AND profile_id=?',day,profile);
  const totals=JSON.parse(old?.totals||'{}');
  for(const [key,n] of Object.entries(delta))totals[key]=(totals[key]||0)+n;
  await db.run(`INSERT INTO seller_daily_activity(day,profile_id,totals,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(day,profile_id) DO UPDATE SET totals=excluded.totals,updated_at=excluded.updated_at`,
    day,profile,JSON.stringify(totals),now);
}

export async function sellerActivity(db,now=Date.now()){
  const day=salesDay(now);
  const rows=await db.all('SELECT profile_id,totals,updated_at FROM seller_daily_activity WHERE day=?',day);
  return {day,profiles:Object.fromEntries(rows.map(r=>[r.profile_id,{...JSON.parse(r.totals),updatedAt:Number(r.updated_at)}]))};
}
