/* Staged company import. No writes until an administrator confirms the plan. */
(()=>{
 const storeKey='tracto_crm_products_v1';
 const fields={sku:'Šifra artikla (obavezno)',name:'Naziv proizvoda',price:'Cijena bez PDV-a (€)',brand:'Brend',cat:'Program (auto, horeca, parts, cloth)',subcategory:'Podkategorija',description:'Opis',unit:'Jedinica mjere',img:'URL fotografije (https)'};
 const aliases={sku:['sifra','šifra','code','product code','tracto code'],name:['naziv','naziv proizvoda','product name','tracto name'],price:['cijena','cijena bez pdv','cijena (eur)','price'],brand:['brend','brand'],cat:['kategorija','program','category'],subcategory:['podkategorija'],description:['opis','description'],unit:['jm','jedinica mjere'],img:['slika','image','url slike']};
 const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
 let book=null,sheet='',rows=[],headers=[],map={},plan=null,message='',busy=false,overwrite=false;
 const commit=window.TractoSpreadsheets.importCommit(status=>{message=status;paint()}, ({added,updated})=>{
  plan=null;
  book=null;
  message=`Uvezeno: ${added} novih, ${updated} ažuriranih artikala.`;
  if(location.hash==='#crm/products')crmRequestRender();
  toast('Uvoz proizvoda završen.');
 });
 const code=x=>String(x??'').trim().toLocaleUpperCase('hr');
 function number(value){const s=String(value).trim().replace(/\s/g,'');if(!s)return null;if(!/^[0-9]+([.,][0-9]{1,4})?$/.test(s))return NaN;return Number(s.replace(',','.'))}
 function prepare(input,mapping,records,overwrite=false){const lookup=new Map(),seen=new Set();for(const r of records){const k=code(r.sku);if(!k)continue;if(!lookup.has(k))lookup.set(k,[]);lookup.get(k).push(r)}return input.map((row,i)=>{const r={};for(const k of Object.keys(fields))if(mapping[k]!==undefined&&mapping[k]!=='')r[k]=String(row[mapping[k]]??'').trim();const candidates=lookup.get(code(r.sku))||[],target=candidates.length===1?candidates[0]:null;let error='';if(!r.sku)error='Nedostaje šifra';else if(seen.has(code(r.sku)))error='Šifra se ponavlja u datoteci';else if(candidates.length>1)error='Šifra nije jednoznačna u katalogu';seen.add(code(r.sku));if(!target&&(!r.name||!r.cat))error='Novi artikl treba naziv i program';if(r.cat&&!['auto','horeca','parts','cloth'].includes(r.cat))error='Program: auto, horeca, parts ili cloth';if(r.price!==undefined&&r.price!==''){r.price=number(r.price);if(!Number.isFinite(r.price)||r.price<0)error='Neispravna cijena (npr. 12,50 ili 12.50)'}else delete r.price;if(r.img&&!/^https:\/\//i.test(r.img))error='Fotografija mora imati HTTPS URL';const changes=Object.fromEntries(Object.entries(r).filter(([k,v])=>k!=='sku'&&v!==''&&(!target||overwrite||target[k]===undefined||target[k]===null||target[k]==='')&&v!==target?.[k]));return {row:i+2,record:r,target,changes,action:error?'Preskoči':target?(Object.keys(changes).length?'Ažuriraj':'Bez promjene'):'Dodaj',error}})}
 function pool(){return [...catalogIndex.values()]}
 function apply(){for(const patch of readStore(storeKey,[])){let p=baseProducts.find(x=>x.id===patch.id);if(!p){for(const parent of baseProducts){const v=parent.variants?.find(x=>x.id===patch.id);if(v){Object.assign(v,patch);if(parent.sku===patch.sku)Object.assign(parent,patch);p=v;break}}}if(p){Object.assign(p,patch);for(const v of p.variants||[])if(v.id===patch.id)Object.assign(v,patch)}else baseProducts.push({...patch,variants:[{...patch}]})}products=baseProducts;catalogIndex.clear();for(const p of products){catalogIndex.set(p.id,p);for(const v of p.variants||[])if(v.id!==p.id)catalogIndex.set(v.id,{...p,...v,parentId:p.id,variants:p.variants})}}
 apply();
 function loadSheet(){const matrix=XLSX.utils.sheet_to_json(book.Sheets[sheet],{header:1,defval:'',raw:false,blankrows:false});if(matrix.length<2)throw Error('List mora sadržavati zaglavlje i barem jedan redak.');if(matrix.length>10001)throw Error('Najviše 10.000 redaka po uvozu. Podijeli veću datoteku.');headers=matrix[0].map((x,i)=>String(x||'Stupac '+(i+1)));rows=matrix.slice(1).filter(r=>r.some(x=>String(x).trim()));map={};for(const k of Object.keys(fields)){const i=headers.findIndex(h=>[k,...(aliases[k]||[])].some(a=>norm(a)===norm(h)));if(i>=0)map[k]=String(i)}plan=null}
 function ui(){return `<section class="card partner-card-section"><h2>Uvoz i nadopuna proizvoda</h2><p>Excel XLSX/XLS · CSV · TSV · JSON · ODS. Uvoz artikala prema šifri. Cijene su u EUR bez PDV-a. Ne šalje se u e-račune; najviše 10 MB i 10.000 redaka. JSON: niz objekata ili objekt s poljem records.</p>${!window.crmIsAdmin?'<p>Uvoz je dostupan administratoru.</p>':`<label class="field">Odaberi datoteku<input type="file" data-product-import-file accept=".xlsx,.xls,.csv,.tsv,.json,.ods" ${busy||commit.locked?'disabled':''}></label><p role="status">${esc(message)}</p>${book?`<label class="field">List<select data-product-import-sheet ${commit.locked?'disabled':''}>${book.SheetNames.map(n=>`<option ${n===sheet?'selected':''}>${esc(n)}</option>`).join('')}</select></label><form id="product-import-form"><fieldset class="crm-import-fields" ${commit.locked?'disabled':''}><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">${Object.entries(fields).map(([k,label])=>`<label class="field">${label}<select name="${k}" ${k==='sku'?'required':''}><option value="">Ne uvozi</option>${headers.map((h,i)=>`<option value="${i}" ${map[k]===String(i)?'selected':''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div><label><input type="checkbox" name="overwrite" ${overwrite?'checked':''}> Zamijeni i postojeće vrijednosti (inače samo prazna polja)</label><p>Šifra je ključ povezivanja. Za promjenu postojeće cijene označi zamjenu vrijednosti. Prazne ćelije ne brišu podatke. API povezivanje još nije aktivno.</p><button class="btn blue">Pripremi pregled</button></fieldset></form>`:''}${plan?`<h3>Pregled prije spremanja · ${plan.items.length} redaka</h3><p>${['Dodaj','Ažuriraj','Bez promjene','Preskoči'].map(a=>`${a}: ${plan.items.filter(x=>x.action===a).length}`).join(' · ')}</p><p>Prikaz prvih 100 redaka. Svi redci su provjereni.</p><div class="tablewrap"><table><thead><tr><th>Redak</th><th>Šifra / proizvod</th><th>Radnja</th><th>Polja / razlog</th></tr></thead><tbody>${plan.items.slice(0,100).map(x=>`<tr><td>${x.row}</td><td>${esc(x.record.sku+' · '+(x.record.name||x.target?.name||''))}</td><td>${x.action}</td><td>${esc(x.error||Object.keys(x.changes).map(k=>fields[k]).join(', '))}</td></tr>`).join('')}</tbody></table></div><button class="btn blue" type="button" data-product-import-commit ${commit.saving?'disabled':''}>${commit.locked?'Ponovi spremanje':'Potvrdi uvoz valjanih redaka'}</button><p>Neispravni i nejednoznačni redci se preskaču. Uvoz ne briše postojeće zapise.</p>`:''}`}</section>`}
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
 document.addEventListener('change',async e=>{if(commit.locked)return;if(e.target.matches('[data-product-import-file]')){const file=e.target.files[0];if(!file)return;book=null;plan=null;busy=true;message='Čitam datoteku…';paint();try{if(file.size>10*1024*1024)throw Error('Datoteka je veća od 10 MB.');await window.TractoSpreadsheets.load();if(/\.json$/i.test(file.name)){const raw=JSON.parse(await file.text()),items=Array.isArray(raw)?raw:raw.records;if(!Array.isArray(items)||!items.every(x=>x&&typeof x==='object'&&!Array.isArray(x)))throw Error('JSON mora sadržavati niz objekata.');book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(items),'Podaci')}else book=window.TractoSpreadsheets.readWorkbook(XLSX,await file.arrayBuffer(),file.name);sheet=book.SheetNames[0];loadSheet();message=`${file.name} · ${rows.length} redaka`;}catch(err){book=null;message=err.message}busy=false;paint()}if(e.target.matches('[data-product-import-sheet]')){sheet=e.target.value;try{loadSheet();message='List promijenjen.'}catch(err){message=err.message;book=null}paint()}if(e.target.closest('#product-import-form')){plan=null;document.querySelector('[data-product-import-commit]')?.setAttribute('disabled','')}});
 document.addEventListener('submit',e=>{if(e.target.id!=='product-import-form')return;e.preventDefault();if(!window.crmIsAdmin||commit.locked)return;const values=Object.fromEntries(new FormData(e.target));map=Object.fromEntries(Object.keys(fields).map(k=>[k,values[k]]));const used=Object.values(map).filter(v=>v!=='');if(new Set(used).size!==used.length){message='Svaki stupac poveži samo jednom.';paint();return}overwrite=values.overwrite==='on';plan={items:prepare(rows,map,pool(),overwrite),overwrite};paint()});
 function prepareCommit(){
  const catalog=pool();
  const fresh=prepare(rows,map,catalog,plan.overwrite);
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
     catalogSource:'manual',manualUpdatedAt:now,sourceType:'manual-import'});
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
  if(!event.target.closest('[data-product-import-commit]')||!plan||!window.crmIsAdmin)return;
  void commit.confirm(prepareCommit);
 });
 window.TractoProductImport={prepare,number,apply};
})();
