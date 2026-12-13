const crmCatalogHtml = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
const crmCatalogText = window.TractoCrmLanguage?.text ?? (label=>label);
const crmCatalogEnglish = () => window.TractoCrmLanguage?.current() === 'en';
const crmCatalogPagination = (page,pages) => `${crmCatalogText('Stranica')} ${page} / ${pages}`;
const crmCatalogTaxonomy = new Map([
  ['Krpe i Pribor','Cloths & Accessories'],
  ['Ručno pranje','Hand Washing'],
  ['Strojno pranje posuđa','Machine Dishwashing'],
]);
for (const product of window.TRACTO_PRODUCTS || []) {
  const english = window.TRACTO_CATALOG_EN?.[product.id];
  if (!english) continue;
  const labels = [[product.subcategory,english.subcategory]];
  if (product.categoryPath?.length === english.categoryPath?.length) {
    for (const [index,label] of (product.categoryPath || []).entries()) {
      labels.push([label,english.categoryPath[index]]);
    }
  }
  for (const [label,translated] of labels) {
    if (label && translated && !crmCatalogTaxonomy.has(label)) crmCatalogTaxonomy.set(label,translated);
  }
}

function crmCatalogTaxonomyLabel(label) {
  return crmCatalogEnglish() ? crmCatalogTaxonomy.get(label) ?? label : label;
}

const crmCatalogInitial = { source:'all', category:'all', q:'', brand:'all', subcategory:'all', page:1 };
const crmCatalogState = { ...crmCatalogInitial };

const crmCatalogSearchDelay = 250;
let crmCatalogSearchTimer;
let crmCatalogManagementOpen = false;

function catalogSourceRows() {
  const hasErp=p=>p.erp?.length||p.variants?.some(v=>v.erp?.length);
  if(crmCatalogState.source==='all')return [...products.filter(hasErp),...products.filter(p=>!hasErp(p))];
  return [...catalogIndex.values()].filter(p=>Boolean(p.erp?.length)===(crmCatalogState.source==='erp'))
    .map(p=>({...p,variants:[]}));
}
function crmCatalogResults() {
  const {category,q,brand,subcategory} = crmCatalogState;
  const sourceRows=catalogSourceRows();
  const pool = sourceRows.filter(product=>category==='all'||product.cat===category);
  const brands = [...new Set(pool.map(product=>product.brand).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'hr'));
  const subcategories = [...new Set(pool.map(product=>product.subcategory).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'hr'));
  const query = q.trim().toLowerCase();
  const candidates = pool.filter(product=>
    (brand==='all'||product.brand===brand)
    && (subcategory==='all'||product.subcategory===subcategory)
    && catalogMatches(product,query)
  );
  const grid=window.TractoCatalogTable;
  const matches=grid?grid.apply(candidates):candidates;
  const size=grid?.size()||20;
  const pages = Math.max(1,Math.ceil(matches.length/size));
  const page = Math.min(crmCatalogState.page,pages);
  const rows=matches.slice((page-1)*size,page*size);
  const count = crmCatalogEnglish()
    ? `${matches.length} of ${sourceRows.length} ${sourceRows.length===1?'product':'products'}`
    : `${matches.length} proizvoda od ${sourceRows.length}`;
  return {
    brands, subcategories, page, pages, matches,
    status:count+(pages>1?` · ${crmCatalogPagination(page,pages)}`: ''),
    layout:grid?.isTable()?'ct-scroll tablewrap':'products',
    cards:grid?.isTable()?grid.table(rows):matches.length
      ? rows.map(productCard).join('')
      : crmCatalogHtml`<p class="empty">Nema proizvoda za odabrane filtre.</p>`,
  };
}

function crmCatalogOptions(allLabel, choices, selected, displayLabel = choice=>choice) {
  return crmCatalogHtml`<option value="all">${esc(crmCatalogText(allLabel))}</option>${choices.map(choice=>
    crmCatalogHtml`<option value="${esc(choice)}" ${selected===choice?'selected':''}>${esc(displayLabel(choice))}</option>`
  ).join('')}`;
}

function renderCrmCatalog() {
  const {category,q,brand,subcategory} = crmCatalogState;
  const results = crmCatalogResults();
  crmCatalogState.page = results.page;
  const sourceRows=catalogSourceRows();
  const categoryButton = (id,name,count) =>
    crmCatalogHtml`<button type="button" class="filter ${category===id?'active':''}" data-crm-catalog-category="${esc(id)}" aria-pressed="${category===id}">${esc(crmCatalogText(name))}${count==null?'':crmCatalogHtml` <small>${count}</small>`}</button>`;

  return crmCatalogHtml`<div class="crm-catalog" lang="${crmCatalogEnglish()?'en':'hr'}">
    <div class="card crm-catalog-tools">
      <form id="crm-catalog-filters" role="search" aria-label="Katalog proizvoda">
        <div class="crm-catalog-field">
          <label for="crm-catalog-query">Pretraži proizvode</label>
          <input id="crm-catalog-query" type="search" name="q" value="${esc(q)}" placeholder="Naziv ili šifra">
        </div>
        <div class="crm-catalog-field">
          <label for="crm-catalog-brand">Brend</label>
          <select id="crm-catalog-brand" name="brand">${crmCatalogOptions('Svi brendovi',results.brands,brand)}</select>
        </div>
        <div class="crm-catalog-field">
          <label for="crm-catalog-subcategory">Podkategorija</label>
          <select id="crm-catalog-subcategory" name="subcategory">${crmCatalogOptions('Sve podkategorije',results.subcategories,subcategory,crmCatalogTaxonomyLabel)}</select>
        </div>
        <div class="crm-catalog-field">
          <label for="crm-catalog-source">${crmCatalogEnglish()?'Source':'Izvor artikala'}</label>
          <select id="crm-catalog-source" name="source">
            <option value="all">${crmCatalogEnglish()?'All products':'Svi proizvodi'}</option>
            <option value="erp" ${crmCatalogState.source==='erp'?'selected':''}>${crmCatalogEnglish()?'Linked to e-računi':'Povezani s e-računima'}</option>
            <option value="local" ${crmCatalogState.source==='local'?'selected':''}>${crmCatalogEnglish()?'Not linked':'Nepovezani'}</option>
          </select>
        </div>
      </form>
      <div class="filters" role="group" aria-label="Kategorije proizvoda">
        ${categoryButton('all','Svi proizvodi')}
        ${catalogCategories().map(entry=>categoryButton(entry.id,entry.name,sourceRows.filter(product=>product.cat===entry.id).length)).join('')}
      </div>
    </div>
    ${window.crmIsAdmin?crmCatalogHtml`<details class="card crm-catalog-management" ${crmCatalogManagementOpen?'open':''}>
      <summary>Upravljanje katalogom</summary>
      <div id="crm-catalog-management-tools"></div>
    </details>`:''}
    <div class="crm-catalog-results-head" tabindex="-1">
      <p role="status" aria-atomic="true" data-crm-catalog-status>${results.status}</p>
      <button type="button" class="btn soft small" data-crm-catalog-reset>Poništi filtre</button>
      ${window.TractoSpreadsheets.exportPanel('Izvoz artikala','Datoteka uključuje sve filtrirane artikle i njihove varijante.', true)}
    </div>
    <div data-catalog-display>${window.TractoCatalogTable?.toolbar()||''}</div>
    <div class="${results.layout}" data-catalog-rows>${results.cards}</div>
    <dialog class="ct-menu" aria-labelledby="ct-menu-title"></dialog>
    <div class="pagination" ${results.pages===1?'hidden':''}>
      <button type="button" class="filter" data-crm-catalog-step="-1" ${results.page===1?'disabled':''}>← Prethodna</button>
      <span data-crm-catalog-pagination>${crmCatalogPagination(results.page,results.pages)}</span>
      <button type="button" class="filter" data-crm-catalog-step="1" ${results.page===results.pages?'disabled':''}>Sljedeća →</button>
    </div>
  </div>`;
}

function updateCrmCatalog(root, refreshOptions, keepScroll=false) {
  const results = crmCatalogResults();
  crmCatalogState.page = results.page;
  if(refreshOptions) {
    const {brand,subcategory,source} = root.querySelector('form').elements;
    source.value=crmCatalogState.source;
    const sourceRows=catalogSourceRows();
    brand.innerHTML = crmCatalogOptions('Svi brendovi',results.brands,crmCatalogState.brand);
    subcategory.innerHTML = crmCatalogOptions('Sve podkategorije',results.subcategories,crmCatalogState.subcategory,crmCatalogTaxonomyLabel);
    for(const button of root.querySelectorAll('[data-crm-catalog-category]')) {
      const key=button.dataset.crmCatalogCategory;
      const count=button.querySelector('small');
      if(count)count.textContent=key==='all'?sourceRows.length:sourceRows.filter(p=>p.cat===key).length;
      const selected = button.dataset.crmCatalogCategory===crmCatalogState.category;
      button.classList.toggle('active',selected);
      button.setAttribute('aria-pressed',String(selected));
    }
  }
  root.querySelector('[data-crm-catalog-status]').textContent = results.status;
  const container=root.querySelector('[data-catalog-rows]');
  container.className=results.layout;
  container.innerHTML=results.cards;
  if(!keepScroll)container.scrollTop=0;
  const display=root.querySelector('[data-catalog-display]');
  const tools=window.TractoCatalogTable?.toolbar()||'';
  if(display.renderedTools!==tools){
    display.innerHTML=tools;
    display.renderedTools=tools;
  }
  root.querySelector('.pagination').hidden = results.pages===1;
  root.querySelector('[data-crm-catalog-pagination]').textContent = crmCatalogPagination(results.page,results.pages);
  root.querySelector('[data-crm-catalog-step="-1"]').disabled = results.page===1;
  root.querySelector('[data-crm-catalog-step="1"]').disabled = results.page===results.pages;
}

function applyCrmCatalogFilters(form) {
  cancelCrmCatalogSearch();
  const {q,brand,subcategory,source} = form.elements;
  if(source.value!==crmCatalogState.source){
    Object.assign(crmCatalogState,{source:source.value,q:q.value,brand:'all',subcategory:'all',page:1});
    updateCrmCatalog(form.closest('.crm-catalog'),true);
    return;
  }
  Object.assign(crmCatalogState,{q:q.value,brand:brand.value,subcategory:subcategory.value,page:1});
  updateCrmCatalog(form.closest('.crm-catalog'),false);
}

function cancelCrmCatalogSearch() {
  clearTimeout(crmCatalogSearchTimer);
  crmCatalogSearchTimer = undefined;
}

function queueCrmCatalogSearch(event) {
  const input = event.target;
  if(input.id!=='crm-catalog-query'||event.isComposing) return;
  crmCatalogState.q = input.value;
  crmCatalogState.page = 1;
  cancelCrmCatalogSearch();
  const form = input.form;
  crmCatalogSearchTimer = setTimeout(()=>{
    crmCatalogSearchTimer = undefined;
    if(form.isConnected) applyCrmCatalogFilters(form);
  },crmCatalogSearchDelay);
}

document.addEventListener('input',queueCrmCatalogSearch);
document.addEventListener('compositionstart',event=>{
  if(event.target.id==='crm-catalog-query') cancelCrmCatalogSearch();
});
document.addEventListener('compositionend',queueCrmCatalogSearch);

document.addEventListener('submit',event=>{
  if(event.target.id!=='crm-catalog-filters') return;
  event.preventDefault();
  applyCrmCatalogFilters(event.target);
});

document.addEventListener('change',event=>{
  if(event.target.matches('#crm-catalog-filters select')) applyCrmCatalogFilters(event.target.form);
});

document.addEventListener('click',event=>{
  const control = event.target.closest('[data-crm-catalog-category], [data-crm-catalog-reset], [data-crm-catalog-step]');
  if(!control) return;
  const searchPending = crmCatalogSearchTimer!==undefined;
  cancelCrmCatalogSearch();
  const root = control.closest('.crm-catalog');
  const query = root.querySelector('#crm-catalog-query');
  if(control.hasAttribute('data-crm-catalog-reset')) {
    window.TractoCatalogTable?.clearFilters();
    Object.assign(crmCatalogState,crmCatalogInitial);
    query.value = '';
    updateCrmCatalog(root,true);
    query.focus();
  } else if(control.hasAttribute('data-crm-catalog-category')) {
    Object.assign(crmCatalogState,{category:control.dataset.crmCatalogCategory,q:query.value,brand:'all',subcategory:'all',page:1});
    updateCrmCatalog(root,true);
  } else {
    if(!searchPending) crmCatalogState.page += Number(control.dataset.crmCatalogStep);
    updateCrmCatalog(root,false);
    root.querySelector('.crm-catalog-results-head').focus();
  }
});

document.addEventListener('click',event=>{
  const button = event.target.closest('.crm-catalog [data-crm-sheet-export]');
  if (!button) return;
  const spreadsheets = window.TractoSpreadsheets;
  const rows = spreadsheets.catalogRows(crmCatalogResults().matches);
  void spreadsheets.download(button,rows,{filename:'tracto-artikli',sheetName:'Artikli',reportKind:'catalog',localized:true,widths:[18,48,20,14,24,16,14]});
});

document.addEventListener('toggle',event=>{
  if(event.target.matches('.crm-catalog-management')) crmCatalogManagementOpen = event.target.open;
},true);
