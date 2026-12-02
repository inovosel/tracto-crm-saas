(() => {
  const { text:t, html, current } = window.TractoCrmLanguage;
  const endpoint = '/api/crm/catalog-price-list';
  const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zagreb'}).format(new Date());
  const locale = () => current()==='en'?'en-IE':'hr-HR';
  const dateLabel = value => value ? new Intl.DateTimeFormat(locale(),{dateStyle:'medium',timeZone:'UTC'})
    .format(new Date(value+'T00:00:00Z')) : '—';

  function panel(product) {
    if (!erpCodeFor(product)) return '';
    const canImport = window.crmCanManageAccounts && window.crmERacuniCatalogConfigured;
    return html`<details class="partner-card-section" data-price-list-product="${product.id}">
      <summary>Cjenik e-računa</summary>
      ${canImport?html`<form data-import-price-list>
        <label class="field" for="erp-price-list-date">Datum za dohvat cjenika
          <input type="date" id="erp-price-list-date" name="date" required value="${today()}">
        </label>
        <button type="submit" class="btn soft">Uvezi cjenik u EUR</button>
      </form>`:''}
      <p class="note" role="status" data-price-list-status></p>
      <div data-price-list-entries></div>
    </details>`;
  }

  function show(panel,priceList) {
    const target = panel.querySelector('[data-price-list-entries]');
    if (!priceList) return;
    const formatter = new Intl.NumberFormat(locale(),{style:'currency',currency:'EUR',maximumFractionDigits:5});
    const money = value => value ? formatter.format(value) : '—';
    target.innerHTML = html`<div class="tablewrap"><table>
      <caption>${esc(t('Spremljeni cjenik za datum'))} ${esc(dateLabel(priceList.date))}</caption>
      <thead><tr>
        <th scope="col">Vrijedi od</th><th scope="col">Vrijedi do</th><th scope="col">Cijena (grossPrice)</th>
        <th scope="col">Maloprodajna cijena</th><th scope="col">Nabavna cijena</th>
      </tr></thead>
      <tbody>${priceList.items.map(item=>html`<tr>
        <td>${esc(dateLabel(item.validFrom))}</td><td>${esc(dateLabel(item.validTo))}</td>
        <td>${esc(money(item.grossPrice))}</td><td>${esc(money(item.retailPrice))}</td><td>${esc(money(item.purchasePrice))}</td>
      </tr>`).join('')}</tbody>
    </table></div>`;
  }

  async function load(panel,form) {
    if (panel.dataset.priceListBusy) return;
    panel.dataset.priceListBusy = 'true';
    const button = panel.querySelector('[data-import-price-list] button');
    const status = panel.querySelector('[data-price-list-status]');
    button?.setAttribute('aria-disabled','true');
    status.textContent = t(form?'Dohvaćam cjenik iz e-računa…':'Učitavam spremljeni cjenik…');
    try {
      const id = Number(panel.dataset.priceListProduct);
      const response = form
        ? await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id,date:new FormData(form).get('date')}),signal:AbortSignal.timeout(15000)})
        : await fetch(endpoint+'?id='+id,{cache:'no-store',signal:AbortSignal.timeout(10000)});
      const result = await response.json();
      if (!response.ok) {
        status.textContent = t(result.result==='busy'?'Dohvat je u tijeku. Pokušaj ponovno.':'Cjenik nije dohvaćen.');
        return;
      }
      panel.dataset.priceListLoaded = 'true';
      show(panel,result.priceList);
      status.textContent = t(result.result==='no_price_list'?'e-računi nemaju cjenik za odabrani datum.'
        : !result.priceList?'Cjenik još nije spremljen.':form?'Cjenik je spremljen.':'');
    } catch {
      status.textContent = t('Cjenik nije dohvaćen.');
    } finally {
      delete panel.dataset.priceListBusy;
      button?.removeAttribute('aria-disabled');
    }
  }

  document.addEventListener('toggle',event=>{
    const panel = event.target;
    if (panel.matches?.('[data-price-list-product]') && panel.open && !panel.dataset.priceListLoaded) void load(panel);
  },true);
  document.addEventListener('submit',event=>{
    const form = event.target;
    if (!form.matches('[data-import-price-list]')) return;
    event.preventDefault();
    if (window.crmCanManageAccounts) void load(form.closest('[data-price-list-product]'),form);
  });
  window.TractoCatalogPriceList = {panel};
})();
