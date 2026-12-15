(()=>{
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const productsKey='tracto_crm_products_v1',settingsKey='tracto_company_dashboard_v1',duration=14*86400000;
 const money=n=>n==null?t('Cijena na upit'):new Intl.NumberFormat('hr-HR',{style:'currency',currency:'EUR'}).format(n);
 const date=t=>new Intl.DateTimeFormat('hr-HR',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Zagreb'}).format(new Date(t));
 let page=1,adminPage=1;
 function added(p){return Date.parse(p.catalogAddedAt||p.createdAt||(p.sourceType==='manual-import'?p.manualUpdatedAt:''))}
 function active(items,hidden={},now=Date.now()){return items.filter(p=>{const t=added(p);return Number.isFinite(t)&&t<=now&&now<t+duration&&!hidden[String(p.id)]}).sort((a,b)=>added(b)-added(a))}
 const all=()=>readStore(productsKey,[]),hidden=()=>readStore(settingsKey,{}).productNewsHidden||{};
 function seedDemo(){if(!window.crmIsAdmin||window.crmDemo?.enabled===false||window.crmBooting)return;const settings=readStore(settingsKey,{});if(settings.productNewsDemoV1)return;const selected=['auto','horeca','parts'].map(cat=>baseProducts.find(p=>p.cat===cat&&p.name));if(selected.some(p=>!p))return;settings.productNewsDemoV1={createdAt:new Date().toISOString(),items:selected.map(p=>({id:p.id,sku:p.sku,name:p.name,catalogAddedAt:new Date().toISOString(),demoNews:true}))};crmStore.setItem(settingsKey,JSON.stringify(settings))}
 function announcements(){const actual=all(),ids=new Set(actual.map(p=>p.id));return [...actual,...(readStore(settingsKey,{}).productNewsDemoV1?.items||[]).filter(p=>!ids.has(p.id))]}
 function pages(current,total,admin=false){const count=Math.max(1,Math.ceil(total/12));return count<2?'':ui`<div class="buttons"><button class="btn soft small" data-product-news-page="${current-1}" data-news-admin="${admin}" ${current<=1?'disabled':''}>Prethodna</button><span>${current} / ${count}</span><button class="btn soft small" data-product-news-page="${current+1}" data-news-admin="${admin}" ${current>=count?'disabled':''}>Sljedeća</button></div>`}
 function panel(){const rows=active(announcements(),hidden());page=Math.min(page,Math.max(1,Math.ceil(rows.length/12)));return ui`<section class="card partner-card-section team-product-news" aria-label="Novo u ponudi"><div class="cardhead"><div><h2>Novo u ponudi <span class="pill green">${rows.length}</span></h2><p>Novi proizvodi · vidljivi 14 dana od dodavanja u CRM</p></div><a class="btn soft small" href="#crm/products">Svi proizvodi</a></div>${rows.length?ui`<div class="team-product-news-grid">${rows.slice((page-1)*12,page*12).map(p=>{const product=findProduct(p.id)||p,img=product.img?(product.img.startsWith('https://')?product.img:'assets/'+product.img):'';return ui`<article style="border:1px solid #dce7f3;border-radius:14px;padding:16px;min-width:0">${img?ui`<img src="${esc(img)}" alt="" loading="lazy" style="width:100%;height:130px;object-fit:contain">`:''}<small>${esc(product.brand||'')} · ${esc(product.sku||'')}</small><h3 style="font-size:var(--ui-lead)">${esc(product.name)}</h3><strong>${money(product.price)}</strong><p class="note">Dodano ${date(added(p))}<br>${p.demoNews?t('DEMO · postojeći proizvod'):p.catalogSource==='eracuni'||p.sourceType==='api'?'e-računi API':t('Ručni unos / uvoz')} · još ${Math.ceil((added(p)+duration-Date.now())/86400000)} dana</p><button type="button" class="btn soft small" data-product-news-open="${p.id}">Detalji proizvoda</button></article>`}).join('')}</div>${pages(page,rows.length)}`:ui`<p class="note">Trenutačno nema novih proizvoda u zadnjih 14 dana.</p>`}</section>`}
 function admin(){const rows=active(announcements(),hidden());adminPage=Math.min(adminPage,Math.max(1,Math.ceil(rows.length/12)));return ui`<section class="card partner-card-section" data-news-management><h2>Novi proizvodi na Tracto dashboardu</h2><p>Prikaz traje 14 dana. Micanje uklanja samo obavijest s dashboarda; proizvod ostaje u katalogu. Promjena cijene ili opisa ne pokreće novih 14 dana.</p><p class="base-import-error" role="alert"></p><div class="tablewrap"><table><thead><tr><th>Proizvod</th><th>Dodano</th><th>Prikazuje se do</th><th>Upravljanje</th></tr></thead><tbody>${rows.slice((adminPage-1)*12,adminPage*12).map(p=>ui`<tr><td>${p.demoNews?'DEMO · ':''}${esc(p.sku)} · ${esc(findProduct(p.id)?.name||p.name)}</td><td>${date(added(p))}</td><td>${date(added(p)+duration)}</td><td><button type="button" class="btn soft small" data-product-news-hide="${p.id}">Makni s dashboarda</button></td></tr>`).join('')||ui`<tr><td colspan="4">Nema aktivnih objava novih proizvoda.</td></tr>`}</tbody></table></div>${pages(adminPage,rows.length,true)}</section>`}
 // Shared entry point for the future ERP product pull. It does not call the ERP.
 function upsert(items,source='manual'){if(!window.crmIsAdmin)throw Error(t('Samo administrator može unositi proizvode.'));if(!['manual','eracuni'].includes(source))throw Error(t('Nepoznat izvor.'));const current=[...catalogIndex.values()],byCode=new Map(),ambiguous=new Set();for(const p of current){const code=String(p.sku||'').trim().toUpperCase();if(!code)continue;if(byCode.has(code))ambiguous.add(code);byCode.set(code,p)}const patches=new Map(all().map(p=>[p.id,p])),seen=new Set(),now=new Date().toISOString();let next=Math.max(Date.now(),...current.map(p=>Number(p.id)||0))+1;for(const raw of items){const item=Object.fromEntries(['sku','name','price','cat','brand','subcategory','description','unit','img'].filter(k=>raw[k]!==undefined).map(k=>[k,raw[k]]));const sku=String(item.sku||'').trim(),code=sku.toUpperCase();if(!sku||seen.has(code))throw Error('Šifra nedostaje ili se ponavlja.');seen.add(code);if(ambiguous.has(code))throw Error('Šifra nije jednoznačna: '+code);const existing=byCode.get(code),old=existing?patches.get(existing.id):null;if(!existing&&(!item.name||!['auto','horeca','parts','cloth'].includes(item.cat)))throw Error(t('Novi proizvod treba naziv i program.'));if(item.price!=null&&(!Number.isFinite(item.price)||item.price<0))throw Error(t('Neispravna cijena.'));const id=existing?.id||next++;patches.set(id,{...old,...item,id,sku,catalogSource:old?.catalogSource||source,...(!existing?{catalogAddedAt:now,createdAt:now,sourceType:source==='eracuni'?'api':'manual-import'}:{}),manualUpdatedAt:now});}crmStore.setItem(productsKey,JSON.stringify([...patches.values()]));window.TractoProductImport?.apply();return items.length}
 async function hideAnnouncement(button) {
   if (button.disabled) return;
   const error=button.closest('[data-news-management]').querySelector('[role=alert]');
   const id=button.dataset.productNewsHide;
   const settings=readStore(settingsKey,{});
   button.disabled=true;
   error.textContent='';
   if (!settings.productNewsHidden?.[id]) {
     const productNewsHidden={...settings.productNewsHidden,[id]:new Date().toISOString()};
     crmStore.setItem(settingsKey,JSON.stringify({...settings,productNewsHidden}));
   }
   const saved=await crmStore.flush();
   if (!button.isConnected) return;
   if (saved) {
     crmRequestRender();
     return;
   }
   error.textContent=t('Uklanjanje objave nije potvrđeno. Provjeri obavijest o spremanju ili pokušaj ponovno.');
   button.textContent=t('Ponovi uklanjanje');
   button.disabled=false;
 }

 document.addEventListener('click',event=>{
   const hide=event.target.closest('[data-product-news-hide]');
   if (hide && window.crmIsAdmin) return void hideAnnouncement(hide);
   const open=event.target.closest('[data-product-news-open]');
   if (open) return showProduct(Number(open.dataset.productNewsOpen));
   const pager=event.target.closest('[data-product-news-page]');
   if (pager) {
     if (pager.dataset.newsAdmin==='true') adminPage=Number(pager.dataset.productNewsPage);
     else page=Number(pager.dataset.productNewsPage);
     return crmRequestRender();
   }
   if (!event.target.closest('[data-news-add-product]') || !window.crmIsAdmin) return;
   openOverlay(t('Dodaj novi proizvod'),ui`<form id="news-new-product">
     <fieldset class="crm-import-fields" aria-label="Podaci o proizvodu">
       <label class="field">Šifra<input name="sku" maxlength="100" required></label>
       <label class="field">Naziv<input name="name" maxlength="250" required></label>
       <label class="field">Program<select name="cat"><option value="auto">TRACLAB / autopraonice</option><option value="horeca">TRACLEAN / HoReCa</option><option value="parts">SPARE PARTS</option><option value="cloth">SHINE ART</option></select></label>
       <label class="field">Brend<input name="brand" maxlength="100" required></label>
       <label class="field">Cijena (€ bez PDV-a, prazno za upit)<input name="price" type="number" min="0" step="0.01"></label>
     </fieldset>
     <p class="base-import-error" role="alert"></p>
     <button class="btn blue" type="submit">Spremi novi proizvod</button>
   </form>`,true);
 });

 document.addEventListener('submit',async event=>{
   const form=event.target;
   if (form.id!=='news-new-product' || !window.crmIsAdmin) return;
   event.preventDefault();
   if (form.dataset.crmSaving) return;

   let validationMessage='';
   let write=()=>{};
   if (!form.dataset.productQueued) {
     const values=Object.fromEntries(new FormData(form));
     const code=values.sku.trim().toUpperCase();
     if ([...catalogIndex.values()].some(product=>String(product.sku).trim().toUpperCase()===code)) {
       form.querySelector('[role=alert]').textContent=t('Šifra već postoji. Za izmjene koristi uvoz proizvoda.');
       return;
     }
     write=()=>{
       try {
         upsert([{...values,price:values.price===''?null:Number(values.price)}]);
         form.dataset.productQueued='true';
       } catch (error) {
         validationMessage=error.message;
         throw error;
       }
     };
   }
   if (!await crmConfirmFormSave(form,write)) {
     if (!form.isConnected) return;
     if (validationMessage) form.querySelector('[role=alert]').textContent=t(validationMessage);
     if (form.dataset.productQueued) {
       form.querySelector('fieldset').disabled=true;
       form.querySelector('button[type=submit]').textContent=t('Ponovi spremanje');
     }
     return;
   }
   closeOverlay();
   crmRequestRender();
   toast(t('Novi proizvod dodan. Prikaz na dashboardu traje 14 dana.'));
 });
 const prior=render;render=function(){seedDemo();prior();if(location.hash==='#crm/products'&&window.crmIsAdmin)document.getElementById('crm-catalog-management-tools')?.insertAdjacentHTML('afterbegin',ui`<section class="card partner-card-section"><h2>Ručni unos proizvoda</h2><button type="button" class="btn blue small" data-news-add-product>Dodaj novi proizvod</button></section>`)};
 window.TractoProductNews={panel,admin,active,added,upsert};
})();
