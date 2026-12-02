/* Staged company import. No writes until an administrator confirms the plan. */
(()=>{
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const english = () => window.TractoCrmLanguage?.current() === 'en';
 const localHtml = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const fields={name:'Naziv tvrtke',oib:'OIB / VAT ID',person:'Kontakt osoba',email:'E-mail',phone:'Telefon',businessAddress:'Adresa poduzeća',deliveryAddress:'Adresa dostave',branchAddress:'Adresa poslovnice',region:'Grad / mjesto',country:'Država (HR, SI…)',customerGroup:'Djelatnost / skupina',program:'Program (auto, horeca, parts, cloth)',sellerId:'ID prodavatelja (1–4)'};
 const aliases={name:['naziv','naziv tvrtke','tvrtka','company','company name','name','naziv poduzeca'],oib:['oib','vat','vat id','pib'],person:['kontakt','kontakt osoba','person','ime i prezime'],email:['email','e mail','e-mail','email adresa'],phone:['telefon','phone','tel','mobitel'],businessAddress:['adresa','address','adresa poduzeca'],region:['grad','mjesto','city','region'],country:['drzava','country'],customerGroup:['djelatnost','skupina','customerGroup'],program:['program'],sellerId:['sellerId','prodavatelj']};
 const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
 let book=null,sheet='',rows=[],headers=[],map={},plan=null,message='',busy=false,destination='contact',overwrite=false;
 const commit=window.TractoSpreadsheets.importCommit(status=>{message=status;paint()}, ({added,updated})=>{
  plan=null;
  book=null;
  message=english()?`Records saved: ${added} added, ${updated} updated.`:`Spremljeno: ${added} novih, ${updated} ažuriranih zapisa.`;
  if(location.hash==='#crm/import')crmRequestRender();
  toast(t('Uvoz pripremljenih zapisa završen.'));
 });
 function index(records){const m=new Map();for(const r of records){for(const k of keys(r)){if(!m.has(k))m.set(k,[]);m.get(k).push(r)}}return m}
 const vatKey=value=>norm(value).replace(/[^a-z0-9]/g,'');
 function keys(r){const a=[];const vat=vatKey(r.oib);if(vat)a.push('vat:'+vat);if(r.email)a.push('mail:'+norm(r.email));if(r.name&&r.businessAddress)a.push('name:'+norm(r.name)+'|'+norm(r.businessAddress));return a}
 function prepare(input,mapping,records,overwrite=false){const lookup=index(records),names=new Set(records.map(r=>norm(r.name))),result=[],seen=new Set();for(let i=0;i<input.length;i++){
  const r={};for(const k of Object.keys(fields))if(mapping[k]!==undefined&&mapping[k]!=='')r[k]=String(input[i][mapping[k]]??'').trim();
  let error='';if(!r.name)error='Nedostaje naziv';else if(r.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email))error='Neispravan e-mail';else if(r.sellerId&&!['1','2','3','4'].includes(r.sellerId))error='Nepoznat ID prodavatelja';else if(r.program&&!['auto','horeca','parts','cloth'].includes(r.program))error='Nepoznat program';else if(r.customerGroup&&(!r.program||!Object.values(window.TractoCustomerGroups.groups[r.program]?.sections||{}).flat().includes(r.customerGroup)))error='Skupina ne odgovara odabranom programu';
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
 function ui(){return localHtml`<section class="card partner-card-section" lang="${english()?'en':'hr'}"><h2>Nadopuna baze iz datoteke</h2><p>Excel XLSX/XLS · CSV · TSV · JSON · ODS. Uvoz tvrtki i njihovih kontaktnih podataka; najviše 10 MB i 10.000 redaka. JSON: niz objekata ili objekt s poljem records.</p>${!window.crmIsAdmin?localHtml`<p>Uvoz je dostupan administratoru.</p>`:localHtml`<label class="field">Odaberi datoteku<input type="file" data-flex-file accept=".xlsx,.xls,.csv,.tsv,.json,.ods" ${busy||commit.locked?'disabled':''}></label><p role="status">${esc(t(message))}</p>${book?localHtml`<label class="field">List<select data-flex-sheet ${commit.locked?'disabled':''}>${book.SheetNames.map(n=>localHtml`<option ${n===sheet?'selected':''}>${esc(n)}</option>`).join('')}</select></label><form id="flex-import-form"><fieldset class="crm-import-fields" ${commit.locked?'disabled':''}><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">${Object.entries(fields).map(([k,label])=>localHtml`<label class="field">${esc(t(label))}<select name="${k}" ${k==='name'?'required':''}><option value="">Ne uvozi</option>${headers.map((h,i)=>localHtml`<option value="${i}" ${map[k]===String(i)?'selected':''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div><label class="field">Novi zapisi idu u<select name="destination"><option value="contact" ${destination==='contact'?'selected':''}>Kontakte / imenik</option><option value="lead" ${destination==='lead'?'selected':''}>Potencijalne kupce</option><option value="customer" ${destination==='customer'?'selected':''}>Kupce</option></select></label><label><input type="checkbox" name="overwrite" ${overwrite?'checked':''}> Zamijeni i postojeće vrijednosti (inače samo prazna polja)</label><p>Postojeći status, povijest, narudžbe i dodjele koje nisu mapirane ostaju sačuvani. Djelatnost mora odgovarati grupama CRM-a.</p><button class="btn blue">Pripremi pregled</button></fieldset></form>`:''}${plan?localHtml`<h3>Pregled prije spremanja · ${plan.items.length} redaka</h3><p>${['Dodaj','Ažuriraj','Bez promjene','Preskoči'].map(a=>`${t(a)}: ${plan.items.filter(x=>x.action===a).length}`).join(' · ')}</p><p>Prikaz prvih 100 redaka. Svi redci su provjereni.</p><div class="tablewrap"><table><thead><tr><th>Redak</th><th>Tvrtka</th><th>Radnja</th><th>Polja / razlog</th></tr></thead><tbody>${plan.items.slice(0,100).map(x=>localHtml`<tr><td>${x.row}</td><td>${esc(x.record.name)}</td><td>${t(x.action)}</td><td>${esc(x.error?t(x.error):Object.keys(x.changes).map(k=>t(fields[k])).join(', '))}</td></tr>`).join('')}</tbody></table></div><button class="btn blue" type="button" data-flex-commit ${commit.saving?'disabled':''}>${t(commit.locked?'Ponovi spremanje':'Potvrdi uvoz valjanih redaka')}</button><p>Neispravni i nejednoznačni redci se preskaču. Uvoz ne briše postojeće zapise.</p>`:''}`}</section>`}
 function paint(){document.querySelector('[data-flex-import]')?.remove();if(location.hash==='#crm/import'){const el=document.createElement('div');el.dataset.flexImport='';el.innerHTML=ui();const heading=document.querySelector('#crm-main > .crmheading');if(heading)heading.after(el);else (document.querySelector('#app .crmcontent')||document.querySelector('#app')).prepend(el)}}
 const old=render;render=function(){old();paint()};
 document.addEventListener('change',async e=>{if(commit.locked)return;if(e.target.matches('[data-flex-file]')){const file=e.target.files[0];if(!file)return;book=null;plan=null;busy=true;message='Čitam datoteku…';paint();try{if(file.size>10*1024*1024)throw Error('Datoteka je veća od 10 MB.');await window.TractoSpreadsheets.load();if(/\.json$/i.test(file.name)){const raw=JSON.parse(await file.text()),items=Array.isArray(raw)?raw:raw.records;if(!Array.isArray(items)||!items.every(x=>x&&typeof x==='object'&&!Array.isArray(x)))throw Error('JSON mora sadržavati niz objekata.');book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(items),'Podaci')}else book=window.TractoSpreadsheets.readWorkbook(XLSX,await file.arrayBuffer(),file.name);sheet=book.SheetNames[0];loadSheet();message=`${file.name} · ${rows.length} ${english()?(rows.length===1?'row':'rows'):'redaka'}`;}catch(err){book=null;message=err.message}busy=false;paint()}if(e.target.matches('[data-flex-sheet]')){sheet=e.target.value;try{loadSheet();message='List promijenjen.'}catch(err){message=err.message;book=null}paint()}if(e.target.closest('#flex-import-form')){plan=null;document.querySelector('[data-flex-commit]')?.setAttribute('disabled','')}});
 document.addEventListener('submit',e=>{if(e.target.id!=='flex-import-form')return;e.preventDefault();if(!window.crmIsAdmin||commit.locked)return;const values=Object.fromEntries(new FormData(e.target));map=Object.fromEntries(Object.keys(fields).map(k=>[k,values[k]]));const used=Object.values(map).filter(v=>v!=='');if(new Set(used).size!==used.length){message='Svaki stupac poveži samo jednom.';paint();return}destination=values.destination;overwrite=values.overwrite==='on';plan={items:prepare(rows,map,leads,overwrite),destination,overwrite};paint()});
 function prepareCommit(){
  const current=leads;
  const fresh=prepare(rows,map,current,plan.overwrite);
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
     done:lifecycle!=='lead',priority:'Nije određen',revenue:0,qualified:0,history:['Uvezeno iz datoteke · '+now]});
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
  if(!event.target.closest('[data-flex-commit]')||!plan||!window.crmIsAdmin)return;
  void commit.confirm(prepareCommit);
 });
 window.TractoFlexImport={prepare,keys};
})();
