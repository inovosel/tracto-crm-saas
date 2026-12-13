(() => {
  const language = window.TractoCrmLanguage;
  const endpoint = '/api/admin/sellers';
  const profilesEndpoint = '/api/admin/sales-profiles';
  const activityEndpoint = '/api/admin/account-activity';
  const panelId = 'seller-accounts-panel';
  const lists = new WeakMap();
  const loads = new WeakMap();
  const activityPages = new WeakMap();
  const activityLabels = new Map([
    ['login','Prijava'], ['logout','Odjava'], ['created','Račun dodan'], ['updated','Račun uređen'],
    ['deactivated','Račun deaktiviran'], ['reactivated','Račun ponovno aktiviran'],
    ['profile_linked','Prodajni profil povezan'], ['profile_unlinked','Veza s prodajnim profilom uklonjena'],
    ['profile_changed','Prodajni profil promijenjen'],
    ['google_linked','Google račun povezan'], ['google_unlinked','Google račun odspojen'],
  ]);
  const activityDate = new Intl.DateTimeFormat('hr-HR', { dateStyle:'medium', timeStyle:'medium', timeZone:'Europe/Zagreb' });

  function fields(seller) {
    return `<fieldset style="border:0;padding:0;margin:0;min-inline-size:0">
      <label class="field">${language.span('Ime i prezime')}<input name="name" autocomplete="name" maxlength="100" required value="${esc(seller?.name)}"></label>
      <label class="field">${language.span('E-mail')}<input name="email" type="email" autocomplete="email" maxlength="254" required value="${esc(seller?.email)}"></label>
      <label class="field">${language.span('Prodajni profil (neobavezno)')}
        <select name="salesProfileId">
          <option value="new" ${seller ? '' : 'selected'} ${language.textMarker('Novi prodajni profil')}>${language.text('Novi prodajni profil')}</option>
          <option value="" ${!seller || seller.salesProfileId ? '' : 'selected'} ${language.textMarker('Bez prodajnog profila')}>${language.text('Bez prodajnog profila')}</option>
          ${window.crmSellerOptions(seller?.salesProfileId,true)}
        </select>
      </label>
      <label class="field">${language.span(seller ? 'Nova lozinka (neobavezno)' : 'Početna lozinka')}
        <input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" ${seller ? '' : 'required'}>
      </label>
      ${seller ? `<label><input name="active" type="checkbox" ${seller.active ? 'checked' : ''}> ${language.span('Aktivan račun')}</label>
        <p class="note"> ${language.span('Deaktivacija uklanja prodavatelja iz aktivnog tima i čuva njegove dodjele i rezultate.')+' '+language.span('Deaktivacija i promjena podataka za prijavu poništavaju postojeće sesije.')}</p>` :
        `<p class="note">${language.span('Lozinka mora imati najmanje 12 znakova.')}</p>`}
    </fieldset>`;
  }

  function panel() {
    if (window.crmCanManageAccounts !== true) return '';
    return `<section class="card partner-card-section" ${language.region()}>
      <details id="${panelId}">
        <summary><strong>${language.span('Računi prodavatelja')}</strong></summary>
        <p class="note">${language.span('Ovi računi imaju pristup poslovnim podacima i CRM funkcijama.')}</p>
        <form method="post" action="/api/admin/sellers" data-seller-account-form>
          ${fields()}
          <p role="alert" class="note"></p>
          <button type="submit" class="btn blue small">${language.span('Dodaj prodavatelja')}</button>
        </form>
        <p data-seller-account-status role="status" class="note"></p>
        <button type="button" data-seller-accounts-reload class="btn soft small">${language.span('Osvježi popis računa')}</button>
        <div data-seller-account-list></div>
        <div data-unlinked-profiles></div>
        <button type="button" class="btn soft small" data-profile-add>${language.span('Dodaj profil bez računa')}</button>
      </details>
      <details data-account-activity>
        <summary><strong>${language.span('Povijest korisničkih računa')}</strong></summary>
        <p class="note">${language.span('Prijave, odjave i promjene računa. Datumi i vrijeme koriste vremensku zonu Europe/Zagreb.')}</p>
        <form data-account-activity-filters>
          <fieldset class="crm-import-fields" ${language.attr('aria-label','Filtri povijesti računa')}>
            <div class="field">
              <label for="crm-account-activity-action">${language.span('Događaj')}</label>
              <select id="crm-account-activity-action" name="action"><option value="" ${language.textMarker('Svi događaji')}>${language.text('Svi događaji')}</option>
              ${[...activityLabels].map(([action,label])=>`<option value="${action}" ${language.textMarker(label)}>${language.text(label)}</option>`).join('')}
              </select>
            </div>
            <label class="field">${language.span('Od datuma')}<input type="date" name="from"></label>
            <label class="field">${language.span('Do datuma')}<input type="date" name="to"></label>
            <div><button type="submit" class="btn soft small" ${language.textMarker('Učitaj povijest računa')}>${language.text('Učitaj povijest računa')}</button></div>
          </fieldset>
        </form>
        <p role="status" class="note" tabindex="-1"></p>
        <div class="tablewrap" hidden><table>
          <caption class="sr-only">${language.span('Povijest korisničkih računa')}</caption>
          <thead><tr><th scope="col">${language.span('Vrijeme')}</th><th scope="col">${language.span('Događaj')}</th><th scope="col">${language.span('Račun')}</th><th scope="col">${language.span('Izvršio')}</th></tr></thead>
          <tbody></tbody>
        </table></div>
        <div hidden><button type="button" data-account-activity-more class="btn soft small">${language.span('Učitaj starije događaje')}</button></div>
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
        <thead><tr><th scope="col">${language.span('Ime')}</th><th scope="col">${language.span('E-mail')}</th><th scope="col">${language.span('Prodajni profil')}</th><th scope="col">${language.span('Status')}</th><th scope="col">${language.span('Radnja')}</th></tr></thead>
        <tbody>${sellers.map(seller => `<tr><td>${esc(seller.name)}</td><td>${esc(seller.email)}</td>
          <td>${esc(seller.salesProfileId ? seller.name+' (#'+seller.salesProfileId+')' : '—')}</td>
          <td>${language.span(seller.active ? 'Aktivan' : 'Deaktiviran')}</td>
          <td><button type="button" class="btn soft small" data-seller-account-edit="${esc(seller.id)}"
            aria-label="${esc(language.text('Uredi račun:'))} ${esc(seller.name)}">${language.span('Uredi')}</button></td></tr>`).join('')}</tbody></table></div>`
      : `<p>${language.span('Još nema računa prodavatelja.')}</p>`;
  }

  async function load(section) {
    loads.get(section)?.abort();
    const controller = new AbortController();
    loads.set(section, controller);
    const status = section.querySelector('[data-seller-account-status]');
    language.setText(status,'Učitavanje računa…');
    try {
      const [{ sellers }, { profiles }] = await Promise.all([
        request(endpoint, { signal: controller.signal }),
        request(profilesEndpoint, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted || !section.isConnected) return;
      const changed = JSON.stringify(window.crmSalesProfiles)!==JSON.stringify(profiles);
      window.crmSalesProfiles = profiles;
      lists.set(section, sellers);
      window.crmSellerNames = Object.fromEntries(sellers.filter(seller => seller.salesProfileId)
        .map(seller => [seller.salesProfileId,seller.name]));
      if (changed && location.hash==='#crm/admin') {
        const expanded=section.open;
        crmRequestRender();
        const panel=document.getElementById(panelId);
        if (panel) panel.open=expanded;
        return;
      }
      displayList(section, sellers);
      const unlinked=profiles.filter(profile=>!profile.linked);
      section.querySelector('[data-unlinked-profiles]').innerHTML=unlinked.length
        ? `<h3>${language.span('Profili bez računa')}</h3><div class="buttons">${unlinked.map(({id,active})=>
          `<button type="button" class="btn soft small" data-profile-toggle="${id}" data-active="${active}">${language.span(active?'Ukloni iz tima':'Vrati u tim')} · ${esc(window.crmSellerName(id))} (#${id})</button>`).join('')}</div>` : '';
      for (const label of document.querySelectorAll('.crm-admin [data-admin-seller-name]')) {
        label.textContent = window.crmSellerName(label.dataset.adminSellerName);
      }
      for (const option of section.querySelectorAll('select[name="salesProfileId"] option')) {
        if (/^\d+$/.test(option.value)) option.textContent = window.crmSellerName(option.value);
      }
      language.setText(status,'');
    } catch (error) {
      if (!controller.signal.aborted && section.isConnected) language.setText(status,error.message);
    } finally {
      if (loads.get(section) === controller) loads.delete(section);
    }
  }

  function loadAccounts() {
    if (window.crmCanManageAccounts !== true) return;
    const section = document.getElementById(panelId);
    if (section) return load(section);
  }

  async function loadActivity(section, older=false) {
    if (window.crmCanManageAccounts !== true) return;
    const form = section.querySelector('[data-account-activity-filters]');
    const fields = form.querySelector('fieldset');
    if (fields.disabled) return;
    const page = activityPages.get(section);
    if (older && !page?.cursor) return;
    const params = older?new URLSearchParams(page.filters):new URLSearchParams(new FormData(form));
    const more = section.querySelector('[data-account-activity-more]');
    const feedback = section.querySelector('[role=status]');
    const table = section.querySelector('table');
    if (older) params.set('cursor',page.cursor);
    fields.disabled = true;
    more.disabled = true;
    language.setText(feedback,'Učitavanje povijesti računa…');
    try {
      const {activity,nextCursor} = await request(activityEndpoint+'?'+params);
      if (!section.isConnected) return;
      const rows = activity.map(entry => {
        const row = document.createElement('tr');
        const values = [activityDate.format(entry.occurredAt),activityLabels.get(entry.action) || entry.action,
          entry.accountName,entry.actorName];
        for (const [index,value] of values.entries()) {
          const cell = document.createElement('td');
          if (index === 1) language.setText(cell,value);
          else cell.textContent = value;
          row.append(cell);
        }
        return row;
      });
      const body = table.tBodies[0];
      if (older) body.append(...rows);
      else body.replaceChildren(...rows);
      const count = body.rows.length;
      table.closest('.tablewrap').hidden = !count;
      more.parentElement.hidden = !nextCursor;
      params.delete('cursor');
      activityPages.set(section,{filters:params,cursor:nextCursor});
      if (count) {
        const label = document.createElement('span');
        language.setText(label,'Prikazano događaja:');
        delete feedback.dataset.crmText;
        feedback.replaceChildren(label,` ${count}.`);
      } else {
        language.setText(feedback,'Nema događaja za odabrane filtre.');
      }
      language.setText(form.querySelector('button[type=submit]'),'Primijeni filtre');
      if (older && !nextCursor) feedback.focus({preventScroll:true});
    } catch (error) {
      if (section.isConnected) language.setText(feedback,error.message);
    } finally {
      fields.disabled = false;
      more.disabled = false;
    }
  }

  document.addEventListener('toggle', event => {
    const section = event.target;
    if (section.id === panelId && section.open && !lists.has(section) && !loads.has(section)) void load(section);
  }, true);

  document.addEventListener('click', event => {
    const activityButton = event.target.closest('[data-account-activity-more]');
    if (activityButton) return void loadActivity(activityButton.closest('[data-account-activity]'),true);
    const toggle=event.target.closest('[data-profile-toggle], [data-profile-add]');
    if (toggle && window.crmCanManageAccounts && !toggle.disabled) {
      toggle.disabled=true;
      const section=toggle.closest('#'+panelId);
      const id=toggle.dataset.profileToggle;
      const change=id ? request(profilesEndpoint+'/'+id,{
        method:'PATCH', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({active:toggle.dataset.active!=='true'}),
      }) : request(profilesEndpoint,{method:'POST'});
      change.then(()=>load(section)).catch(error=>{
        toggle.disabled=false;
        language.setText(section.querySelector('[data-seller-account-status]'),error.message);
      });
      return;
    }
    const reload = event.target.closest('[data-seller-accounts-reload]');
    if (reload) {
      void load(reload.closest('#' + panelId));
      return;
    }
    const button = event.target.closest('[data-seller-account-edit]');
    if (!button || window.crmCanManageAccounts !== true) return;
    const seller = lists.get(button.closest('#' + panelId))?.find(item => item.id === button.dataset.sellerAccountEdit);
    if (!seller) return;
    openOverlay(language.text('Uredi račun prodavatelja'), `<form method="post" action="/api/admin/sellers" data-seller-account-form data-seller-id="${esc(seller.id)}">
      ${fields(seller)}
      <p role="alert" class="note"></p>
      <button type="submit" class="btn blue full">${language.span('Spremi račun')}</button>
    </form>`, true);
    const dialog = document.querySelector('#overlay [role="dialog"]');
    dialog.lang = language.current();
    dialog.querySelector('.close').setAttribute('aria-label',language.text('Zatvori'));
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.matches('[data-account-activity-filters]')) {
      event.preventDefault();
      return void loadActivity(form.closest('[data-account-activity]'));
    }
    if (!form.matches('[data-seller-account-form]')) return;
    event.preventDefault();
    if (window.crmCanManageAccounts !== true) return;
    const submit = form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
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
    if (!id || profile.value !== initialProfile) data.salesProfileId = profile.value || null;
    if (id && values.has('active') !== form.elements.namedItem('active').defaultChecked) {
      data.active = values.has('active');
    }
    if (!Object.keys(data).length) {
      closeOverlay();
      toast(language.text('Račun nije promijenjen.'));
      return;
    }

    const fieldset = form.querySelector('fieldset');
    language.setText(errorMessage,'');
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
      void loadAccounts();
      toast(language.text(id ? 'Račun prodavatelja je spremljen.' : 'Račun prodavatelja je dodan.'));
    } catch (error) {
      if (form.isConnected) language.setText(errorMessage,error.message);
      else toast(language.text(error.message));
    } finally {
      fieldset.disabled = false;
      submit.disabled = false;
    }
  });

  window.TractoSellerAccounts = { panel, load: loadAccounts };
})();
