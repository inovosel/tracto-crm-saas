const crmUi = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
const crmText = window.TractoCrmLanguage?.text ?? (label=>label);
let shopLanguage=(()=>{try{const requested=new URL(location.href).searchParams.get('lang');return ['hr','en'].includes(requested)?requested:JSON.parse(crmStore.getItem('tracto_shop_language')||'"hr"')}catch{return 'hr'}})();
if(!['hr','en'].includes(shopLanguage))shopLanguage='hr';
let catalogLocale='hr';
const normalizedEnglish=Object.fromEntries(Object.entries(window.TRACTO_I18N_EN||{}).map(([k,v])=>[k.replace(/\s+/g,' ').trim(),v]));
function isEnglishShop(){return shopLanguage==='en'&&!location.hash.startsWith('#crm')}
function translateText(value){
 if(!isEnglishShop())return value;
 const clean=value.replace(/\s+/g,' ').trim();
 let translated=normalizedEnglish[clean];
 if(!translated){
  if(/^\d+ proizvoda · ukupno \d+ u katalogu$/.test(clean))translated=clean.replace(/^(\d+) proizvoda · ukupno (\d+) u katalogu$/,(_,count,total)=>`${count} ${Number(count)===1?'product':'products'} · ${total} in the catalog`);
  else if(/^Stranica \d+ \/ \d+$/.test(clean))translated=clean.replace('Stranica','Page');
  else if(/^Šifra:/.test(clean))translated=clean.replace('Šifra:','Code:').replace('varijante','variants');
  else if(/^Odaberi varijantu /.test(clean))translated=clean.replace('Odaberi varijantu ','Select variant ');
  else if(/^Dodaj /.test(clean))translated=clean.replace('Dodaj ','Add ');
  else if(/^Pregledaj /.test(clean))translated=clean.replace('Pregledaj ','View ');
  else if(clean.includes(' je dodan među potencijalne kupce u probnom CRM-u.'))translated=clean.replace(' je dodan među potencijalne kupce u probnom CRM-u.',' has been added to the preview CRM leads.');
  else if(clean.includes('prema cijenama s weba'))translated=clean.replace('prema cijenama s weba','at website prices');
  else if(clean.includes('Autopraonice')&&clean.includes('/'))translated=clean.replace('Autopraonice','Car wash').replace('Rezervni dijelovi','Spare parts').replace('Krpe i pomagala','Cloths & accessories');
  else if(clean.includes('Profesionalna rješenja za vaše poslovanje'))translated=clean.replace('Profesionalna rješenja za vaše poslovanje','Professional solutions for your business').replace('HR / EUR','EN / EUR');
 }
 return translated?value.replace(value.trim(),translated):value;
}
function translateShopUI(root){
 if(!root||!isEnglishShop())return;
 // Option values remain stable when labels change, so CRM records retain canonical values.
 root.querySelectorAll('option').forEach(o=>{if(!o.hasAttribute('value'))o.setAttribute('value',o.textContent)});
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement?.closest('script,style,.language-switch')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
 const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
 for(const n of nodes){const value=translateText(n.nodeValue);if(value!==n.nodeValue)n.nodeValue=value;}
 root.querySelectorAll('[aria-label],[placeholder],[title],[alt]').forEach(el=>{if(el.closest('.language-switch'))return;for(const attr of ['aria-label','placeholder','title','alt'])if(el.hasAttribute(attr))el.setAttribute(attr,translateText(el.getAttribute(attr)))});
}
function languageSwitcher(){return `<label class="language-switch"><span class="sr-only">Jezik / Language</span><select id="shop-language" aria-label="Jezik / Language"><option value="hr" ${shopLanguage==='hr'?'selected':''}>HR · Hrvatski</option><option value="en" ${shopLanguage==='en'?'selected':''}>EN · English</option></select></label>`}
function selectCatalogLanguage(){
 const wanted=isEnglishShop()?'en':'hr';
 document.documentElement.lang=wanted;
 if(catalogLocale===wanted)return;
 products=wanted==='en'?baseProducts.map(p=>{const translation=window.TRACTO_CATALOG_EN?.[p.id];if(!translation)return p;return {...p,...translation,variants:p.variants.map(v=>({...v,name:translation.variantNames?.[v.sku]||translation.name}))}}):baseProducts;
 if(window.TractoProductImport){window.TractoProductImport.rebuildIndex();catalogLocale=wanted;return}
 catalogIndex.clear();for(const p of products){catalogIndex.set(p.id,p);for(const v of p.variants||[])if(v.id!==p.id)catalogIndex.set(v.id,{...p,...v,parentId:p.id,variants:p.variants})}
 catalogLocale=wanted;
}
document.addEventListener('change',e=>{if(e.target.id!=='shop-language')return;shopLanguage=e.target.value;try{crmStore.setItem('tracto_shop_language',JSON.stringify(shopLanguage))}catch{}const url=new URL(location.href);url.searchParams.set('lang',shopLanguage);history.replaceState(null,'',url);catalogPage=1;catalogBrand='all';catalogSub='all';render()});
document.addEventListener('click',()=>{if(isEnglishShop())queueMicrotask(()=>{translateShopUI(document.getElementById('app'));translateShopUI(document.getElementById('overlay'))})});

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function crmGmailLink(email, label=crmText('Pošalji e-mail'), className='btn soft small', allowEmpty=false) {
  const address = String(email ?? '').trim();
  const valid = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address);
  if (!valid && !allowEmpty) return '';
  const url = new URL('https://mail.google.com/mail/');
  url.search = new URLSearchParams({view:'cm',fs:'1',to:valid ? address : ''}).toString();
  return crmUi`<a class="${esc(className)}" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer" title="${esc(crmText(valid ? 'Otvori novu poruku u Gmailu' : 'Otvori Gmail i upiši adresu primatelja'))}">${esc(label==='Pošalji e-mail'?crmText(label):label)}</a>`;
}

function crmLogDirectoryCall({key,name,phone}) {
  const history = activities.filter(entry=>entry.directoryCall?.key===key).slice(0,5);
  openOverlay(crmText('Zabilježi poziv'), crmUi`<p class="note"><strong>${esc(name)}</strong><br>${esc(phone||'Telefon nije upisan')}</p>
    <form id="crm-directory-call">
      <fieldset class="crm-call-fields" data-crm-call-fields aria-label="Podaci o pozivu">
        <label class="field">Ishod<select name="outcome" required><option value="">Odaberi ishod</option>
          <option>Razgovarano</option><option>Nije se javio</option><option>Zainteresiran</option><option>Treba ponudu</option><option>Dogovoren sastanak</option><option>Odbio</option>
        </select></label>
        <label class="field">Bilješka<textarea name="note" required maxlength="1000"></textarea></label>
      </fieldset>
      <p class="team-error" role="alert"></p>
      <button type="submit" class="btn blue full">Spremi poziv</button>
    </form>
    ${history.length?crmUi`<h3>Prethodni pozivi</h3><ul>${history.map(entry=>crmUi`<li><strong>${esc(entry.date)}</strong> · ${esc(entry.directoryCall.outcome)} · ${esc(entry.directoryCall.note)}</li>`).join('')}</ul>`:''}`,true);
  crmBindCallSubmit($('#crm-directory-call'), ({outcome,note}) => {
    if (!outcome || !note.trim()) return;
    const current = readStore('tracto_demo_activities',activities);
    const entry = {text:name+' · '+outcome,date:new Date().toLocaleString('hr-HR'),
      directoryCall:{key,outcome,note:note.trim()}};
    activities = [entry,...current];
    crmStore.setItem('tracto_demo_activities',JSON.stringify(activities));
    return 'Poziv je spremljen.';
  }, closeOverlay);
}


const money=n=>new Intl.NumberFormat(isEnglishShop()?'en-IE':'hr-HR',{style:'currency',currency:'EUR'}).format(n);
const paths={search:'M21 21l-4.5-4.5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0',cart:'M3 3h2l3 12h11l3-9H6M9 21h.01M19 21h.01',user:'M20 21v-2a7 7 0 0 0-14 0v2M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',phone:'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2',calendar:'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2',file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',chart:'M3 3v18h18M7 14v3M12 9v8M17 5v12',box:'M21 8l-9-5-9 5v10l9 5 9-5zM3 8l9 5 9-5M12 13v10M7 5l9 5',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3l1-2h4l1 2 3 2 3 1v4l-2 2 2 3v4l-3 1-3 2h-5l-2-2-4-1v-4l2-3-2-2V6l3-1z',arrow:'M5 12h14M13 6l6 6-6 6',check:'M20 6L9 17l-5-5',menu:'M3 6h18M3 12h18M3 18h18',target:'M21 12a9 9 0 1 1-9-9M12 8a4 4 0 1 0 4 4M12 12l9-9M16 3h5v5',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',clock:'M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',logout:'M9 3H4v18h5M14 8l5 4-5 4M9 12h10'};
const icon=n=>crmUi`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[n]||paths.box}"/></svg>`;
const categories=[{id:'auto',name:'Autopraonice',desc:'Kemija za svaki korak profesionalnog pranja.',img:'scene-1.jpg',brand:'TRACLAB'},{id:'horeca',name:'HoReCa sektor',desc:'Profesionalna čistoća kuhinja i objekata.',img:'scene-2.jpg',brand:'TRACLEAN'},{id:'parts',name:'Rezervni dijelovi',desc:'Komponente i oprema za autopraonice.',img:'scene-3.jpg',brand:'SPARE PARTS'},{id:'cloth',name:'Krpe i pomagala',desc:'Detalji koji čine razliku u čišćenju.',img:'cloth.jpg',brand:'SHINE ART'}];
const baseProducts=window.TRACTO_PRODUCTS || [];
let products=baseProducts;
const seedLeads=[{id:1,name:'Auto Clean Zagreb',person:'Ivan Horvat',segment:'Autopraonica',region:'Zagreb',priority:'Visok',reason:'Dogovoren ponovni poziv za danas',status:'Ponuda',last:'Prije 3 dana',phone:'+385 1 000 0001',email:'kontakt@example.com',revenue:3450,qualified:75,history:['Poslana ponuda za aktivnu pjenu i vosak','Kupac tražio ponovni poziv danas']},{id:2,name:'Hotel Bellevue',person:'Ana Marić',segment:'HoReCa',region:'Split',priority:'Visok',reason:'Nema narudžbe 42 dana; uobičajeni razmak je 30',status:'Kupac',last:'Prije 18 dana',phone:'+385 21 000 002',email:'nabava@example.com',revenue:5820,qualified:100,history:['Narudžba sredstava za profesionalnu kuhinju','Dogovorena mjesečna provjera potreba']},{id:3,name:'Eco Wash',person:'Marko Kovač',segment:'Autopraonica',region:'Rijeka',priority:'Visok',reason:'Novi B2B upit · potrebno prvi put kontaktirati',status:'Novi',last:'Bez kontakta',phone:'+385 51 000 003',email:'upit@example.com',revenue:0,qualified:25,history:['Novi upit iz webshopa za kemiju autopraonice']},{id:4,name:'Restoran Niva',person:'Petra Babić',segment:'HoReCa',region:'Zadar',priority:'Srednji',reason:'Ponuda čeka odgovor 3 radna dana',status:'Ponuda',last:'Prije 4 dana',phone:'+385 23 000 004',email:'restoran@example.com',revenue:780,qualified:75,history:['Sastanak o strojnom pranju posuđa','Poslana inicijalna ponuda']},{id:5,name:'Adriatic Servis',person:'Tomislav Jurić',segment:'Servis',region:'Osijek',priority:'Srednji',reason:'Redoviti kontakt · provjeriti potrebu za dijelovima',status:'Kupac',last:'Prije 28 dana',phone:'+385 31 000 005',email:'servis@example.com',revenue:2150,qualified:100,history:['Kupnja pištolja i spojeva za pranje','Dogovoren redoviti pregled potrebnih dijelova']},{id:6,name:'Wash Pro',person:'Luka Novak',segment:'Autopraonica',region:'Varaždin',priority:'Nizak',reason:'Dogovoriti termin testiranja proizvoda',status:'Kontaktiran',last:'Jučer',phone:'+385 42 000 006',email:'wash@example.com',revenue:0,qualified:50,history:['Obavljen prvi poziv','Kupac zainteresiran za testiranje aktivne pjene']}];
const crmParsedStore=new Map();
function readStore(key,fallback){
 try{
  const raw=crmStore.getItem(key);
  if(raw==null)return fallback;
  const cached=crmParsedStore.get(key);
  if(cached?.raw===raw)return cached.value??fallback;
  const value=JSON.parse(raw);
  crmParsedStore.set(key,{raw,value});
  return value??fallback;
 }catch{return fallback}
}
function crmRequestRender(){if(!window.crmBooting)return render()}

let cart=readStore('tracto_demo_cart',[]),leads=readStore('tracto_demo_leads',window.TRACTO_IMPORTED_LEADS||(window.crmDemo?.enabled===false?[]:seedLeads.map(record=>({...record,demoScenario:'legacy-demo-leads-v1'})))),orders=readStore('tracto_demo_orders',[]),activities=readStore('tracto_demo_activities',[]),rules=readStore('tracto_demo_rules',{callDays:30,quoteDays:3,newDays:1});
let selectedFilter='all',search='',crmSearch='',leadFilter='all';
function save(){crmStore.setItem('tracto_demo_cart',JSON.stringify(cart));crmStore.setItem('tracto_demo_leads',JSON.stringify(leads));crmStore.setItem('tracto_demo_orders',JSON.stringify(orders));crmStore.setItem('tracto_demo_activities',JSON.stringify(activities));crmStore.setItem('tracto_demo_rules',JSON.stringify(rules))}
function toast(msg,kind){msg=location.hash.startsWith('#crm')?crmText(msg):translateText(msg);if(window.TractoNotifications)return window.TractoNotifications.show(msg,kind);const el=$('#toast');el.textContent=msg;el.classList.add('toast');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>el.classList.remove('toast'),3200)}
function logo(){return '<span class="logo logo-original"><img src="assets/logos/tracto-official.svg" alt="TRACTO" width="1727" height="554"></span>'}
function brandLogo(brand,cls=''){const files={'TRACLAB':'traclab','TRACLEAN':'traclean','SPARE PARTS':'spare-parts','SHINE ART':'shine-art'};const file=files[String(brand).toUpperCase()];return file?`<img class="brand-logo ${cls}" src="assets/logos/${file}${file==='shine-art'?'-light':'-official'}.svg" alt="${esc(brand)}" width="600" height="400">`:esc(brand)}
function cartCount(){return cart.reduce((s,x)=>s+x.qty,0)}
function shopHeader(){return `<div class="demo"><span>PROBNA VERZIJA · KATALOG S TRACTO.HR</span><a href="#crm">Otvori CRM pregled ↗</a></div><div class="utility"><span>Your challenge, our solution.</span><span>Profesionalna rješenja za vaše poslovanje &nbsp; · &nbsp; HR / EUR</span></div><header class="wrap mainhead"><a href="#home" aria-label="Tracto početna">${logo()}</a><form id="shopsearch" class="searchbox">${icon('search')}<input name="q" aria-label="Pretraži proizvode" placeholder="Pretraži proizvode, šifre ili brendove…" value="${esc(search)}"></form><div class="headlinks">${languageSwitcher()}<a href="#crm" class="headlink">${icon('user')}<span class="label">B2B / CRM pregled</span></a><button class="headlink" data-action="cart" aria-label="Otvori košaricu"><span class="bag">${icon('cart')}<span class="count">${cartCount()}</span></span><span class="label">Košarica</span></button></div></header><nav class="nav"><div class="wrap navinner"><a class="all" href="#catalog">${icon('menu')} Sve kategorije</a>${categories.map(c=>`<a href="#catalog/${c.id}">${c.name}</a>`).join('')}<a href="#home-brands">Naši brendovi</a><a href="#crm" class="crm-entry">CRM pregled ↗</a></div></nav>`}
function footer(){return `<footer class="footer"><div class="wrap"><a href="#home">${logo()}</a><p>Autopraonice &nbsp; / &nbsp; HoReCa &nbsp; / &nbsp; Rezervni dijelovi &nbsp; / &nbsp; Krpe i pomagala</p><p>© TRACTO · Probna verzija</p></div></footer>`}
const crmProductTaxonomy = label => location.hash.startsWith('#crm') && typeof crmCatalogTaxonomyLabel==='function'
 ? crmCatalogTaxonomyLabel(label) : label;
function erpStockLabel(product){
 const label=(hr,en)=>window.TractoCrmLanguage?.current()==='en'?en:hr;
 if(!product.erp?.length)return '';
 const inactive=product.erp.some(x=>x.name==='status'&&x.value==='inactive');
 const qty=product.erpStock;
 return 'e-računi · '+(inactive?label('Neaktivan','Inactive')+' · ':'')+
   (Number.isFinite(qty)?label('Zaliha ','Stock ')+qty+' '+(product.unit||''):label('Zaliha nepoznata','Stock unknown'));
}
function erpProductDetails(p){
 if(!p.erp?.length)return '';
 const label=(hr,en)=>window.TractoCrmLanguage?.current()==='en'?en:hr;
 const value=name=>p.erp.find(field=>field.name===name)?.value;
 const purchase=value('purchasePrice');
 return `<div class="erp-details"><strong>${esc(erpStockLabel(p))}</strong>
  ${p.erpStockAt?`<small>${label('Stanje od','As of')} ${esc(new Date(p.erpStockAt).toLocaleString(label('hr-HR','en-IE')))}</small>`:''}
  ${purchase?`<p>${label('Nabavna cijena','Purchase price')} · ${esc(purchase)} ${esc(value('currency'))}</p>`:''}
  ${value('barCode')?`<p>EAN · ${esc(value('barCode'))}</p>`:''}
  ${p.previousSkus?.length?`<p>${label('Prethodne šifre','Previous codes')} · ${esc(p.previousSkus.join(', '))}</p>`:''}</div>`;
}
function productCard(p){const image=catalogPhoto(p)||'assets/scene-3.jpg';return crmUi`<article class="product"><span class="tag">${esc(p.brand)}</span><button class="prod-image product-open" data-action="product" data-id="${p.id}"><img src="${esc(image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.style.display='none'"></button><p class="pbrand">${esc(p.subcategory?crmProductTaxonomy(p.subcategory):p.brand)}</p><h3><button class="product-name" data-action="product" data-id="${p.id}">${esc(p.name)}</button></h3><p class="meta">Šifra: ${esc(p.sku||'—')}${p.variants?.length>1?' · '+p.variants.length+' '+crmText('varijante'):''}</p><div class="prodfooter"><div class="price">${p.price!=null?money(p.price):crmText('Na upit')}<small>${p.erp?.length?esc(erpStockLabel(p)):p.source?crmText('Cijena s tracto.hr · 28.10.2026.'):'CRM'}</small></div><button class="add" data-action="${p.variants?.length>1||p.price==null?'product':'add'}" data-id="${p.id}" aria-label="${esc(crmText(p.variants?.length>1?'Odaberi varijantu':p.price==null?'Pregledaj':'Dodaj'))} ${esc(p.name)}">${p.price==null?'↗':'+'}</button></div></article>`}
function renderHome(){return `${shopHeader()}<main><section class="hero"><img src="assets/scene-1.jpg" alt="Profesionalno pranje automobila"><video id="hero-video" muted autoplay loop playsinline preload="metadata" poster="assets/scene-1.jpg" aria-label="Tracto video koncept"><source src="assets/tracto-film.mp4" type="video/mp4"></video><div class="wrap herocontent"><div class="eyebrow">TRACTO · THE CLEANEST CHOICE</div><h1>Profesionalna čistoća.<br><em>Bez kompromisa.</em></h1><p>Sve za vaše poslovanje. Od kemije za profesionalno pranje do pouzdanih dijelova i pomagala.</p><div class="buttons"><a class="btn" href="#catalog">Istraži ponudu ${icon('arrow')}</a><button class="btn outline" data-action="b2b">Postani B2B partner ↗</button></div></div><div class="herofloor"><span>ČETIRI BRENDA. JEDAN PARTNER.</span><button class="video-toggle" data-action="video" aria-label="Pauziraj video">Ⅱ</button></div></section><div class="wrap"><section class="benefits"><div>${icon('box')}<span>Rješenja za profesionalce<small>Kemija, dijelovi i oprema na jednom mjestu</small></span></div><div>${icon('people')}<span>Partner vašem poslovanju<small>Pomoć pri odabiru odgovarajućeg proizvoda</small></span></div><div>${icon('file')}<span>Ponuda prema vašim potrebama<small>Pošaljite nam B2B upit</small></span></div></section><section class="section"><div class="sectiontop"><div><p class="kicker">PRONAĐITE SVOJE RJEŠENJE</p><h2>Što treba vašem poslovanju?</h2></div><a href="#catalog" class="textlink">Sve kategorije →</a></div><div class="categories">${categories.map(c=>`<a class="category" href="#catalog/${c.id}"><img src="assets/${c.img}" alt="${c.name}" loading="lazy"><div class="cattext"><h3>${c.name}</h3><p>${c.desc}</p></div><span class="catarr">↗</span></a>`).join('')}</div></section><section class="brands" id="brands"><p>Kupujte po brendu</p>${categories.map((c,i)=>`<a class="brandtile" href="#catalog/${c.id}"><span class="brand-art">${brandLogo(c.brand)}</span><small>${['Autopraonice','Profesionalna higijena','Dijelovi za autopraonice','Mikrofibre i pomagala'][i]}</small></a>`).join('')}</section><section class="section"><div class="sectiontop"><div><p class="kicker">ISTRAŽITE ASORTIMAN</p><h2>Za svaki zadatak, pravi proizvod.</h2></div><a href="#catalog" class="textlink">Pogledaj cijelu ponudu →</a></div><div class="products">${categories.map(c=>products.find(p=>p.cat===c.id)).filter(Boolean).map(productCard).join('')}</div><p class="note">Katalog je preuzet s tracto.hr. Cijene i dostupnost provjeravaju se na izvornom webu; probne narudžbe se ne šalju.</p></section><section class="b2b"><div class="b2bcopy"><div class="eyebrow">ZA POSLOVNE KUPCE</div><h2>Vaš posao.<br>Naša podrška.</h2><p>Odabir proizvoda, dogovorene ponude i jednostavno naručivanje. Razgovarajmo o potrebama vašeg poslovanja.</p><div class="buttons"><button class="btn" data-action="b2b">Zatražite ponudu ${icon('arrow')}</button></div></div><div class="b2bimage" role="img" aria-label="Komponente za autopraonice"></div></section></div></main>${footer()}`}
function renderCatalog(){selectedFilter=location.hash.split('/')[1]||'all';return `${shopHeader()}<main class="wrap"><div class="catalogheader"><p class="breadcrumb"><a href="#home">Početna</a> / Katalog</p><h1>${esc(catalogCategories().find(c=>c.id===selectedFilter)?.name||'Svi proizvodi')}</h1><p class="note">Javni katalog Tracto · proizvodi, šifre, opisi, slike i varijante</p></div>${catalogBody(false)}<p class="note" style="margin:25px 0 60px">Preuzeto s tracto.hr 28.10.2026. · Zalihe i cijene nisu povezane uživo. Probna narudžba ne šalje se u e-racune.</p></main>${footer()}`}
const crmNav=[['crm','grid','Dashboard'],['crm/calls','phone','Moji pozivi'],['crm/leads','people','Potencijalni kupci i kupci'],['crm/qualification','target','Kvalifikacija'],['crm/orders','file','Narudžbe'],['crm/products','box','Proizvodi'],['crm/campaigns','chart','Kampanje'],['crm/settings','settings','Pravila i postavke']];
function crmShell(content){const route=location.hash.slice(1);return crmUi`<div class="crm"><aside class="sidebar"><a class="crmlogo" href="#crm" aria-label="TRACTO CRM"><img src="assets/logos/tracto-official-dark.svg" alt="TRACTO" width="1727" height="554"><span>CRM</span></a><p class="navcaption">RADNI PROSTOR</p>${crmNav.map(([r,i,t])=>crmUi`<a href="#${r}" class="sidelink ${route===r?'active':''}">${icon(i)}<span class="navtext">${t}</span>${r==='crm/calls'?crmUi`<span class="sidenum">${leads.filter(l=>!l.done).length}</span>`:''}</a>`).join('')}<div class="sidebottom"><a href="#home" class="sidelink">${icon('logout')}<span class="navtext">Otvori webshop ↗</span></a><div class="sideprofile"><span class="avatar">VT</span><div><strong>Vedran Teški</strong><small>Upravljački pregled · demo</small></div></div></div></aside><div class="crmarea"><header class="crmbar"><form class="searchbox" id="crmsearch">${icon('search')}<input name="q" value="${esc(crmSearch)}" placeholder="Pretraži kupce i potencijalne kupce…" aria-label="Pretraži kupce i potencijalne kupce"></form><div class="right"><a href="#home">Webshop ↗</a><span>Probni radni prostor</span><span class="avatar">VT</span></div></header><main class="crmcontent"><div class="crmdemo">OGLEDNI PODACI · Promjene se spremaju samo u ovom pregledniku · e-racuni nisu povezani</div>${content}</main></div></div>`}
function heading(title,desc,action='newlead',label='Novi potencijalni kupac'){return crmUi`<div class="crmheading"><div><h1>${title}</h1><p>${desc}</p></div><button class="btn blue" data-action="${action}">+ ${crmText(label)}</button></div>`}
const priorityColor=l=>l.priority==='Visok'?'red':l.priority==='Srednji'?'amber':'green';
function leadRows(list){return list.map(l=>crmUi`<tr><td><span class="pill ${l.done?'gray':priorityColor(l)}">${crmText(l.done?'Odrađeno':l.priority)}</span></td><td>${typeof crmStage==='function'&&crmStage(l)==='customer'?crmUi`<a class="companylink" href="#crm/partner/${esc(l.id)}">${esc(l.name)}</a>`:crmUi`<button class="companylink" data-action="detail" data-id="${esc(l.id)}">${esc(l.name)}</button>`}<span class="companysub">${esc(l.person)}</span></td><td>${esc(l.segment)}<span class="companysub">${esc(l.region)}</span></td><td><div class="reason">${esc(l.done?crmText('Poziv evidentiran · novi korak spremljen'):l.reason)}</div></td><td><span class="pill ${l.status==='Novi'?'blue':l.status==='Kupac'?'green':'amber'}">${esc(l.status)}</span></td><td><button class="callbtn" data-action="call" data-id="${l.id}">${icon('phone')} ${l.done?'Novi zapis':'Zabilježi poziv'}</button></td></tr>`).join('')}
function leadsTable(list,title='Prioriteti za kontakt',exportScope){return crmUi`<section class="card tablecard"><div class="cardhead"><h2>${crmText(title)} <span class="pill blue">${list.length}</span></h2><a href="#crm/leads">Svi kupci →</a></div>${exportScope?window.TractoSpreadsheets?.partnerPanel(list,exportScope)||'':''}<div class="tablewrap"><table><thead><tr><th>Prioritet</th><th>Tvrtka / kontakt</th><th>Segment / regija</th><th>Zašto kontaktirati</th><th>Status</th><th>Sljedeća radnja</th></tr></thead><tbody>${leadRows(list)||crmUi`<tr><td colspan="6">Nema kupaca za odabrani prikaz.</td></tr>`}</tbody></table></div></section>`}
function dashboard(){const orderTotal=orders.reduce((n,o)=>n+o.total,0);return heading(crmText('Dobar dan, Vedrane 👋'),crmText('Pregled prodaje i aktivnosti vašeg tima.'),'neworder',crmText('Nova narudžba'))+crmUi`<div class="metrics">${[['people','Aktivni potencijalni kupci',leads.filter(l=>l.status!=='Kupac').length,'Potencijalni kupci u obradi'],['phone','Pozivi za danas',leads.filter(l=>!l.done).length,`${leads.filter(l=>l.done).length} odrađenih kontakata`],['file','Narudžbe u ovoj probi',orders.length,'Otvorite pregled narudžbi'],['chart','Naručeno u ovoj probi',money(orderTotal),'Odvojeno od fakturirane prodaje']].map(([ic,t,n,d])=>crmUi`<section class="metric"><div class="metricicon">${icon(ic)}</div><small>${t}</small><h2>${n}</h2><p class="trend">${d}</p></section>`).join('')}</div><div class="crmgrid"><section class="card"><div class="cardhead"><h2>Prodaja po mjesecima</h2><small>Ogledni prikaz · 2026.</small></div><div class="chartlegend"><span><i class="dot"></i>Fakturirano · primjer</span><span><i class="dot" style="background:#a6d2ff"></i>Prethodno razdoblje · primjer</span></div><div class="bar-chart">${[38,47,42,58,53,69,61,78,72,85,91,100].map((v,i)=>crmUi`<div class="barcol" style="height:${v}%"><span class="barlabel">${['Sij','Velj','Ožu','Tra','Svi','Lip','Srp','Kol','Ruj','Lis','Stu','Pro'][i]}</span></div>`).join('')}</div><div class="chartfoot"><span>Graf sadrži ilustrativne vrijednosti</span><strong>e-racuni: nepovezano</strong></div></section><section class="card"><div class="cardhead"><h2>Prodajni lijevak</h2><a href="#crm/leads">Pregled potencijalnih kupaca →</a></div><div class="pipeline">${[['Novi potencijalni kupci',leads.filter(l=>l.status==='Novi').length,100,'#3588ed'],['Kontaktirani',leads.filter(l=>l.status==='Kontaktiran').length,88,'#46b8ce'],['Ponuda',leads.filter(l=>l.status==='Ponuda').length,74,'#efbf58'],['Kupci',leads.filter(l=>l.status==='Kupac').length,60,'#56bea0']].map(([t,n,w,c])=>crmUi`<div class="pipestep"><div class="pipebar" style="width:${w}%;background:${c}">${t}<strong>${n}</strong></div></div>`).join('')}</div><p class="badgeinfo">Statusi iz ogledne baze kupaca</p></section></div>${leadsTable(leads.filter(l=>!l.done).slice(0,4),'Koga treba kontaktirati danas')}<div class="crmgrid"><section class="card"><div class="cardhead"><h2>Dnevni plan</h2><a href="#crm/calls">Otvori moje pozive →</a></div><div class="taskrow"><span class="tasktime">09:00</span><div><strong>Pozivi i ponovna javljanja</strong><p>Prvo obradite dogovorene termine i nove upite</p></div><span class="pill blue">Prodaja</span></div><div class="taskrow"><span class="tasktime">11:00</span><div><strong>Sastanci i posjeti kupcima</strong><p>Pripremite kvalifikaciju i povijest kupnje</p></div><span class="pill green">Teren</span></div><div class="taskrow"><span class="tasktime">16:00</span><div><strong>Obrada aktivnosti i plan za sutra</strong><p>Ažurirajte ishode poziva i sljedeće korake</p></div><span class="pill amber">CRM</span></div></section><section class="card"><div class="cardhead"><h2>Posljednje aktivnosti</h2><small>Ovaj preglednik</small></div>${activities.length?activities.slice(0,4).map(a=>crmUi`<div class="activity">${esc(a.text)}<small>${esc(a.date)}</small></div>`).join(''):crmUi`<div class="activity">Probni radni prostor spreman za pregled<small>Zabilježite poziv ili izradite oglednu narudžbu</small></div><div class="activity">Učitani ogledni kupci i katalog<small>Podaci služe za isprobavanje načina rada</small></div>`}</section></div>`}
function renderLeads(calls=false){const list=leads.filter(l=>(!calls||!l.done)&&(leadFilter==='all'||l.priority===leadFilter)&&(!crmSearch||`${l.name} ${l.person} ${l.segment}`.toLowerCase().includes(crmSearch.toLowerCase())));return heading(crmText(calls?'Moji pozivi danas':'Potencijalni kupci i kupci'),crmText(calls?'Jasan sljedeći korak za svakog kupca, poredan po prioritetu.':'Kontakti, kvalifikacija i povijest suradnje na jednom mjestu.'))+crmUi`<div class="crmfilters">${[['all','Svi prioriteti'],['Visok','Visok prioritet'],['Srednji','Srednji prioritet'],['Nizak','Nizak prioritet']].map(([v,t])=>crmUi`<button class="filter ${leadFilter===v?'active':''}" data-action="leadfilter" data-value="${v}">${t}</button>`).join('')}</div>${leadsTable(list,calls?'Lista za kontakt':'Baza kupaca',calls?null:'leads')}${calls?crmUi`<p class="note">Ova proba prikazuje ogledne razloge prioriteta. U postavkama možete spremiti željene intervale; automatski izračun prema stvarnim kupnjama dodajemo uz povezivanje podataka.</p>`:''}`}
function renderOrders(){return heading(crmText('Narudžbe kupaca'),crmText('Narudžbe iz webshopa i CRM-a na jednom mjestu.'),'neworder',crmText('Nova narudžba'))+crmUi`<div class="successbox">Prijenos u e-racune nije uključen. Ovdje možete isprobati unos i pregled oglednih narudžbi; stvarni dokumenti se ne izrađuju.</div><section class="card tablecard"><div class="tablewrap"><table><thead><tr><th>Broj</th><th>Kupac</th><th>Datum</th><th>Izvor</th><th>Naručeno prema cijenama s weba</th><th>Prijenos u e-racune</th><th></th></tr></thead><tbody>${orders.length?orders.map(o=>crmUi`<tr><td><strong>${esc(o.id)}</strong></td><td>${esc(o.customer)}</td><td>${esc(o.date)}</td><td>${esc(o.source)}</td><td>${money(o.total)}</td><td><span class="pill gray">Nije povezano</span></td><td><button class="companylink" data-action="orderdetail" data-id="${esc(o.id)}">Pregled →</button></td></tr>`).join(''):crmUi`<tr><td colspan="7" class="empty">Još nema oglednih narudžbi. Izradite prvu iz CRM-a ili webshop košarice.</td></tr>`}</tbody></table></div></section>`}
function renderQualification(){return heading(crmText('Kvalifikacija kupca'),crmText('Upitnik se učitava…'))}
function renderSettings(){
 const language=window.TractoCrmLanguage;
 const googleLinked=window.crmGoogleSsoLinked;
 const settingsHeading=heading(language.span('Pravila i postavke'),language.span('Integracije i pravila prodajnog kontakta.'),'newlead',language.span('Novi potencijalni kupac'));
 const intervals=[
  ['callDays','Redoviti kontakt s kupcem','Broj dana od prethodnog kontakta','Interval kontakta u danima',365],
  ['quoteDays','Ponovno javljanje nakon ponude','Broj radnih dana nakon slanja','Interval nakon ponude',60],
  ['newDays','Prvi kontakt za novi upit','Željeni rok obrade novog potencijalnog kupca','Rok za novi upit',30],
 ];
 return crmUi`<div ${language.region()}>${settingsHeading}</div>`+language.panel()+(window.TractoCrmAppearance?.panel() || '')+
  (window.crmGoogleSsoConfigured ? crmUi`<section class="card partner-card-section" ${language.region()} aria-labelledby="crm-google-settings-heading">
    <h2 id="crm-google-settings-heading">${language.span('Google prijava')}</h2>
    <p>${language.span(googleLinked ? 'Google račun je povezan.' : 'Google račun nije povezan.')}</p>
    <a class="btn soft" href="/auth/google/settings">${language.span(googleLinked ? 'Upravljaj Google vezom' : 'Poveži Google račun')}</a>
  </section>` : '')+
  (window.TractoERacuniAdmin?.panel() || '')+(window.TractoExports?.panel() || '')+
  crmUi`<section class="card" ${language.region()}>
    <div class="cardhead"><h2>${language.span('Pravila prioriteta')}</h2>
      <span class="pill amber">${language.span('Postavke za buduće povezivanje')}</span></div>
    <form id="rules">
      ${intervals.map(([name,label,description,inputLabel,max])=>crmUi`<label class="ruleitem">
        <div><strong>${language.span(label)}</strong><small>${language.span(description)}</small></div>
        <input ${language.attr('aria-label',inputLabel)} name="${name}" type="number" min="1" max="${max}" value="${rules[name]}" required>
        ${language.span('dana')}
      </label>`).join('')}
      <button class="btn blue" style="margin-top:20px">${language.span('Spremi postavke')}</button>
      <p class="note">${language.span('Intervali se spremaju u CRM bazu.')}</p>
    </form>
  </section>`;
}
function renderCampaigns(){return heading(crmText('Kampanje i akcije'),crmText('Planiranje ponude po brendu i segmentu.'),'campaign',crmText('Nova kampanja'))+crmUi`<section class="card"><span class="pill blue">Ogledna kampanja</span><h2 style="margin:15px 0;font-size:22px">Pripremite autopraonicu za sezonu</h2><p class="note">TracLab · aktivna pjena i prateća pomagala · ciljana skupina: autopraonice</p><div class="buttons"><a class="btn blue" href="#crm/leads">Odaberi kupce →</a><a class="btn soft" href="#catalog/auto">Pregled proizvoda</a></div><p class="note">Kampanja je primjer. Slanje poruka i stvarni popusti nisu aktivirani.</p></section>`}
function render(){selectCatalogLanguage();closeOverlay();const hash=/^#crm(?:\/|$)/.test(location.hash)?location.hash:'#crm';if(hash.startsWith('#crm')){const route=hash.slice(1);let inner=route==='crm'?dashboard():route==='crm/calls'?renderLeads(true):route==='crm/leads'?renderLeads():route==='crm/orders'?renderOrders():route==='crm/qualification'?renderQualification():route==='crm/settings'?renderSettings():route==='crm/products'?heading(crmText('Proizvodi i brendovi'),crmText('Katalog proizvoda s tracto.hr'),'neworder',crmText('Nova narudžba'))+renderCrmCatalog():renderCampaigns();$('#app').innerHTML=crmShell(inner);document.title='TRACTO CRM — '+crmText(crmNav.find(n=>'#'+n[0]===hash)?.[2]||'Pregled')}else{$('#app').innerHTML=hash.startsWith('#catalog')?renderCatalog():renderHome();document.title='TRACTO — Profesionalna rješenja za čistoću';if(hash==='#home-brands')setTimeout(()=>$('#brands')?.scrollIntoView({behavior:'smooth'}),10);const video=$('#hero-video');if(video&&matchMedia('(prefers-reduced-motion: reduce)').matches){video.pause();const b=$('[data-action="video"]');if(b){b.textContent='▶';b.setAttribute('aria-label','Pokreni video')}}}translateShopUI($('#app'));if(isEnglishShop())document.title='TRACTO — Professional cleaning solutions';document.querySelector('meta[name=description]').content=isEnglishShop()?'Professional car wash chemicals, HoReCa cleaning products, spare parts and accessories. Tracto webshop and CRM preview.':'Probna verzija Tracto webshopa i CRM-a. Rješenja za autopraonice, HoReCa, rezervni dijelovi i pomagala za čišćenje.';window.scrollTo(0,0)}
let overlayOverflow;
function openOverlay(title,body,center=false) {
 const dialog=$('#crm-overlay-dialog');
 const notifications=$('#crm-global-notifications');
 dialog.lang=isEnglishShop()?'en':window.TractoCrmLanguage?.current()||'hr';
 dialog.setAttribute('aria-label',title);
 dialog.innerHTML=crmUi`<div class="scrim ${center?'modalcenter':''}">
   <section class="drawer"><div class="drawerhead"><h2>${title}</h2>
   <button type="button" class="close" data-action="close" aria-label="Zatvori" autofocus>×</button></div>${body}</section></div>`;
 if (notifications) dialog.append(notifications);
 translateShopUI(dialog);
 if (dialog.open) {
   dialog.querySelector('.close').focus({preventScroll:true});
 } else {
   overlayOverflow=document.body.style.overflow;
   document.body.style.overflow='hidden';
   dialog.showModal();
 }
}
function closeOverlay() {
 const dialog=$('#crm-overlay-dialog');
 if (!dialog.open) return;
 dialog.close();
 const notifications=dialog.querySelector('#crm-global-notifications');
 if (notifications) $('#crm-global-search').after(notifications);
 dialog.replaceChildren();
 document.body.style.overflow=overlayOverflow;
}
function addCart(id,qty=1){const chosen=findProduct(id);if(!chosen||chosen.price==null){showProduct(id);return;}const item=cart.find(c=>c.id===id);if(item)item.qty+=qty;else cart.push({id,qty});save();document.querySelectorAll('.count').forEach(c=>c.textContent=cartCount());toast(crmText('Proizvod je dodan u košaricu'))}
function cartTotal(){return cart.reduce((s,c)=>s+findProduct(c.id).price*c.qty,0)}
function showCart(){openOverlay('Vaša košarica',cart.length?`${cart.map(c=>{let p=findProduct(c.id);return `<div class="cartitem"><img src="assets/${p.img}" alt=""><div><h3>${p.name}</h3><small>${esc(p.sku||'')} · ${money(p.price)}</small><div class="qty"><button data-action="qty" data-id="${p.id}" data-delta="-1" aria-label="Smanji količinu">−</button><span>${c.qty}</span><button data-action="qty" data-id="${p.id}" data-delta="1" aria-label="Povećaj količinu">+</button></div></div></div>`}).join('')}<div class="total"><span>Ukupno prema cijenama s weba</span><span>${money(cartTotal())}</span></div><button class="btn dark full" data-action="checkout">Izradi oglednu narudžbu →</button><p class="note">Probna košarica. Nema plaćanja ni slanja stvarne narudžbe.</p>`:'<p class="empty">Košarica je prazna.</p><a class="btn full" href="#catalog">Istraži proizvode →</a>')}
function checkout(){openOverlay('Ogledna narudžba',`<p class="note">Ovu narudžbu vidjet ćete u CRM pregledu. Ne šalje se u e-racune.</p><form id="checkout"><label class="field">Tvrtka / kupac<input name="customer" placeholder="Naziv vaše tvrtke" required maxlength="100"></label><label class="field">Kontakt e-mail<input type="email" name="email" placeholder="ime@tvrtka.hr" required maxlength="100"></label><div class="total"><span>Ukupno prema cijenama s weba</span><span>${money(cartTotal())}</span></div><button class="btn full">Spremi oglednu narudžbu</button></form>`)}
function detail(id){let l=leads.find(l=>l.id===id);openOverlay(crmText('Kartica kupca'),crmUi`<div class="detailhero"><span class="avatar">${esc(l.name.split(' ').map(x=>x[0]).slice(0,2).join(''))}</span><div><h2>${esc(l.name)}</h2><p>${esc(l.segment)} · ${esc(l.region)}</p></div></div><span class="pill ${priorityColor(l)}">${l.priority} prioritet</span> <span class="pill blue">${esc(l.status)}</span><p class="detaillabel">Kontakt osoba</p><p class="detailvalue">${esc(l.person)}</p><p class="detaillabel">Telefon / e-mail · ogledni podaci</p><p class="detailvalue">${esc(l.phone)}<br>${esc(l.email)}</p><p class="detaillabel">Sljedeći korak</p><p class="detailvalue">${esc(l.reason)}</p><p class="detaillabel">Kvalificiranost · ogledni prikaz</p><div class="progress"><div style="width:${l.qualified}%"></div></div><p class="note">${l.qualified}% podataka · <a href="#crm/qualification">Otvori kvalifikaciju →</a></p><div class="buttons"><button class="btn blue small" data-action="call" data-id="${id}">Zabilježi poziv</button><button class="btn soft small" data-action="neworder" data-id="${id}">Nova narudžba</button></div><h3 style="font-size:13px;margin:28px 0 18px">Povijest suradnje</h3>${l.history.map(t=>crmUi`<div class="timeline-item">${esc(t)}<small>Ogledna povijest / zapis iz ove probe</small></div>`).join('')}`)}
function call(id) {
  const record = leads.find(lead => lead.id === id);
  if (!record) return;
  openOverlay(crmText('Zabilježi poziv'), crmUi`<p class="note"><strong>${esc(record.name)}</strong> · ${esc(record.person)}<br>Ogledni telefonski broj: ${esc(record.phone)}</p>
    <form id="callform" data-id="${id}">
      <fieldset class="crm-call-fields" data-crm-call-fields aria-label="Podaci o pozivu">
        <label class="field">Vrsta poziva<select name="type"><option>Ponovno javljanje</option><option>Hladni poziv</option><option>Topli kontakt</option></select></label>
        <label class="field">Ishod<select name="outcome" required><option>Zainteresiran</option><option>Treba ponudu</option><option>Dogovorena narudžba</option><option>Nije se javio</option><option>Odbio</option></select></label>
        <label class="field">Bilješka<textarea name="note" placeholder="Što je dogovoreno?" required maxlength="1000"></textarea></label>
        <label class="field">Sljedeći kontakt<input type="date" name="next" required min="${new Date().toISOString().slice(0,10)}"></label>
      </fieldset>
      <p class="team-error" role="alert"></p>
      <button type="submit" class="btn blue full">Spremi ishod i sljedeći korak</button>
    </form>`, true);
  const form = $('#callform');
  crmBindCallSubmit(form, data => {
    const lead = leads.find(entry => entry.id === id);
    if (!lead || !data.note.trim()) return;
    const process = window.TractoSalesProcess;
    if (process && !process.applyCall(lead,data)) return;

    lead.done = true;
    lead.lastLoggedCallDay = window.TractoPurchasePriority?.today() || new Date().toISOString().slice(0,10);
    lead.last = 'Danas';
    if (!process) {
      lead.reason = `Ponovno kontaktirati ${new Date(data.next+'T12:00:00').toLocaleDateString('hr-HR')}`;
      lead.nextDate = data.next;
    }
    lead.history = [`${data.type} · ${data.outcome}: ${data.note}`,...(Array.isArray(lead.history) ? lead.history : [])];
    if (window.crmStage?.(lead) === 'lead') {
      if (data.outcome === 'Treba ponudu') lead.status = 'Ponuda';
      if (data.outcome === 'Zainteresiran') lead.status = 'Kontaktiran';
    }
    activities.unshift({text:`${lead.name} · ${data.outcome}`,date:new Date().toLocaleString('hr-HR')});
    crmStore.setItem('tracto_demo_leads',JSON.stringify(leads));
    crmStore.setItem('tracto_demo_activities',JSON.stringify(activities));
    if (form.dataset.crmCampaign) window.TractoCampaigns?.complete(form.dataset.crmCampaign,lead.id,data.outcome);
    return lead.nextDate ? 'Ishod poziva i sljedeći kontakt spremljeni.' : 'Ishod poziva je spremljen.';
  }, crmRequestRender);
}
function newLead(){openOverlay(crmText('Novi potencijalni kupac'),crmUi`<form id="newlead"><label class="field">Naziv tvrtke<input name="name" required maxlength="100"></label><label class="field">Kontakt osoba<input name="person" required maxlength="100"></label>${crmGroupFields()}${window.crmLeadProfileFields?.()||''}<label class="field">Grad / mjesto<input name="region" required maxlength="100"></label>${crmRegionFields()}<label class="field">Telefon<input name="phone" type="tel" maxlength="40"></label><label class="field">E-mail<input name="email" type="email" maxlength="100"></label><button class="btn blue full">Spremi oglednog potencijalnog kupca</button></form>`,true);document.querySelector('#overlay .scrim')?.classList.add('new-lead-modal')}
function newOrder(id){orderDraft=[];openOverlay(crmText('Nova narudžba kupca'),crmUi`<p class="note">Odaberite artikle iz uvezenog kataloga. Ovo je probna narudžba, bez slanja u e-racune.</p><form id="neworder"><label class="field">Kupac<select name="customer">${leads.map(l=>crmUi`<option value="${l.id}" ${l.id===id?'selected':''}>${esc(l.name)}${l.tabidooId?' · Tabidoo #'+esc(l.tabidooId):''}</option>`).join('')}</select></label><label class="field">Pretraži artikle<input id="order-product-search" placeholder="Naziv, šifra ili brend…" autocomplete="off"></label><div id="order-product-results"></div><div id="order-draft-lines"></div><button class="btn blue full" style="margin-top:20px">Spremi oglednu narudžbu</button></form>`);updateOrderResults('')}
function addOrder(customer,items,source){const order={id:'DEMO-'+String(orders.length+1).padStart(4,'0'),customer,items:items.map(x=>({...x,name:findProduct(x.id).name,price:findProduct(x.id).price})),source,date:new Date().toLocaleDateString('hr-HR'),total:items.reduce((n,x)=>n+findProduct(x.id).price*x.qty,0)};orders.unshift(order);activities.unshift({text:`${order.id} · Nova ogledna narudžba: ${customer}`,date:new Date().toLocaleString('hr-HR')});save();return order}
function b2b(){openOverlay('Postanite B2B partner',`<p class="note">Isprobajte unos upita. U probnoj verziji spremamo ga kao lead u CRM ovog preglednika, bez slanja poruke.</p><form id="b2b"><label class="field">Tvrtka<input name="company" required maxlength="100"></label><label class="field">Kontakt osoba<input name="person" required maxlength="100"></label><label class="field">E-mail<input name="email" type="email" required maxlength="100"></label><label class="field">Zanima me<select name="segment"><option>Autopraonica</option><option>HoReCa</option><option>Rezervni dijelovi</option><option>Krpe i pomagala</option></select></label><button class="btn full">Spremi ogledni upit →</button></form>`)}

const catalogMeta=window.TRACTO_CATALOG_META||{};
let catalogPage=1,catalogBrand='all',catalogSub='all',orderDraft=[];
const catalogIndex=new Map();
for(const p of products){catalogIndex.set(p.id,p);for(const v of p.variants||[]){if(v.id!==p.id)catalogIndex.set(v.id,{...p,...v,parentId:p.id,variants:p.variants});}}
function findProduct(id){return catalogIndex.get(Number(id))}
const erpCodeFor = product => product.erp?.find?.(field=>field?.name==='productCode')?.value;
const catalogMediaFor = product => window.crmCatalogMedia?.get(erpCodeFor(product)||product.sku) || [];
const catalogFileUrl = file => '/api/crm/catalog-media/' + file.id;
function catalogPhoto(product) {
 if(product.img)return product.img.startsWith('http')?product.img:'assets/'+product.img;
 const image=catalogMediaFor(product).find(file=>file.mimeType.startsWith('image/'));
 return image?catalogFileUrl(image):'';
}
function catalogMediaLinks(product) {
 const files=catalogMediaFor(product);
 return files.length?crmUi`<ul>${files.map(file=>crmUi`<li><a href="${esc(catalogFileUrl(file))}" download style="overflow-wrap:anywhere">${esc(file.fileName)}</a></li>`).join('')}</ul>`:'';
}
function catalogMediaPanel(product) {
 const canImport=window.crmCanManageAccounts&&window.crmERacuniCatalogConfigured&&erpCodeFor(product);
 if(!canImport&&!catalogMediaFor(product).length)return '';
 return crmUi`<section class="partner-card-section" data-catalog-media>
  <h3>${crmText('Slike i privitci')}</h3>
  <div data-catalog-media-links>${catalogMediaLinks(product)}</div>
  ${canImport?crmUi`<button type="button" class="btn soft" data-import-catalog-media="${product.id}">${crmText('Uvezi slike i privitke iz e-računa')}</button>
  <p class="note" role="status" data-catalog-media-status></p>`:''}
 </section>`;
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-import-catalog-media]');
 if(!button||button.getAttribute('aria-disabled')==='true'||!window.crmCanManageAccounts)return;
 const product=findProduct(button.dataset.importCatalogMedia);
 if(!product)return;
 const panel=button.closest('[data-catalog-media]');
 const status=panel.querySelector('[data-catalog-media-status]');
 button.setAttribute('aria-disabled','true');
 status.textContent=crmText('Dohvaćam slike i privitke…');
 try{
  const response=await fetch('/api/admin/e-racuni/catalog-media',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({id:product.id})});
  const result=await response.json();
  if(!response.ok){
   status.textContent=crmText(result.result==='busy'?'Dohvat je u tijeku. Pokušaj ponovno.':'Uvoz slika i privitaka nije uspio.');
   return;
  }
  window.crmCatalogMedia.set(erpCodeFor(product),result.media);
  panel.querySelector('[data-catalog-media-links]').innerHTML=catalogMediaLinks(product);
  const photo=panel.closest('.drawer').querySelector('.product-detail-image');
  const image=catalogPhoto(product);
  if(image&&!photo.querySelector('img')){
   const img=document.createElement('img');
   img.src=image;
   img.alt=product.name;
   photo.append(img);
  }
  status.textContent=result.added?`${crmText('Dodane datoteke')} (${result.added}).`:crmText('Nema novih datoteka.');
  if(result.skipped)status.textContent+=` ${crmText('Preskočene datoteke')} (${result.skipped}).`;
 }catch{
  status.textContent=crmText('Uvoz slika i privitaka nije uspio.');
 }finally{
  button.removeAttribute('aria-disabled');
 }
});
cart=cart.filter(c=>findProduct(c.id)&&findProduct(c.id).price!=null);
function catalogCategories(){return [...categories,...[
 {id:'industry',name:'Industrija'}, {id:'uncategorized',name:'Bez programa'},
].filter(entry=>products.some(product=>product.cat===entry.id))]}
function catalogMatches(product, query) {
  return !query || `${product.name} ${product.brand} ${product.sku} ${product.ean||''} ${product.erp?.find(x=>x.name==='barCode')?.value||''} ${(product.previousSkus||[]).join(' ')} ${(product.variants||[]).map(variant=>[variant.sku,variant.name,variant.ean,...(variant.previousSkus||[]),variant.erp?.find(f=>f.name==='barCode')?.value].join(' ')).join(' ')} ${product.subcategory}`.toLowerCase().includes(query);
}

function catalogBody(){const cat=selectedFilter;const q=search.toLowerCase();const pool=products.filter(p=>cat==='all'||p.cat===cat);const brands=[...new Set(pool.map(p=>p.brand))].sort();const subs=[...new Set(pool.map(p=>p.subcategory).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'hr'));let filtered=pool.filter(p=>(window.tractoFeatureMatch?.(p)??true)&&(catalogBrand==='all'||p.brand===catalogBrand)&&(catalogSub==='all'||p.subcategory===catalogSub)&&catalogMatches(p,q));filtered=window.tractoFeatureSort?.(filtered)||filtered;const pages=Math.max(1,Math.ceil(filtered.length/20));catalogPage=Math.min(catalogPage,pages);return `<div class="catalog-tools"><div class="filters"><button class="filter ${cat==='all'?'active':''}" data-action="catalogcat" data-value="all">Svi proizvodi</button>${catalogCategories().map(c=>`<button class="filter ${cat===c.id?'active':''}" data-action="catalogcat" data-value="${c.id}">${esc(c.name)} <small>${products.filter(p=>p.cat===c.id).length}</small></button>`).join('')}</div><form class="catalog-filter-form" id="catalogfilters"><input name="q" aria-label="Pretraži katalog" placeholder="Naziv, šifra ili brend…" value="${esc(search)}"><select name="brand" aria-label="Filtriraj po brendu"><option value="all">Svi brendovi / proizvođači</option>${brands.map(b=>`<option ${catalogBrand===b?'selected':''}>${esc(b)}</option>`).join('')}</select><select name="subcategory" aria-label="Filtriraj po podkategoriji"><option value="all">Sve podkategorije</option>${subs.map(b=>`<option ${catalogSub===b?'selected':''}>${esc(b)}</option>`).join('')}</select><button class="btn dark small">Pretraži</button></form><div class="catalog-summary"><span>${filtered.length} proizvoda · ukupno ${products.length} u katalogu</span><button class="textlink" data-action="catalogreset">Poništi filtre</button></div></div><div class="products">${filtered.length?filtered.slice((catalogPage-1)*20,catalogPage*20).map(productCard).join(''):'<p class="empty">Nema proizvoda za odabrane filtre.</p>'}</div><div class="pagination"><button class="filter" data-action="catalogpage" data-page="${catalogPage-1}" ${catalogPage===1?'disabled':''}>← Prethodna</button><span>Stranica ${catalogPage} / ${pages}</span><button class="filter" data-action="catalogpage" data-page="${catalogPage+1}" ${catalogPage===pages?'disabled':''}>Sljedeća →</button></div>`}
function showProduct(id){const p=findProduct(id);if(!p)return;const image=catalogPhoto(p);openOverlay(crmText('Detalji proizvoda'),crmUi`<div class="product-detail-image">${image?crmUi`<img src="${esc(image)}" alt="${esc(p.name)}">`:''}</div><div class="detail-brand">${brandLogo(p.brand)}</div><h2 style="font-size:21px;line-height:1.4;margin:14px 0">${esc(p.name)}</h2>${erpProductDetails(p)}${Array.isArray(p.erp)?crmUi`<details><summary>${crmText('Podaci e-računa')}</summary><dl>${p.erp.filter(field=>field?.value||field?.children?.length).map(field=>crmUi`<dt><strong>${esc(field.name)}</strong></dt><dd style="overflow-wrap:anywhere">${esc(field.value||JSON.stringify(field.children))}</dd>`).join('')}</dl></details>`:''}${catalogMediaPanel(p)}${window.TractoCatalogPriceList?.panel(p)||''}<p class="note">${esc((p.categoryPath||[]).map(crmProductTaxonomy).join(' / '))}</p><p style="font-size:13px;line-height:1.8">${esc(p.description||crmText('Opis nije objavljen na izvornom webu.'))}</p><label class="field">${crmText(p.variants?.length>1?'Odaberite varijantu / šifru':'Artikl')}<select id="product-variant">${(p.variants||[p]).map(v=>crmUi`<option value="${v.id}" ${v.id===p.id?'selected':''}>${esc(v.sku||v.name)} · ${v.price!=null?money(v.price):crmText('Cijena na upit')}</option>`).join('')}</select></label>${p.source&&!p.erp?crmUi`<p class="note">Cijene su preuzete s tracto.hr 28.10.2026. Bez provjere zalihe uživo.</p>`:''}<button class="btn full" data-action="addvariant">Dodaj odabrani artikl u probnu košaricu</button>${p.source?crmUi`<a href="${esc(p.source)}" target="_blank" rel="noopener noreferrer" class="source-link">Pogledaj izvorni proizvod na tracto.hr ↗</a>`:''}`)}
function updateOrderResults(q){const pool=[...catalogIndex.values()].filter(p=>p.price!=null&&(!q||`${p.name} ${p.sku} ${p.brand}`.toLowerCase().includes(q.toLowerCase()))).slice(0,8);$('#order-product-results').innerHTML=pool.map(p=>crmUi`<button type="button" class="order-result" data-action="order-add" data-id="${p.id}"><span><strong>${esc(p.name)}</strong><small>${esc(p.sku||p.brand)}</small></span><b>${money(p.price)} ＋</b></button>`).join('')||crmUi`<p class="note">Nema artikala s objavljenom cijenom za ovaj pojam.</p>`}
function renderOrderDraft(){const total=orderDraft.reduce((n,x)=>n+findProduct(x.id).price*x.qty,0);$('#order-draft-lines').innerHTML=orderDraft.length?crmUi`<h3 style="font-size:13px;margin:22px 0 12px">Stavke narudžbe</h3>`+orderDraft.map(x=>{const p=findProduct(x.id);return crmUi`<div class="order-result"><span><strong>${esc(p.name)}</strong><small>${esc(p.sku)}</small></span><input class="draft-qty" data-id="${x.id}" aria-label="Količina ${esc(p.sku)}" type="number" min="1" max="999" value="${x.qty}"><button type="button" data-action="order-remove" data-id="${x.id}" aria-label="Ukloni stavku">×</button></div>`}).join('')+crmUi`<div class="total"><span>Ukupno prema webu</span><span>${money(total)}</span></div>`:''}
document.addEventListener('input',e=>{if(e.target.id==='order-product-search')updateOrderResults(e.target.value);if(e.target.matches('.draft-qty')){const x=orderDraft.find(x=>x.id===Number(e.target.dataset.id));x.qty=Math.min(999,Math.max(1,Number(e.target.value)||1));}});
document.addEventListener('change',e=>{if(e.target.matches('.draft-qty'))renderOrderDraft()});
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action,id=Number(b.dataset.id);if(a==='product')showProduct(id);if(a==='addvariant'){const v=Number($('#product-variant').value),p=findProduct(v);if(p.price==null){toast(crmText('Cijena je na upit. Provjerite izvorni proizvod ili pošaljite B2B upit.'));return}addCart(v);closeOverlay()}if(a==='catalogcat'){catalogPage=1;catalogBrand='all';catalogSub='all';const route=b.dataset.value==='all'?'#catalog':'#catalog/'+b.dataset.value;if(location.hash===route)crmRequestRender();else location.hash=route}if(a==='catalogpage'){catalogPage=Number(b.dataset.page);render()}if(a==='catalogreset'){catalogPage=1;catalogBrand='all';catalogSub='all';search='';render()}if(a==='order-add'){const x=orderDraft.find(x=>x.id===id);if(x)x.qty++;else orderDraft.push({id,qty:1});renderOrderDraft()}if(a==='order-remove'){orderDraft=orderDraft.filter(x=>x.id!==id);renderOrderDraft()}});
document.addEventListener('submit',e=>{if(e.target.id==='catalogfilters'){e.preventDefault();const d=Object.fromEntries(new FormData(e.target));catalogBrand=d.brand;catalogSub=d.subcategory;catalogPage=1;search=d.q.trim();render()}});
function showLegacyCrmOrder(id){
  const o=orders.find(order=>order.id===id);
  if(!o)return;
  openOverlay(o.id,crmUi`<p class="note">${esc(o.customer)} · ${esc(o.date)} · ${esc(o.source)}</p>${o.items.map(x=>crmUi`<div class="orderline"><span>${esc(x.name)} × ${x.qty}</span><strong>${money(x.price*x.qty)}</strong></div>`).join('')}<div class="total"><span>Iznos prema webu</span><span>${money(o.total)}</span></div><span class="pill gray">e-racuni nisu povezani</span>`)
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b){if(e.target.classList.contains('scrim'))closeOverlay();return}const a=b.dataset.action,id=Number(b.dataset.id);if(a==='add')addCart(id);if(a==='cart')showCart();if(a==='close')closeOverlay();if(a==='qty'){cart=cart.map(c=>c.id===id?{...c,qty:c.qty+Number(b.dataset.delta)}:c).filter(c=>c.qty>0);save();showCart();document.querySelectorAll('.count').forEach(c=>c.textContent=cartCount())}if(a==='checkout')checkout();if(a==='detail')detail(id);if(a==='call')call(id);if(a==='newlead')newLead();if(a==='neworder')newOrder(id);if(a==='b2b')b2b();if(a==='leadfilter'){leadFilter=b.dataset.value;render()}if(a==='video'){const v=$('#hero-video');if(v.paused){v.play().catch(()=>toast(crmText('Video trenutačno nije moguće pokrenuti.')));b.textContent='Ⅱ';b.setAttribute('aria-label','Pauziraj video')}else{v.pause();b.textContent='▶';b.setAttribute('aria-label','Pokreni video')}}if(a==='orderdetail')showLegacyCrmOrder(b.dataset.id);if(a==='campaign')openOverlay(crmText('Kampanje — sljedeći korak'),crmUi`<p class="note">U ovoj verziji prikazan je primjer kampanje. Uređivanje kampanja, odabir kupaca i stvarne akcije dodajemo nakon dogovora pravila i uvoza kataloga.</p>`,true);if(a==='recommend-order'){const l=Number(b.dataset.lead),p=Number(b.dataset.product),qty=Number(b.dataset.qty);newOrder(l,p,qty)}});
function searchCrmLeads(query){
  crmSearch=query.trim();
  leadFilter='all';
  if(location.hash==='#crm/leads')crmRequestRender();
  else location.hash='#crm/leads';
}
function crmNormalizeSearch(value){
  return String(value??'').normalize('NFD').toLocaleLowerCase('hr').replace(/\p{M}/gu,'').replace(/đ/g,'d');
}
document.addEventListener('submit',e=>{const f=e.target;if(!f.id)return;e.preventDefault();const d=Object.fromEntries(new FormData(f));if(f.id==='shopsearch'){catalogPage=1;catalogBrand='all';catalogSub='all';search=d.q.trim();if(location.hash==='#catalog')crmRequestRender();else location.hash='#catalog'}if(f.id==='crmsearch')searchCrmLeads(d.q);if(f.id==='checkout'){if(!cart.length)return;const o=addOrder(d.customer,cart,'Webshop');cart=[];save();crmRequestRender();openOverlay(crmText('Narudžba je spremljena'),crmUi`<div class="successbox"><strong>${o.id}</strong><br>${esc(o.customer)} · ${money(o.total)} prema cijenama s weba<br>Ogledna narudžba dostupna je u CRM-u.</div><p class="note">Ništa nije poslano u e-racune i nema obveze plaćanja.</p><a href="#crm/orders" class="btn full">Otvori narudžbe u CRM-u →</a>`,true)}if(f.id==='newlead'){let profile;try{profile=crmReadLeadProfile(d)}catch(error){toast(error.message);return}const {primaryInterest,secondaryInterest,activity1,activity2,activity3,annualPlan,...details}=d;leads.unshift({id:Date.now(),salesProcessOpenedAt:TractoPurchasePriority.today(),...details,...profile,priority:'Visok',reason:'Novi potencijalni kupac · prvi kontakt',status:'Novi',last:'Bez kontakta',revenue:0,qualified:0,history:['Potencijalni kupac dodan u probnom CRM-u']});save();location.hash='#crm/leads';crmRequestRender();toast(crmText('Potencijalni kupac je spremljen u probnu bazu'))}if(f.id==='neworder'){const items=orderDraft.filter(x=>x.qty>0);if(!items.length){toast(crmText('Unesite količinu barem jednog proizvoda'));return}const customer=leads.find(l=>String(l.id)===d.customer);if(!customer){toast(crmText('Odaberite kupca ili potencijalnog kupca za narudžbu.'));return}const o=addOrder(customer.name,items,'CRM',customer.id);location.hash='#crm/orders';crmRequestRender();toast(crmUi`${o.id} spremljena`)}if(f.id==='rules'){rules={callDays:Number(d.callDays),quoteDays:Number(d.quoteDays),newDays:Number(d.newDays)};save();toast(window.TractoCrmLanguage.text('Intervali spremljeni za buduću automatiku'))}if(f.id==='b2b'){leads.unshift({id:Date.now(),name:d.company,person:d.person,segment:d.segment,region:'Nije uneseno',priority:'Visok',reason:'Novi B2B upit iz webshopa',status:'Novi',last:'Bez kontakta',phone:'Nije uneseno',email:d.email,revenue:0,qualified:25,history:['Ogledni B2B upit iz webshopa']});save();openOverlay(crmText('Upit je spremljen'),crmUi`<div class="successbox">${esc(d.company)} je dodan među potencijalne kupce u probnom CRM-u.</div><p class="note">Ovo je probni unos. Upit nije poslan e-mailom.</p><a href="#crm/leads" class="btn full">Pogledaj potencijalne kupce →</a>`,true)}});
$('#crm-overlay-dialog').addEventListener('cancel',event=>{
  event.preventDefault();
  closeOverlay();
});
window.addEventListener('hashchange',()=>{
 const navigation=window.TractoCrmNavigation;
 const previous=navigation?.rememberNavigation();
 if(!/^#crm(?:\/|$)/.test(location.hash))history.replaceState(null,'','#crm');
 catalogPage=1;
 catalogBrand='all';
 catalogSub='all';
 render();
 navigation?.restoreNavigation(previous);
});
crmRequestRender();
