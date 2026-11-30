/* A directory entry, a sales lead and a customer are separate lifecycle stages. */
(()=>{
 const norm=s=>String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('hr');
 function stage(l){if(l.status==='Kupac'||l.lifecycle==='customer')return 'customer';if(['lead','contact'].includes(l.lifecycle))return l.lifecycle;if(l.tabidooId)return l.openActivityCount>0?'lead':'contact';return ['Novi','Kontaktiran','Zainteresiran','Sastanak','Ponuda','Potencijalni'].includes(l.status)?'lead':'contact'}
 function isPurchase(o){return !['draft','cancelled','nacrt','stornirano'].includes(String(o.status||'').toLowerCase())&&Number(o.total)>0&&Array.isArray(o.items)&&o.items.some(x=>Number(x.qty)>0&&Number(x.price)>0)}
 function resolveOrder(o,records){if(o.customerId!=null){const l=records.find(l=>String(l.id)===String(o.customerId));return {record:l||null,status:l?'matched-id':'missing-id'}}const matches=records.filter(l=>norm(l.name)===norm(o.customer));return {record:matches.length===1?matches[0]:null,status:matches.length===1?'matched-name':matches.length>1?'ambiguous':'unmatched'}}
 function promote(l,o){if(!isPurchase(o))return false;if(stage(l)==='customer')return false;l.previousLeadStatus=l.status;l.lifecycle='customer';l.status='Kupac';l.customerSince=o.createdAt||o.date||new Date().toISOString();l.firstOrderId=o.id;l.history=Array.isArray(l.history)?l.history:[];l.history.unshift(`Prva narudžba ${o.id} · automatski premješten u kupce`);return true}
 function startLead(record, historyEntry){delete record.generalBaseReview;record.salesLastProgressAt=TractoPurchasePriority.today();record.salesCallAttempts=[];record.salesProcessOpenedAt=TractoPurchasePriority.today();delete record.salesClosedAt;delete record.salesNextAction;record.lifecycle='lead';record.status='Novi';record.done=false;record.priority='Visok';record.reason='Novi potencijalni kupac · dogovoriti prvi kontakt';record.history=[historyEntry,...(Array.isArray(record.history)?record.history:[])];return record}
 window.TractoCRM={stage,isPurchase,resolveOrder,promote,startLead};window.crmStage=stage;
 if(typeof leads==='undefined')return;
 let migrated=false;for(const o of [...orders].reverse()){const match=resolveOrder(o,leads);if(!isPurchase(o))continue;if(match.record){if(o.customerId==null){o.customerId=match.record.id;migrated=true}if(promote(match.record,o))migrated=true}}
 if(migrated)save();
 const originalAddOrder=addOrder;addOrder=function(customer,items,source,customerId=null){const o=originalAddOrder(customer,items,source);o.createdAt=new Date().toISOString();if(customerId!=null)o.customerId=customerId;const match=resolveOrder(o,leads);o.customerMatch=match.status;if(match.record){o.customerId=match.record.id;if(promote(match.record,o)){o.convertedLeadId=match.record.id;activities.unshift({text:`${match.record.name} · prva narudžba ${o.id}: potencijalni kupac premješten u kupce`,date:new Date().toLocaleString('hr-HR')})}}save();return o};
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

 const savingConversions = new Set();
 document.addEventListener('click', async event => {
   const button=event.target.closest('[data-lifecycle]');
   if (!button) return;
   const {lifecycle,id}=button.dataset;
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
