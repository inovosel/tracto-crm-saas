(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const {orderHistory,purchases,pace,yearComparison,purchaseProducts} = TractoCustomerSales;
  const {today,day} = TractoPurchasePriority;
  const dateLabel = new Intl.DateTimeFormat('hr-HR',{timeZone:'UTC'});
  const monthFull = new Intl.DateTimeFormat('hr-HR',{month:'long',timeZone:'UTC'});
  const monthName = index => monthFull.format(Date.UTC(2000,index,1));
  const calendarYear = () => new Date(day(today())).getUTCFullYear();
  const quantity = new Intl.NumberFormat('hr-HR',{maximumFractionDigits:3});
  const displayDate = value => day(value) === null ? '—' : dateLabel.format(day(value));
  const choices = {check:'Treba provjeriti',opportunity:'Prilika',na:'Nije primjenjivo',buying:'Kupuje'};
  const suggestions = {
    auto:'Provjeri koja sredstva koristi za pretpranje, aktivnu pjenu i vosak.',
    horeca:'Provjeri što koriste za strojno pranje posuđa, podove i sanitarije.',
    parts:'Provjeri tip opreme i potrošne dijelove koje nabavljaju, poput dizni, pištolja i crijeva.',
    cloth:'Provjeri potrošnju mikrofibre, krpa za staklo i pomagala za čišćenje.'
  };
  const segments = {
    auto:/praon(ic|a)|detail|vozn(i|im) park|salon vozil|auto servis/,
    parts:/autopraon|praon(ic|a).*vozil|servis.*(praon|perač|pump)/,
    horeca:/horeca|hotel|ugost|restoran|kuhinj|catering|čišćenj/,
    cloth:/praon(ic|a).*vozil|autopraon|detail|hotel|horeca|čišćenj|auto servis/
  };
  const table = (headers,rows,empty) => rows.length
    ? ui`<div class="tablewrap"><table><thead><tr>${headers.map(name=>ui`<th scope="col">${esc(t(name))}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
    : ui`<p class="note">${esc(t(empty))}</p>`;

  function comparison(entries,record) {
    const {years,months} = yearComparison(entries,record.salesPlan);
    const tones = ['previous','current','planned'];
    const labels = ['Ostvareno','Ostvareno do danas','Plan'];
    const peak = Math.max(1,...months.flatMap(month=>month.amounts));
    const displayAmount = amount => amount===null ? '—' : money(amount);
    const yearTotals = years.map((_,index) => {
      const values = months.map(month=>month.amounts[index]).filter(amount=>amount!==null);
      return {total:values.length ? values.reduce((sum,value)=>sum+value,0) : null,count:values.length};
    });
    return ui`<div data-chart-year="${years[1]}" data-customer-id="${esc(record.id)}"><div class="partner-sales-years">${years.map((year,index)=>ui`<div class="${tones[index]}">
      <span><i aria-hidden="true"></i> ${year}. · ${esc(t(labels[index]))}</span>
      <strong>${displayAmount(yearTotals[index].total)}</strong>
      ${index===2?ui`<small>${yearTotals[index].count}/12 planiranih mjeseci</small>`:''}
    </div>`).join('')}</div>
    <details class="partner-plan"><summary>Uredi mjesečni plan za ${years[2]}.</summary>
      <form id="customer-monthly-plan" data-id="${esc(record.id)}" data-year="${years[2]}">
        <p class="note">Upiši planirani iznos u eurima za svaki mjesec. Prazno polje znači da plan još nije unesen.</p>
        <div class="partner-plan-inputs">${months.map(({month,amounts})=>ui`<label class="field">${monthName(month)}
          <input type="number" name="month-${month}" min="0" max="999999999" step="0.01" inputmode="decimal" value="${amounts[2]??''}"></label>`).join('')}</div>
        <button class="btn blue small" type="submit">Spremi plan za ${years[2]}.</button>
        <p role="alert" class="base-import-error"></p>
      </form>
    </details>
    <ol class="partner-sales-chart" aria-label="Usporedba prometa po istim mjesecima kroz tri godine">
      ${months.map(({month,current,amounts})=>ui`<li class="partner-sales-month">
        <h3>${monthName(month)}${current?ui`<small> · tekući mjesec</small>`:''}</h3>
        ${amounts.map((amount,index)=>ui`<div class="partner-sales-row ${tones[index]}">
          <span>${years[index]}.${index===2?' '+t('plan'):''}${current&&index===1?ui`<span class="sr-only"> do danas</span>`:''}</span>
          <div class="partner-sales-track" aria-hidden="true"><i style="width:${(amount??0)/peak*100}%"></i></div>
          <strong>${displayAmount(amount)}</strong>
        </div>`).join('')}
        ${Number.isFinite(record.salesPlan?.[years[1]]?.[month])?ui`<small class="partner-carried-plan">Plan za ${years[1]}. · ${money(record.salesPlan[years[1]][month])}</small>`:''}
      </li>`).join('')}
    </ol>
    <p class="note">Crtica označava razdoblje bez podataka, budući mjesec tekuće godine ili mjesec bez unesenog plana.</p>
    </div>`;
  }

  const monthShort = new Intl.DateTimeFormat('hr-HR',{month:'short',timeZone:'UTC'});
  const monthlyMoney = new Intl.NumberFormat('hr-HR',{style:'currency',currency:'EUR'});
  const monthKey = value => new Date(value).toISOString().slice(0,7);

  window.renderCustomerOrderPulse = record => {
    const end = day(today());
    const current = new Date(end);
    const months = Array.from({length:6},(_,index)=>({
      date:Date.UTC(current.getUTCFullYear(),current.getUTCMonth()-5+index,1),
      completed:0,drafts:0,completedCents:0,draftCents:0
    }));
    const lookup = new Map(months.map(month=>[monthKey(month.date),month]));
    const count = (date,kind,cents) => {
      if (date===null || date>end) return;
      const month=lookup.get(monthKey(date));
      if (!month) return;
      month[kind]++;
      if (kind==='completed') month.completedCents+=cents;
      else month.draftCents+=cents;
    };
    for (const entry of purchases(record)) count(entry.day,'completed',Math.round(entry.amount*100));
    for (const order of crmBuyerDocuments(record.id)) {
      if (order.quoteOnly) continue;
      const cents = (order.items || []).reduce((sum,item)=>{
        const value = Number(item.quantity)*Number(item.netPrice);
        return Number.isFinite(value) ? sum+Math.round(value*100) : sum;
      },0);
      count(day(order.date),'drafts',cents);
    }
    const peak = Math.max(1,...months.map(month=>month.completed+month.drafts));
    return ui`<section class="partner-order-pulse" aria-label="Narudžbe po mjesecima">
      <header><h3>Narudžbe po mjesecima</h3><small>Zadnjih 6 mjeseci · iznosi bez PDV-a</small></header>
      <ol class="partner-pulse-bars">${months.map(({date,completed,drafts,completedCents,draftCents})=>{
        const label=monthName(new Date(date).getUTCMonth())+' '+new Date(date).getUTCFullYear();
        const amount=monthlyMoney.format((completedCents+draftCents)/100);
        const description=`${label} · ukupno ${amount} bez PDV-a · evidentirane kupnje ${completed} (${monthlyMoney.format(completedCents/100)}), nacrti ${drafts} (${monthlyMoney.format(draftCents/100)})`;
        return ui`<li title="${esc(description)}"><span class="sr-only">${esc(description)}</span>
          <strong aria-hidden="true">${completed+drafts}</strong>
          <span class="partner-pulse-track" aria-hidden="true">
            ${drafts?ui`<i class="draft" style="height:${drafts/peak*100}%"></i>`:''}
            ${completed?ui`<i class="completed" style="height:${completed/peak*100}%"></i>`:''}
            <span class="partner-pulse-amount">${esc(amount)}</span>
          </span><small aria-hidden="true">${monthShort.format(date)}</small></li>`;
      }).join('')}</ol>
      <div class="partner-pulse-legend"><span><i class="completed"></i>Evidentirane kupnje</span><span><i class="draft"></i>Nacrti narudžbi</span></div>
    </section>`;
  };

  function turnover(entries,result,record) {
    let paceMessage = 'Za upozorenje trebaju barem tri datuma kupnje u prethodnih 90 dana, kroz najmanje 30 dana i s razmacima do 45 dana.';
    if (result.state === 'seasonal') paceMessage = 'Ovaj kupac naručuje sezonski ili povremeno. Pravilo pada prometa je isključeno.';
    if (result.state === 'normal') paceMessage = 'Trenutačni tempo narudžbi je iznad praga za upozorenje.';
    if (result.state === 'alert') paceMessage = record.salesAlertFollowup && today() < record.salesAlertFollowup
      ? 'Ishod poziva je zabilježen. Ponovna provjera od '+displayDate(record.salesAlertFollowup)+'.'
      : 'Visok prioritet · zadatak je vidljiv u CRM-u pod Zadaci i pozivi.';
    return ui`<section class="card partner-card-section partner-sales-panel" aria-labelledby="customer-turnover">
      <h2 id="customer-turnover">Promet po mjesecima</h2>
      <p class="note">Procjena iz evidentiranih CRM narudžbi. Knjiženi promet bez PDV-a i odobrenja bit će dostupni nakon povezivanja računa iz e-računa.</p>
      ${comparison(entries,record)}
      <div class="partner-sales-pace ${result.state==='alert'?'warning':''}">
        <strong>${result.state==='alert'?'Pad prometa · '+Math.floor(result.decline*100)+'%':'Pravilo za pad prometa'}</strong>
        ${result.baseline ? ui`<p>Uobičajeno ${money(result.baseline)} mjesečno · zadnjih 45 dana ${money(result.actual)} · preračunato na 30 dana ${money(result.current)}.</p>` : ''}
        <p>${paceMessage}</p>
      </div>
    </section>`;
  }

  function brands(record,items) {
    const evidence = [record.segment,record.customerGroup,...(record.sourceSegments||[])].join(' ').toLowerCase();
    return categories.map(({id,brand}) => {
      const purchased = items.some(item => item.brand === brand);
      const marked = record.brandFit?.[id];
      const fit = id === record.program || segments[id]?.test(evidence);
      const status = purchased ? 'buying' : choices[marked] ? marked : fit ? 'opportunity' : 'check';
      const reason = purchased ? 'Evidentirana kupnja u CRM narudžbama.'
        : status === 'opportunity' ? (marked ? 'Priliku označio prodavatelj. ' : 'Prijedlog prema djelatnosti. ')+suggestions[id]
        : status === 'na' ? 'Prodavatelj je označio da program nije primjenjiv.'
        : 'Provjeri koristi li ovaj program i od koga nabavlja.';
      return {id,brand,status,reason,purchased};
    });
  }

  function settings(record,programs) {
    return ui`<details class="card partner-card-section partner-sales-panel"><summary>Uredi adresu dostave, ritam kupnje i prodajne prilike</summary>
      <form id="customer-sales-settings" data-id="${esc(record.id)}">
        <p class="note">Do 10 lokacija uređuje se u odjeljku „Adrese dostave” na kartici kupca.</p>
        <label class="field">Ritam kupnje<select name="purchaseCadence">
          <option value="">Automatski prema povijesti</option>
          <option value="seasonal" ${record.purchaseCadence==='seasonal'?'selected':''}>Sezonski ili povremeno</option>
        </select></label>
        <fieldset class="partner-brand-settings"><legend>Primjenjivost brendova</legend>
        ${programs.map(({id,brand,purchased}) => ui`<label class="field">${brand}
          ${purchased ? ui`<span>Kupuje · evidentirano u CRM-u</span>` : ui`<select name="brand-${id}"><option value="">Automatski prema djelatnosti</option>
          ${Object.entries(choices).filter(([value])=>value!=='buying').map(([value,label])=>
            ui`<option value="${value}" ${record.brandFit?.[id]===value?'selected':''}>${label}</option>`).join('')}</select>`}</label>`).join('')}
        </fieldset>
        <button class="btn blue small" type="submit">Spremi podatke kartice</button>
        <p role="alert" class="base-import-error"></p>
      </form></details>`;
  }

  function documents(record) {
    const docs = crmBuyerDocuments(record.id);
    const open = (doc,kind,label) => ui`<button type="button" class="companylink" data-sales-doc="${kind}" data-id="${esc(doc.id)}">${esc(t(label))}</button>`;
    const docStatus = doc => doc.remote ? 'Nacrt u e-računima' : doc.attempted ? 'Prijenos za provjeru' : 'Lokalni nacrt';
    const quoteStatus = quote => quote.declinedAt ? 'Ponuda odbijena' : quote.convertedAt ? 'Ponuda prihvaćena'
      : quote.sentAt ? 'Ponuda poslana' : 'Ponuda · nacrt';
    const rows = docs.map(doc => ui`<tr><td>${doc.quoteOnly?'—':open(doc,'order',esc('CRM-NK-'+doc.id.slice(0,8).toUpperCase()))}</td>
      <td>${displayDate(doc.date)}</td><td>${money(doc.items.reduce((sum,item)=>sum+Math.round(item.quantity*item.netPrice*100),0)/100)}</td><td>${esc(t(doc.quoteOnly?quoteStatus(doc.quote||{}):docStatus(doc)))}</td>
      <td>${open(doc,doc.quote?'quote':'create-quote',doc.quote?'Otvori ponudu':'Izradi ponudu')}${doc.quote&&!doc.quoteOnly?ui`<small class="companysub">${esc(t(quoteStatus(doc.quote)))}</small>`:''}</td></tr>`);
    const history = [...orderHistory(record)].sort((a,b)=>(day(b.createdAt||b.date)??0)-(day(a.createdAt||a.date)??0));
    return ui`<section class="card partner-card-section partner-sales-panel"><h2>Narudžbe i dokumenti</h2>
      <h3>Evidentirane narudžbe</h3>
      ${table(['Narudžba','Datum','Iznos prema narudžbi','Status'],history.map(order=>
        ui`<tr><td><button type="button" class="companylink" data-action="orderdetail" data-id="${esc(order.id)}">${esc(order.id)}</button></td>
        <td>${displayDate(order.createdAt||order.date)}</td><td>${money(Number(order.total))}</td>
        <td>${esc(order.status||'Evidentirano u CRM-u')}</td></tr>`),'Nema povezanih evidentiranih narudžbi.')}
      <h3>Narudžbe kupca i povezane ponude</h3>
      ${table(['Narudžba kupca','Datum','Iznos bez PDV-a','Status','Ponuda'],rows,'Nema povezanih nacrta narudžbi ili ponuda.')}
      ${crmStage(record)==='customer'?'':ui`<p class="note">Računi iz e-računa trenutačno nisu dostupni na kartici.</p>`}
    </section>`;
  }

  window.renderBuyerDocuments=documents;

  window.renderCustomerSales = (record,openDetails) => {
    const disclosure = (key,label,content) =>
      ui`<details class="card partner-sales-disclosure" data-partner-sales-detail="${key}" ${openDetails.has(key)?'open':''}>
        <summary>${esc(t(label))}</summary>${content}
      </details>`;
    const entries = purchases(record);
    const items = purchaseProducts(entries);
    const programs = brands(record,items);
    return disclosure('turnover','Detaljan promet i mjesečni plan',turnover(entries,pace(record),record))+
      disclosure('documents','Narudžbe i dokumenti',documents(record))+
      disclosure('brands','Brendovi i prodajne prilike',ui`<section class="card partner-card-section partner-sales-panel"><h2>Brendovi i prilike za dodatnu prodaju</h2>
        <div class="partner-brand-grid">${programs.map(({brand,status,reason})=>ui`<article class="partner-brand">
          <h3>${brand}</h3><span class="partner-brand-status ${status}">${esc(t(choices[status]))}</span><p>${esc(t(reason))}</p>
        </article>`).join('')}</div>
        <h3>Proizvodi koje kupuje</h3>
      ${table(['Artikl','Brend','Količina','Broj narudžbi','Zadnja kupnja','Prosječni razmak'],items.map(item=>
        ui`<tr><td>${esc(item.name)}${item.sku?ui`<small class="companysub">${esc(item.sku)}</small>`:''}</td>
        <td>${esc(item.brand||'—')}</td><td>${quantity.format(item.quantity)}</td><td>${item.count}</td><td>${dateLabel.format(item.last)}</td><td>${item.typicalDays===null?'—':item.typicalDays+' '+t('dana')}</td></tr>`),
        'Proizvodi će se prikazati nakon evidentirane kupnje.')}
        <h3>Iznosi po brendu</h3>
        ${table(['Brend','Iznos artikala prema narudžbama'],categories.flatMap(({brand}) => {
          const amount = entries.reduce((sum,entry)=>sum+entry.order.items.reduce((total,item)=>
            total+(findProduct(item.id)?.brand===brand && item.qty>0 && item.price>0 ? Number(item.price)*Number(item.qty):0),0),0);
          return amount > 0 ? [ui`<tr><td>${brand}</td><td>${money(amount)}</td></tr>`] : [];
        }),'Nema evidentirane kupnje s prepoznatim brendom.')}
      </section>`+settings(record,programs));
  };

  function refreshCalendarYear() {
    const chart = document.querySelector('[data-chart-year]');
    if (!chart || document.hidden || Number(chart.dataset.chartYear)===calendarYear()) return;
    const form = chart.querySelector('#customer-monthly-plan');
    if ([...form.elements].some(field=>field instanceof HTMLInputElement && field.value!==field.defaultValue)) return;
    const record = leads.find(entry=>String(entry.id)===chart.dataset.customerId);
    if (record) chart.outerHTML = comparison(purchases(record),record);
  }

  document.addEventListener('visibilitychange',refreshCalendarYear);
  window.setInterval(refreshCalendarYear,60000);

  document.addEventListener('submit',async event => {
    const form = event.target;
    const planForm = form.id === 'customer-monthly-plan';
    if (!planForm && form.id !== 'customer-sales-settings') return;
    event.preventDefault();
    if (form.dataset.crmSaving) return;
    const current = readStore('tracto_demo_leads',leads);
    const record = current.find(entry=>String(entry.id)===form.dataset.id && crmStage(entry)==='customer');
    if (!record) return;
    const values = new FormData(form);
    let changes;
    if (planForm) {
      const year = Number(form.dataset.year);
      const currentYear = calendarYear();
      if ((year!==currentYear+1 && year!==currentYear) || !form.checkValidity()) return;
      const plan = Array.from({length:12}, (_,month) => {
        const value = values.get('month-'+month);
        return value==='' ? null : Number(value);
      });
      if (plan.some(value=>value!==null && (!Number.isFinite(value) || value<0 || value>999999999))) return;
      changes = {salesPlan:{...record.salesPlan,[year]:plan}};
    } else {
      const brandFit = {...record.brandFit};
      for (const {id} of categories) {
        if (!values.has('brand-'+id)) continue;
        const fit = values.get('brand-'+id);
        if (['check','opportunity','na'].includes(fit)) brandFit[id] = fit;
        else delete brandFit[id];
      }
      changes = {brandFit,
        purchaseCadence:values.get('purchaseCadence')==='seasonal'?'seasonal':''};
    }
    const updated = current.map(entry=>entry===record?{...entry,...changes}:entry);
    if (!await crmConfirmFormSave(form, () => {
      crmStore.setItem('tracto_demo_leads',JSON.stringify(updated));
      leads=updated;
    })) return;
    crmRequestRender();
    if (planForm) document.querySelector('.partner-plan summary')?.focus();
    toast(planForm?t("Mjesečni plan je spremljen."):t("Podaci kartice su spremljeni."));
  });

  document.addEventListener('click',event => {
    if (!event.target.closest('[data-crm-ui="notifications"]')) return;
    const alerts = leads.map(crmContactRecord).filter(record=>record.salesDrop);
    if (!alerts.length) return;
    document.querySelector('#overlay .drawerhead')?.insertAdjacentHTML('afterend',ui`<section class="partner-sales-pace warning">
      <strong>Pad prometa · ${alerts.length} upozorenja</strong>
      ${alerts.map(record=>ui`<p><a href="#crm/partner/${esc(record.id)}">${esc(record.name)}</a> ·
        ${Math.floor(record.salesDrop.decline*100)}% · ${esc(crmSellerName(record.sellerId)||'Prodavatelj nije dodijeljen')}</p>`).join('')}</section>`);
  });
})();
