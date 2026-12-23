(() => {
  const language=TractoCrmLanguage;
  const tr=(hr,en)=>language.current()==='en'?en:hr;
  const t=language.text;
  const today=TractoPurchasePriority.today;
  const date=d=>d?esc(d.split('-').reverse().join('.')+'.'):'—';
  const currency=n=>n==null?'—':money(n/100);
  const number=n=>Number(n).toLocaleString(tr('hr-HR','en-IE'),{maximumFractionDigits:2});
  const days=n=>n==null?'—':number(n)+tr(' dana',' days');
  const percent=n=>n==null?'—':number(n*100)+'%';
  const isLead=r=>crmStage(r)==='lead';
  const hasCard=r=>isLead(r)||crmStage(r)==='customer';
  const editLabel=r=>isLead(r)?tr('Uredi potencijalnog kupca','Edit lead'):kinds().profile;
  const journal=r=>Array.isArray(r.customerJournal)?r.customerJournal:[];
  const pending=x=>['task','meeting'].includes(x.kind)&&x.status==='planned';
  const tabs=()=>({
    summary:tr('Pregled','Overview'), profile:tr('Podaci','Details'), purchases:tr('Kupnje','Purchases'),
    activity:tr('Aktivnosti','Activity'), documents:tr('Dokumenti','Documents'), finance:tr('Financije','Finance'),
    quality:tr('Uzorci i reklamacije','Samples & complaints'), strategy:tr('Strategija','Strategy')
  });
  const kinds=()=>({
    profile:tr('Uredi kupca','Edit customer'),task:tr('Zadatak','Task'),meeting:tr('Sastanak','Meeting'),
    test:tr('Testiranje','Product test'),complaint:tr('Reklamacija','Complaint'),
    invoice:tr('Troškovi računa','Invoice costs'),contract:tr('Ugovor','Contract'),
    plan:tr('Plan razvoja','Development plan'),competitor:tr('Konkurencija','Competitor')
  });
  const states=()=>({
    planned:tr('Planirano','Planned'),done:tr('Dovršeno','Completed'),cancelled:tr('Otkazano','Cancelled'),
    sent:tr('Uzorak predan','Sample delivered'),testing:tr('U testiranju','Testing'),passed:tr('Uspješno','Passed'),
    failed:tr('Neuspješno','Failed'),open:tr('Otvoreno','Open'),review:tr('U obradi','In progress'),
    closed:tr('Zatvoreno','Closed'),draft:tr('Nacrt','Draft'),active:tr('Aktivno','Active'),expired:tr('Isteklo','Expired')
  });
  const statuses={task:['planned','done','cancelled'],meeting:['planned','done','cancelled'],
    test:['sent','testing','passed','failed','cancelled'],complaint:['open','review','closed'],
    contract:['draft','active','expired','cancelled'],plan:['planned','review','done','cancelled']};
  const pageFor={task:'activity',meeting:'activity',test:'quality',complaint:'quality',invoice:'finance',
    contract:'documents',plan:'strategy',competitor:'strategy',profile:'profile'};
  const titles=()=>({
    task:tr('Što treba napraviti?','Task description'),meeting:tr('Tema sastanka','Meeting subject'),
    test:tr('Artikl / uzorak','Product / sample'),complaint:tr('Predmet reklamacije','Complaint subject'),
    contract:tr('Broj ili naziv ugovora','Contract reference'),
    plan:tr('Cilj razvoja','Development objective'),competitor:tr('Konkurent','Competitor')
  });
  const controls=(kind,id='')=>`<button type="button" class="btn soft small" data-cx-edit="${kind}" data-entry="${esc(id)}">${
    id?tr('Uredi','Edit'):(kind==='profile'?'':'+ ')+kinds()[kind]}</button>`;
  const block=(title,body,actions='')=>`<section class="cx-block"><header><h2>${title}</h2>${actions}</header>${body}</section>`;
  const note=text=>`<p class="cx-note">${text}</p>`;
  const metric=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const stats=(...values)=>`<dl class="cx-stats">${values.join('')}</dl>`;
  const table=(headers,rows)=>rows.length?`<div class="tablewrap"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:note(tr('Nema zapisa.','No records yet.'));
  const sorted=list=>[...list].sort((a,b)=>b.date.localeCompare(a.date));
  function status(x) {
    if (x.kind==='invoice') return +x.paid>=+x.amount?tr('Plaćeno','Paid'):x.due<today()?tr('Dospjelo','Overdue'):+x.paid?tr('Djelomično plaćeno','Partially paid'):states().open;
    return states()[x.status]||'';
  }
  function entryRow(x) {
    const details=[x.category,x.qty&&`${number(x.qty)} ${x.unit||''}`,x.note,x.next&&tr('Slijedi · ','Next · ')+x.next];
    if (x.kind==='competitor') details.push(x.replacement&&tr('Zamjena · ','Replacement · ')+x.replacement);
    if (x.kind==='plan') details.push(x.target!==''&&money(+x.target));
    return `<article class="cx-row"><div><small>${kinds()[x.kind]} · ${date(x.date)} ${esc(x.time||'')}</small>
      <strong>${esc(x.title)}</strong>${details.filter(Boolean).map(d=>`<p>${esc(d)}</p>`).join('')}</div>
      <span>${status(x)}</span>${controls(x.kind,x.id)}</article>`;
  }
  function log(list,types,title) {
    const rows=sorted(list.filter(x=>types.includes(x.kind)));
    return block(title,rows.map(entryRow).join('')||note(tr('Još nema zapisa.','No entries yet.')),
      `<div class="cx-tools">${types.map(k=>controls(k)).join('')}</div>`);
  }

  function edit(record,kind,entry) {
    const initial=entry||(kind==='profile'?record:{date:today()});
    const field=(key,label,type='text',attrs='',fallback='')=>`<label class="field">${label}
      <input name="${key}" type="${type}" value="${esc(initial[key]??fallback)}" maxlength="200" ${attrs}></label>`;
    const amount=(key,label,attrs='',fallback='')=>field(key,label,'number','min="0" max="999999999" step=".01" '+attrs,fallback);
    const memo=(key,label)=>`<label class="field">${label}<textarea name="${key}" rows="3" maxlength="2000">${esc(initial[key])}</textarea></label>`;
    const category=field('category',tr('Program / kategorija','Programme / category'),'text','list="cx-programs" required')+
      `<datalist id="cx-programs">${categories.map(c=>`<option value="${esc(c.brand)}"></option>`).join('')}</datalist>`;
    let body;
    if (kind==='profile') {
      body=field('name',tr('Naziv kupca','Customer name'),'text','required')+field('oib',tr('OIB / porezni broj','Tax ID'))+
        field('person',t('Kontakt osoba'))+field('phone',t('Telefon'),'tel')+field('email','E-mail','email')+
        field('segment',t('Segment'))+field('businessAddress',tr('Poslovna adresa','Business address'))+
        field('branchAddress',t('Adresa poslovnice'))+field('region',t('Mjesto'))+field('country',tr('Država','Country'));
    } else {
      body=field('title',titles()[kind],'text','required')+field('date',t('Datum'),'date',
        'required min="1900-01-01" max="'+(kind==='invoice'?today():'9999-12-31')+'"');
      if (['task','meeting'].includes(kind)) body+=field('time',tr('Vrijeme','Time'),'time');
      if (statuses[kind]) body+=`<label class="field">Status<select name="status">${statuses[kind].map(s=>`<option value="${s}" ${initial.status===s?'selected':''}>${states()[s]}</option>`).join('')}</select></label>`;
      if (kind==='test') body+=amount('qty',t('Količina'),'required')+field('unit',tr('Jedinica mjere','Unit'));
      if (kind==='competitor') body+=category+field('replacement',tr('Prilika za zamjenu','Replacement opportunity'));
      if (kind==='plan') body+=category+amount('target',tr('Godišnji potencijal programa (€)','Annual programme potential (€)'));
      if (kind==='invoice') body=note(esc(entry.title)+' · '+money(entry.net))+
        amount('cost',tr('Nabavna vrijednost bez PDV-a (€)','Cost of goods excl. VAT (€)'))+
        amount('expense',tr('Ostali izravni troškovi bez PDV-a (€)','Other direct costs excl. VAT (€)'));
      if (kind!=='invoice') body+=memo('note',kind==='test'?tr('Rezultat testiranja','Test result'):tr('Bilješka','Note'));
      if (!['invoice','contract'].includes(kind)) body+=field('next',t('Sljedeći korak'));
    }
    openOverlay(kind==='profile'?editLabel(record):kinds()[kind],`<form data-cx-form="${kind}" data-record="${esc(record.id)}" data-entry="${esc(entry?.id)}">
      ${body}<p role="alert"></p><button class="btn blue" type="submit">${t('Spremi')}</button></form>`);
  }


  let active='summary', customerId, financeSource;
  const invoices=r=>(financeSource?.invoices||[]).map(x=>{
    const costs=r.invoiceCosts?.[x.id];
    return {...x,cost:costs?.cost??'',expense:costs?.expense??''};
  });
  const linked=r=>Boolean(r.eracuniPartnerId);
  function financeMessage(r) {
    if (!r.eracuniPartnerId) return `${tr('Kupac nije povezan s e-računima.','Customer is not linked to e-računi.')} <a href="#crm/import">${t('Uvoz podataka')}</a>`;
    if(isLead(r)&&!financeSource)return tr('Račune možeš dohvatiti u Financijama.','Load invoices in Finance.');
    if (financeSource?.error==='paused')return pausedApi();
    if (financeSource?.error==='account_disabled')return disabledApi();
    if (financeSource?.error==='check_link')return checkLink();
    if (financeSource?.error==='not_configured') return tr('Veza s e-računima nije postavljena.','e-računi is not configured.');
    if (financeSource?.loading) return tr('Dohvaćam račune…','Loading invoices…');
    if (financeSource?.invoices) return financeSource.invoices.length?
      tr('Izdani računi · e-računi','Issued invoices · e-računi')+' · '+financeSource.time:
      tr('Nema izdanih računa za ovog kupca.','No issued invoices for this customer.');
    if (financeSource?.error==='currency') return tr('Računi u više valuta zahtijevaju preračun.','Non-EUR invoices require conversion.');
    if (financeSource?.error==='limit') return tr('Dohvat je prevelik za cjelovit obračun.','Too many invoices to calculate a complete balance.');
    return tr('Dohvat računa nije uspio. Provjeri vezu i API ovlasti.','Invoice retrieval failed. Check connection and API permissions.');
  }
  function financials(r,f) {
    const refreshLabel=isLead(r)&&!financeSource?tr('Dohvati iz e-računa','Load from e-računi'):tr('Osvježi iz e-računa','Refresh from e-računi');
    const refresh=linked(r)?`<button class="btn soft small" type="button" data-cx-refresh ${financeSource?.loading?'disabled':''}>${refreshLabel}</button>`:'';
    const metrics=f.count?stats(metric(tr('Potraživanja','Receivables'),currency(f.outstanding)),
      metric(tr('Dospjeli dug','Overdue'),currency(f.overdue)),metric(tr('Prosječno kašnjenje','Average delay'),days(f.delay)),
      metric(tr('Prihod bez PDV-a','Net revenue'),currency(f.net)),metric(tr('Nabavna vrijednost','Cost of goods'),currency(f.cost)),
      metric(tr('Bruto dobit','Gross profit'),currency(f.profit)),metric(tr('Bruto marža','Gross margin'),percent(f.margin)),
      metric(tr('Izravni troškovi','Direct expenses'),currency(f.expenses)),metric(tr('Rezultat nakon troškova','Contribution after costs'),currency(f.result)),
      metric(tr('Profitabilnost','Profitability'),percent(f.net&&f.result!=null?f.result/f.net:null))):'';
    return block(tr('Financijski pregled','Financial overview'),note(financeMessage(r))+metrics+
      (f.count?note(tr('Potraživanja obuhvaćaju sve izdane račune, bez zasebnih odobrenja. Kašnjenje se računa na plaćenim računima s datumom naplate. Prihod i dobit odnose se na tekuću godinu. Za maržu unesi nabavne vrijednosti za sve račune te godine, za profitabilnost i ostale izravne troškove.','Balances cover all issued invoices, excluding separate credit notes. Delay uses fully paid invoices with payment dates. Revenue and profit refer to this year. Enter all purchase costs for margin and direct expenses for profitability.')):''),refresh);
  }
  function invoiceList(r) {
    const rows=sorted(invoices(r));
    return block(tr('Izdani računi','Issued invoices'),note(financeMessage(r))+
      (rows.length?table([t('Račun'),t('Datum'),tr('Dospijeće','Due'),t('Status'),tr('Iznos','Total'),tr('Otvoreno','Balance'),tr('Plaćeno','Paid'),tr('Nabava + troškovi','Costs')],
        rows.map(x=>[esc(x.title),date(x.date),date(x.due),status(x),money(x.amount),money(x.amount-x.paid),
          money(x.paid)+'<br>'+date(x.paidOn),`${x.cost!==''?money(+x.cost):'—'} + ${x.expense!==''?money(+x.expense):'—'} ${controls('invoice',x.id)}`])):''));
  }
  function forecast(r,c) {
    if (r.purchaseCadence==='seasonal') return tr('Sezonski','Seasonal');
    return c.next?date(c.next)+(c.next<today()?' · '+tr('provjeri','check'):''):'—';
  }
  function thumbnail(item) {
    const product=findProduct(item.productId);
    const src=catalogPhoto(product||{sku:item.sku});
    return `<span class="cx-thumb" data-photo-sku="${esc(product?.sku||item.sku||'')}" aria-hidden="true">${icon('box')}${src?
      `<img src="${esc(src)}" alt="" width="44" height="44" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</span>`;
  }
  document.addEventListener('error',event=>{
    if (event.target.matches?.('.cx-thumb img')) event.target.remove();
  },true);

  function purchases(r,data,billed) {
    const now=today();
    const labels={
      covered:tr('Dovoljno zaliha','Stock likely sufficient'),
      soon:tr('Uskoro','Due soon'),
      late:tr('Kasni','Overdue'),
      seasonal:tr('Sezonski','Seasonal'),
      unknown:tr('Bez procjene','No estimate')
    };
    function signal(item) {
      const state=TractoCustomerInsights.reorderStatus(item,now,r.purchaseCadence);
      const label=esc(labels[state]);
      return `<span class="cx-signal" data-reorder="${state}" role="img" aria-label="${label}" title="${label}"></span>`;
    }
    const items=data.products.map(x=>`<details class="cx-item"><summary><span class="cx-product">${thumbnail(x)}<span>${esc(x.name)}<small>${esc([x.sku,x.category].filter(Boolean).join(' · '))}</small></span></span>
      <span><span class="cx-cycle">${days(x.average)}${signal(x)}</span><small>${tr('Prosječni ciklus','Average cycle')}</small></span>
      <span>${forecast(r,x)}<small>${tr('Procjena ponavljanja','Next estimate')}</small></span></summary>
      ${table([t('Datum'),billed?tr('Račun','Invoice'):t('Narudžba'),t('Količina'),tr('Jedinična cijena','Unit price')],x.history.map(line=>[date(line.date),esc(line.order),number(line.qty)+' '+esc(line.unit),money(line.price)]))}</details>`).join('');
    return block(tr('Ponavljanje kupnje','Repeat purchases'),stats(metric(billed?tr('Zadnji račun','Last invoice'):tr('Zadnja narudžba','Last order'),date(data.cycle.last)),
      metric(tr('Prosječni ciklus','Average cycle'),days(data.cycle.average)),metric(tr('Procjena sljedeće narudžbe','Next order estimate'),forecast(r,data.cycle)))+
      note(tr('Semafor procjenjuje zalihe prema ritmu kupnje od najmanje dva različita datuma. Žuto označava zadnjih 20 % ciklusa (najviše 7 dana), crveno da je očekivani datum prošao. Otvori artikl za cijene i količine.','Stock is estimated from at least two purchase dates. Yellow marks the final 20% of the cycle (up to 7 days). Red means the expected date has passed. Open an item for prices and quantities.'))+items)+
      block(tr('Kupnje po kategorijama','Purchases by category'),table([t('Kategorija'),tr('Vrijednost stavki','Line value')],data.groups.map(([group,total])=>[esc(group||tr('Bez kategorije','Unclassified')),currency(total)])));
  }
  function overview(r,data,list,billed,unavailable) {
    const year=today().slice(0,4);
    const plan=r.annualPlan??(r.monthlyPotential!=null?r.monthlyPotential*12:null);
    const plans=list.filter(x=>x.kind==='plan'&&x.status!=='cancelled'&&x.date.startsWith(year));
    const targets=plans.filter(x=>x.target!=='');
    const potential=targets.length?targets.reduce((sum,x)=>sum+Number(x.target),0):plan;
    const lastMeeting=sorted(list.filter(x=>x.kind==='meeting'&&x.status==='done'&&x.date<=today()))[0];
    const tasks=list.filter(pending).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
    const {quotes,tasks:process}=TractoSalesProcess.inspect(r);
    if(isLead(r)){
      const next=tasks[0];
      return `<div class="cx-kpis">${stats(
        metric(t('Status'),esc(t(r.status||'Novi'))),
        metric(tr('Sljedeći kontakt','Next contact'),date(r.nextDate)),
        metric(tr('Otvorene ponude','Open quotes'),quotes.length),
        metric(tr('Godišnji potencijal','Annual potential'),potential==null?'—':money(potential)),
        metric(t('Prioritet'),esc(t(r.priority||'Nije određen'))),
        metric(tr('Zadnji poziv','Last call'),date(r.lastLoggedCallDay)),
        metric(tr('Zadnji sastanak','Last meeting'),date(lastMeeting?.date)),
        metric(tr('Planirane aktivnosti','Scheduled activities'),tasks.length))}</div>`+
        (next?block(tr('Sljedeća aktivnost','Next activity'),`<button type="button" class="cx-next" data-cx-go="activity">${date(next.date)} · ${esc(next.title)} →</button>`):'');
    }
    const alerts=[];
    if (data.finance.overdue>0) alerts.push(tr('Dospjeli dug','Overdue')+' · '+currency(data.finance.overdue));
    if (tasks.some(x=>x.date<today())||process.some(x=>x.critical)) alerts.push(tr('Propušten rok','Missed deadline'));
    if (list.some(x=>x.kind==='complaint'&&x.status!=='closed')) alerts.push(tr('Otvorena reklamacija','Open complaint'));
    if (r.purchaseCadence!=='seasonal'&&data.cycle.next&&data.cycle.next<today()) alerts.push(tr('Prošao uobičajeni termin narudžbe','Past expected order date'));
    if (!billed && TractoCustomerSales.pace(r).state==='alert') alerts.push(tr('Pad prometa','Sales decline'));
    const health=alerts.length?tr('Potrebna pažnja','Needs attention'):data.cycle.count?tr('Bez upozorenja','No alerts'):tr('Nedovoljno podataka','Insufficient data');
    const asOf=today(),current=Number(asOf.slice(5,7));
    const max=Math.max(1,...data.months.map(Math.abs));
    const locale=tr('hr-HR','en-IE');
    const month=new Intl.DateTimeFormat(locale,{month:'short'});
    const euros=new Intl.NumberFormat(locale,{style:'currency',currency:'EUR'});
    const graph=data.months.map((v,i)=>{
      const label=month.format(new Date(Number(year),i,1));
      const future=i>=current;
      const width=future?0:Math.abs(v)/max*100;
      return `<div class="${future?'future':v<0?'negative':''}"><dt>${label}</dt>
        <dd><span aria-hidden="true"><i style="width:${width}%"></i></span>
        <strong>${future?'—':euros.format(v/100)}</strong></dd></div>`;
    }).join('');
    const basis=billed?tr('Izdani računi bez PDV-a · e-računi','Issued invoices excl. VAT · e-računi'):
      tr('Evidentirane narudžbe u CRM-u','Recorded CRM orders');
    const salesChart=unavailable?note(financeMessage(r)):`<div class="cx-chart-total"><span>${tr('Ukupno do','Total through')} ${date(asOf)}</span>
      <strong>${euros.format(data.total/100)}</strong></div>`+note(basis)+
      `<dl class="cx-chart">${graph}</dl>`+
      note(tr('Duljina trake pokazuje iznos u odnosu na najveći mjesečni iznos.','Bar length is relative to the largest monthly amount.')+
        (current<12?tr(' Crtica označava buduće mjesece.',' A dash marks future months.'):''));
    return `<div class="cx-kpis">${stats(metric((billed?tr('Fakturirano','Invoiced'):tr('Promet CRM','CRM sales'))+' · '+year,unavailable?'—':currency(data.total)),
      metric(tr('Godišnji plan','Annual plan'),plan==null?'—':money(plan)),
      metric(tr('Preostali potencijal','Remaining potential'),unavailable||potential==null?'—':currency(Math.max(0,Math.round(potential*100)-data.total))),
      metric(tr('Bruto marža','Gross margin'),percent(data.finance.margin)),
      metric(tr('Otvorene ponude','Open quotes'),quotes.length),
      metric(billed?tr('Zadnji račun','Last invoice'):tr('Zadnja narudžba','Last order'),date(data.cycle.last)),
      metric(tr('Zadnji sastanak','Last meeting'),date(lastMeeting?.date)),
      metric(tr('Procjena narudžbe','Next order estimate'),forecast(r,data.cycle)))}</div>
      <div class="cx-overview">${block(tr('Realizacija prodaje','Sales performance')+' · '+year,salesChart)}
      ${block(tr('Zdravlje kupca','Customer health'),`<strong class="cx-health ${alerts.length?'warn':''}">${health}</strong>
      ${alerts.map(a=>`<p>${a}</p>`).join('')}${tasks.length?`<button type="button" class="cx-next" data-cx-go="activity">${date(tasks[0].date)} · ${esc(tasks[0].title)} →</button>`:''}
      ${note(financeMessage(r))}`)}</div>
      ${plans.length?block(tr('Potencijal po programima','Potential by programme'),stats(...plans.map(p=>metric(esc(p.category),p.target!==''?money(+p.target):'—')))):''}`;
  }


  function select(root,key,focus=false) {
    if (!Object.hasOwn(tabs(),key)) return;
    active=key;
    for (const tab of root.querySelectorAll('[data-cx-tab]')) {
      const current=tab.dataset.cxTab===key;
      tab.setAttribute('aria-selected',String(current));
      tab.tabIndex=current?0:-1;
      root.querySelector('#cx-'+tab.dataset.cxTab).hidden=!current;
      if (current&&focus) tab.focus({preventScroll:true});
    }
    root.querySelector('[data-cx-select]').value=key;
  }
  // Reuse only invoices already loaded for this particular partner.
  window.crmLoadedInvoiceItems = record =>
    customerId===String(record.id) && record.eracuniPartnerId &&
    financeSource?.partnerId===String(record.eracuniPartnerId)
      ? (financeSource.invoices||[]).map(x=>({day:TractoPurchasePriority.day(x.date),items:x.items||[]}))
      : [];
  let purchaseSource;
  function loadingPanels(){
    const shapes=(kind,count)=>`<div aria-hidden="true" class="cx-loading ${kind}">${'<span></span>'.repeat(count)}</div>`;
    const cards=count=>`<div class="cx-kpis">${shapes('cx-stats',count)}</div>`;
    const rows=()=>shapes('cx-loading-rows',5);
    const invoices=block(tr('Izdani računi','Issued invoices'),rows());
    return {
      summary:cards(8)+`<div class="cx-overview">${block(tr('Realizacija prodaje','Sales performance'),shapes('cx-loading-bars',12))}
        ${block(tr('Zdravlje kupca','Customer health'),shapes('cx-loading-bars',3))}</div>`,
      buy:block(tr('Ponavljanje kupnje','Repeat purchases'),shapes('cx-stats',3)+rows()),
      finance:block(tr('Financijski pregled','Financial overview'),shapes('cx-stats',10))+invoices,
      invoices
    };
  }
  function showPanels(root,panels,loading=false){
    for(const [key,html] of Object.entries(panels)){
      const el=root.querySelector('[data-cx-'+key+']');
      el.setAttribute('aria-busy','true');
      el.innerHTML=html;
      el.setAttribute('aria-busy',String(loading));
    }
    root.querySelector('[data-cx-status]').textContent=loading?
      tr('Učitavam kupnje i financijske podatke…','Loading purchases and financial data…'):'';
  }
  function populate(root,r) {
    if(financeSource?.loading)return showPanels(root,loadingPanels(),true);
    const crm=TractoCustomerSales.purchases(r);
    const bills=invoices(r);
    const billed=bills.length>0 && (purchaseSource==='erp'||(!purchaseSource&&!crm.length));
    const entries=billed?bills.map(x=>({day:TractoPurchasePriority.day(x.date),amount:x.net,
      order:{id:x.title,items:x.items||[]}})):crm;
    const bySku=new Map();
    if (billed) for(const product of catalogIndex.values()) {
      for(const old of product.previousSkus||[]){
        const key=String(old).trim().toUpperCase();
        if(!bySku.has(key))bySku.set(key,product);
      }
      if(product.sku) bySku.set(String(product.sku).trim().toUpperCase(),product);
    }
    const data=TractoCustomerInsights.analyze(entries,bills,today(),billed?(_,sku)=>bySku.get(sku.trim().toUpperCase()):findProduct);
    const source=bills.length?`<div class="cx-source"><span>${tr('Izvor prodaje','Sales source')}</span>
      <button type="button" data-cx-source="crm" aria-pressed="${!billed}">${tr('CRM narudžbe','CRM orders')}</button>
      <button type="button" data-cx-source="erp" aria-pressed="${billed}">e-računi</button></div>`:'';
    const unavailable=linked(r)&&!!financeSource&&!financeSource.invoices&&!crm.length;
    const invoiceHtml=invoiceList(r);
    showPanels(root,{
      summary:(isLead(r)?'':source)+overview(r,data,journal(r),billed,unavailable),
      buy:unavailable?block(tr('Ponavljanje kupnje','Repeat purchases'),note(financeMessage(r))):source+purchases(r,data,billed),
      finance:financials(r,data.finance)+invoiceHtml,
      invoices:invoiceHtml
    });
  }
  async function refresh(r,refresh=false) {
    const request=financeSource={loading:true,partnerId:String(r.eracuniPartnerId)};
    const redraw=()=>{
      const root=document.querySelector('[data-partner-record]');
      if (root?.dataset.partnerRecord===String(r.id)&&financeSource===request) {
        const current=leads.find(x=>String(x.id)===String(r.id));
        if (current&&String(current.eracuniPartnerId)===request.partnerId) populate(root,current);
      }
    };
    redraw();
    try {
      const response=await fetch('/api/crm/customer-invoices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:String(r.id),refresh})});
      const result=await response.json();
      if (response.ok && Array.isArray(result.invoices)) {
        request.invoices=result.invoices;
        request.time=new Date(result.fetchedAt||Date.now()).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+
          (result.cached?tr(' · predmemorija',' · cached'):'');
      } else request.error=result.result;
    } catch {request.error='unavailable';}
    request.loading=false;
    redraw();
  }
  // Move the existing CRM panels intact so document, pricing and ownership handlers stay connected.
  function mount(root,r) {
    if (customerId!==String(r.id)||financeSource&&financeSource.partnerId!==String(r.eracuniPartnerId)) {
      customerId=String(r.id);
      active='summary';
      purchaseSource=null;
      financeSource=null;
    }
    const lead=isLead(r);
    const list=journal(r);
    root.classList.add('cx');
    const hero=root.querySelector('.partner-card-hero');
    const original=[...root.children].filter(node=>node!==hero&&node.tagName!=='NAV');
    const phone=String(r.phone||'').replace(/[^\d+]/g,'');
    hero.querySelector('.partner-card-title>div').insertAdjacentHTML('beforeend',`<button type="button" class="cx-owner" data-cx-go="profile">${tr('Prodavatelj','Seller')} · ${esc(crmSellerName(r.sellerId)||t('Nije dodijeljen'))} ↗</button>`);
    const actions=hero.querySelector('.partner-card-actions');
    actions.insertAdjacentHTML('afterbegin',`<button type="button" class="btn blue small" data-process-quote="${esc(r.id)}">${t('Nova ponuda')}</button>
      ${phone?`<a class="btn soft small" href="tel:${phone}">${tr('Nazovi','Call')}</a>`:''}`);
    actions.insertAdjacentHTML('beforeend',controls('meeting')+controls('task')+
      `<button type="button" class="btn soft small" data-cx-edit="profile">${editLabel(r)}</button>`+
      (lead?`<button type="button" class="btn soft small" data-lifecycle="make-customer" data-id="${esc(r.id)}">${tr('Pretvori u kupca','Convert to customer')}</button>`:
      `<button type="button" class="btn soft small" data-lifecycle="change-customer" data-id="${esc(r.id)}">${tr('Promijeni status','Change status')}</button>`));
    const sections=Object.entries(tabs());
    hero.insertAdjacentHTML('afterend',`<div class="cx-nav"><div role="tablist" aria-label="${lead?tr('Kartica potencijalnog kupca','Lead card'):tr('Kartica kupca','Customer card')}">
      ${sections.map(([key,label])=>`<button type="button" role="tab" data-cx-tab="${key}" id="cx-tab-${key}" aria-controls="cx-${key}">${label}</button>`).join('')}</div>
      <select data-cx-select aria-label="${tr('Odjeljak kartice','Customer section')}">${sections.map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></div>
      ${sections.map(([key])=>`<section class="cx-panel" id="cx-${key}" role="tabpanel" aria-labelledby="cx-tab-${key}" hidden></section>`).join('')}`);
    const panel=key=>root.querySelector('#cx-'+key);
    panel('summary').innerHTML='<div data-cx-summary></div>';
    panel('finance').innerHTML='<div data-cx-finance></div>';
    panel('documents').innerHTML='<div data-cx-invoices></div>'+log(list,['contract'],tr('Ugovori','Contracts'));
    panel('purchases').innerHTML='<div data-cx-buy></div>';
    root.querySelector('.cx-nav').insertAdjacentHTML('afterend','<div class="sr-only" role="status" data-cx-status></div>');
    panel('quality').innerHTML=log(list,['test'],tr('Uzorci i testiranja','Samples and testing'))+log(list,['complaint'],tr('Reklamacije','Complaints'));
    panel('strategy').innerHTML=log(list,['plan'],tr('Godišnji plan razvoja','Annual development plan'))+
      log(list,['competitor'],tr('Konkurencija po kategorijama','Competition by category'));
    const history=Array.isArray(r.history)?r.history:[];
    const events=[...list,...crmBuyerDocuments(r.id).map(d=>({kind:'document',date:d.date,title:d.quote?tr('Ponuda','Quote'):tr('Narudžba','Order')})),
      ...TractoCustomerSales.purchases(r).map(x=>({kind:'document',date:new Date(x.day).toISOString().slice(0,10),title:t('Narudžba')+' · '+x.order.id}))];
    panel('activity').innerHTML=log(list,['meeting','task'],tr('Sastanci i zadaci','Meetings and tasks'))+
      block(tr('Kronologija kupca','Customer timeline'),sorted(events.filter(x=>x.date&&x.date<=today())).map(x=>note(date(x.date)+' · '+(kinds()[x.kind]||'')+' '+esc(x.title))).join('')+
        history.map(x=>note(esc(x))).join('')||note(tr('Nema zapisa.','No entries.')));
    for (const node of original) {
      if (node.matches('.partner-workspace')) {
        for (const child of [...node.children]) panel(child.matches('.partner-products')?'purchases':'strategy').append(child);
        node.remove();
      } else if (node.matches('.partner-card-grid,[data-delivery-card],[data-brand-ownership]')) panel('profile').append(node);
      else if (node.matches('.seller-day')||lead&&node.querySelector('#partner-process-title,[data-review-lead]')) panel('summary').append(node);
      else if (node.matches('.partner-assortment,[data-partner-sales-detail="brands"]')) panel('strategy').append(node);
      else if (node.dataset.partnerSalesDetail==='documents') {
        node.open=true;
        panel('documents').prepend(node);
      } else if (node.matches('.partner-order-pulse,[data-partner-sales-detail="turnover"]')) panel('purchases').append(node);
      else panel('activity').append(node);
    }
    const owner=panel('profile').querySelector('.partner-owner-edit');
    if (owner) owner.open=true;
    select(root,active);
    if (!lead&&!financeSource&&linked(r)) void refresh(r);
    else populate(root,r);
  }

  function agenda() {
    const rows=leads.filter(r=>hasCard(r)&&(!window.crmRegionFilter||window.crmRegionFilter==='all'||TractoRegions.territory(r)===window.crmRegionFilter))
      .flatMap(r=>journal(r).filter(pending).map(x=>({r,x}))).sort((a,b)=>a.x.date.localeCompare(b.x.date));
    if (!rows.length) return;
    const main=document.querySelector('#crm-main');
    const html=block(tr('Dogovoreno s kupcima i potencijalnim kupcima','Scheduled with customers and leads'),rows.map(({r,x})=>`<article class="cx-row"><div>
      <small>${date(x.date)} ${esc(x.time)} · ${kinds()[x.kind]}</small><a class="companylink" href="#crm/partner/${esc(r.id)}">${esc(r.name)}</a>
      <p>${esc(x.title)}</p></div><div data-cx-customer="${esc(r.id)}">${controls(x.kind,x.id)}</div></article>`).join(''));
    if(main) (main.querySelector('.crmheading')||main).insertAdjacentHTML(main.querySelector('.crmheading')?'afterend':'afterbegin',html);
  }
  const previous=render;
  const pausedApi=()=>tr('Integracija je zaustavljena. Administrator može provjeriti vezu u postavkama e-računa.','Integration paused. An administrator can check the connection in e-računi settings.');
  const disabledApi=()=>tr('e-računi su onemogućili pristup API korisniku. Administrator treba provjeriti račun u e-računima.','The e-računi API account is disabled. Ask your administrator to check the account in e-računi.');
  const checkLink=()=>tr('Provjeri vezu partnera i OIB u e-računima.','Check the partner link and tax ID in e-računi.');
  function addInvoiceHistory(parent,r){
    if(!parent||!r?.tabidooId||!linked(r)||crmStage(r)==='customer'||parent.parentElement.querySelector('[data-tabidoo-bills]'))return;
    const panel=document.createElement('details');
    panel.className='card cx';
    panel.dataset.tabidooBills=String(r.id);
    panel.innerHTML='<summary>'+tr('e-računi · kupnje i potraživanja','e-računi · purchases and receivables')+'</summary><div role="status"></div>';
    const body=panel.lastElementChild;
    let loading=false;
    panel.addEventListener('toggle',async()=>{
      if(!panel.open||loading)return;
      loading=true;
      body.textContent=tr('Dohvaćam račune…','Loading invoices…');
      try{
        const response=await fetch('/api/crm/customer-invoices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:String(r.id)})});
        const data=await response.json();
        if(data.result==='paused'){body.textContent=pausedApi();return}
        if(data.result==='account_disabled'){body.textContent=disabledApi();return}
        if(data.result==='check_link'){body.textContent=checkLink();return}
        if(!response.ok||!Array.isArray(data.invoices))throw Error();
        body.innerHTML=(data.cached?note(tr('Predmemorija','Cached')+' · '+esc(new Date(data.fetchedAt).toLocaleTimeString())):'')+table([t('Račun'),t('Datum'),tr('Artikli','Items'),tr('Iznos','Total'),tr('Otvoreno','Balance'),tr('Dospijeće','Due')],
          sorted(data.invoices).map(x=>[esc(x.title),date(x.date),x.items.map(i=>esc(i.name)+' × '+number(i.qty)+' '+esc(i.unit)).join('<br>'),
            money(x.amount),money(x.amount-x.paid),date(x.due)]));
      }catch{body.textContent=tr('Dohvat računa nije uspio. Provjeri vezu i API ovlasti.','Invoice retrieval failed. Check connection and API permissions.')}
      finally{loading=false}
    });
    parent.after(panel);
  }
  const oldDetail=detail;
  detail=function(id){
    oldDetail(id);
    addInvoiceHistory(document.querySelector('#overlay .drawerhead'),leads.find(r=>r.id===id));
  };
  render=function(){
    previous();
    const root=document.querySelector('[data-partner-record]');
    const r=root&&leads.find(r=>String(r.id)===root.dataset.partnerRecord);
    if (r&&hasCard(r)) {
      if(!root.classList.contains('cx')) mount(root,r);
    } else {
      if(r)addInvoiceHistory(root.firstElementChild,r);
      customerId=null;
      financeSource=null;
      if (['#crm/calls','#crm/calendar'].includes(location.hash)) agenda();
    }
  };

  document.addEventListener('keydown',event=>{
    const tab=event.target.closest?.('[data-cx-tab]');
    if (!tab) return;
    const keys=Object.keys(tabs()),i=keys.indexOf(active);
    const next={ArrowLeft:(i+keys.length-1)%keys.length,ArrowRight:(i+1)%keys.length,Home:0,End:keys.length-1}[event.key];
    if (Number.isInteger(next)) {
      event.preventDefault();
      select(tab.closest('.cx'),keys[next],true);
    }
  });
  document.addEventListener('change',event=>{
    if(event.target.matches('[data-cx-select]')) select(event.target.closest('.cx'),event.target.value);
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-cx-source],[data-cx-tab],[data-cx-edit],[data-cx-refresh],[data-cx-go]');
    if (!button) return;
    const root=button.closest('.cx');
    const key=button.dataset.cxTab||button.dataset.cxGo;
    if (key) {
      select(root,key,true);
      if(button.dataset.cxGo) root.querySelector('.cx-nav').scrollIntoView({block:'nearest'});
      return;
    }
    const id=root?.dataset.partnerRecord||button.closest('[data-cx-customer]')?.dataset.cxCustomer;
    const r=leads.find(x=>String(x.id)===id);
    if (!r) return;
    if (button.dataset.cxSource) {
      purchaseSource=button.dataset.cxSource;
      populate(root,r);
      root.querySelector('#cx-'+active+' [data-cx-source="'+purchaseSource+'"]')?.focus({preventScroll:true});
      return;
    }
    if(button.hasAttribute('data-cx-refresh')) return void refresh(r,!!financeSource);
    const kind=button.dataset.cxEdit;
    const entry=(kind==='invoice'?invoices(r):journal(r)).find(x=>x.kind===kind&&x.id===button.dataset.entry);
    if (Object.hasOwn(kinds(),kind)&&(!button.dataset.entry||entry)) edit(r,kind,entry);
  });

  document.addEventListener('submit',async event=>{
    const form=event.target,kind=form.dataset.cxForm;
    if(!kind||!Object.hasOwn(kinds(),kind)) return;
    event.preventDefault();
    const records=readStore('tracto_demo_leads',leads);
    const r=records.find(x=>String(x.id)===form.dataset.record&&hasCard(x));
    const fail=text=>{form.querySelector('[role=alert]').textContent=text;};
    if (!r) return fail(tr('Kupac nije pronađen.','Customer not found.'));
    const values=Object.fromEntries([...new FormData(form)].map(([key,v])=>[key,v.trim()]));
    const id=form.dataset.entry;
    let update;
    if (kind==='profile') {
      if (!values.name) return fail(tr('Unesi naziv kupca.','Enter the customer name.'));
      update=values;
    } else if (kind==='invoice') {
      if(!invoices(r).some(x=>x.id===id)) return fail(tr('Osvježi račune.','Refresh invoices.'));
      update={invoiceCosts:{...r.invoiceCosts,[id]:values}};
    } else {
      if (!values.title||!values.date||(kind==='test'&&!(Number(values.qty)>0))) return fail(tr('Provjeri obvezna polja i količinu.','Check required fields and quantity.'));
      if (values.status==='done'&&values.date>today()) return fail(tr('Datum dovršetka je u budućnosti.','Completion date is in the future.'));
      const entry={...values,kind,id:id||crmRecordId()};
      const rows=journal(r);
      if (id&&!rows.some(x=>x.id===id&&x.kind===kind)) return fail(tr('Zapis nije pronađen.','Entry not found.'));
      update={customerJournal:id?rows.map(x=>x.id===id?entry:x):[entry,...rows]};
    }
    const next=records.map(x=>x===r?{...r,...update}:x);
    if (!await crmConfirmFormSave(form,()=>{
      crmStore.setItem('tracto_demo_leads',JSON.stringify(next));
      leads=next;
    })) return;
    closeOverlay();
    active=pageFor[kind];
    crmRequestRender();
    toast(tr('Promjene su spremljene.','Changes saved.'));
  });
})();
