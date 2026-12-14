/* Staged company import. No writes until an administrator confirms the plan. */
(()=>{
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const english = () => window.TractoCrmLanguage?.current() === 'en';
 const localHtml = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const storeKey='tracto_crm_products_v1';
 const fields={ean:'EAN',sku:'Šifra artikla (obavezno)',name:'Naziv proizvoda',price:'Cijena bez PDV-a (€)',brand:'Brend',cat:'Program (auto, horeca, parts, cloth)',subcategory:'Podkategorija',description:'Opis',unit:'Jedinica mjere',img:'URL fotografije (https)'};
 const aliases={ean:['barcode','barkod','gtin'],sku:['sifra','šifra','code','product code','tracto code'],name:['naziv','naziv proizvoda','product name','tracto name'],price:['cijena','cijena bez pdv','cijena (eur)','price'],brand:['brend','brand'],cat:['kategorija','program','category'],subcategory:['podkategorija'],description:['opis','description'],unit:['jm','jedinica mjere'],img:['slika','image','url slike']};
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
   if(r.ean&&!gtin(r.ean))error=text('Neispravan EAN','Invalid EAN');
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

 const text=(hr,en)=>english()?en:hr;
 function gtin(value){
  const digits=String(value??'').trim();
  if(!/^(?:\d{8}|\d{12,14})$/.test(digits)||/^0+$/.test(digits))return '';
  const sum=[...digits].reverse().reduce((n,d,i)=>n+Number(d)*(i%2?3:1),0);
  return sum%10?'':digits.padStart(14,'0');
 }
 const meta=(row,key)=>Array.isArray(row?.erp)?erpValue(row.erp,key):'';
 const erpId=row=>meta(row,'documentID');
 const barcode=row=>gtin(row.ean||row.barCode||meta(row,'barCode'));
 function indexBy(rows,key){
  const index=new Map();
  for(const row of rows){
   const value=key(row);
   if(!value)continue;
   if(!index.has(value))index.set(value,[]);
   index.get(value).push(row);
  }
  return index;
 }
 function syncPlan(products,records,{links=new Map(),prices=false,stock=null,replaceManual=false}={}){
  const byId=new Map(records.map(row=>[String(row.id),row]));
  const byErp=indexBy(records,erpId),bySku=indexBy(records,x=>code(x.sku)),byEan=indexBy(records,barcode);
  const incoming=products.map(erp=>({erp,sku:erpValue(erp,'productCode').trim()}));
  const skuCount=indexBy(incoming,x=>code(x.sku)),idCount=indexBy(incoming,erpId),eanCount=indexBy(incoming,barcode);
  const quantities=new Map(stock?.quantities||[]);
  const claimed=new Map();
  const items=incoming.map((r,i)=>{
   const sku=code(r.sku),id=erpId(r),ean=barcode(r);
   const exact=byErp.get(id)||[],matches=bySku.get(sku)||[],scans=byEan.get(ean)||[];
   const selected=links.get(i),manual=byId.get(String(selected));
   let target=exact[0]||matches[0],source=null,error='',via=exact.length?'ID':matches.length?'SKU':'';
   if(!sku||skuCount.get(sku)?.length>1||idCount.get(id)?.length>1||exact.length>1){
    error=text('Nedostaje ili se ponavlja ERP identifikator','Missing or duplicate ERP identifier');
   }else if(selected==='skip'){
    error=text('Ručno preskočeno','Skipped manually');
   }else if(selected!=null&&(!manual||manual.erp)){
    error=text('Odabrani artikl više nije slobodan','Selected item is no longer available');
   }else if(manual){
    if(target?.erp&&target.id!==manual.id){
     source=manual;
    }else if(matches.length&& !matches.includes(manual)){
     error=text('Šifra pripada drugom artiklu','Code belongs to another item');
    }else target=manual;
    via=text('Ručno','Manual');
   }else if(!exact.length&&matches.length>1){
    error=text('Šifra nije jednoznačna u katalogu','Ambiguous catalogue code');
   }else if(!exact.length&&scans.length && (scans.length>1||eanCount.get(ean)?.length>1||target&&target!==scans[0])){
    error=text('Sukob šifre i EAN-a','Code and EAN conflict');
   }else if(!target&&scans.length===1){
    target=scans[0];
    via='EAN';
   }else if(!exact.length&&target&&barcode(target)&&ean&&barcode(target)!==ean){
    error=text('Različit EAN','Different EAN');
   }
   if(target&&id&&erpId(target)&&id!==erpId(target))error=text('Već povezano s drugim ERP artiklom','Already linked to a different ERP item');
   if(exact.length&&matches.length&&!matches.includes(exact[0]))error=text('Šifra pripada drugom artiklu','Code belongs to another item');
   const changes={},protectedKeys=[];
   const set=(key,value)=>{
    if(value===undefined||value==='')return;
    if(!target)r[key]=value;
    if(JSON.stringify(target?.[key])!==JSON.stringify(value))changes[key]=value;
   };
   const value=k=>erpValue(r.erp,k);
   const managed={...target?.erpManaged},applied=new Set();
   function business(key,next){
    if(next===undefined||next==='')return;
    const previous=target?.[key];
    const edited=target?.localFields?.includes(key) ||
      (Object.hasOwn(managed,key)?previous!==managed[key]:target?.catalogSource==='manual'||target?.sourceType==='manual-import');
    if(edited&&!replaceManual&&previous!=null&&previous!==''&&previous!==next){
     protectedKeys.push(key);
     return;
    }
    applied.add(key);
    managed[key]=next;
    set(key,next);
   }
   business('name',value('name')||(!target?value('description')||r.sku:''));
   business('brand',value('brand'));
   business('unit',value('unit'));
   if(prices)business('price',erpPrice(r.erp));
   if(target&&replaceManual&&target.localFields?.length){
    set('localFields',target.localFields.filter(k=>!applied.has(k)));
   }
   if(target&&target.sku&&code(target.sku)!==sku)set('previousSkus',[...new Set([...(target.previousSkus||[]),target.sku])]);
   set('sku',r.sku);
   set('erp',r.erp);
   set('erpManaged',managed);
   if(!target)set('cat','uncategorized');
   if(!target?.description)set('description',value('description'));
   if(source){
    for(const key of ['img','description','cat','categoryPath','subcategory','imageSource','source']){
     if(source[key]&&!target.localFields?.includes(key))set(key,source[key]);
    }
    set('catalogEnrichmentId',source.id);
   }
   if(stock){
    const quantity=quantities.get(sku)??null;
    set('erpStock',quantity);
    if(quantity!==target?.erpStock||!target?.erpStockAt)set('erpStockAt',stock.at);
   }
   const item={row:i+1,record:r,target,source,changes,error,via,protectedKeys};
   if(!error)for(const record of [target,source].filter(Boolean)){
    const conflict=claimed.get(record.id);
    if(conflict)conflict.error=item.error=text('Više veza za isti artikl','Multiple links to one item');
    claimed.set(record.id,item);
   }
   return item;
  });
  for(const item of items){
   item.action=item.error?'Preskoči':!item.target?'Dodaj':Object.keys(item.changes).length?'Ažuriraj':'Bez promjene';
  }
  return items;
 }

 let erpRows=[],useErpPrice=false,stock=null,links=new Map(),filter='',page=1,group='all';
 function buildSync(records){
  return syncPlan(erpRows,records,{links,stock,prices:useErpPrice,replaceManual:overwrite});
 }
 function prepareErpRows(){
  plan={items:buildSync(pool()),overwrite,useErpPrice};
 }
 const labelFor=item=>item.record.sku+' · '+(erpValue(item.record.erp,'name')||item.target?.name||item.record.name);
 function previewRows(){
  const priceFormat=new Intl.NumberFormat(english()?'en-IE':'hr-HR',{style:'currency',currency:'EUR',maximumFractionDigits:5});
  const visible=plan.items.filter(item=>{
   if(group==='linked'&&(!item.target||item.error))return false;
   if(group==='new'&&item.action!=='Dodaj')return false;
   if(group==='issues'&&!item.error)return false;
   if(group==='changed'&&item.action!=='Ažuriraj')return false;
   return !filter||norm([labelFor(item),item.target?.name,item.target?.sku,meta(item.record,'barCode')].join(' ')).includes(norm(filter));
  });
  const pages=Math.max(1,Math.ceil(visible.length/25));
  page=Math.min(page,pages);
  return `<div class="tablewrap"><table><thead><tr><th>e-računi</th><th>${text('Veza s katalogom','Catalogue match')}</th><th>${text('Promjene','Changes')}</th><th>${text('Radnja','Action')}</th></tr></thead>
  <tbody>${visible.slice((page-1)*25,page*25).map(item=>{
   const match=item.source||item.target;
   const change=item.changes;
   const summary=Object.keys(change).filter(k=>fields[k]||k==='sku').map(k=>k==='price'?previewPrice(priceFormat,item):t(fields[k]));
   if(Object.hasOwn(change,'erpStock'))summary.push(text('Zaliha','Stock')+' '+(change.erpStock??text('nepoznata','unknown')));
   if(change.erp)summary.push(text('ERP podaci','ERP data'));
   if(item.protectedKeys.length)summary.push(text('Zadržano ručno','Manual values kept')+' · '+item.protectedKeys.map(k=>t(fields[k])).join(', '));
   return `<tr><td>${esc(labelFor(item))}<small>${esc(meta(item.record,'status'))}</small></td>
   <td>${match?esc(item.via+' · '+(match.sku||'—')+' · '+match.name):'—'}
   ${item.source?`<small>${text('Preuzimanje slike, opisa i kategorije','Copy image, description and category')}</small>`:''}</td>
   <td>${esc(item.error||summary.join(', ')||'—')}</td><td>${esc(t(item.action))}
   <button type="button" class="btn soft small" data-sync-edit="${item.row-1}">${text('Uredi vezu','Edit link')}</button></td></tr>`;
  }).join('')}</tbody></table></div>
  <div class="buttons"><button type="button" class="btn soft small" data-sync-step="-1" ${page===1?'disabled':''}>← ${text('Prethodna','Previous')}</button>
  <span role="status">${visible.length} · ${page} / ${pages}</span>
  <button type="button" class="btn soft small" data-sync-step="1" ${page===pages?'disabled':''}>${text('Sljedeća','Next')} →</button></div>`;
 }
 function syncPreview(){
  const totals=plan.items;
  const count=fn=>totals.filter(fn).length;
  return `<div class="erp-sync">
   <h3>${text('Pregled sinkronizacije','Sync preview')} · ${totals.length}</h3>
   <p>${['Dodaj','Ažuriraj','Bez promjene','Preskoči'].map(action=>t(action)+' '+count(x=>x.action===action)).join(' · ')}</p>
   <p class="note">${stock?text('Stanje svih skladišta','Stock across all warehouses')+' · '+stock.quantities.length+' · '+esc(new Date(stock.at).toLocaleString(english()?'en-IE':'hr-HR')):text('Zalihe nisu dohvaćene. Prethodna stanja ostaju spremljena.','Stock unavailable. Previous quantities are retained.')}</p>
   <fieldset class="crm-import-fields" ${commit.locked?'disabled':''}>
    <div class="erp-filters">
      <label class="field">${text('Pronađi artikl','Find item')}<input type="search" data-sync-query value="${esc(filter)}" placeholder="${text('Šifra, EAN ili naziv','SKU, EAN or name')}"></label>
      <label class="field">${text('Prikaži','Show')}<select data-sync-group>
       ${[['all',text('Svi artikli','All items')],['linked',text('Povezani','Matched')],['new',text('Bez veze · novi','Unmatched · new')],['changed',text('Promijenjeni','Changed')],['issues',text('Preskočeni','Skipped')]].map(([key,label])=>`<option value="${key}" ${group===key?'selected':''}>${label}</option>`).join('')}
      </select></label>
    </div>
    <div data-sync-rows>${previewRows()}</div>
   </fieldset>
   <p>${text('Potvrda obuhvaća sve valjane retke, uključujući one izvan filtra. Nepovezani artikli iz starog kataloga ostaju dostupni.','Confirmation includes all valid rows, even outside the filter. Unmatched catalogue items remain available.')}</p>
   <button class="btn blue" type="button" data-product-import-commit ${commit.saving?'disabled':''}>${t(commit.locked?'Ponovi spremanje':'Potvrdi uvoz valjanih redaka')}</button>
   </div>`;
 }
 function updateRows(){
  const root=document.querySelector('[data-sync-rows]');
  if(root&&plan&&erpRows.length)root.innerHTML=previewRows();
 }
 function choices(index,query){
  const item=plan.items[index];
  const taken=new Set(plan.items.filter(other=>other!==item&&!other.error).flatMap(x=>[x.target?.id,x.source?.id]));
  for(const record of pool())if(record.catalogEnrichmentId)taken.add(record.catalogEnrichmentId);
  const candidates=pool().filter(x=>!x.erp&&!taken.has(x.id)&&norm([x.sku,x.name,x.ean,x.brand,x.subcategory].join(' ')).includes(norm(query)));
  return candidates.slice(0,40).map(x=>`<button class="erp-choice" type="button" data-link="${esc(x.id)}">
    <strong>${esc(x.name)}</strong><small>${esc([x.sku,x.brand,x.subcategory,'#'+x.id].filter(Boolean).join(' · '))}</small></button>`).join('')||
    `<p>${text('Nema slobodnih artikala.','No available items.')}</p>`;
 }
 function editLink(index){
  const item=plan.items[index];
  const copy=Boolean(item.target?.erp);
  openOverlay(text('Povezivanje artikla','Match item'),`<section class="erp-editor" data-sync-index="${index}">
   <h3>${esc(labelFor(item))}</h3>
   <p>${copy?text('Ovaj ERP artikl već postoji. Odabirom kopiraš sliku, opis i kategorije iz kataloga. Izvorni zapis ostaje sačuvan.','This ERP item already exists. Select a catalogue entry to copy its image, description and categories. The original entry is retained.'):
    text('Odabrani artikl zadržava povijest, sliku, opis i kategorije. Šifra i poslovni podaci dolaze iz e-računa.','The selected item keeps its history, image, description and categories. Its code and business fields come from e-računi.')}</p>
   <div class="buttons"><button type="button" class="btn soft small" data-link="auto">${text('Automatski','Automatic')}</button>
    <button type="button" class="btn soft small" data-link="skip">${text('Preskoči','Skip')}</button></div>
   <label class="field">${text('Pretraži postojeći katalog','Search existing catalogue')}<input data-sync-search type="search"></label>
   <div data-sync-choices>${choices(index,'')}</div></section>`);
 }
 document.addEventListener('input',event=>{
  if(event.target.matches('[data-sync-query]')){filter=event.target.value;page=1;updateRows()}
  if(event.target.matches('[data-sync-search]')){
   const root=event.target.closest('[data-sync-index]');
   root.querySelector('[data-sync-choices]').innerHTML=choices(Number(root.dataset.syncIndex),event.target.value);
  }
 });
 document.addEventListener('click',event=>{
  if(!erpRows.length||!plan||!window.crmCanManageAccounts||commit.locked)return;
  const button=event.target.closest('[data-sync-edit],[data-sync-step],[data-sync-index] [data-link]');
  if(!button)return;
  if(button.dataset.syncStep){page+=Number(button.dataset.syncStep);updateRows();return}
  if(button.dataset.syncEdit)return editLink(Number(button.dataset.syncEdit));
  const index=Number(button.closest('[data-sync-index]').dataset.syncIndex);
  if(button.dataset.link==='auto')links.delete(index);
  else links.set(index,button.dataset.link);
  closeOverlay();
  prepareErpRows();
  paint();
  document.querySelector('[data-sync-edit="'+index+'"]')?.focus({preventScroll:true});
 });

 async function loadErpCatalog(){
  busy=true;
  links.clear();stock=null;filter='';page=1;group='all';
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
     paused:'Integracija je zaustavljena. Provjeri postavke e-računa.',
     credentials_rejected:'e-računi nisu prihvatili API prijavu.',
     provider_rejected:'e-računi nisu odobrili dohvat kataloga.',
     busy:'Dohvat kataloga je u tijeku. Pokušaj ponovno.',
    }[result.result]||'Katalog iz e-računa nije dohvaćen.';
    return;
   }
   stock=result.stock||null;
   erpRows=result.products;
   if(erpRows.length)prepareErpRows();
   message=erpRows.length?'Pregledaj artikle iz e-računa i potvrdi uvoz.':'e-računi nisu vratili artikle.';
  }catch{message='Katalog iz e-računa nije dohvaćen.'}
  finally{busy=false;paint()}
 }

 function pool(){return [...catalogIndex.values()]}
 // Keep variant identity and metadata separate from its parent during an ERP refresh.
 const original=new Map();
 for(const p of baseProducts){
  original.set(p.id,p);
  for(const v of p.variants||[])if(v.id!==p.id)original.set(v.id,v);
 }
 function apply(){
  for(const patch of readStore(storeKey,[])){
   let row=original.get(patch.id);
   if(!row){
    row={...patch,variants:[{...patch}]};
    original.set(patch.id,row);
    baseProducts.push(row);
   }
   Object.assign(row,patch);
   for(const v of row.variants||[])if(v.id===patch.id)Object.assign(v,patch);
  }
  products=baseProducts;
  rebuildIndex();
 }
 function rebuildIndex(){
  catalogIndex.clear();
  for(const p of products){
   catalogIndex.set(p.id,p);
   for(const v of p.variants||[]){
    if(v.id===p.id)continue;
    const variant={...p,...v,parentId:p.id,variants:p.variants};
    for(const key of ['erp','erpManaged','erpStock','erpStockAt','erpUpdatedAt','previousSkus','localFields','catalogEnrichmentId','ean']){
     if(!Object.hasOwn(v,key))delete variant[key];
    }
    catalogIndex.set(v.id,variant);
   }
  }
 }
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
 <p>${text('E-računi su glavni izvor za šifru, naziv, brend, jedinicu mjere i zalihe. Postojeće fotografije, opisi i kategorije ostaju sačuvani.','e-računi supplies codes, names, brands, units and stock. Existing images, descriptions and categories are preserved.')}</p>
 <label><input type="checkbox" data-erp-overwrite ${overwrite?'checked':''}> Zamijeni i ručno uređene poslovne podatke</label>
 <label><input type="checkbox" data-erp-price aria-describedby="erp-import-price-help" ${useErpPrice?'checked':''}> Primijeni grossPrice na CRM cijenu bez PDV-a</label>
 <p class="note" id="erp-import-price-help">Provjeri da grossPrice odgovara tvojoj cijeni bez PDV-a. Primjenjuju se samo valjani iznosi u EUR. Ostala polja artikla se i dalje uvoze.</p>
 </fieldset>`:''}`:''}<label class="field">Odaberi datoteku<input type="file" data-product-import-file accept=".xlsx,.xls,.csv,.tsv,.json,.ods" ${busy||commit.locked?'disabled':''}></label><p role="status">${esc(t(message))}</p>${book?localHtml`<label class="field">List<select data-product-import-sheet ${commit.locked?'disabled':''}>${book.SheetNames.map(n=>localHtml`<option ${n===sheet?'selected':''}>${esc(n)}</option>`).join('')}</select></label><form id="product-import-form"><fieldset class="crm-import-fields" ${commit.locked?'disabled':''}><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">${Object.entries(fields).map(([k,label])=>localHtml`<label class="field">${esc(t(label))}<select name="${k}" ${k==='sku'?'required':''}><option value="">Ne uvozi</option>${headers.map((h,i)=>localHtml`<option value="${i}" ${map[k]===String(i)?'selected':''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div><label><input type="checkbox" name="overwrite" ${overwrite?'checked':''}> Zamijeni i postojeće vrijednosti (inače samo prazna polja)</label><p>Šifra je ključ povezivanja. Za promjenu postojeće cijene označi zamjenu vrijednosti. Prazne ćelije ne brišu podatke.</p><button class="btn blue">Pripremi pregled</button></fieldset></form>`:''}${plan&&erpRows.length?syncPreview():plan?localHtml`<h3>Pregled prije spremanja · ${plan.items.length} redaka</h3><p>${['Dodaj','Ažuriraj','Bez promjene','Preskoči'].map(a=>`${t(a)}: ${plan.items.filter(x=>x.action===a).length}`).join(' · ')}</p><p>Prikaz prvih 100 redaka. Svi redci su provjereni.</p><div class="tablewrap"><table><thead><tr><th>Redak</th><th>Šifra / proizvod</th><th>Radnja</th><th>Polja / razlog</th></tr></thead><tbody>${plan.items.slice(0,100).map(x=>localHtml`<tr><td>${x.row}</td><td>${esc(x.record.sku+' · '+(x.record.name||x.target?.name||''))}</td><td>${t(x.action)}</td><td>${esc(x.error?t(x.error):Object.keys(x.changes).map(k=>k==='price'&&plan.useErpPrice?previewPrice(priceFormat,x):t(fields[k]||'Podaci e-računa')).join(', '))}</td></tr>`).join('')}</tbody></table></div><button class="btn blue" type="button" data-product-import-commit ${commit.saving?'disabled':''}>${t(commit.locked?'Ponovi spremanje':'Potvrdi uvoz valjanih redaka')}</button><p>Neispravni i nejednoznačni redci se preskaču. Uvoz ne briše postojeće zapise.</p>`:''}`}</section>`}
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
 if(e.target.matches('[data-sync-group]')){group=e.target.value;page=1;updateRows();return}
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
  const fresh=erpRows.length?buildSync(catalog):prepare(rows,map,catalog,plan.overwrite);
  const signature=items=>JSON.stringify(items.map(item=>[item.action,item.target?.id,item.source?.id,item.changes]));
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
    const patch={...patches.get(id),id,sku,...item.changes};
    if(!erpRows.length){
     patch.localFields=[...new Set([...(patch.localFields||[]),...Object.keys(item.changes)])];
     patch.manualUpdatedAt=now;
    }else patch.erpUpdatedAt=now;
    patches.set(id,patch);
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
 window.TractoProductImport={prepare,number,apply,syncPlan,rebuildIndex};
})();
