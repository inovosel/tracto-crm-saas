import {invoicePartner} from './eracuni.mjs';

const tax = value => String(value??'').trim().toUpperCase().replace(/^HR/,'').replace(/[\s.-]/g,'');
const erp = r => String(r.eracuniPartnerId??'').trim();
const day = 86400000;
const today = now => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zagreb'}).format(now);
function dateOf(value) {
  const local=String(value??'').match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\.?$/);
  const date=local ? [local[3],local[2].padStart(2,'0'),local[1].padStart(2,'0')].join('-') : String(value??'').split('T')[0];
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10)===date ? date : '';
}

// Keep only a dated count, never invoice contents. The key is scoped to the ERP configuration.
export async function rememberPurchases(storage,key,data) {
  return storage.transaction(db=>recordPurchases(db,key,data));
}

export async function recordPurchases(db,key,data) {
    const until=today(data.fetchedAt);
    const dates=data.invoices.filter(x=>x.amount>0 && x.date<=until).map(x=>x.date).sort();
    await db.run('DELETE FROM partner_evidence WHERE checked_at<?',data.fetchedAt-30*day);
    await db.run(`INSERT INTO partner_evidence (partner_key,checked_at,invoice_count,last_date)
      VALUES (?,?,?,?) ON CONFLICT(partner_key) DO UPDATE SET checked_at=excluded.checked_at,
      invoice_count=excluded.invoice_count,last_date=excluded.last_date WHERE partner_evidence.checked_at<excluded.checked_at`,
      key,data.fetchedAt,dates.length,dates.at(-1)||'');
    return dates.length;
}

export async function partnerReview(db,state,directory,key,now=Date.now()) {
  const records=JSON.parse(state.tracto_demo_leads||'[]');
  const orders=JSON.parse(state.tracto_demo_orders||'[]');
  const facts=new Map((await db.all('SELECT * FROM partner_evidence WHERE checked_at>=?',now-30*day)).map(r=>[r.partner_key,r]));
  const until=today(now);
  const dates=new Map();
  for(const order of orders) {
    const date=dateOf(order.createdAt||order.date);
    if(order.customerId==null || !date || date>until || !(order.total>0) ||
       ['draft','cancelled','canceled','nacrt','stornirano','otkazano'].includes(String(order.status??'').trim().toLowerCase()) ||
       !Array.isArray(order.items)||!order.items.some(x=>x.qty>0 && x.price>0))continue;
    const id=String(order.customerId);
    if(date>(dates.get(id)||''))dates.set(id,date);
  }
  const groups=new Map(),byId=new Map(records.map(r=>[String(r.id),r]));
  const raw=r=>tax(directory?.partners.get(String(r.tabidooId)));
  const keys=r=>[erp(r)&&'erp:'+erp(r),...new Set([tax(r.oib),r.tabidooId&&raw(r)].filter(Boolean).map(x=>'tax:'+x))].filter(Boolean);
  for(const r of records)for(const k of keys(r)){
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(r);
  }
  const orderOwners=new Set(orders.map(order=>String(order.customerId)));
  const country=r=>String(r.country||'').trim().toUpperCase();
  const review=records.map(r=>{
    const id=String(r.id),partner=erp(r);
    const others=[...new Set(keys(r).flatMap(k=>groups.get(k)))].filter(x=>x!==r);
    const source=r.tabidooErpLink && byId.get(String(r.tabidooErpLink.source));
    const validLink=!!(source && partner && (!country(source)||!country(r)||country(source)===country(r)) && invoicePartner(r,records,directory,state.tracto_tabidoo_version));
    const duplicate=others.some(x=>!validLink || x!==source || x.lifecycle==='customer'||x.status==='Kupac');
    const conflict=!!((r.tabidooErpLink&&!validLink) || (r.tabidooId && partner &&
      (!raw(r)||directory?.version!==state.tracto_tabidoo_version || (tax(r.oib)&&raw(r)!==tax(r.oib)))));
    const clear=!conflict&&!duplicate;
    const fact=partner && clear ? facts.get(key(partner)) : null;
    const orderDate=dates.get(id)||'';
    const customer=r.status==='Kupac'||r.lifecycle==='customer';
    const changedAt=Date.parse(r.customerReclassifiedAt);
    const changedDay=Number.isFinite(changedAt)?today(changedAt):'';
    const newEvidence=!changedDay||orderDate>changedDay||fact?.last_date>changedDay;
    return {id,conflict,duplicate,related:others.slice(0,10).map(x=>String(x.id)),orderDate,
      checkedAt:Number(fact?.checked_at||0),invoiceDate:fact?.last_date||'',count:fact?.invoice_count||0,
      canCheck:!!(partner&&clear),suggest:!!(!customer&&newEvidence&&clear&&(orderDate||fact?.invoice_count))};
  });
  // A verified alias keeps its CRM identity. The source remains available in the raw list.
  const byReview=new Map(review.map(x=>[x.id,x]));
  for(const item of review){
    const row=byId.get(item.id);
    if(!row.tabidooErpLink||!item.canCheck||item.related.length!==1)continue;
    const source=byId.get(String(row.tabidooErpLink.source));
    const other=byReview.get(String(source?.id));
    if(!other||other.related.length!==1||other.related[0]!==item.id||other.conflict)continue;
    if(orderOwners.has(other.id)||source.openActivityCount>0||Object.keys(source.brandOwners||{}).length||source.sellerId||source.lifecycle==='lead'||source.customerJournal?.length||
       source.productPricing&&Object.keys(source.productPricing).length)continue;
    item.erpSource=other.id;
    other.representedBy=item.id;
    other.duplicate=false;
  }
  return review;
}

export function approvePartner(state,id,actor,now=new Date()) {
  const rows=JSON.parse(state.tracto_demo_leads);
  const target=rows.find(r=>String(r.id)===id);
  const activities=JSON.parse(state.tracto_demo_activities||'[]');
  const date=now.toISOString();
  const text='Potvrđen status kupca prema kupnji · '+actor+' · '+date;
  delete target.customerReclassifiedAt;
  Object.assign(target,{previousLeadStatus:target.status,lifecycle:'customer',status:'Kupac',
    customerSince:date,customerConversion:'purchase-review',
    history:[text,...(Array.isArray(target.history)?target.history:[])]});
  activities.unshift({text:target.name+' · '+text,date:now.toLocaleString('hr-HR',{timeZone:'Europe/Zagreb'})});
  return {...state,tracto_demo_leads:JSON.stringify(rows),tracto_demo_activities:JSON.stringify(activities)};
}
