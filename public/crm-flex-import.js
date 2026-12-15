/* Staged company import. No writes until an administrator confirms the plan. */
(()=>{
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const english = () => window.TractoCrmLanguage?.current() === 'en';
 const localHtml = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const fields={name:'Naziv tvrtke',oib:'OIB / VAT ID',person:'Kontakt osoba',email:'E-mail',phone:'Telefon',businessAddress:'Adresa poduzeća',deliveryAddress:'Adresa dostave',branchAddress:'Adresa poslovnice',region:'Grad / mjesto',country:'Država (HR, SI…)',customerGroup:'Djelatnost / skupina',program:'Program (auto, horeca, parts, cloth)',sellerId:'ID prodavatelja'};
 const aliases={name:['naziv','naziv tvrtke','tvrtka','company','company name','name','naziv poduzeca'],oib:['oib','vat','vat id','pib'],person:['kontakt','kontakt osoba','person','ime i prezime'],email:['email','e mail','e-mail','email adresa'],phone:['telefon','phone','tel','mobitel'],businessAddress:['adresa','address','adresa poduzeca'],region:['grad','mjesto','city','region'],country:['drzava','country'],customerGroup:['djelatnost','skupina','customerGroup'],program:['program'],sellerId:['sellerId','prodavatelj']};
 const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
 let book=null,sheet='',rows=[],headers=[],map={},plan=null,message='',busy=false,destination='contact',overwrite=false;
 let erpPartners=null;
 const commit=window.TractoSpreadsheets.importCommit(status=>{message=status;paint()}, ({added,updated})=>{
  plan=null;
  book=null;
  erpPartners=null;
  message=english()?`Records saved: ${added} added, ${updated} updated.`:`Spremljeno: ${added} novih, ${updated} ažuriranih zapisa.`;
  if(location.hash==='#crm/import')crmRequestRender();
  toast(t('Uvoz pripremljenih zapisa završen.'));
 });
 function index(records){const m=new Map();for(const r of records){for(const k of keys(r)){if(!m.has(k))m.set(k,[]);m.get(k).push(r)}}return m}
 const vatKey=value=>norm(value).replace(/[^a-z0-9]/g,'');
 function keys(r){const a=[];const vat=vatKey(r.oib);if(vat)a.push('vat:'+vat);if(r.email)a.push('mail:'+norm(r.email));if(r.name&&r.businessAddress)a.push('name:'+norm(r.name)+'|'+norm(r.businessAddress));return a}
 const erpKey=r=>r.eracuniPartnerId?'erp:'+r.eracuniPartnerId:null;

 function prepareErp(partners,records,overwrite,lookup){
  const links=new Map(),taxIndex=new Map();
  const tax=value=>String(value??'').trim().toUpperCase().replace(/^HR/,'').replace(/[\s.-]/g,'');
  const company=value=>norm(value).replace(/[^\p{L}\p{N}]/gu,'');
  const country=r=>norm(r.country);
  const byRecord=new Map(records.map(r=>[r.id,r]));
  const tabidooVat=new Map((window.TRACTO_TABIDOO?.partners||[]).map(p=>[String(p.id),tax(p.raw?.OIB)]));
  for(const record of records){
   for(const number of new Set([tax(record.oib),record.tabidooId&&tabidooVat.get(String(record.tabidooId))])){
    if(!number)continue;
    if(!taxIndex.has(number))taxIndex.set(number,[]);
    taxIndex.get(number).push(record);
   }
   const key=erpKey(record);
   const original=record.tabidooErpLink&&byRecord.get(record.tabidooErpLink.source);
   if(original&&!original.tabidooId&&erpKey(original)===key)continue;
   if(key) links.set(key,[...(links.get(key)||[]),record]);
  }
  const identityCounts=new Map(),targetCounts=new Map();
  const increment=(counts,key)=>counts.set(key,(counts.get(key)||0)+1);
  const existingNames=new Set(records.map(record=>norm(record.name)));
  const items=partners.map((record,i)=>{
   const key=erpKey(record),vat=tax(record.oib);
   const identity=key||(vat?'vat:'+vat:null)||keys(record)[0]||'nameonly:'+norm(record.name);
   increment(identityCounts,identity);
   const byId=links.get(key),byVat=vat&&taxIndex.get(vat);
   const candidates=new Set(byId||byVat||keys(record).flatMap(k=>lookup.get(k)||[]));
   const target=candidates.size===1?[...candidates][0]:null;
   let error='';
   if(!record.name) error='Nedostaje naziv';
   else if(candidates.size>1) error='Više mogućih podudaranja';
   else if(!target&&existingNames.has(norm(record.name))) error='Naziv već postoji — dodaj OIB, e-mail ili istu adresu';
   else if(target?.eracuniPartnerId&&key&&erpKey(target)!==key) error='Više mogućih podudaranja';
   else if(target&&country(target)&&country(record)&&country(target)!==country(record)) error='Provjeri državu i naziv partnera';
   else if(vat&&tax(target?.oib)&&vat!==tax(target.oib)) error='Različit OIB postojećeg zapisa';
   if(target?.tabidooId){
    const raw=tabidooVat.get(String(target.tabidooId));
    if(target.tabidooErpLink||(raw&&raw!==vat)||(!target.eracuniPartnerId&&(!raw||!vat)))
     error='Provjeri porezni broj partnera';
    else if(!target.eracuniPartnerId&&(!key||!company(record.name)||company(target.name)!==company(record.name)||
      !/^[a-z]{2}$/.test(country(record))||country(target)!==country(record)))
     error='Provjeri državu i naziv partnera';
   }
   if(target&&!error) increment(targetCounts,target);
   const changes=Object.fromEntries(Object.entries(record).filter(([field,value])=>
    value&&value!==target?.[field]&&(!target?.[field]||overwrite)));
   return {row:i+1,record,target,identity,changes,error,action:target?(Object.keys(changes).length?'Ažuriraj':'Bez promjene'):'Dodaj'};
  });
  return items.map(({identity,...item})=>{
   const error=item.error||(identityCounts.get(identity)>1?'Ponavljanje unutar izvora':
    targetCounts.get(item.target)>1?'Više mogućih podudaranja':'');
   return {...item,error,action:error?'Preskoči':item.action};
  });
 }

 function prepare(input,mapping,records,overwrite=false){const lookup=index(records);if(mapping===null)return prepareErp(input,records,overwrite,lookup);const names=new Set(records.map(r=>norm(r.name))),result=[],seen=new Set();for(let i=0;i<input.length;i++){
  const r={};for(const k of Object.keys(fields))if(mapping[k]!==undefined&&mapping[k]!=='')r[k]=String(input[i][mapping[k]]??'').trim();
  let error='';if(!r.name)error='Nedostaje naziv';else if(r.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email))error='Neispravan e-mail';else if(r.sellerId&&!window.crmActiveSellerIds().includes(r.sellerId))error='Nepoznat ID prodavatelja';else if(r.program&&!['auto','horeca','parts','cloth'].includes(r.program))error='Nepoznat program';else if(r.customerGroup&&(!r.program||!Object.values(window.TractoCustomerGroups.groups[r.program]?.sections||{}).flat().includes(r.customerGroup)))error='Skupina ne odgovara odabranom programu';
  if(r.country){const c=norm(r.country),codes={hrvatska:'HR',croatia:'HR',slovenija:'SI',slovenia:'SI',madarska:'HU',hungary:'HU',srbija:'RS'};r.country=codes[c]||r.country.toUpperCase();if(!/^[A-Z]{2}$/.test(r.country))error='Državu unesi oznakom HR, SI, HU…'}
  const rk=keys(r),finger=rk.length?rk:['nameonly:'+norm(r.name)];if(finger.some(k=>seen.has(k)))error='Ponavljanje unutar datoteke';finger.forEach(k=>seen.add(k));
  const candidates=new Set(rk.flatMap(k=>lookup.get(k)||[]));let target=candidates.size===1?[...candidates][0]:null;
  if(candidates.size>1)error='Više mogućih podudaranja';if(!target&&names.has(norm(r.name)))error='Naziv već postoji — dodaj OIB, e-mail ili istu adresu';
  const enteredVat=vatKey(r.oib),existingVat=vatKey(target?.oib);
  if(enteredVat&&existingVat&&enteredVat!==existingVat)error='Različit OIB postojećeg zapisa';
  const changes=Object.fromEntries(Object.entries(r).filter(([k,v])=>v&&(!target||overwrite||!target[k])&&v!==String(target?.[k]??'')));
  result.push({row:i+2,record:r,target,changes,action:error?'Preskoči':target?(Object.keys(changes).length?'Ažuriraj':'Bez promjene'):'Dodaj',error});
 }return result}
 function loadSheet(){const matrix=XLSX.utils.sheet_to_json(book.Sheets[sheet],{header:1,defval:'',raw:false,blankrows:false});if(matrix.length<2)throw Error('List mora sadržavati zaglavlje i barem jedan redak.');if(matrix.length>10001)throw Error('Najviše 10.000 redaka po uvozu. Podijeli veću datoteku.');headers=matrix[0].map((x,i)=>String(x||t('Stupac')+' '+(i+1)));rows=matrix.slice(1).filter(r=>r.some(x=>String(x).trim()));map={};for(const k of Object.keys(fields)){const i=headers.findIndex(h=>[k,...(aliases[k]||[])].some(a=>norm(a)===norm(h)));if(i>=0)map[k]=String(i)}plan=null}
 function ui(){
  return localHtml`<section class="card partner-card-section" lang="${english()?'en':'hr'}">
   <h2>Uvoz partnera</h2>
   ${!window.crmIsAdmin?localHtml`<p>Uvoz je dostupan administratoru.</p>`:localHtml`
    ${window.crmCanManageAccounts?localHtml`<div class="buttons">
     <button class="btn soft" type="button" data-flex-eracuni ${busy||commit.locked||!window.crmERacuniCatalogConfigured?'disabled':''}>Dohvati sve partnere iz e-računa</button>
    </div>${window.crmERacuniCatalogConfigured?'':localHtml`<p>Za dohvat partnera potrebno je konfigurirati integraciju s e-računima.</p>`}`:''}
    <p>Excel XLSX/XLS · CSV · TSV · JSON · ODS. Uvoz tvrtki i njihovih kontaktnih podataka; najviše 10 MB i 10.000 redaka. JSON: niz objekata ili objekt s poljem records.</p>
    <label class="field">Odaberi datoteku<input type="file" data-flex-file accept=".xlsx,.xls,.csv,.tsv,.json,.ods" ${busy||commit.locked?'disabled':''}></label>
    <p role="status">${esc(t(message))}</p>
    ${book?localHtml`<label class="field">List<select data-flex-sheet ${commit.locked?'disabled':''}>${book.SheetNames.map(n=>localHtml`<option ${n===sheet?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`:''}
    ${book||erpPartners?.length?localHtml`<form id="flex-import-form">
     <fieldset class="crm-import-fields" ${busy||commit.locked?'disabled':''}>
      ${book?localHtml`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">${Object.entries(fields).map(([k,label])=>localHtml`<label class="field">${esc(t(label))}<select name="${k}" ${k==='name'?'required':''}><option value="">Ne uvozi</option>${headers.map((h,i)=>localHtml`<option value="${i}" ${map[k]===String(i)?'selected':''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div>`:localHtml`<p>Izvor podataka: e-računi</p>`}
      <label class="field">Novi zapisi idu u<select name="destination">
       <option value="contact" ${destination==='contact'?'selected':''}>Kontakte / imenik</option>
       <option value="lead" ${destination==='lead'?'selected':''}>Potencijalne kupce</option>
       <option value="customer" ${destination==='customer'?'selected':''}>Kupce</option>
      </select></label>
      <label><input type="checkbox" name="overwrite" ${overwrite?'checked':''}> Zamijeni i postojeće vrijednosti (inače samo prazna polja)</label>
      ${book?localHtml`<p>Postojeći status, povijest, narudžbe i dodjele koje nisu mapirane ostaju sačuvani. Djelatnost mora odgovarati grupama CRM-a.</p>`:''}
      <button class="btn blue">Pripremi pregled</button>
     </fieldset>
    </form>`:''}
    ${plan?preview():''}`}
  </section>`;
 }
 const previewPageSize=100;
 function preview(){
  const {items,page}=plan;
  const start=page*previewPageSize;
  const pages=Math.ceil(items.length/previewPageSize);
  const counts=['Dodaj','Ažuriraj','Bez promjene','Preskoči']
   .map(action=>`${t(action)}: ${items.filter(item=>item.action===action).length}`).join(' · ');
  return localHtml`
   <h3 data-flex-preview tabindex="-1">${t('Pregled prije spremanja')} · ${items.length}</h3>
   <p>${counts}</p>
   ${erpPartners?`<label class="field">${english()?'Find in all retrieved rows':'Pronađi u svim dohvaćenim redcima'}
     <input type="search" data-flex-lookup placeholder="${english()?'Company, tax ID or ERP ID':'Tvrtka, OIB / PIB ili ERP ID'}"></label>
     <div data-flex-matches role="status" aria-live="polite"></div>`:''}
   ${pages>1?localHtml`<label class="field">Redci pregleda
    <select data-flex-preview-page>
     ${Array.from({length:pages},(_,i)=>`<option value="${i}" ${i===page?'selected':''}>${i*previewPageSize+1} – ${Math.min((i+1)*previewPageSize,items.length)}</option>`).join('')}
    </select>
   </label>`:''}
   <div class="tablewrap"><table>
    <thead><tr><th>Redak</th><th>Tvrtka</th><th>Radnja</th><th>Polja / razlog</th></tr></thead>
    <tbody>${items.slice(start,start+previewPageSize).map(item=>localHtml`<tr>
     <td>${item.row}</td><td>${esc(item.record.name)}</td><td>${t(item.action)}</td>
     <td>${esc(item.error?t(item.error):Object.keys(item.changes).map(key=>t(fields[key]||'ID partnera u e-računima')).join(', '))}</td>
    </tr>`).join('')}</tbody>
   </table></div>
   <button class="btn blue" type="button" data-flex-commit ${commit.saving||busy?'disabled':''}>
    ${t(commit.locked?'Ponovi spremanje':'Potvrdi uvoz valjanih redaka')}
   </button>
   <p>Neispravni i nejednoznačni redci se preskaču. Uvoz ne briše postojeće zapise.</p>`;
 }
 function paint(){
  const previous=document.querySelector('[data-flex-import]');
  if(location.hash!=='#crm/import'){previous?.remove();return}
  const el=document.createElement('div');
  el.dataset.flexImport='';
  el.innerHTML=ui();
  const status=previous?.querySelector('[role="status"]');
  const nextStatus=el.querySelector('[role="status"]');
  if(previous){
   const section=previous.firstElementChild,nextSection=el.firstElementChild;
   section.lang=nextSection.lang;
   if(status&&nextStatus){
    while(status.previousSibling)status.previousSibling.remove();
    while(status.nextSibling)status.nextSibling.remove();
    while(nextStatus.previousSibling) section.insertBefore(nextSection.firstChild,status);
    nextStatus.remove();
    section.append(...nextSection.childNodes);
    if(status.textContent!==t(message))status.textContent=t(message);
   }else section.replaceChildren(...nextSection.childNodes);
   return;
  }
  const heading=document.querySelector('#crm-main > .crmheading');
  if(heading)heading.after(el);
  else (document.querySelector('#app .crmcontent')||document.querySelector('#app')).prepend(el);
 }

 const erpErrors={
  not_configured:'Za dohvat partnera potrebno je konfigurirati integraciju s e-računima.',
  paused:'Integracija je zaustavljena. Provjeri postavke e-računa.',
     credentials_rejected:'E-računi nisu prihvatili pristupne podatke.',
  provider_rejected:'E-računi su odbili dohvat partnera. Provjeri API ovlasti.',
  busy:'Dohvat partnera već traje. Pokušaj ponovno za nekoliko trenutaka.',
  invalid_response:'Odgovor e-računa za popis partnera nije valjan.',
 };
 function createPlan(focus=false){
  const items=erpPartners?prepare(erpPartners,null,leads,overwrite):prepare(rows,map,leads,overwrite);
  plan={items,destination,overwrite,page:0};
  paint();
  if(focus) document.querySelector('[data-flex-preview]')?.focus();
 }
 async function loadErpPartners(){
  busy=true;
  let fetched=false;
  const trigger=document.querySelector('[data-flex-eracuni]');
  const restoreFocus=document.activeElement===trigger;
  // Keep the live status and fetch control mounted while the request runs.
  trigger?.setAttribute('disabled','');
  document.querySelector('[data-flex-file]')?.setAttribute('disabled','');
  document.querySelector('#flex-import-form fieldset')?.setAttribute('disabled','');
  document.querySelector('[data-flex-commit]')?.setAttribute('disabled','');
  message='Dohvaćam partnere iz e-računa…';
  const status=document.querySelector('[data-flex-import] [role="status"]');
  if(status) status.textContent=t(message);
  try{
   const response=await fetch('/api/admin/e-racuni/partners',{method:'POST'});
   const reply=await response.json().catch(()=>({}));
   if(response.ok&&Array.isArray(reply.partners)){
    fetched=true;
    erpPartners=reply.partners;
    book=null;
    plan=null;
    destination='contact';
    overwrite=false;
    message=erpPartners.length
     ?`${t('Partneri dohvaćeni iz e-računa')}: ${erpPartners.length}`
     :'E-računi nisu vratili partnere.';
   }else message=erpErrors[reply.result]||'Dohvat partnera trenutačno nije dostupan.';
  }catch{message='Dohvat partnera trenutačno nije dostupan.'}
  finally{busy=false}
  if(fetched&&erpPartners.length)createPlan(restoreFocus);
  else{
   paint();
   if(restoreFocus)document.querySelector('[data-flex-eracuni]')?.focus();
  }
 }
 const old=render;render=function(){old();paint()};
 // Read-only lookup across every preview page. The full import plan never changes.
 document.addEventListener('input',event=>{
  if(!event.target.matches('[data-flex-lookup]')||!plan||!erpPartners)return;
  const output=event.target.closest('[data-flex-import]').querySelector('[data-flex-matches]');
  const query=norm(event.target.value);
  const number=vatKey(query);
  if(!query){output.replaceChildren();return}
  const hits=plan.items.filter(({record:r})=>norm(r.name).includes(query)||
    (number&&[r.oib,r.eracuniPartnerId].some(value=>vatKey(value).includes(number))));
  const description=english()?'Lookup only. Confirmation applies to all valid rows.':'Samo pretraga. Potvrda uvoza obuhvaća sve valjane retke.';
  output.innerHTML=`<p class="note">${english()?'Matches':'Pronađeno'} · ${hits.length} ${hits.length>10?(english()?'(first 10)':'(prvih 10)'):''}</p>`+
   hits.slice(0,10).map(({row,record:r,error,action,target})=>
     `<p><strong>#${row} · ${esc(r.name)}</strong><br>OIB / VAT · ${esc(r.oib||'—')} · ERP ID · ${esc(r.eracuniPartnerId||'—')}
     <br>${esc(t(action))}${target?' · CRM #'+esc(target.id):''}${error?' · '+esc(t(error)):''}</p>`).join('')+
   `<p class="note">${description}</p>`;
 });
 document.addEventListener('change',e=>{
  if(!plan||!e.target.matches('[data-flex-preview-page]'))return;
  plan.page=Number(e.target.value);
  paint();
  document.querySelector('[data-flex-preview-page]')?.focus();
 });
 document.addEventListener('change',async e=>{if(commit.locked||busy)return;if(e.target.matches('[data-flex-file]')){const file=e.target.files[0];if(!file)return;book=null;erpPartners=null;plan=null;busy=true;message='Čitam datoteku…';paint();try{if(file.size>10*1024*1024)throw Error('Datoteka je veća od 10 MB.');await window.TractoSpreadsheets.load();if(/\.json$/i.test(file.name)){const raw=JSON.parse(await file.text()),items=Array.isArray(raw)?raw:raw.records;if(!Array.isArray(items)||!items.every(x=>x&&typeof x==='object'&&!Array.isArray(x)))throw Error('JSON mora sadržavati niz objekata.');book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(items),'Podaci')}else book=window.TractoSpreadsheets.readWorkbook(XLSX,await file.arrayBuffer(),file.name);sheet=book.SheetNames[0];loadSheet();message=`${file.name} · ${rows.length} ${english()?(rows.length===1?'row':'rows'):'redaka'}`;}catch(err){book=null;message=err.message}busy=false;paint()}if(e.target.matches('[data-flex-sheet]')){sheet=e.target.value;try{loadSheet();message='List promijenjen.'}catch(err){message=err.message;book=null}paint()}if(e.target.closest('#flex-import-form')){plan=null;document.querySelector('[data-flex-commit]')?.setAttribute('disabled','')}});
 document.addEventListener('submit',e=>{
  if(e.target.id!=='flex-import-form')return;
  e.preventDefault();
  if(!window.crmIsAdmin||busy||commit.locked)return;
  const values=Object.fromEntries(new FormData(e.target));
  if(!erpPartners){
   map=Object.fromEntries(Object.keys(fields).map(k=>[k,values[k]]));
   const used=Object.values(map).filter(v=>v!=='');
   if(new Set(used).size!==used.length){message='Svaki stupac poveži samo jednom.';paint();return}
  }
  destination=values.destination;
  overwrite=values.overwrite==='on';
  createPlan(true);
 });
 function prepareCommit(){
  const current=leads;
  const fresh=erpPartners?prepare(erpPartners,null,current,plan.overwrite):prepare(rows,map,current,plan.overwrite);
  const signature=items=>JSON.stringify(items.map(item=>[item.action,item.target?.id,item.changes]));
  if(signature(fresh)!==signature(plan.items)){
   plan.items=fresh;
   message='Baza se promijenila. Pregledaj osvježeni plan pa ponovno potvrdi.';
   paint();
   return;
  }

  let next=current.reduce((max,item)=>Math.max(max,Number(item.id)||0),Date.now())+1;
  const updates=new Map();
  const additions=[];
  const now=new Date().toISOString();
  const lifecycle=plan.destination;
  for(const item of fresh){
   if(item.action==='Ažuriraj'){
    const history=Array.isArray(item.target.history)?item.target.history:[];
    updates.set(item.target,{...item.target,...item.changes,history:['Nadopuna uvozom · '+now,...history]});
   }else if(item.action==='Dodaj'){
    additions.push({id:next++,...item.record,lifecycle,status:lifecycle==='lead'?'Novi':lifecycle==='customer'?'Kupac':'Kontakt',
     done:lifecycle!=='lead',priority:'Nije određen',revenue:0,qualified:0,history:[(erpPartners?'Uvezeno iz e-računa':'Uvezeno iz datoteke')+' · '+now]});
   }
  }
  if(!additions.length&&!updates.size){
   message='Nema novih partnera ni izmjena za spremanje.';
   paint();
   return;
  }
  return {added:additions.length,updated:updates.size,write(){
   const nextLeads=current.map(item=>updates.get(item)||item).concat(additions);
   crmStore.stageImport('partners',JSON.stringify(nextLeads),additions.length,updates.size);
   leads=nextLeads;
  }};
 }
 document.addEventListener('click',event=>{
  const fetchButton=event.target.closest('[data-flex-eracuni]');
  if(fetchButton){
   if(!fetchButton.disabled&&window.crmCanManageAccounts&&!busy&&!commit.locked)void loadErpPartners();
   return;
  }
  if(!event.target.closest('[data-flex-commit]')||!plan||!window.crmIsAdmin||busy)return;
  void commit.confirm(prepareCommit);
 });
 window.TractoFlexImport={prepare,keys};
})();
