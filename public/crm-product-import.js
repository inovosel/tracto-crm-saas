/* Staged company import. No writes until an administrator confirms the plan. */
(()=>{
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const english = () => window.TractoCrmLanguage?.current() === 'en';
 const localHtml = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const storeKey='tracto_crm_products_v1';
 const fields={sku:'Šifra artikla (obavezno)',name:'Naziv proizvoda',price:'Cijena bez PDV-a (€)',brand:'Brend',cat:'Program (auto, horeca, parts, cloth)',subcategory:'Podkategorija',description:'Opis',unit:'Jedinica mjere',img:'URL fotografije (https)'};
 const aliases={sku:['sifra','šifra','code','product code','tracto code'],name:['naziv','naziv proizvoda','product name','tracto name'],price:['cijena','cijena bez pdv','cijena (eur)','price'],brand:['brend','brand'],cat:['kategorija','program','category'],subcategory:['podkategorija'],description:['opis','description'],unit:['jm','jedinica mjere'],img:['slika','image','url slike']};
 const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
 let book=null,sheet='',rows=[],headers=[],map={},plan=null,message='',busy=false,overwrite=false;
 const commit=window.TractoSpreadsheets.importCommit(status=>{message=status;paint()}, ({added,updated})=>{
  plan=null;
  book=null;
  erpRows=[];
  message=english()?`Products imported: ${added} added, ${updated} updated.`:`Uvezeno: ${added} novih, ${updated} ažuriranih artikala.`;
  if(location.hash==='#crm/products')crmRequestRender();
  toast(t('Uvoz proizvoda završen.'));
 });
 const code=x=>String(x??'').trim().toLocaleUpperCase('hr');
 function number(value){const s=String(value).trim().replace(/\s/g,'');if(!s)return null;if(!/^[0-9]+([.,][0-9]{1,4})?$/.test(s))return NaN;return Number(s.replace(',','.'))}
 const erpValue=(product,name)=>product.find(field=>field.name===name)?.value||'';
 function erpPrice(product){
  if(erpValue(product,'currency').toUpperCase()!=='EUR')return;
  const raw=erpValue(product,'grossPrice');
  if(!/^[0-9]+(?:[.,][0-9]{1,5})?$/.test(raw))return;
  const price=Number(raw.replace(',','.'));
  if(Number.isFinite(price))return price;
 }
 function prepare(input,mapping,records,overwrite=false,erpRows=[],useErpPrice=false){
  const lookup=new Map(),seen=new Set();
  for(const record of records){
   const key=code(record.sku);
   if(!key)continue;
   if(!lookup.has(key))lookup.set(key,[]);
   lookup.get(key).push(record);
  }
  return input.map((row,i)=>{
   const r={};
   for(const key of Object.keys(fields)){
    if(mapping[key]!==undefined&&mapping[key]!=='')r[key]=String(row[mapping[key]]??'').trim();
   }
   const candidates=lookup.get(code(r.sku))||[],target=candidates.length===1?candidates[0]:null;
   const erp=erpRows[i];
   if(erp&&!target)r.cat='uncategorized';
   let error='';
   if(!r.sku)error='Nedostaje šifra';
   else if(seen.has(code(r.sku)))error='Šifra se ponavlja u datoteci';
   else if(candidates.length>1)error='Šifra nije jednoznačna u katalogu';
   seen.add(code(r.sku));
   if(!target&&(!r.name||!r.cat))error='Novi artikl treba naziv i program';
   if(r.cat&&!['auto','horeca','parts','cloth'].includes(r.cat)&&!erp)error='Program: auto, horeca, parts ili cloth';
   if(r.price!==undefined&&r.price!==''){
    r.price=number(r.price);
    if(!Number.isFinite(r.price)||r.price<0)error='Neispravna cijena (npr. 12,50 ili 12.50)';
   }else delete r.price;
   if(erp&&useErpPrice){
    const price=erpPrice(erp);
    if(price!==undefined)r.price=price;
   }
   if(r.img&&!/^https:\/\//i.test(r.img))error='Fotografija mora imati HTTPS URL';
   const changes=Object.fromEntries(Object.entries(r).filter(([key,value])=>key!=='sku'&&value!==''&&
    (!target||overwrite||target[key]===undefined||target[key]===null||target[key]==='')&&value!==target?.[key]));
   if(erp){
    r.erp=erp;
    if(JSON.stringify(erp)!==JSON.stringify(target?.erp))changes.erp=erp;
   }
   return {row:i+2,record:r,target,changes,action:error?'Preskoči':target?(Object.keys(changes).length?'Ažuriraj':'Bez promjene'):'Dodaj',error};
  });
 }
 let erpRows=[],useErpPrice=false;
 const erpColumns=['sku','name','brand','description','unit'];
 function prepareErpRows(){
  rows=erpRows.map(product=>{
   const sku=erpValue(product,'productCode');
   return [sku,erpValue(product,'name')||erpValue(product,'description')||sku,erpValue(product,'brand'),
    erpValue(product,'description'),erpValue(product,'unit')];
  });
  map=Object.fromEntries(erpColumns.map((key,index)=>[key,String(index)]));
  plan={items:prepare(rows,map,pool(),overwrite,erpRows,useErpPrice),overwrite,useErpPrice};
 }
 async function loadErpCatalog(){
  busy=true;
  book=null;
  plan=null;
  erpRows=[];
  overwrite=false;
  useErpPrice=false;
  message='Dohvaćam katalog iz e-računa…';
  paint();
  try{
   const response=await fetch('/api/admin/e-racuni/catalog',{method:'POST',cache:'no-store'});
   const result=await response.json().catch(()=>({}));
   if(!response.ok||!Array.isArray(result.products)){
    message={
     not_configured:'Pristup e-računima nije postavljen.',
     credentials_rejected:'e-računi nisu prihvatili API prijavu.',
     provider_rejected:'e-računi nisu odobrili dohvat kataloga.',
     busy:'Dohvat kataloga je u tijeku. Pokušaj ponovno.',
    }[result.result]||'Katalog iz e-računa nije dohvaćen.';
    return;
   }
   erpRows=result.products;
   if(erpRows.length)prepareErpRows();
   message=erpRows.length?'Pregledaj artikle iz e-računa i potvrdi uvoz.':'e-računi nisu vratili artikle.';
  }catch{message='Katalog iz e-računa nije dohvaćen.'}
  finally{busy=false;paint()}
 }

 function pool(){return [...catalogIndex.values()]}
 function apply(){for(const patch of readStore(storeKey,[])){let p=baseProducts.find(x=>x.id===patch.id);if(!p){for(const parent of baseProducts){const v=parent.variants?.find(x=>x.id===patch.id);if(v){Object.assign(v,patch);if(parent.sku===patch.sku)Object.assign(parent,patch);p=v;break}}}if(p){Object.assign(p,patch);for(const v of p.variants||[])if(v.id===patch.id)Object.assign(v,patch)}else baseProducts.push({...patch,variants:[{...patch}]})}products=baseProducts;catalogIndex.clear();for(const p of products){catalogIndex.set(p.id,p);for(const v of p.variants||[])if(v.id!==p.id)catalogIndex.set(v.id,{...p,...v,parentId:p.id,variants:p.variants})}}
 apply();
 function previewPrice(format, item){
  const price=format.format(item.changes.price);
  const previous=item.target?.price;
  return Number.isFinite(previous)?`${format.format(previous)} → ${price}`:price;
 }
 function loadSheet(){const matrix=XLSX.utils.sheet_to_json(book.Sheets[sheet],{header:1,defval:'',raw:false,blankrows:false});if(matrix.length<2)throw Error('List mora sadržavati zaglavlje i barem jedan redak.');if(matrix.length>10001)throw Error('Najviše 10.000 redaka po uvozu. Podijeli veću datoteku.');headers=matrix[0].map((x,i)=>String(x||t('Stupac')+' '+(i+1)));rows=matrix.slice(1).filter(r=>r.some(x=>String(x).trim()));map={};for(const k of Object.keys(fields)){const i=headers.findIndex(h=>[k,...(aliases[k]||[])].some(a=>norm(a)===norm(h)));if(i>=0)map[k]=String(i)}plan=null}
 function ui(){
 const priceFormat=new Intl.NumberFormat(english()?'en-IE':'hr-HR',{style:'currency',currency:'EUR',maximumFractionDigits:5});
 return localHtml`<section class="card partner-card-section" lang="${english()?'en':'hr'}"><h2>Uvoz i nadopuna proizvoda</h2><p>Excel XLSX/XLS · CSV · TSV · JSON · ODS. Uvoz artikala prema šifri. Cijene su u EUR bez PDV-a. Ne šalje se u e-račune; najviše 10 MB i 10.000 redaka. JSON: niz objekata ili objekt s poljem records.</p>${!window.crmIsAdmin?localHtml`<p>Uvoz je dostupan administratoru.</p>`:localHtml` ${window.crmCanManageAccounts?localHtml`<div class="buttons"><button type="button" class="btn soft" data-product-import-eracuni ${busy||commit.locked||!window.crmERacuniCatalogConfigured?'disabled':''}>Dohvati iz e-računa</button></div>
 ${!window.crmERacuniCatalogConfigured?localHtml`<p class="note">Pristup e-računima nije postavljen.</p>`:''}
 ${erpRows.length?localHtml`<fieldset class="crm-import-fields" ${commit.locked?'disabled':''}><legend>Uvoz iz e-računa</legend>
 <label><input type="checkbox" data-erp-overwrite ${overwrite?'checked':''}> Zamijeni postojeća polja kataloga</label>
 <label><input type="checkbox" data-erp-price aria-describedby="erp-import-price-help" ${useErpPrice?'checked':''}> Primijeni grossPrice na CRM cijenu bez PDV-a</label>
 <p class="note" id="erp-import-price-help">Provjeri da grossPrice odgovara tvojoj cijeni bez PDV-a. Primjenjuju se samo valjani iznosi u EUR. Ostala polja artikla se i dalje uvoze.</p>
 </fieldset>`:''}`:''}<label class="field">Odaberi datoteku<input type="file" data-product-import-file accept=".xlsx,.xls,.csv,.tsv,.json,.ods" ${busy||commit.locked?'disabled':''}></label><p role="status">${esc(t(message))}</p>${book?localHtml`<label class="field">List<select data-product-import-sheet ${commit.locked?'disabled':''}>${book.SheetNames.map(n=>localHtml`<option ${n===sheet?'selected':''}>${esc(n)}</option>`).join('')}</select></label><form id="product-import-form"><fieldset class="crm-import-fields" ${commit.locked?'disabled':''}><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">${Object.entries(fields).map(([k,label])=>localHtml`<label class="field">${esc(t(label))}<select name="${k}" ${k==='sku'?'required':''}><option value="">Ne uvozi</option>${headers.map((h,i)=>localHtml`<option value="${i}" ${map[k]===String(i)?'selected':''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div><label><input type="checkbox" name="overwrite" ${overwrite?'checked':''}> Zamijeni i postojeće vrijednosti (inače samo prazna polja)</label><p>Šifra je ključ povezivanja. Za promjenu postojeće cijene označi zamjenu vrijednosti. Prazne ćelije ne brišu podatke.</p><button class="btn blue">Pripremi pregled</button></fieldset></form>`:''}${plan?localHtml`<h3>Pregled prije spremanja · ${plan.items.length} redaka</h3><p>${['Dodaj','Ažuriraj','Bez promjene','Preskoči'].map(a=>`${t(a)}: ${plan.items.filter(x=>x.action===a).length}`).join(' · ')}</p><p>Prikaz prvih 100 redaka. Svi redci su provjereni.</p><div class="tablewrap"><table><thead><tr><th>Redak</th><th>Šifra / proizvod</th><th>Radnja</th><th>Polja / razlog</th></tr></thead><tbody>${plan.items.slice(0,100).map(x=>localHtml`<tr><td>${x.row}</td><td>${esc(x.record.sku+' · '+(x.record.name||x.target?.name||''))}</td><td>${t(x.action)}</td><td>${esc(x.error?t(x.error):Object.keys(x.changes).map(k=>k==='price'&&plan.useErpPrice?previewPrice(priceFormat,x):t(fields[k]||'Podaci e-računa')).join(', '))}</td></tr>`).join('')}</tbody></table></div><button class="btn blue" type="button" data-product-import-commit ${commit.saving?'disabled':''}>${t(commit.locked?'Ponovi spremanje':'Potvrdi uvoz valjanih redaka')}</button><p>Neispravni i nejednoznačni redci se preskaču. Uvoz ne briše postojeće zapise.</p>`:''}`}</section>`}
 function paint(){
  const tools=document.getElementById('crm-catalog-management-tools');
  if(!tools)return;
  tools.querySelector('[data-product-import-import]')?.remove();
  const el=document.createElement('div');
  el.dataset.productImportImport='';
  el.innerHTML=ui();
  tools.append(el);
 }
 const old=render;render=function(){old();paint()};
 document.addEventListener('change',async e=>{if(commit.locked)return;
 if(e.target.matches('[data-erp-price],[data-erp-overwrite]')){
  if(e.target.matches('[data-erp-price]'))useErpPrice=e.target.checked;
  else overwrite=e.target.checked;
  const focusId=e.target.matches('[data-erp-price]')?'[data-erp-price]':'[data-erp-overwrite]';
  const restoreFocus=document.activeElement===e.target;
  prepareErpRows();
  paint();
  if(restoreFocus)document.querySelector(focusId)?.focus({preventScroll:true});
  return;
 }
 if(e.target.matches('[data-product-import-file]')){const file=e.target.files[0];if(!file)return;book=null;plan=null;erpRows=[];busy=true;message='Čitam datoteku…';paint();try{if(file.size>10*1024*1024)throw Error('Datoteka je veća od 10 MB.');await window.TractoSpreadsheets.load();if(/\.json$/i.test(file.name)){const raw=JSON.parse(await file.text()),items=Array.isArray(raw)?raw:raw.records;if(!Array.isArray(items)||!items.every(x=>x&&typeof x==='object'&&!Array.isArray(x)))throw Error('JSON mora sadržavati niz objekata.');book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(items),'Podaci')}else book=window.TractoSpreadsheets.readWorkbook(XLSX,await file.arrayBuffer(),file.name);sheet=book.SheetNames[0];loadSheet();message=`${file.name} · ${rows.length} ${english()?(rows.length===1?'row':'rows'):'redaka'}`;}catch(err){book=null;message=err.message}busy=false;paint()}if(e.target.matches('[data-product-import-sheet]')){sheet=e.target.value;try{loadSheet();message='List promijenjen.'}catch(err){message=err.message;book=null}paint()}if(e.target.closest('#product-import-form')){plan=null;document.querySelector('[data-product-import-commit]')?.setAttribute('disabled','')}});
 document.addEventListener('submit',e=>{if(e.target.id!=='product-import-form')return;e.preventDefault();if(!window.crmIsAdmin||commit.locked)return;const values=Object.fromEntries(new FormData(e.target));map=Object.fromEntries(Object.keys(fields).map(k=>[k,values[k]]));const used=Object.values(map).filter(v=>v!=='');if(new Set(used).size!==used.length){message='Svaki stupac poveži samo jednom.';paint();return}overwrite=values.overwrite==='on';plan={items:prepare(rows,map,pool(),overwrite),overwrite};paint()});
 function prepareCommit(){
  const catalog=pool();
  const fresh=prepare(rows,map,catalog,plan.overwrite,erpRows,plan.useErpPrice);
  const signature=items=>JSON.stringify(items.map(item=>[item.action,item.target?.id,item.changes]));
  if(signature(fresh)!==signature(plan.items)){
   plan.items=fresh;
   message='Baza se promijenila. Pregledaj osvježeni plan pa ponovno potvrdi.';
   paint();
   return;
  }

  let next=catalog.reduce((max,item)=>Math.max(max,Number(item.id)||0),Date.now())+1;
  let added=0,updated=0;
  const patches=new Map(readStore(storeKey,[]).map(item=>[item.id,item]));
  const now=new Date().toISOString();
  for(const item of fresh){
   if(item.action==='Ažuriraj'){
    const {id,sku}=item.target;
    patches.set(id,{...patches.get(id),id,sku,...item.changes,manualUpdatedAt:now});
    updated++;
   }else if(item.action==='Dodaj'){
    const id=next++;
    patches.set(id,{id,...item.record,price:item.record.price??null,catalogAddedAt:now,
     catalogSource:erpRows.length?'eracuni':'manual',manualUpdatedAt:now,sourceType:erpRows.length?'eracuni':'manual-import'});
    added++;
   }
  }
  if(!added&&!updated){
   message='Nema novih artikala ni izmjena za spremanje.';
   paint();
   return;
  }
  return {added,updated,write(){
   crmStore.stageImport('catalog',JSON.stringify([...patches.values()]),added,updated);
   apply();
  }};
 }
 document.addEventListener('click',event=>{
  if(event.target.closest('[data-product-import-eracuni]')){
   if(window.crmCanManageAccounts && !busy && !commit.locked)void loadErpCatalog();
   return;
  }
  if(!event.target.closest('[data-product-import-commit]')||!plan||!window.crmIsAdmin)return;
  void commit.confirm(prepareCommit);
 });
 window.TractoProductImport={prepare,number,apply};
})();
