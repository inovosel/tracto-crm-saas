const crmCatalogInitial = { category:'all', q:'', brand:'all', subcategory:'all', page:1 };
const crmCatalogState = { ...crmCatalogInitial };
const crmCatalogPageSize = 20;
const crmCatalogSearchDelay = 250;
let crmCatalogSearchTimer;
let crmCatalogManagementOpen = false;

function crmCatalogResults() {
  const {category,q,brand,subcategory} = crmCatalogState;
  const pool = products.filter(product=>category==='all'||product.cat===category);
  const brands = [...new Set(pool.map(product=>product.brand).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'hr'));
  const subcategories = [...new Set(pool.map(product=>product.subcategory).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'hr'));
  const query = q.trim().toLowerCase();
  const matches = pool.filter(product=>
    (brand==='all'||product.brand===brand)
    && (subcategory==='all'||product.subcategory===subcategory)
    && catalogMatches(product,query)
  );
  const pages = Math.max(1,Math.ceil(matches.length/crmCatalogPageSize));
  const page = Math.min(crmCatalogState.page,pages);
  return {
    brands, subcategories, page, pages, matches,
    status:`${matches.length} proizvoda od ${products.length}${pages>1?` · Stranica ${page} / ${pages}`:''}`,
    cards:matches.length
      ? matches.slice((page-1)*crmCatalogPageSize,page*crmCatalogPageSize).map(productCard).join('')
      : '<p class="empty">Nema proizvoda za odabrane filtre.</p>',
  };
}

function crmCatalogOptions(allLabel, choices, selected) {
  return `<option value="all">${allLabel}</option>${choices.map(choice=>
    `<option value="${esc(choice)}" ${selected===choice?'selected':''}>${esc(choice)}</option>`
  ).join('')}`;
}

function renderCrmCatalog() {
  const {category,q,brand,subcategory} = crmCatalogState;
  const results = crmCatalogResults();
  crmCatalogState.page = results.page;
  const categoryButton = (id,name,count) =>
    `<button type="button" class="filter ${category===id?'active':''}" data-crm-catalog-category="${esc(id)}" aria-pressed="${category===id}">${esc(name)}${count==null?'':` <small>${count}</small>`}</button>`;

  return `<div class="crm-catalog">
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
          <select id="crm-catalog-subcategory" name="subcategory">${crmCatalogOptions('Sve podkategorije',results.subcategories,subcategory)}</select>
        </div>
      </form>
      <div class="filters" role="group" aria-label="Kategorije proizvoda">
        ${categoryButton('all','Svi proizvodi')}
        ${catalogCategories().map(entry=>categoryButton(entry.id,entry.name,products.filter(product=>product.cat===entry.id).length)).join('')}
      </div>
    </div>
    ${window.crmIsAdmin?`<details class="card crm-catalog-management" ${crmCatalogManagementOpen?'open':''}>
      <summary>Upravljanje katalogom</summary>
      <div id="crm-catalog-management-tools"></div>
    </details>`:''}
    <div class="crm-catalog-results-head" tabindex="-1">
      <p role="status" aria-atomic="true" data-crm-catalog-status>${results.status}</p>
      <button type="button" class="btn soft small" data-crm-catalog-reset>Poništi filtre</button>
    </div>
    ${window.TractoSpreadsheets.exportPanel('Izvoz artikala','Datoteka uključuje sve filtrirane artikle i njihove varijante.')}
    <div class="products">${results.cards}</div>
    <div class="pagination" ${results.pages===1?'hidden':''}>
      <button type="button" class="filter" data-crm-catalog-step="-1" ${results.page===1?'disabled':''}>← Prethodna</button>
      <span data-crm-catalog-pagination>Stranica ${results.page} / ${results.pages}</span>
      <button type="button" class="filter" data-crm-catalog-step="1" ${results.page===results.pages?'disabled':''}>Sljedeća →</button>
    </div>
  </div>`;
}

function updateCrmCatalog(root, refreshOptions) {
  const results = crmCatalogResults();
  crmCatalogState.page = results.page;
  if(refreshOptions) {
    const {brand,subcategory} = root.querySelector('form').elements;
    brand.innerHTML = crmCatalogOptions('Svi brendovi',results.brands,crmCatalogState.brand);
    subcategory.innerHTML = crmCatalogOptions('Sve podkategorije',results.subcategories,crmCatalogState.subcategory);
    for(const button of root.querySelectorAll('[data-crm-catalog-category]')) {
      const selected = button.dataset.crmCatalogCategory===crmCatalogState.category;
      button.classList.toggle('active',selected);
      button.setAttribute('aria-pressed',String(selected));
    }
  }
  root.querySelector('[data-crm-catalog-status]').textContent = results.status;
  root.querySelector('.products').innerHTML = results.cards;
  root.querySelector('.pagination').hidden = results.pages===1;
  root.querySelector('[data-crm-catalog-pagination]').textContent = `Stranica ${results.page} / ${results.pages}`;
  root.querySelector('[data-crm-catalog-step="-1"]').disabled = results.page===1;
  root.querySelector('[data-crm-catalog-step="1"]').disabled = results.page===results.pages;
}

function applyCrmCatalogFilters(form) {
  cancelCrmCatalogSearch();
  const {q,brand,subcategory} = form.elements;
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
  void spreadsheets.download(button,rows,{filename:'tracto-artikli',sheetName:'Artikli',reportKind:'catalog',widths:[18,48,20,14,24,16,14]});
});

document.addEventListener('toggle',event=>{
  if(event.target.matches('.crm-catalog-management')) crmCatalogManagementOpen = event.target.open;
},true);
