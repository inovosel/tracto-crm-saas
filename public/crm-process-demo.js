/* Authorized, labelled demonstration records across the normal CRM screens. */
(()=>{
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const key='tracto_company_dashboard_v1',tag='seller3-process-demo-v1',base=99030000;
 const date=(offset=0)=>new Date(TractoPurchasePriority.day(TractoPurchasePriority.today())+offset*86400000).toISOString().slice(0,10);
 const names=['Auto Sjaj','Pjena Centar','Wash Park','Hotel Jadran','Restoran Val','Gastro Servis','Pumpa Servis','Aqua Tehnika','Čistoća Plus','Mikro Clean','Novi Wash','Novi Gastro','Kontakt Auto','Kontakt Hotel','Test Centar','Test Kuhinja','Ponuda Wash','Ponuda Hotel','Prezentacija Plus','Detailing Start'];
 function active(){return readStore(key,{}).processDemo?.state==='active'}
 function seed(){const settings=readStore(key,{names:{},weeks:{}});if(settings.processDemo||!window.crmIsAdmin||window.crmDemo?.enabled===false)return;
  const docs=readStore('tracto_sales_documents_v1',[]),metrics={sales:0,newSales:0,calls:0,contacts:20,meetings:0,offers:0};
  names.forEach((name,i)=>{const cat=['auto','horeca','parts','cloth'][i%4],pool=[...catalogIndex.values()].filter(p=>p.cat===cat&&p.price>0),p=pool[i%pool.length];if(!p)return;const sold=i<10,offered=sold||i===16||i===17,contacted=i<10||i>=12,phase=sold?'closing':i<14?'qualification':i<16?'demonstration':i<18?'closing':'presentation',qty=10+i,amount=Math.round(p.price*qty*100)/100,id=base+i;
   const group=Object.values(window.TractoCustomerGroups.groups[cat].sections).flat()[i%Object.values(window.TractoCustomerGroups.groups[cat].sections).flat().length];
   const record={id,name:'DEMO · '+name,person:'Ogledni kontakt '+(i+1),email:'',phone:'',region:['Zagreb','Split','Rijeka','Varaždin'][i%4],country:'HR',sellerId:'3',program:cat,customerGroup:group,segment:group,lifecycle:sold?'customer':'lead',status:sold?'Kupac':offered?'Ponuda':contacted?'Kontaktiran':'Novi',done:false,priority:i%3===0?'Visok':'Srednji',reason:offered&&!sold?'DEMO · provjeriti odgovor na ponudu':sold?'DEMO · provjeriti zadovoljstvo kupca':'DEMO · nastaviti prodajni proces',nextDate:date(i%3-1),createdAt:date(-14),salesProcessOpenedAt:date(-14),salesLastProgressAt:date(-2),last:contacted?'Ogledni razgovor':'Bez kontakta',qualified:i>=14||sold?100:30,usedProductIds:[p.id],annualPotential:amount*12,revenue:sold?amount:0,demoScenario:tag,salesProgress:{phase,changedAt:date(-2),nextDate:date(1)},history:['DEMO · primjer kroz standardne CRM ekrane',...(contacted?['Poziv zabilježen · potvrđene potrebe']:[]),...(sold?['Kvalifikacija, prezentacija i demonstracija završene','Ponuda prihvaćena · kreirana narudžba']:[])]};
   if(contacted){record.lastLoggedCallDay=date(-2);record.lastCallOutcome='Razgovarano';metrics.calls+=3}if(sold||i>=14){record.qualification={date:date(-5),program:cat};metrics.meetings++}if(sold)record.customerSince=date(-1);leads.push(record);
   if(offered){metrics.offers++;const document={id:'demo3-'+String(i).padStart(3,'0')+'-process',customerId:String(id),buyer:{name:record.name,taxNumber:'',street:'Ogledna adresa',postalCode:'',city:record.region,country:'HR'},date:date(-3),items:[{productId:p.id,code:p.sku,name:p.name,quantity:qty,basePrice:p.price,discount:0,netPrice:p.price}],quoteOnly:!sold,quote:{date:date(-3),sentAt:date(-3),...(sold?{convertedAt:date(-1)}:{})},note:'DEMO · nije stvarni dokument i ne slati u ERP',demoScenario:tag};docs.push(document);if(sold){orders.push({id:'DEMO3-NK-'+(i+1),customerId:id,customer:record.name,items:[{id:p.id,name:p.name,price:p.price,qty}],total:amount,date:date(-1),createdAt:date(-1),status:'confirmed',demoScenario:tag});metrics.sales+=amount;if(i<6)metrics.newSales+=amount}}
  });
  const day=date(-1),monday=new Date(TractoPurchasePriority.day(day));monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);const week=monday.toISOString().slice(0,10);
  settings.dailyResults||={};settings.dailyResults[day]||={};const previousDaily=settings.dailyResults[day]['3'];settings.dailyResults[day]['3']={...Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,(previousDaily?.[k]||0)+v])),demoScenario:tag};settings.weeks||={};settings.weeks[week]||={};settings.weeks[week].results||={};const previousWeekly=settings.weeks[week].results['3'];settings.weeks[week].results['3']={...previousWeekly,actual:Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,(previousWeekly?.actual?.[k]||0)+v]))};settings.processDemo={state:'active',day,week,metrics,previousDaily,previousWeekly};
  crmStore.setItem('tracto_sales_documents_v1',JSON.stringify(docs));crmStore.setItem(key,JSON.stringify(settings));save();
 }
 const prior=render;
 render=function(){
  if(!window.crmBooting)seed();
  prior();
  if(!location.hash.startsWith('#crm') || (!active() && !(window.crmDemo?.present && window.crmCanManageAccounts))) return;
  document.querySelector('#app .crmcontent')?.insertAdjacentHTML('afterbegin',ui`<section class="successbox">
    <strong>Ogledni podaci</strong>
    ${active()?ui`<p>Ogledni zapisi i iznosi uključeni su u CRM izvještaje.</p>`:''}
    ${window.crmCanManageAccounts?ui`<button class="btn soft small" type="button" data-remove-process-demo>Ukloni demo podatke</button>`:''}
  </section>`);
 };
 document.addEventListener('click',event=>{
  if(!event.target.closest('[data-remove-process-demo]') || !window.crmCanManageAccounts) return;
  openOverlay(t('Ukloni demo podatke'),ui`<form id="crm-remove-demo">
    <p>Potvrdi uklanjanje označenih oglednih zapisa. Korisnički računi i ostali zapisi ostaju u CRM-u.</p>
    <p role="alert"></p>
    <button class="btn blue" type="submit">Potvrdi uklanjanje</button>
  </form>`,true);
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id!=='crm-remove-demo' || !window.crmCanManageAccounts) return;
  event.preventDefault();
  const button=form.querySelector('button');
  if(button.disabled) return;
  button.disabled=true;
  const message=form.querySelector('[role=alert]');
  try {
   if(await crmStore.flush()) {
    const response=await fetch('/api/admin/demo-data',{method:'DELETE',cache:'no-store'});
    if(response.ok) {
     location.reload();
     return;
    }
   }
   message.textContent=t('Uklanjanje demo podataka nije potvrđeno. Pokušaj ponovno.');
  } catch {
   message.textContent=t('Uklanjanje demo podataka nije potvrđeno. Pokušaj ponovno.');
  }
  button.disabled=false;
 });
 window.TractoScenario={active,seed};
})();
