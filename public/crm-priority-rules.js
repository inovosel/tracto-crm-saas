(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const key = 'tracto_company_dashboard_v1';
  const ms = 86400000;
  const {day,today} = TractoPurchasePriority;
  const iso = time => new Date(time).toISOString().slice(0,10);
  const definitions = {
    contact:{label:'Obećani poziv / povratna informacija',yellow:1,red:0,scope:'all'},
    draft:{label:'Kupac traži ponudu / ponuda nije poslana',yellow:1,red:0,scope:'all'},
    followup:{label:'Poslana ponuda čeka odgovor',yellow:1,red:1,scope:'all'},
    inquiry:{label:'Novi upit bez prvog kontakta',yellow:1,red:0,scope:'lead'},
    sample:{label:'Provjera uzorka ili testa',yellow:2,red:1,scope:'all'},
    phase:{label:'Nastavak prodajnog procesa',yellow:1,red:0,scope:'all'},
    purchase:{label:'Kupac kasni s ponovnom narudžbom',yellow:0,red:7,scope:'customer'}
  };
  const phases={qualification:'Kvalifikacija',presentation:'Prezentacija',demonstration:'Demonstracija',closing:'Zatvaranje'};
  const scopes = {all:'Kupci i potencijalni',lead:'Potencijalni kupci',customer:'Postojeći kupci',off:'Isključeno'};
  const config = () => {
    const data = readStore(key,{}).priorityRules || {};
    return Object.fromEntries(Object.entries(definitions).map(([id,definition])=>[id,{...definition,...data[id]}]));
  };
  const applies = (rule,record) => rule.scope==='all'||rule.scope===crmStage(record);
  function workday(date,count) {
    let time=day(date);
    if(time===null) return '';
    for(let i=0;i<Math.abs(count);i++) {
      do { time+=Math.sign(count)*ms; } while([0,6].includes(new Date(time).getUTCDay()));
    }
    return iso(time);
  }
  const policyFor = kind => kind==='quote'?'draft':kind;
  function evaluate(kind,record,due,settings=config(),now=today()) {
    const rule = settings[policyFor(kind)];
    if (!rule || !applies(rule,record) || day(due)===null) return null;
    const redDate = workday(due,rule.red);
    const yellowDate = workday(due,-rule.yellow);
    return {priority:now>=redDate?0:1,show:now>=yellowDate,redDate};
  }

  function purchase(record,last,now=today(),settings=config()) {
    const rule = settings.purchase;
    if (!applies(rule,record)||record.purchaseCadence==='seasonal') return null;
    const start = day(last);
    const end = day(now);
    if (start===null||end===null) return null;
    const purchaseDates = [...new Set((window.TractoCustomerSales?.purchases(record,now)||[]).map(entry=>entry.day))].slice(0,6).sort((a,b)=>a-b);
    const intervals = purchaseDates.slice(1).map((value,index)=>(value-purchaseDates[index])/ms).sort((a,b)=>a-b);
    const regular = intervals.length>=2&&intervals.at(-1)<=60&&intervals.at(-1)<=intervals[0]*2.5;
    const expected = regular?intervals[Math.floor(intervals.length/2)]:null;
    const elapsed = (end-start)/ms;
    const cap = rule.cap??30;
    const red = Math.min(cap+1,expected===null?Infinity:expected+rule.red);
    const yellow = expected===null?red:Math.min(red,expected+rule.yellow);
    if (elapsed<yellow) return null;
    const priority = elapsed>=red?'Visok':'Srednji';
    const reason = expected===null?`Bez narudžbe ${elapsed} dana`:
      `Bez narudžbe ${elapsed} dana · uobičajeni razmak ${expected} dana`;
    return {priority,reason,due:iso(start+(priority==='Visok'?red:yellow)*ms)};
  }

  function progress(record) {
    if (Object.hasOwn(phases,record.salesProgress?.phase)) return record.salesProgress;
    const qualification=record.qualification?.date;
    return day(qualification)!==null?{phase:'presentation',changedAt:iso(day(qualification))}:{phase:'qualification'};
  }

  function progressDue(flow,settings=config()) {
    if (flow.closedAt) return '';
    if (day(flow.nextDate)!==null) return iso(day(flow.nextDate));
    return workday(flow.changedAt,settings.phase.days??3);
  }

  function flowPanel(record) {
    const flow=progress(record);
    const active=Object.keys(phases).indexOf(flow.phase);
    const due=progressDue(flow);
    return ui`<section class="card partner-card-section" aria-labelledby="partner-process-title">
      <h2 id="partner-process-title">Proces prodaje</h2>
      <ol class="partner-sales-steps">${Object.entries(phases).map(([id,label],index)=>{
        const current=index===active&&!flow.closedAt;
        const complete=index<active||Boolean(flow.closedAt);
        return ui`<li><button type="button" class="${current?'current':complete?'complete':''}" data-sales-phase="${id}"
          data-partner-id="${esc(record.id)}" ${current?'aria-current="step"':''}><span aria-hidden="true">${complete?'✓':index+1}</span>${esc(t(label))}</button></li>`;
      }).join('')}</ol>
      <p class="note">${flow.closedAt?t('Proces je zaključen')+' '+esc(flow.closedAt.split('-').reverse().join('.'))+'.':
        due?t('Rok sljedećeg koraka ·')+' '+esc(due.split('-').reverse().join('.'))+'.':t('Odaberi fazu za upis sljedećeg koraka.')}</p></section>`;
  }

  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-sales-phase]');
    if (!button) return;
    const phase=button.dataset.salesPhase;
    const record=leads.find(entry=>String(entry.id)===button.dataset.partnerId);
    if (!record||!Object.hasOwn(phases,phase)) return;
    const flow=progress(record);
    openOverlay(t("Proces prodaje"),ui`<form id="crm-sales-phase-form" data-id="${esc(record.id)}" data-phase="${phase}">
      <p><strong>${esc(t(phases[phase]))}</strong> · ${esc(record.name)}</p>
      <label class="field">Datum sljedećeg koraka<input type="date" name="next" value="${esc(flow.phase===phase&&!flow.closedAt?flow.nextDate||'':'')}"></label>
      <p class="note">Ako datum ostaviš prazan, koristi se rok iz Admina.</p>
      <div class="buttons"><button type="submit" class="btn blue">Spremi fazu</button>
        ${phase==='closing'&&!flow.closedAt?ui`<button type="submit" class="btn soft" name="complete" value="yes">Zaključi proces</button>`:''}</div></form>`,true);
  });

  document.addEventListener('submit',event=>{
    const form=event.target;
    if (form.id!=='crm-sales-phase-form') return;
    event.preventDefault();
    const record=leads.find(entry=>String(entry.id)===form.dataset.id);
    const {phase}=form.dataset;
    if (!record||!['lead','customer'].includes(crmStage(record))||!Object.hasOwn(phases,phase)) return;
    const next=form.elements.next.value;
    const closed=phase==='closing'&&event.submitter?.name==='complete';
    if (next&&day(next)===null) return;
    record.salesProgress={phase,changedAt:today(),...(closed?{closedAt:today()}:next?{nextDate:next}:{})};
    save();
    crmRequestRender();
    toast(closed?t("Prodajni proces je zaključen."):t("Faza prodaje je spremljena."));
  });

  function form() {
    const settings=config();
    return ui`<section class="card partner-card-section"><h2>Žuti i crveni prioriteti</h2>
      <p>Pravila se primjenjuju u odjeljku <strong>Zadaci za kontakt</strong> i popisu <strong>Zadaci i pozivi</strong>. Za pozive, ponude, upite i uzorke žuto se računa prije roka, a crveno na rok (0) ili nakon njega. Radni dani su ponedjeljak–petak.</p>
      <form id="crm-priority-rules"><div class="tablewrap"><table><thead><tr><th>Pravilo</th><th>Žuti prag</th><th>Crveni prag</th><th>Primijeni na</th></tr></thead>
      <tbody>${Object.entries(settings).map(([id,rule])=>ui`<tr><td><strong>${esc(t(rule.label))}</strong><small class="companysub">${esc(t(id==='purchase'?'Kalendarski dani nakon očekivane kupnje':'Radni dani u odnosu na rok'))}</small></td>
      ${['yellow','red'].map(tone=>ui`<td><input aria-label="${esc(t(rule.label))} · ${esc(t(tone==='yellow'?'Žuti prag':'Crveni prag'))}" type="number" name="${id}-${tone}" min="0" max="60" value="${rule[tone]}" ${window.crmIsAdmin?'':'disabled'} required></td>`).join('')}
      <td><select name="${id}-scope" aria-label="${esc(t(rule.label))} · ${esc(t('Primijeni na'))}" ${window.crmIsAdmin?'':'disabled'}>
      ${Object.entries(scopes).filter(([scope])=>id==='purchase'?['customer','off'].includes(scope):id==='inquiry'?['lead','off'].includes(scope):true).map(([value,label])=>ui`<option value="${value}" ${value===rule.scope?'selected':''}>${esc(t(label))}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
      <label class="field">Rok za nastavak faze bez upisanog datuma (radni dani)<input type="number" min="1" max="60" name="phase-days" value="${settings.phase.days??3}" ${window.crmIsAdmin?'':'disabled'} required></label>
      <label class="field">Crveno nakon više od ovog broja kalendarskih dana bez narudžbe<input type="number" min="1" max="365" name="purchase-cap" value="${settings.purchase.cap??30}" ${window.crmIsAdmin?'':'disabled'} required></label>
      <p class="note">Ako ritam kupnje nije poznat, koristi se gornji prag bez narudžbe. Za sezonske kupce podsjetnik je isključen. Rokovi za ponude podešavaju se u odjeljku Rokovi prodajnog procesa.</p>
      <p role="alert" class="team-error"></p>
      ${window.crmIsAdmin?ui`<button type="submit" class="btn blue">Spremi prioritete</button>`:ui`<p class="note">Pragove uređuje administrator.</p>`}</form></section>`;
  }

  document.addEventListener('submit',async event=>{
    const target=event.target;
    if (target.id!=='crm-priority-rules'||!window.crmIsAdmin) return;
    event.preventDefault();
    if (target.dataset.crmSaving) return;
    const values=new FormData(target);
    const settings={};
    for (const id of Object.keys(definitions)) {
      const yellow=Number(values.get(id+'-yellow'));
      const red=Number(values.get(id+'-red'));
      const scope=values.get(id+'-scope');
      if (![yellow,red].every(value=>Number.isInteger(value)&&value>=0&&value<=60)||!Object.hasOwn(scopes,scope)||
          (id==='purchase'&&yellow>red)) return toast(t("Provjeri pragove. Kod ponovne narudžbe žuti prag mora biti prije ili jednak crvenom."));
      settings[id]={yellow,red,scope};
    }
    const cap=Number(values.get('purchase-cap'));
    if (!Number.isInteger(cap)||cap<1||cap>365) return;
    const phaseDays=Number(values.get('phase-days'));
    if (!Number.isInteger(phaseDays)||phaseDays<1||phaseDays>60) return;
    settings.purchase.cap=cap;
    settings.phase.days=phaseDays;
    const saved = await crmConfirmFormSave(target, () => {
      crmStore.setItem(key,JSON.stringify({...readStore(key,{names:{},weeks:{}}),priorityRules:settings}));
    });
    if (saved) toast(t("Žuti i crveni prioriteti su spremljeni."));
  });
  function forRecords(views) {
    const settings=config();
    const now=today();
    const originals=new Map(leads.map(record=>[record.id,record]));
    const docs=window.crmDocumentsByBuyer?.();
    const process=window.TractoSalesProcess;
    const processRules=process?.rules();
    const ranks={Visok:0,Srednji:1,Nizak:2};
    return views.map(view=>{
      const record=originals.get(view.id)||view;
      if (!['lead','customer'].includes(crmStage(record))) return view;
      const base=view.purchaseReminder&&!view.salesDrop ? record : view;
      const candidates=[];
      const add=(kind,reason,due)=>{
        const result=evaluate(kind,record,due,settings,now);
        if (result?.show) candidates.push({rank:result.priority,reason,due});
      };
      const flow=progress(record);
      if (!flow.closedAt&&(record.salesProgress||!record.salesClosedAt)) add('phase','Nastavi prodajni proces · '+phases[flow.phase],progressDue(flow,settings));
      if (record.salesClosedAt&&!candidates.length) return base;
      const due=day(record.nextDate)===null?'':iso(day(record.nextDate));
      if(due && (!record.salesNextAction||record.salesNextAction.kind==='contact')) add('contact',record.reason||'Dogovoreni kontakt',due);
      const created=record.salesProcessOpenedAt||record.createdAt||
        (!record.tabidooId&&Number(record.id)>=Date.UTC(2020,0,1)&&Number(record.id)<=Date.now()?iso(Number(record.id)):'');
      if(crmStage(record)==='lead'&&record.status==='Novi'&&!record.lastLoggedCallDay&&day(created)!==null) {
        const wait=Math.min(30,Math.max(1,Number(readStore('tracto_demo_rules',{}).newDays)||1));
        add('inquiry','Novi upit · prvi kontakt još nije evidentiran',workday(created,wait));
      }
      for (const task of process?.inspect(record,processRules,docs?.get(String(record.id))||[]).tasks||[]) {
        if (!['draft','quote','followup','sample'].includes(task.kind)) continue;
        const codes=(task.doc?.quote.content?.items||task.doc?.items||[]).slice(0,2).map(item=>item.code).filter(Boolean);
        add(task.kind,task.label+(codes.length?' · '+codes.join(', '):''),task.due);
      }
      if (crmStage(record)==='customer'&&(!due||due<=now)) {
        const last=view.purchaseReminder?.last||TractoPurchasePriority.lastPurchase(record,orders,leads,TractoCRM,now);
        const reminder=last&&purchase(record,last,now,settings);
        if (reminder) candidates.push({rank:ranks[reminder.priority],reason:reminder.reason,due:reminder.due});
      }
      candidates.sort((a,b)=>a.rank-b.rank||a.due.localeCompare(b.due));
      const best=candidates[0];
      if (!best) return base;
      if (!base.done&&(ranks[base.priority]??3)<best.rank) return base;
      return {...base,done:false,priority:best.rank===0?'Visok':'Srednji',reason:best.reason,nextDate:best.due};
    });
  }
  window.TractoPriorityRules={form,forRecords,flowPanel};
  if(location.hash==='#crm/admin'||location.hash.startsWith('#crm/sales')||location.hash==='#crm/calls'||location.hash.startsWith('#crm/partner/')) crmRequestRender();
})();
