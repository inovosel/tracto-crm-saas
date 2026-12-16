/* A directory entry, a sales lead and a customer are separate lifecycle stages. */
(()=>{
 const norm=s=>String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('hr');
 function stage(l){if(l.status==='Kupac'||l.lifecycle==='customer')return 'customer';if(['lead','contact'].includes(l.lifecycle))return l.lifecycle;if(l.tabidooId)return l.openActivityCount>0?'lead':'contact';return ['Novi','Kontaktiran','Zainteresiran','Sastanak','Ponuda','Potencijalni'].includes(l.status)?'lead':'contact'}
 function isPurchase(o){return !['draft','cancelled','nacrt','stornirano'].includes(String(o.status||'').toLowerCase())&&Number(o.total)>0&&Array.isArray(o.items)&&o.items.some(x=>Number(x.qty)>0&&Number(x.price)>0)}
 function resolveOrder(o,records){if(o.customerId!=null){const l=records.find(l=>String(l.id)===String(o.customerId));return {record:l||null,status:l?'matched-id':'missing-id'}}const matches=records.filter(l=>norm(l.name)===norm(o.customer));return {record:matches.length===1?matches[0]:null,status:matches.length===1?'matched-name':matches.length>1?'ambiguous':'unmatched'}}
 function promote(l,o){
   if(!isPurchase(o)||stage(l)==='customer')return false;
   const returning=!!l.customerReclassifiedAt;
   delete l.customerReclassifiedAt;
   l.previousLeadStatus=l.status;
   l.lifecycle='customer';
   l.status='Kupac';
   l.customerSince=o.createdAt||o.date||new Date().toISOString();
   l.firstOrderId??=o.id;
   l.history=Array.isArray(l.history)?l.history:[];
   l.history.unshift(`${returning?'Nova':'Prva'} narudžba ${o.id} · automatski premješten u kupce`);
   return true;
 }
 function startLead(record, historyEntry){delete record.generalBaseReview;record.salesLastProgressAt=TractoPurchasePriority.today();record.salesCallAttempts=[];record.salesProcessOpenedAt=TractoPurchasePriority.today();delete record.salesClosedAt;delete record.salesNextAction;record.lifecycle='lead';record.status='Novi';record.done=false;record.priority='Visok';record.reason='Novi potencijalni kupac · dogovoriti prvi kontakt';record.history=[historyEntry,...(Array.isArray(record.history)?record.history:[])];return record}
 window.TractoCRM={stage,isPurchase,resolveOrder,promote,startLead};window.crmStage=stage;
 if(typeof leads==='undefined')return;
 let migrated=false;for(const o of [...orders].reverse()){const match=resolveOrder(o,leads);if(!isPurchase(o))continue;if(match.record){if(o.customerId==null){o.customerId=match.record.id;migrated=true}if(!match.record.customerReclassifiedAt&&promote(match.record,o))migrated=true}}
 if(migrated)save();
 const originalAddOrder=addOrder;addOrder=function(customer,items,source,customerId=null){const o=originalAddOrder(customer,items,source);o.createdAt=new Date().toISOString();if(customerId!=null)o.customerId=customerId;const match=resolveOrder(o,leads);o.customerMatch=match.status;if(match.record){o.customerId=match.record.id;if(promote(match.record,o)){o.convertedLeadId=match.record.id;activities.unshift({text:`${match.record.name} · narudžba ${o.id} · zapis premješten u kupce`,date:new Date().toLocaleString('hr-HR')})}}save();return o};
 const originalNewLead=newLead;newLead=function(){originalNewLead();const submit=$('#newlead button[type=submit]')||$('#newlead button');if(submit)submit.textContent='Spremi potencijalnog kupca';$('#newlead')?.insertAdjacentHTML('afterbegin','<p class="note">Novi potencijalni kupac ulazi u prodajni lijevak. Nakon prve spremljene narudžbe automatski prelazi u kupce.</p>')};
 function newContact() {
   openOverlay('Novi kontakt u imeniku',`<p class="note">Ovaj unos ostaje samo u imeniku. U prodajni lijevak ulazi tek kada ga dodate u potencijalne kupce.</p>
     <form id="new-directory-contact">
       <fieldset class="crm-import-fields" aria-label="Podaci o kontaktu">
         <label class="field">Naziv tvrtke<input name="name" required maxlength="150"></label>
         <label class="field">Kontakt osoba<input name="person" maxlength="150"></label>
         <label class="field">Telefon<input name="phone" type="tel" maxlength="50"></label>
         <label class="field">E-mail<input name="email" type="email" maxlength="150"></label>
         <label class="field">Grad / mjesto<input name="region" maxlength="100"></label>
         ${crmRegionFields()}${crmGroupFields()}
       </fieldset>
       <p class="base-import-error" role="alert"></p>
       <button type="submit" class="btn blue full">Spremi u imenik</button>
     </form>`);
 }

 const tr=(hr,en)=>window.TractoCrmLanguage?.current?.()==='en'?en:hr;
 function changeCustomer(record){
   openOverlay(tr('Promijeni status kupca','Change customer status'),`
    <form id="change-customer-stage" data-id="${esc(record.id)}">
     <fieldset class="crm-import-fields">
      <legend>${esc(record.name)}</legend>
      <label class="field">${tr('Novi status','New status')}
       <select name="stage" required>
        <option value="">${tr('Odaberi status','Select status')}</option>
        <option value="lead">${tr('Potencijalni kupac','Lead')}</option>
        <option value="contact">${tr('Kontakt','Contact')}</option>
       </select>
      </label>
      <p class="note">${tr('Potencijalni kupac ulazi u prodajni lijevak. Kontakt ostaje u imeniku izvan lijevka.','A lead enters the sales pipeline. A contact stays in the directory outside the pipeline.')}</p>
      <p class="note">${tr('Povijest, dokumenti, prodavatelj i veza s e-računima ostaju spremljeni. Nova narudžba u CRM-u ponovno daje status kupca.','History, documents, seller and ERP link are retained. A new CRM order restores customer status.')}</p>
      <label class="field">${tr('Razlog promjene (neobavezno)','Reason for change (optional)')}<input name="reason" maxlength="250"></label>
     </fieldset>
     <p role="alert" class="base-import-error"></p>
     <button type="submit" class="btn blue full">${tr('Potvrdi promjenu','Confirm change')}</button>
    </form>`,true);
 }
 async function saveCustomerStage(form){
   if(form.dataset.crmSaving)return;
   const record=leads.find(r=>String(r.id)===form.dataset.id);
   const queued=form.dataset.stageQueued;
   const values=Object.fromEntries(new FormData(form));
   const next=queued||values.stage;
   if(!record||!['lead','contact'].includes(next)||stage(record)!==(queued||'customer')){
     form.querySelector('[role=alert]').textContent=tr('Provjeri status i ponovno otvori karticu.','Check the status and reopen the card.');
     return;
   }
   const lead=next==='lead';
   const saved=await crmConfirmFormSave(form,()=>{
     if(queued)return;
     const now=new Date();
     const message=[now.toISOString().slice(0,10),window.crmAccount?.name,
       lead?'Kupac → Potencijalni kupac':'Kupac → Kontakt',values.reason?.trim().slice(0,250)].filter(Boolean).join(' · ');
     record.customerReclassifiedAt=now.toISOString();
     record.lifecycle=next;
     record.status=lead?'Novi':'Kontakt';
     record.done=!lead;
     record.priority=lead?'Visok':'Nije određen';
     if(lead){
       delete record.generalBaseReview;
       delete record.salesClosedAt;
       record.salesLastProgressAt=record.salesProcessOpenedAt=TractoPurchasePriority.today();
       record.reason='Ponovno otvoren prodajni proces';
     }
     record.history=[message,...(Array.isArray(record.history)?record.history:[])];
     activities.unshift({text:record.name+' · '+message,date:now.toLocaleString('hr-HR')});
     form.dataset.stageQueued=next;
     save();
   });
   if(!saved){
     if(form.isConnected&&form.dataset.stageQueued){
       form.querySelector('fieldset').disabled=true;
       form.querySelector('button[type=submit]').textContent=tr('Ponovi spremanje','Retry save');
     }
     return;
   }
   closeOverlay();
   location.hash=lead?'#crm/leads':'#crm/directory';
   crmRequestRender();
   toast(lead?tr('Zapis je premješten u potencijalne kupce.','Moved to leads.'):tr('Zapis je premješten u kontakte.','Moved to contacts.'));
 }

 const savingConversions = new Set();
 document.addEventListener('click', async event => {
   const button=event.target.closest('[data-lifecycle]');
   if (!button) return;
   const {lifecycle,id}=button.dataset;
   if(lifecycle==='change-customer'){
     const record=leads.find(r=>String(r.id)===id&&stage(r)==='customer');
     if(record)changeCustomer(record);
     return;
   }
   if (lifecycle==='new-contact') return newContact();
   if (!['make-lead','make-customer'].includes(lifecycle) || savingConversions.has(id)) return;

   const record=leads.find(entry=>String(entry.id)===id);
   if (!record) return;
   const customer=lifecycle==='make-customer';
   const expected=customer?'customer':'lead';
   const previousStage=stage(record);
   if (button.dataset.conversionQueued) {
     if (previousStage!==expected) return;
   } else if (previousStage==='customer' || (!customer && previousStage!=='contact')) return;
   savingConversions.add(id);
   button.disabled=true;
   try {
     if (!button.dataset.conversionQueued) {
       if (customer) {
         delete record.customerReclassifiedAt;
         record.previousLeadStatus=record.status;
         record.lifecycle='customer';
         record.status='Kupac';
         record.customerSince=new Date().toISOString();
         record.customerConversion='manual';
         record.history=['Ručno pretvoren u kupca',...(Array.isArray(record.history)?record.history:[])];
         activities.unshift({text:`${record.name} · ručno pretvoren u kupca`,date:new Date().toLocaleString('hr-HR')});
       } else {
         startLead(record,'Kontakt iz imenika dodan u potencijalne kupce');
       }
       save();
       button.dataset.conversionQueued='true';
     }
     if (!await crmStore.flush()) {
       button.textContent='Ponovi spremanje';
       return;
     }
     if (!button.isConnected) return;
     closeOverlay();
     location.hash=customer?'#crm/clients':'#crm/leads';
     crmRequestRender();
     toast(customer?'Zapis je pretvoren u kupca.':'Kontakt je dodan u potencijalne kupce.');
   } finally {
     savingConversions.delete(id);
     button.disabled=false;
   }
 });

 document.addEventListener('submit', async event => {
   const form=event.target;
   if(form.id==='change-customer-stage'){
     event.preventDefault();
     return saveCustomerStage(form);
   }
   if (form.id!=='new-directory-contact') return;
   event.preventDefault();
   if (form.dataset.crmSaving) return;

   let write=()=>{};
   if (!form.dataset.contactQueued) {
     const data=Object.fromEntries(new FormData(form));
     const name=data.name.trim();
     if (!name) {
       form.querySelector('[role=alert]').textContent='Upiši naziv tvrtke.';
       return;
     }
     write=()=>{
       let id=Date.now();
       while(leads.some(record=>record.id===id)) id++;
       leads.unshift({id,...data,name,lifecycle:'contact',status:'Kontakt',done:true,priority:'Nije određen',
         reason:'Samo imenik · nije u prodajnom lijevku',last:'Bez kontakta',revenue:0,qualified:0,
         history:['Kontakt dodan u imenik']});
       save();
       form.dataset.contactQueued='true';
     };
   }

   if (!await crmConfirmFormSave(form,write)) {
     if (form.isConnected && form.dataset.contactQueued) {
       form.querySelector('fieldset').disabled=true;
       form.querySelector('button[type=submit]').textContent='Ponovi spremanje';
     }
     return;
   }
   closeOverlay();
   location.hash='#crm/directory';
   crmRequestRender();
   toast('Kontakt je spremljen u imenik.');
 });
})();
