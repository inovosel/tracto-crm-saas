/* Operational deadlines are derived from CRM records, so reopening a screen cannot duplicate tasks. */
(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const key = 'tracto_company_dashboard_v1';
  const defaults = {qualify:2, draft:1, followup:5, escalation:3};
  const labels = {qualify:'Kvalifikacija', draft:'Slanje nacrta', followup:'Odgovor na ponudu', escalation:'Dodatni rok prije eskalacije'};
  const day = TractoPurchasePriority.day;
  const today = TractoPurchasePriority.today;
  const iso = time => new Date(time).toISOString().slice(0,10);
  const format = date => day(date)===null ? '' : iso(day(date)).split('-').reverse().join('.')+'.';
  const rules = () => ({...defaults,...readStore(key,{}).salesProcess});
  const active = record => ['lead','customer'].includes(crmStage(record));

  function workday(date, count) {
    let time = day(date);
    if (time === null) return '';
    for (let i=0;i<count;i++) {
      do { time+=86400000; } while ([0,6].includes(new Date(time).getUTCDay()));
    }
    return iso(time);
  }

  const actionText = {
    contact:'Ponovno kontaktiraj', quote:'Pripremi ponudu', meeting:'Održi sastanak',
    order:'Provjeri i pripremi narudžbu', sample:'Provjeri uzorak', oem:'Provjeri OEM upit'
  };
  const outcomes = {
    'Zainteresiran':['contact',2], 'Treba ponudu':['quote',1],
    'Dogovoren sastanak':['meeting',1], 'Dogovorena narudžba':['order',1],
    'Uzorak isporučen':['sample',5], 'OEM upit':['oem',2], 'Nije se javio':['contact',1]
  };

  function compare(a,b) {
    return Number(b.critical)-Number(a.critical) || a.priority-b.priority ||
      (a.due||'9999').localeCompare(b.due||'9999');
  }

  function inspect(record, config=rules(), docs=window.crmBuyerDocuments?.(record.id)||[]) {
    const quotes = docs.filter(doc => doc.quote && !doc.quote.convertedAt && !doc.quote.declinedAt);
    const tasks = [];
    const now = today();
    const push = (kind,label,due,doc=null) => {
      const overdue = !!due && due < now;
      const priority = overdue ? 0 : 1;
      const escalated = overdue && workday(due,config.escalation) <= now;
      tasks.push({kind,label,due,priority,critical:overdue,escalated,doc,record});
    };
    if (active(record)) {
      const created = record.salesProcessOpenedAt || record.createdAt || (!record.tabidooId && Number(record.id)>=Date.UTC(2020,0,1) && Number(record.id)<=Date.now() ? iso(Number(record.id)) : '');
      const next = record.salesNextAction;
      const qualificationDate = record.qualification?.date;
      if (crmStage(record)==='lead' && !record.salesClosedAt && !qualificationDate && Number(record.qualified)!==100 && created && day(created)!==null) {
        push('qualify','Dovrši kvalifikaciju',workday(created,config.qualify));
      }
      for (const doc of quotes) {
        const sent = doc.quote.sentAt;
        const followup = doc.quote.followupDate;
        push(sent?'followup':'draft',sent?'Provjeri odgovor na ponudu':'Pregledaj i pošalji nacrt',
          sent && day(followup)!==null ? iso(day(followup)) : workday(sent||doc.quote.date||doc.date,sent?config.followup:config.draft),doc);
      }
      if (next && next.kind!=='contact' && !record.salesClosedAt) {
        const laterDoc = docs.some(doc => (doc.date||doc.quote?.date||'')>=next.loggedAt &&
          (next.kind==='quote' ? !!doc.quote && !doc.quote.declinedAt : next.kind==='order' && !doc.quoteOnly));
        if (!laterDoc) push(next.kind,actionText[next.kind],next.due);
      }
    }
    return {quotes,tasks:tasks.sort(compare)};
  }

  function control(task) {
    const id = esc(task.record.id);
    if (task.doc) return ui`<button type="button" class="btn soft small" data-sales-doc="quote" data-id="${esc(task.doc.id)}">Otvori ponudu</button>`;
    if (task.kind==='qualify') return ui`<button type="button" class="btn soft small" data-process-qualify="${id}">Kvalificiraj</button>`;
    if (task.kind==='quote') return ui`<button type="button" class="btn soft small" data-process-quote="${id}">Pripremi ponudu</button>`;
    if (task.kind==='order') return ui`<button type="button" class="btn soft small" data-action="neworder" data-id="${id}">Otvori narudžbu</button>`;
    return ui`<button type="button" class="btn soft small" data-action="call" data-id="${id}">Zabilježi ishod</button>`;
  }

  function summary(record, suggestions=[]) {
    const {quotes,tasks} = inspect(record);
    const view = crmContactRecord(record);
    const ordered = TractoPurchasePriority.lastPurchase(record,orders,leads,TractoCRM);
    const purchases = window.TractoCustomerSales;
    const late = crmStage(record)==='customer' && purchases
      ? purchases.purchaseProducts(purchases.purchases(record)).find(product=>product.typicalDays>0 &&
        (day(today())-product.last)/86400000>product.typicalDays)
      : null;
    const next = tasks.find(task => task.due && task.due <= today()) ||
      [...tasks].filter(task => task.due).sort((a,b)=>a.due.localeCompare(b.due))[0] || tasks[0];
    return ui`<section class="card partner-card-section seller-day">
      <header><div><h2>Što slijedi</h2><p>${esc(record.lastCallOutcome ? 'Zadnji ishod · '+record.lastCallOutcome : 'Zadnji kontakt · '+(record.last||'Bez evidencije'))}</p></div>
      <div class="seller-day-counts"><span><strong>${quotes.length}</strong> otvorenih ponuda</span>${ordered?ui`<span>Zadnja kupnja <strong>${format(ordered)}</strong></span>`:''}</div></header>
      ${next ? ui`<ul><li><div><strong>${esc(t(next.label))}</strong><small>${esc(t(next.escalated?'Za pregled direktora':next.critical?'Rok je prošao':'Sljedeća prodajna radnja'))}</small></div>
        <span class="seller-day-date">${format(next.due)}</span>${control(next)}</li></ul>` :
        ui`<p>${esc(record.salesClosedAt ? 'Kontakt zaključen · '+(record.lastCallOutcome||'') : view.reason || 'Nema dogovorenog koraka.')}${!record.salesClosedAt&&day(record.nextDate)!==null?' · '+format(iso(day(record.nextDate))):''}</p>`}
      ${late ? ui`<p class="note"><strong>${esc(late.name)}</strong> · Zadnja evidentirana kupnja prije ${Math.floor((day(today())-late.last)/86400000)} dana. Uobičajeni razmak ${late.typicalDays} dana.</p>` : ''}
      ${suggestions.length ? ui`<p class="note"><strong>Prilika za ponudu</strong> · Kupac koristi ${suggestions.map(product=>esc(product.name)).join(', ')}.
        <button type="button" class="btn soft small" data-process-suggestions="${esc(record.id)}" data-products="${suggestions.map(product=>product.id).join(',')}">Pripremi ponudu</button></p>` : ''}
      ${quotes.length ? ui`<details><summary>Otvori popis ponuda</summary><ul>${quotes.map(doc=>ui`<li><div><strong>${esc(t(doc.quote.sentAt?'Poslana':'Nacrt'))}</strong>
        <small>${(doc.quote.content?.items || doc.items || []).map(item=>esc(item.code||item.name)).join(', ')}</small></div>
        <span>${format(doc.quote.sentAt||doc.quote.date)}</span>${control({doc,record})}</li>`).join('')}</ul></details>` : ''}
    </section>`;
  }

  function settings() {
    return ui`<section class="card partner-card-section"><h2>Rokovi prodajnog procesa</h2>
      <form id="sales-process-settings"><div class="crm-admin-grid">${Object.entries(rules()).filter(([id])=>labels[id]).map(([id,value])=>
      ui`<label class="field">${esc(t(labels[id]))} · radni dani<input name="${id}" type="number" min="1" max="60" required value="${esc(value)}"></label>`).join('')}</div>
      <p role="alert" class="team-error"></p><button type="submit" class="btn blue small">Spremi rokove</button></form><p class="note">Rokovi se računaju od ponedjeljka do petka. Istekli zadaci pojavljuju se na dashboardu, a nakon dodatnog roka u pregledu direktora.</p></section>`;
  }

  function exceptions() {
    if (!window.crmIsAdmin) return '';
    const config = rules();
    const documents = window.crmDocumentsByBuyer?.();
    const overdue = leads.filter(active).flatMap(record=>inspect(record,config,documents?.get(String(record.id))||[]).tasks.filter(task=>task.escalated)).sort(compare);
    return ui`<section class="card partner-card-section seller-day"><h2>Za pregled direktora</h2>
      ${overdue.length?ui`<ul>${overdue.map(task=>ui`<li><div><a href="#crm/partner/${esc(task.record.id)}"><strong>${esc(task.record.name)}</strong></a>
      <small>${esc(t(task.label))} · ${esc(crmSellerName(task.record.sellerId)||'Bez vlasnika')}</small></div><span class="seller-day-date">${format(task.due)}</span>${control(task)}</li>`).join('')}</ul>`:ui`<p>Nema radnji koje su prešle rok za eskalaciju.</p>`}</section>`;
  }

  const priorCall = call;
  call = function (id) {
    priorCall(id);
    const form = document.querySelector('#callform');
    if (!form) return;
    const {outcome,next} = form.elements;
    outcome.replaceChildren(new Option(t("Odaberi ishod"),'',true,true),
      ...[...Object.keys(outcomes),'Odbio'].map(label=>new Option(label)));
    next.min = today();
    const field = next.closest('label');
    field.firstChild.textContent = t("Rok sljedeće radnje");
    const description = document.createElement('small');
    field.before(description);
    outcome.addEventListener('change', () => {
      const rule = outcomes[outcome.value];
      field.hidden = outcome.value==='Odbio';
      field.style.display = field.hidden ? 'none' : '';
      next.disabled = field.hidden;
      next.required = !field.hidden;
      next.value = rule ? workday(today(),rule[1]) : '';
      description.textContent = rule ? t("Sljedeće ·")+" "+actionText[rule[0]] : outcome.value==='Odbio' ? t("U bilješci upiši razlog odbijanja.") : '';
    });
  };

  function applyCall(record, data) {
    const rule = outcomes[data.outcome];
    if (!data.note?.trim() || (!rule && data.outcome!=='Odbio') ||
        (rule && (day(data.next)===null || data.next<today()))) return false;
    if(data.outcome==='Nije se javio')record.salesCallAttempts=[...(record.salesCallAttempts||[]),today()].slice(-100);
    else if(data.outcome!=='Odbio')record.salesLastProgressAt=today();
    record.lastCallOutcome = data.outcome;
    record.salesClosedAt = rule ? undefined : today();
    record.salesNextAction = rule ? {kind:rule[0],due:data.next,loggedAt:today()} : undefined;
    record.nextDate = rule ? data.next : '';
    record.reason = rule ? actionText[rule[0]]+' · '+format(data.next) : 'Kontakt zaključen · '+data.note.trim();
    if (crmStage(record)==='lead' && data.outcome==='Dogovoren sastanak') record.status='Sastanak';
    return true;
  }

  document.addEventListener('click', event => {
    const qualification = event.target.closest('[data-process-qualify]');
    const quote = event.target.closest('[data-process-quote]');
    if (qualification) window.crmOpenQualification?.(qualification.dataset.processQualify);
    if (quote) window.crmNewQuoteFor?.(quote.dataset.processQuote);
    const suggestions = event.target.closest('[data-process-suggestions]');
    if (suggestions) window.crmDocumentFromProducts?.(suggestions.dataset.processSuggestions,suggestions.dataset.products.split(',').map(Number),'quote');
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id!=='sales-process-settings' || !window.crmIsAdmin) return;
    if (form.dataset.crmSaving) return;
    event.preventDefault();
    const values = new FormData(form);
    const salesProcess = Object.fromEntries(Object.keys(defaults).map(id=>[id,Number(values.get(id))]));
    if (Object.values(salesProcess).some(value=>!Number.isInteger(value)||value<1||value>60)) return;
    const saved = await crmConfirmFormSave(form, () => {
      crmStore.setItem(key,JSON.stringify({...readStore(key,{names:{},weeks:{}}),salesProcess}));
    });
    if (saved) toast(t("Rokovi prodajnog procesa su spremljeni."));
  });

  window.TractoSalesProcess = {inspect,rules,control,summary,settings,exceptions,applyCall,workday};
  crmRequestRender();
})();
