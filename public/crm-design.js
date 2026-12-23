/* Tracto CRM visual refresh. Metrics use browser preview records only. */
(()=>{
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
 let region='all',tab='contact',priority='all',query='',contactPriority='all';
 let dashboardTableRecords=[];
 const colors=['#087cff','#11bd83','#ffad0b','#8c4cf0','#ff4d83','#aebed1'];
 const regionName=()=>t(TractoRegions.entries.find(x=>x.id===region)?.name||'Sve županije i regije');
 const scoped=()=>leads.map(crmContactRecord).filter(l=>region==='all'||TractoRegions.territory(l)===region);
 const requests=()=>readStore('tracto_requests',[]);
 const language=window.TractoCrmLanguage;
 const accountName=()=>window.crmAccount?.name || language.text('Korisnik');
 const accountRole=()=>window.crmAccount?.role==='super_admin' ? 'Super administrator' : 'Prodavatelj';
 let readCount=window.crmReadActivities||0;
 let marking=0;
 function activityBell(){
   const unread=Math.max(0,activities.length-readCount);
   const label=t('Pregled aktivnosti')+(unread?' · '+unread+' '+(language.current()==='en'?'unread':'nepročitanih'):'');
   return `<button type="button" class="crm-notifications" data-crm-ui="notifications" aria-label="${esc(label)}">${icon('bell')}${unread?`<b aria-hidden="true">${unread>99?'99+':unread}</b>`:''}</button>`;
 }
 function refreshBell(){
   const bell=document.querySelector('.crm-notifications');
   if(!bell)return;
   const template=document.createElement('template');
   template.innerHTML=activityBell();
   const fresh=template.content.firstElementChild;
   bell.setAttribute('aria-label',fresh.getAttribute('aria-label'));
   bell.replaceChildren(...fresh.childNodes);
 }
 async function acknowledgeActivities(){
   const count=activities.length;
   if(count<=readCount)return;
   const previous=readCount;
   const attempt=++marking;
   readCount=count;
   // Keep the click target attached for the sales alerts listener.
   setTimeout(refreshBell,0);
   try{
     if(await crmStore.markActivitiesRead(count))return;
   }catch{}
   if(attempt!==marking)return;
   readCount=previous;
   refreshBell();
   window.TractoNotifications.show(language.current()==='en'?
     'Could not save read status. Refresh the page and try again.':
     'Status čitanja nije spremljen. Osvježi stranicu i pokušaj ponovno.','error');
 }
 function showActivities(){
   const rows=activities.slice();
   const entries=start=>rows.slice(start,start+30).map(x=>`<div class="timeline-item">${esc(x.text)}<small>${esc(x.date)}</small></div>`).join('');
   const more=rows.length>30?`<button type="button" class="btn soft" data-older-activities>${language.current()==='en'?'Show older activities':'Prikaži starije aktivnosti'}</button>`:'';
   openOverlay(t('Pregled aktivnosti'),rows.length?entries(0)+more:ui`<p class="empty">Još nema spremljenih aktivnosti. Zabilježite poziv ili izradite probnu narudžbu.</p>`);
   const button=document.querySelector('[data-older-activities]');
   let offset=30;
   button?.addEventListener('click',()=>{
     button.insertAdjacentHTML('beforebegin',entries(offset));
     offset+=30;
     if(offset>=rows.length)button.remove();
   });
   void acknowledgeActivities();
 }
 function navigation(route) {
  const profile=window.crmAccount?.salesProfileId;
  const day=profile ? 'crm/sales/'+encodeURIComponent(profile) : '';
  const tabidoo=Boolean(window.TRACTO_TABIDOO);
  const current=route.startsWith('crm/partner/') ? (leads.some(r=>'crm/partner/'+r.id===route&&crmStage(r)==='customer')?'crm/clients':'crm/leads')
    : route==='crm/contacts' ? 'crm/directory'
    : route.startsWith('crm/sales/') && route!==day ? 'crm/sales' : route;
  const links=items=>items.map(([target,iconName,label])=>navLink(target,iconName,label,current===target)).join('');
  const quick=[
    ['crm','grid','TRACTO dashboard'],
    ...(day ? [[day,'clock','Moj prodajni dan']] : []),
    ['crm/calls','check','Zadaci i pozivi'],
    ['crm/calendar','calendar','Kalendar'],
    ['crm/leads','people','Potencijalni kupci'],
    ['crm/clients','user','Kupci'],
    ['crm/quotes','file','Ponude kupcima'],
  ];
  const groups=[
    ['sales','chart','Prodaja',[
      ['crm/sales','chart','Dashboard prodaje'],
      ['crm/qualification','target','Kvalifikacija'],
      ['crm/requests','file','Upiti za ponudu'],
      ['crm/orders','cart','Prodaja i narudžbe'],
      ['crm/products','box','Proizvodi'],
      ['crm/campaigns','chart','Marketing'],
    ]],
    ['directory','people','Baze i kontakti',[
      ['crm/partners','people','Svi partneri'],
      ['crm/directory','people','Kontakti / imenik'],
      ...(tabidoo ? [['crm/branches','box','Poslovnice'],['crm/activities','clock','Aktivnosti']] : []),
      ['crm/general-base','people','Opća baza'],
      ['crm/general-base/distributors','people','Potencijalni distributeri'],
      ['crm/import','file','Uvoz podataka'],
    ]],
    ['maps','target','Karte',[
      ['crm/map','target','Karta kontakata'],
      ['crm/market-map','chart','Karta tržišta'],
    ]],
  ];
  return ui`${links(quick)}
    <div class="crm-nav-groups">
      ${groups.map(([key,symbol,label,items])=>ui`<details name="crm-sections" class="crm-nav-group" data-nav-group="${key}"
          ${items.some(([target])=>target===current)?'open':''}>
        <summary>${icon(symbol)}${language.span(label)}</summary>
        <div>${links(items)}</div>
      </details>`).join('')}
    </div>
    ${navLink('crm/settings','settings','Postavke',current==='crm/settings')}
    ${window.crmIsAdmin ? navLink('crm/admin','gear','Admin',current==='crm/admin') : ''}`;
 }
 function navLink(target,iconName,label,active) {
  const count=target==='crm/calls' ? ui`<span class="sidenum">${leads.map(crmContactRecord).filter(lead=>!lead.done).length}</span>` : '';
  return ui`<a href="#${target}" class="sidelink ${active?'active':''}" ${language.attr('title',label)} ${active?'aria-current="page"':''}>${icon(iconName)}<span class="navtext">${language.span(label)}</span>${count}</a>`;
 }
 crmShell=function(content){
  const route=location.hash.slice(1);
  return ui`<div class="crm crm-refresh" ${language.region()}>
  <a class="crm-skip-link" href="#crm-main" data-crm-skip>${language.span('Preskoči na glavni sadržaj')}</a>
  <aside class="sidebar">
    <div class="crm-sidebar-scroll">
    <div class="crm-sidebar-header">
      <a class="crm-wordmark" href="#crm" aria-label="TRACTO CRM">TRACTO<span>CRM</span></a>
      <button type="button" class="crm-nav-close" data-crm-nav-close ${language.attr('aria-label','Zatvori izbornik')} autofocus>${language.span('Zatvori')}</button>
    </div>
    <nav ${language.attr('aria-label','CRM izbornik')}>
      ${navigation(route)}
    </nav><div class="crm-side-brand"><img src="assets/logos/tracto-official-dark.svg" alt="TRACTO"><small>THE CLEANEST CHOICE</small></div>
    </div>
  </aside>
  <dialog id="crm-nav-dialog" class="crm-nav-dialog" ${language.attr('aria-label','CRM izbornik')}></dialog>
  <div class="crmarea">
    <header class="crmbar">
      <button type="button" class="crm-nav-trigger" data-crm-nav-open aria-controls="crm-nav-dialog" aria-expanded="false">${icon('menu')}${language.span('Izbornik')}</button>
      <button type="button" class="crm-global-search-trigger" data-crm-global-search-open
        aria-haspopup="dialog" aria-controls="crm-global-search" aria-keyshortcuts="Control+K Meta+K">
        ${icon('search')}${language.span('Pretraži CRM')}<kbd aria-hidden="true">Ctrl / ⌘ K</kbd>
      </button><div class="crm-toolbar"><label class="sr-only" for="crm-region">${language.span('Regija nadzorne ploče')}</label><select id="crm-region" ${language.attr('aria-label','Županija / regija')} ${(route.startsWith('crm/sales')||['crm/leads','crm/clients','crm/calls','crm/directory','crm/contacts','crm/branches','crm/activities','crm/calendar'].includes(route))?'':'hidden'}><option value="all" data-crm-text="Sve županije i regije">${language.text('Sve županije i regije')}</option>${TractoRegions.options(region)}</select><span class="crm-date">${icon('calendar')} ${new Intl.DateTimeFormat('hr-HR',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date())}</span>${route==='crm/products'||window.TractoCart?.hasItems() ? window.TractoCart?.button()||'':''}${activityBell()}<button type="button" class="crm-profile" data-crm-ui="profile" ${language.attr('aria-label','Korisnički račun')}><span class="avatar" aria-hidden="true">${esc(accountName().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase())}</span><span><strong>${esc(accountName())}</strong><small>${language.span(accountRole())}</small></span><span>⌄</span></button></div></header>
    <main id="crm-main" class="crmcontent" tabindex="-1">${window.crmStaging?`<p class="note" role="note"><strong>STAGING</strong> · ${language.current()==='en'?'Use test data only':'Koristi samo testne podatke'}</p>`:''}${content}</main>
  </div>
 </div>`;
 };
 function spark(color,i){return ui`<svg class="kpi-spark" viewBox="0 0 76 33" aria-hidden="true"><path d="M2 30 L15 ${23-i} L25 25 L36 12 L48 15 L61 22 L74 9 L74 33 L2 33Z" fill="${color}" opacity=".08"/><path d="M2 30 L15 ${23-i} L25 25 L36 12 L48 15 L61 22 L74 9" fill="none" stroke="${color}" stroke-width="2"/></svg>`}
 function metric(ic,label,value,sub,color,route,i){return ui`<a class="crm-kpi" href="${route}" style="--kpi:${color}"><div class="kpi-icon">${icon(ic)}</div><div class="kpi-copy"><span>${label}</span><strong>${value}</strong><small>${sub}</small></div>${spark(color,i)}</a>`}
 function salesChart(){const vals=[15,23,30,28,32,39,44,47,55,61,69,78],months=['Sij','Velj','Ožu','Tra','Svi','Lip','Srp','Kol','Ruj','Lis','Stu','Pro'];return ui`<section class="card crm-panel"><div class="cardhead"><h2>Prodaja po mjesecima</h2><span class="panel-select">2026 · prikaz</span></div><div class="crm-chart-legend"><span><i style="background:#1483ff"></i>Prihod · ilustracija</span><span><i style="background:#b9d9ff"></i>Ponude · ilustracija</span></div><svg class="sales-svg" viewBox="0 0 500 190" role="img" aria-label="Ogledni mjesečni graf, nije stvarni promet"><defs><linearGradient id="crm-bars" x2="0" y2="1"><stop stop-color="#329cff"/><stop offset="1" stop-color="#0073f9"/></linearGradient></defs>${[0,20,40,60,80].map(v=>ui`<line x1="35" y1="${155-v*1.6}" x2="490" y2="${155-v*1.6}" stroke="#edf2f8"/><text x="22" y="${159-v*1.6}" text-anchor="end" fill="#7c8eaa" font-size="10">${v?v+'K':0}</text>`).join('')}${vals.map((v,i)=>ui`<rect x="${43+i*37}" y="${155-v*1.6}" width="25" height="${v*1.6}" rx="3" fill="url(#crm-bars)"/><text x="${55+i*37}" y="179" text-anchor="middle" fill="#7184a0" font-size="10">${months[i]}</text>`).join('')}<polyline points="${vals.map((v,i)=>`${55+i*37},${149-v*1.25}`).join(' ')}" fill="none" stroke="#b6d8ff" stroke-width="2"/>${vals.map((v,i)=>ui`<circle cx="${55+i*37}" cy="${149-v*1.25}" r="3.4" fill="#b6d8ff"/>`).join('')}</svg><p class="panel-footnote">Ogledni graf izgleda · stvarni promet slijedi iz e-racuna.</p></section>`}
 let funnelView='all';
 function funnel(prospects,customers){
   const existing=customers.filter(record=>!record.assortmentClosedAt);
   const documents=window.crmDocumentsByBuyer?.();
   const hasQuote=record=>(documents?.get(String(record.id))||[])
     .some(doc=>doc.quote&&!doc.quote.convertedAt&&!doc.quote.declinedAt);
   const newStage=record=>{
     if (hasQuote(record)||record.status==='Ponuda') return 'Ponuda';
     if (record.status==='Sastanak') return 'Sastanak';
     const contacted=record.tabidooId?window.TRACTO_CONTACTED_PARTNERS?.has(record.tabidooId):!['Novi','Kontakt'].includes(record.status);
     return contacted||record.lastLoggedCallDay?'Kontaktirani':'Novi potencijalni kupci';
   };
   const existingStage=record=>{
     if (hasQuote(record)||record.salesNextAction?.kind==='quote') return 'Ponuda';
     if (record.salesNextAction?.kind==='meeting') return 'Sastanak';
     return 'Širenje asortimana';
   };
   const stages=new Map([
     ['Novi potencijalni kupci',0],['Kontaktirani',0],['Širenje asortimana',0],['Sastanak',0],['Ponuda',0]
   ]);
   const count=(records,stage)=>{for(const record of records){const label=stage(record);stages.set(label,stages.get(label)+1)}};
   if (funnelView!=='existing') count(prospects,newStage);
   if (funnelView!=='new') count(existing,existingStage);
   if (funnelView==='existing') {
     stages.delete('Novi potencijalni kupci');
     stages.delete('Kontaktirani');
   }
   if (funnelView==='new') stages.delete('Širenje asortimana');
   const total=[...stages.values()].reduce((sum,value)=>sum+value,0);
   const options=[['all','Svi',prospects.length+existing.length],['new','Novi',prospects.length],['existing','Postojeći',existing.length]];
   return ui`<section class="card crm-panel"><div class="cardhead"><h2>Prodajni lijevak</h2><a href="#${funnelView==='existing'?'crm/clients':'crm/leads'}">Pregled →</a></div>
     <div class="dashboard-tabs" aria-label="Prikaz prodajnog lijevka">${options.map(([id,label,n])=>ui`<button type="button" class="${id===funnelView?'active':''}" aria-pressed="${id===funnelView}" data-funnel-view="${id}">${esc(t(label))} (${n})</button>`).join('')}</div>
     <div class="crm-funnel"><div class="funnel-shape">${[...stages].map((_,i)=>ui`<div style="--funnel:${colors[i]};width:${100-i*15}%"></div>`).join('')}</div>
     <div class="funnel-labels">${[...stages].map(([label,n])=>ui`<div><strong>${n}</strong><small>${total?Math.round(n/total*100):0}%</small><span>${esc(t(label))}</span></div>`).join('')}</div></div>
     <p class="panel-footnote">${t(funnelView==='new'?'Potencijalni kupci do prve narudžbe.':'Postojeći kupci ostaju u lijevku dok je asortiman otvoren za širenje.')}</p></section>`;
 }
 document.addEventListener('click',event=>{
   const button=event.target.closest('[data-funnel-view]');
   if (!button) return;
   const scroll=window.scrollY;
   funnelView=button.dataset.funnelView;
   crmRequestRender();
   window.scrollTo(0,scroll);
   document.querySelector(`[data-funnel-view="${funnelView}"]`)?.focus({preventScroll:true});
 });
 const segmentContexts=new Map();
 function donut(list,seller){const contextKey=String(seller?.id||'all');segmentContexts.set(contextKey,{seller,list});const seg=[...new Set(list.map(l=>l.segment))].map((s,i)=>({s,n:list.filter(l=>l.segment===s).length,c:colors[i%colors.length]}));let start=0;const stops=seg.map(x=>{const before=start;start+=x.n/(list.length||1)*100;return `${x.c} ${before}% ${start}%`});return ui`<section class="card crm-panel"><div class="cardhead"><h2>Segmenti potencijalnih kupaca</h2><button type="button" class="panel-select" data-open-segment-base="${esc(contextKey)}" aria-expanded="false" aria-controls="crm-wide-segment-base" aria-label="Otvori bazu potencijalnih kupaca po segmentima">Baza</button></div><div class="crm-donut-layout"><div class="crm-donut" style="background:${list.length?'conic-gradient('+stops.join(',')+')':'#e9eff6'}"><div><strong>${list.length}</strong><span>Potencijalnih kupaca</span></div></div><div class="donut-legend">${seg.map(x=>ui`<div><i style="background:${x.c}"></i><span>${esc(x.s)}</span><strong>${Math.round(x.n/(list.length||1)*100)}%</strong></div>`).join('')||ui`<p>Nema podataka.</p>`}</div></div><p class="panel-footnote">Raspodjela prema segmentima iz baze.</p></section>`}
 const priorityRank=l=>({Visok:0,Srednji:1,Nizak:2}[l.priority]??3);
 const prioritySort=(a,b)=>priorityRank(a)-priorityRank(b)||(a.nextDate||'9999').localeCompare(b.nextDate||'9999');
 document.addEventListener('click',event=>{
   const button=event.target.closest('[data-crm-partner-export] [data-crm-sheet-export]');
   if (button) void window.TractoSpreadsheets.downloadPartners(button);
 });
 const priorLeadRows=leadRows;leadRows=function(list){return priorLeadRows([...list].sort(prioritySort))};
 function tasks(list){const pending=(window.TractoPriorityRules?.forRecords(list)||list).filter(l=>!l.done).sort(prioritySort),groups=[['Visok','red','Prvo obradi','Najviši prioritet za kontakt'],['Srednji','amber','Sljedeće na redu','Obradi nakon visokog prioriteta'],['Nizak','green','Redoviti kontakt','Planiraj nakon hitnijih kontakata']];return ui`<section class="contact-focus" aria-label="Zadaci za kontakt po prioritetu"><div class="contact-focus-heading"><div><p>PRODAJNI FOKUS</p><h2>Zadaci za kontakt <span>${pending.length}</span></h2><small>Prvo visoki prioritet, zatim srednji i niski. Otvori zadatak i zabilježi ishod.</small></div><a href="#crm/calls">Otvori sve zadatke ${icon('arrow')}</a></div><div class="contact-priority-summary">${groups.map(([name,color,label])=>ui`<button data-contact-priority="${name}" class="contact-summary ${color} ${contactPriority===name?'selected':''}" aria-pressed="${contactPriority===name}"><span class="priority-indicator"></span><span><strong>${esc(t(name+' prioritet'))}</strong><small>${esc(t(label))}</small></span><b>${pending.filter(l=>l.priority===name).length}</b></button>`).join('')}</div>${contactPriority!=='all'?ui`<div class="contact-filter-note">Prikaz: ${esc(t(contactPriority+' prioritet'))} <button data-contact-priority="all">Prikaži sve prioritete ×</button></div>`:''}<div class="contact-priority-groups ${contactPriority!=='all'?'filtered':''}">${groups.filter(([name])=>contactPriority==='all'||contactPriority===name).map(([name,color,label,description])=>{const items=pending.filter(l=>l.priority===name);return ui`<section class="priority-group ${color}"><div class="priority-group-head"><h3><span class="priority-indicator"></span>${esc(t(name+' prioritet'))}</h3><span>${items.length}</span></div><p class="priority-group-desc">${esc(t(description))}</p><div class="priority-group-list" tabindex="0" aria-label="${esc(t('Kontakti'))}: ${esc(t(name+' prioritet'))}">${items.slice(0,4).map((l,i)=>ui`<div class="priority-contact"><div class="priority-contact-top"><button class="priority-company" data-action="detail" data-id="${l.id}">${esc(l.name)}</button>${name==='Visok'&&i===0?ui`<span class="first-call">PRVI NA REDU</span>`:''}</div><small>${esc(l.person)} · ${esc(l.region)}</small><p>${esc(l.reason)}</p><div class="priority-contact-footer"><span>${l.nextDate?esc(new Date(l.nextDate+'T12:00:00').toLocaleDateString('hr-HR')):esc(t(l.status))}</span><button data-action="call" data-id="${l.id}">${icon('phone')} Zabilježi poziv</button></div></div>`).join('')||'<div class="priority-no-tasks">'+icon('check')+t('Nema kontakata na čekanju.')+'</div>'}</div>${items.length>4?ui`<a class="priority-more" href="#crm/calls">Prikazana 4 od ${items.length} · Otvori sve zadatke →</a>`:''}</section>`}).join('')}</div><p class="contact-focus-note">Prioritet prema otvorenim aktivnostima i pravilu: kupac bez narudžbe više od 30 dana → visok prioritet. Potreban je poznat datum zadnje narudžbe; e-racuni još nisu povezani.</p></section>`}
 const priorRenderLeads=renderLeads;renderLeads=function(calls=false){let body=priorRenderLeads(calls);if(calls){const pending=leads.map(crmContactRecord).filter(l=>!l.done);body=body.replace('<div class="crmfilters">',ui`<div class="calls-priority-caption">${icon('target')} Redoslijed rada: <strong>visoki → srednji → niski prioritet</strong></div><div class="crmfilters">`);body=body.replace('Visok prioritet</button>',ui`Visok prioritet (${pending.filter(l=>l.priority==='Visok').length})</button>`).replace('Srednji prioritet</button>',ui`Srednji prioritet (${pending.filter(l=>l.priority==='Srednji').length})</button>`).replace('Nizak prioritet</button>',ui`Nizak prioritet (${pending.filter(l=>l.priority==='Nizak').length})</button>`)}return body};
 function recent(){return ui`<section class="card crm-panel"><div class="cardhead"><h2>Aktivnosti</h2><button data-crm-ui="notifications">Vidi sve →</button></div><div class="crm-activity-list">${activities.length?activities.slice(0,5).map((a,i)=>ui`<div class="crm-activity"><span style="background:${colors[i%colors.length]}">${icon(i%2?'file':'check')}</span><div><strong>${esc(a.text)}</strong><small>${esc(a.date)}</small></div></div>`).join(''):ui`<div class="crm-activity"><span style="background:#0cb98c">${icon('check')}</span><div><strong>Radni prostor spreman</strong><small>Ovdje će se prikazivati spremljeni pozivi, upiti i narudžbe.</small></div></div><a class="activity-start" href="#crm/calls">Zabilježi prvi poziv →</a>`}</div></section>`}
 function geography(list){if(window.TractoContactMap)return TractoContactMap.preview(list);const regions=[...new Set(list.map(l=>TractoRegions.territory(l)))].map(r=>({r,n:list.filter(l=>TractoRegions.territory(l)===r).length})).sort((a,b)=>b.n-a.n);return ui`<section class="card crm-panel"><div class="cardhead"><h2>Geografski pregled</h2><span class="panel-select">Po županiji / regiji</span></div><div class="geo-overview"><div class="geo-total">${icon('people')}<strong>${list.length}</strong><span>kontakata u ${regions.length} regija</span></div><div class="geo-bars">${regions.slice(0,7).map(r=>ui`<button data-crm-region="${esc(r.r)}"><span>${esc(t(TractoRegions.entries.find(x=>x.id===r.r)?.name||r.r))}</span><i><b style="width:${r.n/(list.length||1)*100}%"></b></i><strong>${r.n}</strong></button>`).join('')||ui`<p>Nema kontakata.</p>`}</div></div><p class="panel-footnote">Kliknite regiju za filtriranje nadzorne ploče.</p></section>`}
 function dashboardTableResults(){
   const search=query.toLowerCase();
   const rows=dashboardTableRecords.filter(record=>
     (tab==='all'||tab==='contact'&&!record.done||tab==='meeting'&&record.status==='Sastanak'||tab==='quote'&&record.status==='Ponuda'||tab==='client'&&record.status==='Kupac')&&
     (priority==='all'||record.priority===priority)&&
     (!search||[record.name,record.person,record.email,record.phone,record.segment,record.region].join(' ').toLowerCase().includes(search)));
   const page=rows.slice(0,20);
   return {
     count:`Prikazano ${page.length} od ${rows.length} zapisa.`,
     html:page.map(record=>ui`<tr>
       <td><span class="pill ${record.done?'gray':priorityColor(record)}">${esc(t(record.done?'Bez zadatka':record.priority))}</span></td>
       <td><button class="companylink" data-action="detail" data-id="${record.id}">${esc(record.name)}</button></td>
       <td>${esc(record.person)}</td><td>${esc(record.phone)}</td>
       <td>${crmGmailLink(record.email,record.email,'crm-email')||ui`<span class="crm-email">${esc(record.email||'—')}</span>`}</td>
       <td>${esc(record.segment)}</td><td>${esc(TractoRegions.label(record))}<small>${esc(record.region)}</small></td>
       <td><button class="crm-next" data-action="call" data-id="${record.id}" title="${esc(record.reason)}">
         ${icon('calendar')} ${record.nextDate?esc(record.nextDate):esc(t(record.done?'Novi zapis':'Zabilježi poziv'))}</button></td>
       <td><span class="pill ${record.status==='Kupac'?'green':record.status==='Ponuda'?'amber':'blue'}">${esc(t(record.status))}</span></td>
     </tr>`).join('')||ui`<tr><td colspan="9" class="empty">Nema potencijalnih kupaca za odabrani prikaz.</td></tr>`,
   };
 }

 function table(list){
   dashboardTableRecords=[...list].sort(prioritySort);
   const counts={all:list.length,contact:list.filter(record=>!record.done).length,
     meeting:list.filter(record=>record.status==='Sastanak').length,quote:list.filter(record=>record.status==='Ponuda').length};
   const results=dashboardTableResults();
   return ui`<section class="card crm-dashboard-table"><div class="dashboard-table-tools">
     <h2>Potencijalni kupci za kontakt</h2><div class="dashboard-tabs">
       ${[['all','Svi'],['contact','Za kontakt'],['meeting','Sastanak'],['quote','Ponuda']].map(([value,label])=>
         ui`<button type="button" data-crm-tab="${value}" class="${tab===value?'active':''}" aria-pressed="${tab===value}">${esc(t(label))} (${counts[value]})</button>`).join('')}
     </div>
     <form id="crm-dashboard-filter"><input name="q" value="${esc(query)}" aria-label="Pretraži potencijalne kupce na ploči" placeholder="Pretraži potencijalne kupce…">
       <select name="priority" aria-label="Prioritet na ploči">${[['all','Svi prioriteti'],['Visok','Visok'],['Srednji','Srednji'],['Nizak','Nizak']].map(([value,label])=>
         ui`<option value="${value}" ${priority===value?'selected':''}>${esc(t(label))}</option>`).join('')}</select>
       <button aria-label="Primijeni pretragu potencijalnih kupaca">${icon('search')}</button>
     </form></div><div class="tablewrap"><table>
       <thead><tr><th>Prioritet</th><th>Naziv tvrtke</th><th>Kontakt</th><th>Telefon</th><th>Email</th><th>Kategorija</th><th>Županija / regija</th><th>Sljedeći korak</th><th>Status</th></tr></thead>
       <tbody>${results.html}</tbody></table></div>
     <div class="dashboard-limit-note"><span data-dashboard-result-count>${results.count}</span> <a href="#crm/leads">Otvori cijelu bazu →</a></div></section>`;
 }

 document.addEventListener('click',event=>{
   const button=event.target.closest('[data-crm-tab]');
   const panel=button?.closest('.crm-dashboard-table');
   if (!panel || tab===button.dataset.crmTab) return;

   const scroll=window.scrollY;
   tab=button.dataset.crmTab;
   const results=dashboardTableResults();
   panel.style.marginBlockEnd='';
   panel.querySelector('tbody').innerHTML=results.html;
   panel.querySelector('[data-dashboard-result-count]').textContent=results.count;

   // A shorter result can leave the current position beyond the bottom of the page.
   const viewport=document.documentElement;
   const missing=Math.ceil(scroll+viewport.clientHeight-viewport.scrollHeight);
   if (missing>0) {
     const margin=parseFloat(getComputedStyle(panel).marginBlockEnd)||0;
     panel.style.marginBlockEnd=`${margin+missing}px`;
   }
   if (window.scrollY!==scroll) window.scrollTo({top:scroll,behavior:'instant'});
   for (const option of panel.querySelectorAll('[data-crm-tab]')) {
     const selected=option===button;
     option.classList.toggle('active',selected);
     option.setAttribute('aria-pressed',String(selected));
   }
 });

 dashboard=function(seller=null, performance='', sellers=[], afterContactTasks=''){
   const list=scoped().flatMap(record=>{
     if (!seller) return [record];
     if (!TractoBrandOwners.assigned(record,seller.id)) return [];
     if (crmStage(record)!=='lead' || !window.crmConfirmedSellerSegment) return [record];
     const segment=crmConfirmedSellerSegment(record);
     return segment?[{...record,program:segment.program,customerGroup:segment.label,segment:segment.label}]:[];
   });
   const prospects=list.filter(record=>crmStage(record)==='lead');
   const recordIds=new Set(list.map(record=>String(record.id)));
   const localOrders=orders.filter(order=>{
     if(!seller)return region==='all'||list.some(record=>record.name===order.customer);
     const record=TractoCRM.resolveOrder(order,leads).record;
     return TractoCRM.isPurchase(order)&&record&&recordIds.has(String(record.id));
   });
   const total=localOrders.reduce((sum,order)=>sum+(seller?TractoBrandOwners.amount(order,TractoCRM.resolveOrder(order,leads).record,seller.id):Number(order.total)),0);
   const panels=(window.TractoMonthlyRevenue?.chart(seller)||salesChart())+(seller?performance:'');
   const quoteMetric=seller
     ?metric('file',t('Potencijalni kupci u ponudi'),prospects.filter(record=>record.status==='Ponuda').length,t('Dodijeljeni zapisi'),colors[3],'#crm/leads',3)
     :metric('file',t('Upiti za ponudu'),requests().length,t('Nacrti · sve regije'),colors[3],'#crm/requests',3);
   return ui`<div class="crm-dashboard-title"><h1>${seller?t('Prodajni dashboard')+' · '+esc(seller.name):t('Nadzorna ploča prodaje')}</h1>
     <div><span>${esc(regionName())} · ${seller?list.length+' '+t('dodijeljenih zapisa'):leads.length+' '+t('zapisa u probnoj bazi')}</span>
     <button class="btn blue small" data-action="newlead">+ Novi potencijalni kupac</button></div></div>
     <div class="crm-kpis">
       ${metric('people',t('Aktivni potencijalni kupci'),prospects.length,t('Samo prodajni lijevak'),colors[0],'#crm/leads',0)}
       ${metric('people',t('Kupci'),list.filter(record=>crmStage(record)==='customer').length,t('Status kupca'),colors[1],'#crm/clients',1)}
       ${metric('calendar',t('Kontakti za obradu'),list.filter(record=>!record.done).length,t('Otvori dnevnu listu'),colors[2],'#crm/calls',2)}
       ${quoteMetric}
       ${metric('chart',t('Naručeno · proba'),money(total),t(seller?'Narudžbe dodijeljenih kupaca':'Ogledne narudžbe'),colors[4],'#crm/orders',4)}
     </div>
     ${seller?'':window.crmSegmentOverview?.(sellers,prospects)||''}
     ${tasks(list)}${afterContactTasks}<div class="crm-dashboard-top">${panels}${funnel(prospects,list.filter(record=>crmStage(record)==='customer'))}${donut(prospects,seller)}</div><div id="crm-wide-segment-base" hidden style="width:100%;min-width:0;margin:16px 0" aria-label="Baza potencijalnih kupaca po segmentima"></div>
     <div class="crm-dashboard-middle contact-support-panels">${seller?'':recent()}${geography(list)}</div>${table(prospects)}`;
 };

 window.crmScheduledContacts = records => {
   const scheduled = records.filter(record => record.nextDate)
     .sort((a,b) => a.nextDate.localeCompare(b.nextDate));
   const rows = scheduled.map(record => {
     const date = new Date(record.nextDate+'T12:00:00').toLocaleDateString('hr-HR');
     return ui`<div class="calendar-contact"><span>${esc(date)}</span>
       <div><strong>${esc(record.name)}</strong><small>${esc(record.person)} · ${esc(record.reason)}</small></div>
       <button type="button" class="btn blue small" data-action="call" data-id="${esc(record.id)}">Zabilježi poziv</button></div>`;
   }).join('');
   return ui`<section class="card" aria-labelledby="crm-scheduled-contacts">
     <div class="cardhead"><h2 id="crm-scheduled-contacts">Predstojeći kontakti iz CRM-a</h2><a href="#crm/calls">Planiraj kontakt →</a></div>
     ${rows || ui`<div class="empty">Još nema zakazanih kontakata iz CRM-a. U zadacima zabilježite poziv i odaberite sljedeći datum.</div>`}</section>`;
 };

 const directoryViews = {
   '#crm/directory':'Kontakti / imenik',
   '#crm/branches':'Poslovnice',
   '#crm/activities':'Aktivnosti',
   '#crm/import':'Uvoz podataka',
 };
 const priorRender=render;
 render=function(){const route=location.hash;
 if (Object.hasOwn(directoryViews,route)) {
   selectCatalogLanguage();
   closeOverlay();
   const title=t(directoryViews[route]);
   const content=route==='#crm/import'
     ? ui`<div class="crmheading"><div><h1>${esc(title)}</h1></div></div>`
     : ui`<section class="card partner-card-section"><h1>${esc(title)}</h1>
       <p>Referentni imenik trenutačno nije dostupan.</p><a class="btn soft" href="#crm/contacts">Otvori CRM kontakte</a></section>`;
   $('#app').innerHTML=crmShell(content);
   document.title='TRACTO CRM — '+title;
   window.scrollTo(0,0);
   return;
 }
 const special=['#crm/clients','#crm/contacts','#crm/calendar'];if(!special.includes(route)){priorRender();return}selectCatalogLanguage();closeOverlay();const list=scoped();let body;if(route==='#crm/clients')body=heading(t('Klijenti'),'')+ui`<p><a class="btn soft small" href="#crm/partners">${t('Svi partneri')} →</a></p>`+leadsTable(list.filter(l=>crmStage(l)==='customer'),t('Aktivni klijenti'),'clients');if(route==='#crm/contacts')body=heading(t('Kontakti'),t('Kontakt osobe iz baze potencijalnih kupaca i kupaca.'))+ui`<section class="card tablecard"><div class="tablewrap"><table><thead><tr><th>Kontakt osoba</th><th>Tvrtka</th><th>Telefon · ogledni</th><th>Email · ogledni</th><th>Županija / regija</th><th></th></tr></thead><tbody>${list.map(l=>ui`<tr><td>${esc(l.person)}</td><td>${esc(l.name)}</td><td>${esc(l.phone||'—')}</td><td>${esc(l.email||'—')}</td><td>${esc(TractoRegions.label(l))}<small>${esc(l.region)}</small></td><td><button class="companylink" data-action="detail" data-id="${l.id}">Kartica →</button></td></tr>`).join('')||ui`<tr><td colspan="6">Nema kontakata.</td></tr>`}</tbody></table></div></section>`;if(route==='#crm/calendar')body=heading(t('Kalendar kontakata'),t('Dogovoreni sljedeći kontakti iz spremljenih poziva.'),'newlead',t('Novi potencijalni kupac'))+window.crmScheduledContacts(list);$('#app').innerHTML=crmShell(body);document.title='TRACTO CRM — '+t({'#crm/clients':'Klijenti','#crm/contacts':'Kontakti','#crm/calendar':'Kalendar'}[route]);window.scrollTo(0,0)};
 function accountBuildInfo() {
   const info = window.crmBuildInfo;
   if(!info) return ui`<p class="note">Radna kopija · bez oznake izrade</p>`;
   const shortId = value=>ui`<code title="${esc(value)}">${esc(value.slice(0,12))}</code>`;
   return ui`<dl class="note crm-account-build">
     <div><dt>Oznaka izrade</dt><dd>${shortId(info.buildId)}</dd></div>
     ${info.gitRevision?ui`<div><dt>Git revizija</dt><dd>${shortId(info.gitRevision)}</dd></div>`:''}
   </dl>`;
 }
 function salesProfileLink() {
   const account = window.crmAccount;
   const profileId = account?.salesProfileId;
   if (typeof profileId !== 'string' || !window.crmSellerName?.(profileId)) return '';
   return ui`<a class="btn soft full" href="#crm/sales/${encodeURIComponent(profileId)}">Moj prodajni dan →</a>`;
 }
 document.addEventListener('change',e=>{if(e.target.id==='crm-region'){region=e.target.value;window.crmRegionFilter=region;render()}if(e.target.matches('#crm-dashboard-filter select')){priority=e.target.value;query=$('#crm-dashboard-filter input').value;render()}});
 document.addEventListener('submit',e=>{if(e.target.id!=='crm-dashboard-filter')return;e.preventDefault();const data=new FormData(e.target);query=data.get('q');priority=data.get('priority');render()});
 document.addEventListener('click',e=>{const cp=e.target.closest('[data-contact-priority]');if(cp){contactPriority=contactPriority===cp.dataset.contactPriority?'all':cp.dataset.contactPriority;render()}const r=e.target.closest('[data-crm-region]'),a=e.target.closest('[data-crm-ui]');if(r){region=r.dataset.crmRegion;window.crmRegionFilter=region;render()}if(a?.dataset.crmUi==='notifications')showActivities();if(a?.dataset.crmUi==='profile')openOverlay(t('Korisnički račun'),ui`<p><strong>${esc(accountName())}</strong></p><p class="note">${accountRole()}</p>${salesProfileLink()}<a class="btn soft full" href="#crm/settings">Otvori postavke</a>${window.TractoExports?.accountActions()||''}${accountBuildInfo()}<a class="btn soft full" href="/logout?return_to=%2Flogin" target="_top">Odjava</a>`)});
 document.addEventListener('click',event=>{const button=event.target.closest('[data-open-segment-base]');if(!button)return;const context=segmentContexts.get(button.dataset.openSegmentBase);if(!context)return;const seller=context.seller||{id:'all',name:'Svi prodavatelji'};const panel=document.getElementById('crm-wide-segment-base');if(!panel)return;const opening=panel.hidden;if(opening){panel.innerHTML=ui`<div style="display:flex;justify-content:flex-end;margin-bottom:10px"><button type="button" class="btn soft small" data-open-segment-base="${esc(button.dataset.openSegmentBase)}">Zatvori bazu segmenata</button></div>${window.crmSellerSegmentPanel?.(seller,context.list)||ui`<p>Baza trenutačno nije dostupna.</p>`}`;}panel.hidden=!opening;document.querySelectorAll('.crm-donut-layout').forEach(layout=>{const toggle=layout.closest('section')?.querySelector('[data-open-segment-base]');if(toggle)toggle.setAttribute('aria-expanded',String(opening))});if(opening)panel.scrollIntoView({behavior:'smooth',block:'start'});else document.querySelector('.crm-donut-layout')?.closest('section')?.scrollIntoView({behavior:'smooth',block:'center'})});
 crmRequestRender();
})();
