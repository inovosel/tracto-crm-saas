(()=>{
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const countries={HR:'Hrvatska',SI:'Slovenija',HU:'Mađarska'},programs={all:'Svi programi',auto:'TRACLAB',horeca:'TRACLEAN',parts:'SPARE PARTS',cloth:'SHINE ART',unknown:'Neraspoređen program'};
 const now=()=>TractoPurchasePriority.today();let country='HR',program='all',period='year',from=now().slice(0,4)+'-01-01',to=now(),selected='';
 const money=n=>new Intl.NumberFormat('hr-HR',{style:'currency',currency:'EUR'}).format(n);
 function iso(value) {
   const input=String(value||'').trim();
   const date=input.match(/^\d{4}-\d{2}-\d{2}(?=$|[T\s])/)?.[0]
     || input.match(/^\d{1,2}\.\s*\d{1,2}\.\s*\d{4}\.?(?=$|\s)/)?.[0];
   const timestamp=TractoPurchasePriority.day(date);
   return timestamp===null?'':new Date(timestamp).toISOString().slice(0,10);
 }

 function aggregate(records,purchases,filter) {
   const entries=TractoRegions.entries.filter(region=>Object.hasOwn(countries,region.country));
   const regions=new Map(entries.map(region=>[region.id,{...region,amount:0,buyers:new Set(),orders:new Set(),programs:{}}]));
   const totals=Object.fromEntries([...Object.keys(countries),'unknown']
     .map(code=>[code,{amount:0,buyers:new Set(),unassigned:0}]));
   let demo=0,invalid=0;
   for (const order of purchases) {
     if (!TractoCRM.isPurchase(order)) continue;
     const date=iso(order.createdAt||order.date);
     if (!date) {
       invalid++;
       continue;
     }
     if (date<filter.from || date>filter.to) continue;
     const {record:buyer}=TractoCRM.resolveOrder(order,records);
     const region=regions.get(buyer?TractoRegions.territory(buyer):'review');
     const code=region?.country||(Object.hasOwn(countries,buyer?.country)?buyer.country:'unknown');
     const total=totals[code];
     const who=buyer?.id??'order:'+order.id;

     for (const item of order.items) {
       const product=findProduct(item.id??item.productId);
       const cat=Object.hasOwn(programs,product?.cat)?product.cat:'unknown';
       if (filter.program!=='all' && cat!==filter.program) continue;
       const quantity=Number(item.qty??item.quantity);
       const price=Number(item.price??item.netPrice);
       const cents=Math.round(quantity*price*100);
       if (quantity<=0 || price<0 || !Number.isSafeInteger(cents)) continue;
       total.amount+=cents;
       total.buyers.add(who);
       if (order.demoScenario) demo+=cents;
       if (region) {
         region.amount+=cents;
         region.buyers.add(who);
         region.orders.add(order.id);
         region.programs[cat]=(region.programs[cat]||0)+cents;
       } else {
         total.unassigned+=cents;
       }
     }
   }

   for (const total of Object.values(totals)) {
     total.amount/=100;
     total.unassigned/=100;
   }
   for (const region of regions.values()) {
     region.amount/=100;
     for (const cat of Object.keys(region.programs)) region.programs[cat]/=100;
   }
   return {regions,totals,demo:demo/100,invalid};
 }
 function chart(data){const shapes=(window.TRACTO_MARKET_SHAPES||[]).filter(s=>country==='all'||s.country===country);if(!shapes.length)return ui`<p>Karta trenutačno nije dostupna.</p>`;const left=Math.min(...shapes.map(s=>s.bounds[0]))-10,top=Math.min(...shapes.map(s=>s.bounds[1]))-10,width=Math.max(...shapes.map(s=>s.bounds[2]))-left+10,height=Math.max(...shapes.map(s=>s.bounds[3]))-top+10,max=Math.max(1,...shapes.map(s=>data.regions.get(s.id)?.amount||0));return ui`<svg viewBox="${left} ${top} ${width} ${height}" style="width:100%;height:auto;max-height:590px;display:block" role="group" aria-label="Promet po županijama i regijama">${shapes.map(s=>{const r=data.regions.get(s.id),value=r?.amount||0,fill=value?`hsl(210 90% ${88-48*value/max}%)`:'#e7edf4';return ui`<path d="${s.path}" fill="${fill}" stroke="${selected===s.id?'#0c294a':'white'}" stroke-width="${selected===s.id?'2':'0.7'}" role="button" tabindex="0" data-turnover-region="${s.id}" aria-pressed="${selected===s.id}" aria-label="${esc(r?.name||s.id)}: ${money(value)}"><title>${esc(r?.name||s.id)} · ${money(value)} · ${r?.buyers.size||0} kupaca</title></path>`}).join('')}</svg><p class="note">Svijetlo: manji promet · tamnoplavo: veći promet · sivo: nema evidentiranog prometa u odabranom razdoblju.</p>`}
 function panel(){const data=aggregate(leads,orders,{from,to,program}),visible=[...data.regions.values()].filter(r=>country==='all'||r.country===country).sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name,'hr')),r=data.regions.get(selected),shown=Object.entries(data.totals).filter(([c])=>c!=='unknown'&&(country==='all'||country===c));return ui`<section class="card partner-card-section" id="tracto-turnover-map"><style>.turnover-layout{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(280px,1fr);gap:24px}.turnover-filters{display:flex;flex-wrap:wrap;gap:12px;align-items:end}.turnover-filters label{flex:1;min-width:140px}.turnover-filters [role=alert]{flex-basis:100%;margin:0}.turnover-filters [role=alert]:empty{position:absolute}.turnover-map-side{max-height:620px;overflow:auto}.turnover-layout path:focus{outline:none;stroke:#092f60;stroke-width:2}@media(max-width:850px){.turnover-layout{grid-template-columns:minmax(0,1fr)}.turnover-map-side{max-height:450px}}</style><h2>Promet po državama i regijama</h2><p>Evidentirana prodaja iz CRM narudžbi · ${t(programs[program])} · ${from} – ${to}</p><form class="turnover-filters" data-turnover-filters><label class="field">Država<select name="country">${Object.entries({...countries,all:'Sve tri države'}).map(([k,v])=>ui`<option value="${k}" ${country===k?'selected':''}>${t(v)}</option>`).join('')}</select></label><label class="field">Program<select name="program">${Object.entries(programs).map(([k,v])=>ui`<option value="${k}" ${program===k?'selected':''}>${t(v)}</option>`).join('')}</select></label><label class="field">Razdoblje<select name="period">${[['year','Ova godina'],['quarter','Ovaj kvartal'],['month','Ovaj mjesec'],['custom','Odabrani datumi']].map(([k,v])=>ui`<option value="${k}" ${period===k?'selected':''}>${t(v)}</option>`).join('')}</select></label><label class="field">Od<input name="from" type="date" value="${from}" required></label><label class="field">Do<input name="to" type="date" value="${to}" required></label><button class="btn blue small" type="submit">Prikaži</button><p class="base-import-error" role="alert"></p></form><div style="display:flex;flex-wrap:wrap;gap:14px;margin:18px 0">${shown.map(([code,x])=>ui`<div style="flex:1;min-width:160px;padding:16px;background:#edf5ff;border-radius:12px"><span>${t(countries[code])}</span><strong style="display:block;font-size:var(--ui-title)">${money(x.amount)}</strong><small>${x.buyers.size} kupaca s narudžbom · bez regije ${money(x.unassigned)}</small></div>`).join('')}</div><div class="turnover-layout"><div>${chart(data)}${r&&(country==='all'||r.country===country)?ui`<div class="successbox"><h3>${esc(r.name)} · ${money(r.amount)}</h3><p>${r.buyers.size} kupaca · ${r.orders.size} narudžbi · udio u državi ${data.totals[r.country].amount?(r.amount/data.totals[r.country].amount*100).toFixed(1):'0'}%</p>${Object.entries(r.programs).map(([p,v])=>ui`<p>${t(programs[p])}: <strong>${money(v)}</strong></p>`).join('')}</div>`:ui`<p>Klikni županiju ili regiju za detalje.</p>`}</div><div class="turnover-map-side"><table style="width:100%"><thead><tr><th>Županija / regija</th><th>Promet</th><th>Kupci</th></tr></thead><tbody>${visible.map(r=>ui`<tr><td><button class="companylink" type="button" data-turnover-region="${r.id}" aria-pressed="${selected===r.id}">${esc(r.name)}</button></td><td>${money(r.amount)}</td><td>${r.buyers.size}</td></tr>`).join('')}</tbody></table></div></div><p class="note">Bez poznate države, izvan HR/SI/HU ili bez povezanog kupca: ${money(data.totals.unknown.amount)} (sve države). Narudžbe bez prepoznatog datuma: ${data.invalid}. Zbrojevi se računaju iz količine i spremljene cijene stavki; nacrti i stornirane narudžbe nisu uključeni. API podaci još nisu povezani.</p>${data.demo?ui`<p class="note"><strong>U odabranom razdoblju postoje DEMO narudžbe: ${money(data.demo)} ukupno kroz sve države. Uključene su u prikaz.</strong></p>`:''}<p class="note">Geografski izvori karte: <a href="/assets/maps/SOURCES.md" target="_blank" rel="noopener">atribucija granica</a>.</p></section>`}
 function paint() {
   const element=document.getElementById('tracto-turnover-map');
   if (element) element.outerHTML=panel();
   return document.getElementById('tracto-turnover-map');
 }

 document.addEventListener('submit',event=>{
   const form=event.target;
   if (!form.matches('[data-turnover-filters]')) return;
   event.preventDefault();
   const values=Object.fromEntries(new FormData(form));
   const start=iso(values.from),end=iso(values.to);
   if (!start || !end || start>end) {
     form.querySelector('[role=alert]').textContent=t('Datum početka ne smije biti nakon datuma završetka.');
     return;
   }
   country=values.country;
   program=values.program;
   period=values.period;
   from=start;
   to=end;
   selected='';
   paint()?.querySelector('[data-turnover-filters] button[type=submit]')?.focus({preventScroll:true});
 });

 document.addEventListener('change',event=>{
   const field=event.target;
   if (!field.matches('[data-turnover-filters] input[type=date], [data-turnover-filters] select[name=period]')) return;
   const form=field.form;
   form.querySelector('[role=alert]').textContent='';
   if (field.type==='date') {
     form.elements.period.value='custom';
     return;
   }
   if (field.value==='custom') return;
   const today=now();
   const month=Number(today.slice(5,7));
   const quarterMonth=String(Math.floor((month-1)/3)*3+1).padStart(2,'0');
   const start={year:today.slice(0,4)+'-01-01',month:today.slice(0,7)+'-01',
     quarter:today.slice(0,4)+'-'+quarterMonth+'-01'};
   form.elements.from.value=start[field.value];
   form.elements.to.value=today;
 });

 function choose(target) {
   selected=target.dataset.turnoverRegion;
   const selector=target.closest('svg')?'path':'button';
   paint()?.querySelector(`${selector}[data-turnover-region="${selected}"]`)?.focus({preventScroll:true});
 }

 document.addEventListener('click',event=>{
   const target=event.target.closest('[data-turnover-region]');
   if (target) choose(target);
 });
 document.addEventListener('keydown',event=>{
   if ((event.key==='Enter'||event.key===' ') && event.target.matches('path[data-turnover-region]')) {
     event.preventDefault();
     choose(event.target);
   }
 });
 window.TractoTurnoverMap={panel,aggregate,iso};
})();
