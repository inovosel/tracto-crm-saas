(() => {
  const endpoint = '/api/admin/sellers';
  const activityEndpoint = '/api/admin/account-activity';
  const panelId = 'seller-accounts-panel';
  const lists = new WeakMap();
  const loads = new WeakMap();
  const activityLabels = new Map([
    ['login','Prijava'], ['logout','Odjava'], ['created','Račun dodan'], ['updated','Račun uređen'],
    ['deactivated','Račun deaktiviran'], ['reactivated','Račun ponovno aktiviran'],
    ['profile_linked','Prodajni profil povezan'], ['profile_unlinked','Veza s prodajnim profilom uklonjena'],
    ['profile_changed','Prodajni profil promijenjen'],
  ]);
  const activityDate = new Intl.DateTimeFormat('hr-HR', { dateStyle:'medium', timeStyle:'medium', timeZone:'Europe/Zagreb' });

  function fields(seller) {
    return `<fieldset style="border:0;padding:0;margin:0;min-inline-size:0">
      <label class="field">Ime i prezime<input name="name" autocomplete="name" maxlength="100" required value="${esc(seller?.name)}"></label>
      <label class="field">E-mail<input name="email" type="email" autocomplete="email" maxlength="254" required value="${esc(seller?.email)}"></label>
      <label class="field">Prodajni profil (neobavezno)
        <select name="salesProfileId">
          <option value="" ${seller?.salesProfileId ? '' : 'selected'}>Bez prodajnog profila</option>
          ${window.crmSellerOptions(seller?.salesProfileId)}
        </select>
      </label>
      <label class="field">${seller ? 'Nova lozinka (neobavezno)' : 'Početna lozinka'}
        <input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" ${seller ? '' : 'required'}>
      </label>
      ${seller ? `<label><input name="active" type="checkbox" ${seller.active ? 'checked' : ''}> Aktivan račun</label>
        <p class="note">Deaktivacija i promjena podataka za prijavu poništavaju postojeće sesije.</p>` :
        '<p class="note">Lozinka mora imati najmanje 12 znakova.</p>'}
    </fieldset>`;
  }

  function panel() {
    if (window.crmCanManageAccounts !== true) return '';
    return `<section class="card partner-card-section">
      <details id="${panelId}">
        <summary><strong>Računi prodavatelja</strong></summary>
        <p class="note">Ovi računi imaju pristup poslovnim podacima i CRM funkcijama.</p>
        <form method="post" action="/api/admin/sellers" data-seller-account-form>
          ${fields()}
          <p role="alert" class="note"></p>
          <button type="submit" class="btn blue small">Dodaj prodavatelja</button>
        </form>
        <p data-seller-account-status role="status" class="note"></p>
        <button type="button" data-seller-accounts-reload class="btn soft small">Osvježi popis računa</button>
        <div data-seller-account-list></div>
      </details>
      <details data-account-activity>
        <summary><strong>Povijest korisničkih računa</strong></summary>
        <p class="note">Posljednjih 50 prijava, odjava i promjena računa. Vrijeme je prikazano prema vremenskoj zoni Europe/Zagreb.</p>
        <button type="button" data-account-activity-load class="btn soft small">Učitaj povijest računa</button>
        <p role="status" class="note"></p>
        <div class="tablewrap"><table hidden>
          <caption class="sr-only">Povijest korisničkih računa</caption>
          <thead><tr><th scope="col">Vrijeme</th><th scope="col">Događaj</th><th scope="col">Račun</th><th scope="col">Izvršio</th></tr></thead>
          <tbody></tbody>
        </table></div>
      </details>
    </section>`;
  }

  async function request(url, options) {
    const response = await fetch(url, {
      cache: 'no-store',
      ...options,
    });
    if (response.status === 401) throw new Error('Sesija je istekla. Prijavi se ponovno.');
    if (response.status === 403) throw new Error('Računima može upravljati samo super administrator.');
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Server nije mogao obraditi račun.');
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Server nije mogao obraditi račun.');
    return result;
  }

  function displayList(section, sellers) {
    section.querySelector('[data-seller-account-list]').innerHTML = sellers.length
      ? `<div class="tablewrap"><table>
        <thead><tr><th scope="col">Ime</th><th scope="col">E-mail</th><th scope="col">Prodajni profil</th><th scope="col">Status</th><th scope="col">Radnja</th></tr></thead>
        <tbody>${sellers.map(seller => `<tr><td>${esc(seller.name)}</td><td>${esc(seller.email)}</td>
          <td>${esc(window.crmSellerName(seller.salesProfileId) || '—')}</td>
          <td>${seller.active ? 'Aktivan' : 'Deaktiviran'}</td>
          <td><button type="button" class="btn soft small" data-seller-account-edit="${esc(seller.id)}"
            aria-label="Uredi račun: ${esc(seller.name)}">Uredi</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p>Još nema računa prodavatelja.</p>';
  }

  async function load(section) {
    loads.get(section)?.abort();
    const controller = new AbortController();
    loads.set(section, controller);
    const status = section.querySelector('[data-seller-account-status]');
    status.textContent = 'Učitavanje računa…';
    try {
      const { sellers } = await request(endpoint, { signal: controller.signal });
      if (controller.signal.aborted || !section.isConnected) return;
      lists.set(section, sellers);
      displayList(section, sellers);
      status.textContent = '';
    } catch (error) {
      if (!controller.signal.aborted && section.isConnected) status.textContent = error.message;
    }
  }

  async function loadActivity(button) {
    if (button.disabled || window.crmCanManageAccounts !== true) return;
    const section = button.closest('[data-account-activity]');
    const feedback = section.querySelector('[role=status]');
    const table = section.querySelector('table');
    button.disabled = true;
    feedback.textContent = 'Učitavanje povijesti računa…';
    try {
      const {activity} = await request(activityEndpoint);
      if (!section.isConnected) return;
      const rows = activity.map(entry => {
        const row = document.createElement('tr');
        for (const value of [activityDate.format(entry.occurredAt),activityLabels.get(entry.action) || entry.action,
          entry.accountName,entry.actorName]) {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.append(cell);
        }
        return row;
      });
      table.tBodies[0].replaceChildren(...rows);
      table.hidden = !rows.length;
      feedback.textContent = rows.length ? '' : 'Još nema evidentiranih događaja.';
      button.textContent = 'Osvježi povijest računa';
    } catch (error) {
      if (section.isConnected) feedback.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  document.addEventListener('toggle', event => {
    const section = event.target;
    if (section.id === panelId && section.open && !lists.has(section)) void load(section);
  }, true);

  document.addEventListener('click', event => {
    const activityButton = event.target.closest('[data-account-activity-load]');
    if (activityButton) return void loadActivity(activityButton);
    const reload = event.target.closest('[data-seller-accounts-reload]');
    if (reload) {
      void load(reload.closest('#' + panelId));
      return;
    }
    const button = event.target.closest('[data-seller-account-edit]');
    if (!button || window.crmCanManageAccounts !== true) return;
    const seller = lists.get(button.closest('#' + panelId))?.find(item => item.id === button.dataset.sellerAccountEdit);
    if (!seller) return;
    openOverlay('Uredi račun prodavatelja', `<form method="post" action="/api/admin/sellers" data-seller-account-form data-seller-id="${esc(seller.id)}">
      ${fields(seller)}
      <p role="alert" class="note"></p>
      <button type="submit" class="btn blue full">Spremi račun</button>
    </form>`, true);
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.matches('[data-seller-account-form]')) return;
    event.preventDefault();
    if (window.crmCanManageAccounts !== true) return;
    const submit = form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    const section = document.getElementById(panelId);
    const errorMessage = form.querySelector('[role="alert"]');
    const values = new FormData(form);
    const id = form.dataset.sellerId;
    const data = {};
    for (const name of ['name', 'email']) {
      const value = values.get(name);
      if (!id || value !== form.elements.namedItem(name).defaultValue) data[name] = value;
    }
    if (!id || values.get('password')) data.password = values.get('password');
    const profile = form.elements.namedItem('salesProfileId');
    const initialProfile = Array.from(profile.options).find(option => option.defaultSelected)?.value ?? '';
    if (profile.value !== initialProfile) data.salesProfileId = profile.value || null;
    if (id && values.has('active') !== form.elements.namedItem('active').defaultChecked) {
      data.active = values.has('active');
    }
    if (!Object.keys(data).length) {
      closeOverlay();
      toast('Račun nije promijenjen.');
      return;
    }

    const fieldset = form.querySelector('fieldset');
    errorMessage.textContent = '';
    fieldset.disabled = true;
    submit.disabled = true;
    try {
      await request(id ? endpoint + '/' + encodeURIComponent(id) : endpoint, {
        method: id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (form.isConnected) {
        if (id) closeOverlay();
        else form.reset();
      }
      if (section?.isConnected) void load(section);
      toast(id ? 'Račun prodavatelja je spremljen.' : 'Račun prodavatelja je dodan.');
    } catch (error) {
      if (form.isConnected) errorMessage.textContent = error.message;
      else toast(error.message);
    } finally {
      fieldset.disabled = false;
      submit.disabled = false;
    }
  });

  window.TractoSellerAccounts = { panel };
})();
