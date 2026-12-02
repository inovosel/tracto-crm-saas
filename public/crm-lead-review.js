(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const key='tracto_company_dashboard_v1';
  const {today,day}=TractoPurchasePriority;
  const labels={unavailable:'Obrađen · nedostupan',deferred:'Obrađen · odgođeno',noPotential:'Obrađen · bez potencijala'};
  const settings=()=>({warning:30,review:60,attempts:5,attemptDays:30,...readStore(key,{}).leadReview});
  function status(record,documents,config=settings(),now=today()){
    if(crmStage(record)!=='lead')return null;
    const base=record.salesLastProgressAt||record.salesProcessOpenedAt||record.createdAt||record.qualification?.date;
    const dates=[base,record.salesProgress?.changedAt].map(day).filter(value=>value!==null&&value<=day(now));
    if(!dates.length)return null;
    const elapsed=Math.floor((day(now)-Math.max(...dates))/86400000);
    const next=record.salesNextAction;
    const protectedRecord=(documents||[]).some(doc=>doc.quote&&!doc.quote.convertedAt&&!doc.quote.declinedAt)||
      (next&&['sample','meeting','oem'].includes(next.kind))||record.nextDate>now;
    const attempts=(record.salesCallAttempts||[]).filter(date=>day(date)!==null&&day(date)>=day(now)-config.attemptDays*86400000).length;
    return {elapsed,attempts,protected:protectedRecord,review:!protectedRecord&&(elapsed>=config.review||attempts>=config.attempts),
      warning:elapsed>=config.warning};
  }
  function card(record){
    if(crmStage(record)!=='lead')return '';
    const result=status(record,window.crmBuyerDocuments?.(record.id));
    return ui`<section class="card partner-card-section"><h2>Správa potencijalnog kupca</h2>
      ${result?.warning?ui`<p class="note">${result.elapsed} dana bez evidentiranog napretka. ${esc(t(result.protected?'Postoji otvorena ponuda ili dogovoreni nastavak.':'Provjeri sljedeći korak ili razlog vraćanja u Opću bazu.'))}</p>`:''}
      <button type="button" class="btn soft small" data-review-lead="${record.id}">Vrati u Opću bazu · evidentiraj razlog</button></section>`;
  }
  function panel(seller){
    const config=settings(),docs=window.crmDocumentsByBuyer?.();
    const rows=leads.filter(record=>!seller||TractoBrandOwners.assigned(record,seller.id)).flatMap(record=>{
      const result=status(record,docs?.get(String(record.id))||[],config);
      return result&&(result.warning||result.review)?[{record,result}]:[];
    });
    if(!rows.length)return '';
    return ui`<section class="card partner-card-section"><h2>Potencijalni kupci za pregled</h2><ul>${rows.map(({record,result})=>
      ui`<li><a href="#crm/partner/${record.id}">${esc(record.name)}</a> · ${result.elapsed} dana bez napretka ·
      ${esc(t(result.protected?'Otvorena ponuda / dogovoren nastavak':result.review?'Predloženo vraćanje u Opću bazu':'Upozorenje prodavatelju'))}
      ${result.review?ui`<button type="button" class="btn soft small" data-review-lead="${record.id}">Evidentiraj odluku</button>`:''}</li>`).join('')}</ul></section>`;
  }
  function admin(){
    if(!window.crmIsAdmin)return '';
    const config=settings();
    return ui`<section class="card partner-card-section"><h2>Pregled neaktivnih potencijalnih kupaca</h2><form id="lead-review-settings">
      ${[['warning','Upozorenje nakon dana bez napretka'],['review','Prijedlog vraćanja nakon dana bez napretka'],['attempts','Broj neuspjelih pokušaja'],['attemptDays','Razdoblje pokušaja u danima']].map(([id,label])=>
        ui`<label class="field">${esc(t(label))}<input type="number" name="${id}" min="1" max="365" value="${config[id]}" required></label>`).join('')}
      <button class="btn blue small">Spremi rokove pregleda</button></form></section>`;
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-review-lead]');
    if(!button)return;
    const record=leads.find(entry=>String(entry.id)===button.dataset.reviewLead&&crmStage(entry)==='lead');
    if(!record)return;
    openOverlay(t("Vraćanje u Opću bazu"),ui`<p><strong>${esc(record.name)}</strong></p><form id="lead-review-return" data-id="${record.id}">
      <fieldset class="crm-import-fields" aria-label="Podaci o obradi">
      <label class="field">Razlog<select name="reason" required><option value="">Odaberi razlog</option>${Object.entries(labels).map(([id,label])=>ui`<option value="${id}">${esc(t(label))}</option>`).join('')}</select></label>
      <label class="field">Bilješka<textarea name="note" required maxlength="1000"></textarea></label>
      <label class="field">Ponovni kontakt<input type="date" name="next" min="${today()}"></label>
      </fieldset>
      <p class="base-import-error" role="alert"></p>
      <button type="submit" class="btn blue">Potvrdi vraćanje</button></form>`,true);
  });
  document.addEventListener('submit',async event=>{
    const form=event.target;
    if(form.id==='lead-review-settings'&&window.crmIsAdmin){
      const values=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,Number(value)]));
      if(Object.values(values).some(value=>!Number.isInteger(value)||value<1||value>365)||values.warning>values.review)return toast(t("Provjeri rokove upozorenja i vraćanja."));
      crmStore.setItem(key,JSON.stringify({...readStore(key,{}),leadReview:values}));
      crmRequestRender();return;
    }
    if(form.id!=='lead-review-return')return;
    event.preventDefault();
    if(form.dataset.crmSaving)return;

    let write = () => {};
    if (!form.dataset.reviewQueued) {
      const record=leads.find(entry=>String(entry.id)===form.dataset.id&&crmStage(entry)==='lead');
      const {reason,note,next}=Object.fromEntries(new FormData(form));
      const date=today();
      if(!record||!Object.hasOwn(labels,reason)||!note.trim())return;
      if(reason==='deferred'&&(!next||next<=date))return toast(t("Za odgođeni kontakt unesi budući datum."));
      if(next&&(day(next)===null||next<date))return;
      if((window.crmBuyerDocuments?.(record.id)||[]).some(doc=>doc.quote&&!doc.quote.convertedAt&&!doc.quote.declinedAt))return toast(t("Prvo evidentiraj ishod otvorene ponude."));
      write = () => {
        record.generalBaseReview={reason,label:labels[reason],note:note.trim(),date,next:next||'',previousSeller:record.sellerId||''};
        record.lifecycle='contact';record.status='Kontakt';record.done=true;
        record.history=[date+' · '+labels[reason]+' · '+note.trim(),...(record.history||[])];
        save();
        form.dataset.reviewQueued='true';
      };
    }
    if (!await crmConfirmFormSave(form, write)) {
      if (form.isConnected && form.dataset.reviewQueued) {
        form.querySelector('fieldset').disabled=true;
        form.querySelector('button[type=submit]').textContent=t("Ponovi spremanje");
      }
      return;
    }
    closeOverlay();crmRequestRender();toast(t("Zapis je vraćen u Opću bazu s oznakom obrade."));
  });
  window.TractoLeadReview={card,panel,admin,status};
})();
