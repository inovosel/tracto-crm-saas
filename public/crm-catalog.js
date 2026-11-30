const crmCatalogInitial = { category:'all', q:'', brand:'all', subcategory:'all', page:1 };
const crmCatalogState = { ...crmCatalogInitial };
const crmCatalogPageSize = 20;
const crmCatalogSearchDelay = 250;
let crmCatalogSearchTimer;
let crmCatalogManagementOpen = false;
let crmCatalogExporting = false;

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
    <details class="crm-catalog-export">
      <summary>Izvoz artikala</summary>
      <p>Datoteka uključuje sve filtrirane artikle i njihove varijante.</p>
      <div class="crm-catalog-export-actions">
        <button type="button" class="btn soft small" data-crm-catalog-export="xlsx">Preuzmi Excel</button>
        <button type="button" class="btn soft small" data-crm-catalog-export="csv">Preuzmi CSV</button>
      </div>
      <p role="status" aria-atomic="true" data-crm-catalog-export-status></p>
    </details>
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

async function downloadCrmCatalog(button) {
  if(crmCatalogExporting) return;
  const panel = button.closest('.crm-catalog-export');
  const feedback = panel.querySelector('[data-crm-catalog-export-status]');
  const {matches} = crmCatalogResults();
  if(!matches.length) {
    feedback.textContent = 'Nema artikala za izvoz. Promijeni filtre i pokušaj ponovno.';
    return;
  }
  const fileType = button.dataset.crmCatalogExport;
  const spreadsheets = window.TractoSpreadsheets;
  const actions = panel.querySelectorAll('[data-crm-catalog-export]');
  crmCatalogExporting = true;
  for(const action of actions) action.setAttribute('aria-disabled','true');
  feedback.textContent = 'Priprema datoteke…';
  try {
    const rows = spreadsheets.catalogRows(matches);
    const content = fileType==='xlsx'
      ? spreadsheets.workbook(await spreadsheets.load(),rows) : spreadsheets.csv(rows);
    const type = fileType==='xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv;charset=utf-8';
    const url = URL.createObjectURL(new Blob([content],{type}));
    const link = Object.assign(document.createElement('a'),{href:url,download:`tracto-artikli.${fileType}`});
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    const count = rows.length - 1;
    feedback.textContent = count===1 ? 'Datoteka s jednim retkom je pripremljena.'
      : `Datoteka s ${count} redaka je pripremljena.`;
  } catch {
    feedback.textContent = 'Izvoz nije uspio. Pokušaj ponovno.';
  } finally {
    crmCatalogExporting = false;
    for(const action of actions) action.removeAttribute('aria-disabled');
  }
}

document.addEventListener('click',event=>{
  const button = event.target.closest('[data-crm-catalog-export]');
  if(button) void downloadCrmCatalog(button);
});

document.addEventListener('toggle',event=>{
  if(event.target.matches('.crm-catalog-management')) crmCatalogManagementOpen = event.target.open;
},true);
