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

  function ownProfile() {
    const account=window.crmAccount;
    if (!account) return '';
    const id=account.salesProfileId;
    return `<div class="admin-section-head"><h2>${language.span('Moj prodajni profil')}</h2>
      ${id ? `<a href="#crm/sales/${esc(id)}">${language.span('Moj prodajni dan →')}</a>` : ''}
      </div>
      <p class="note"><strong>${esc(account.name)}</strong> · ${language.span('Administratorske ovlasti ostaju nepromijenjene.')}</p>
      <form class="admin-actions" data-admin-profile>
        <label class="field">${language.span('Prodajni profil')}
          <select name="salesProfileId">
            <option value="" ${id?'':'selected'}>${language.text('Bez prodajnog profila')}</option>
            ${window.crmSellerOptions(id,true)}
            <option value="new">${language.text('Novi prodajni profil')}</option>
          </select>
        </label>
        <button type="submit" class="btn blue small">${language.span('Spremi profil')}</button>
        <p role="alert"></p>
      </form>`;
  }

  function panel() {
    if (window.crmCanManageAccounts !== true) return '';
    return `<section class="card partner-card-section admin-roster" id="${panelId}" ${language.region()}>
      <div class="admin-section-head">
        <h2>${language.span('Računi prodavatelja')}</h2>
        <button type="button" class="btn blue" data-seller-new aria-expanded="false" aria-controls="admin-new-account">
          <span aria-hidden="true">+</span> ${language.span('Dodaj prodavatelja')}
        </button>
      </div>
      <div id="admin-new-account" hidden>
        <p class="note">${language.span('Ovi računi imaju pristup poslovnim podacima i CRM funkcijama.')}</p>
        <form method="post" action="/api/admin/sellers" data-seller-account-form>
          ${fields()}
          <p role="alert" class="note"></p>
          <div class="admin-actions">
            <button type="submit" class="btn blue small">${language.span('Spremi račun')}</button>
            <button type="button" class="btn soft small" data-seller-cancel>${language.span('Odustani')}</button>
          </div>
        </form>
      </div>
      <p data-seller-account-status role="status" class="note"></p>
      <div data-seller-account-list></div>
      <button type="button" data-seller-accounts-reload class="admin-text-action">${language.span('Osvježi popis računa')}</button>
      ${ownProfile()}
      <div class="admin-section-head">
        <h2>${language.span('Profili bez računa')}</h2>
        <button type="button" class="btn soft small" data-profile-add>${language.span('Dodaj profil bez računa')}</button>
      </div>
      <p class="note">${language.span('Ovi profili mogu imati prodajne ciljeve i kupce. Za prijavu im poveži korisnički račun.')}</p>
      <div data-unlinked-profiles></div>
    </section>`;
  }

  function activityPanel() {
    if (window.crmCanManageAccounts !== true) return '';
    return `<section class="card partner-card-section" data-account-activity ${language.region()}>
        <h2>${language.span('Povijest korisničkih računa')}</h2>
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

  function memberRow(name,description,active,action) {
    const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
    return `<li class="admin-member">
      <span class="admin-initials" aria-hidden="true">${esc(initials)}</span>
      <div class="admin-person"><strong>${esc(name)}</strong><small>${esc(description)}</small></div>
      <span class="admin-state" data-active="${active}">${language.span(active?'Aktivan':'Deaktiviran')}</span>
      ${action}
    </li>`;
  }

  function displayList(section, sellers) {
    const list=section.querySelector('[data-seller-account-list]');
    list.innerHTML = sellers.length ? `<ul class="admin-members">${sellers.map(seller=>{
      const profile=seller.salesProfileId ? language.text('Prodajni profil')+' #'+seller.salesProfileId : language.text('Bez prodajnog profila');
      return memberRow(seller.name,seller.email+' · '+profile,seller.active,
        `<button type="button" class="btn soft small" data-seller-account-edit="${esc(seller.id)}"
          aria-label="${esc(language.text('Uredi račun:'))} ${esc(seller.name)}">${language.span('Uredi')}</button>`);
    }).join('')}</ul>` : `<p>${language.span('Još nema računa prodavatelja.')}</p>`;
  }

  async function load(section) {
    loads.get(section)?.abort();
    const controller = new AbortController();
    loads.set(section, controller);
    const status = section.querySelector('[data-seller-account-status]');
    language.setText(status,'Učitavanje računa…');
    try {
      const [{ sellers }, { profiles, adminProfileId }] = await Promise.all([
        request(endpoint, { signal: controller.signal }),
        request(profilesEndpoint, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted || !section.isConnected) return;
      const account=window.crmAccount;
      const changed = JSON.stringify(window.crmSalesProfiles)!==JSON.stringify(profiles)
        || (account && adminProfileId!==undefined && account.salesProfileId!==adminProfileId);
      if (account && adminProfileId!==undefined) account.salesProfileId=adminProfileId;
      window.crmSalesProfiles = profiles;
      lists.set(section, sellers);
      window.crmSellerNames = Object.fromEntries(sellers.filter(seller => seller.salesProfileId)
        .map(seller => [seller.salesProfileId,seller.name]));
      if (account?.salesProfileId) window.crmSellerNames[account.salesProfileId]=account.name;
      if (changed && location.hash==='#crm/admin') {
        crmRequestRender();
        return;
      }
      displayList(section, sellers);
      const unlinked=profiles.filter(profile=>!profile.linked);
      section.querySelector('[data-unlinked-profiles]').innerHTML=unlinked.length
        ? `<ul class="admin-members">${unlinked.map(({id,active})=>{
          const name=window.crmSellerName(id);
          const action=active?'Ukloni iz tima':'Vrati u tim';
          return memberRow(name,language.text('Prodajni profil')+' #'+id,active,
            `<button type="button" class="btn soft small" data-profile-toggle="${id}" data-active="${active}"
              aria-label="${esc(language.text(action))} · ${esc(name)} (#${id})">${language.span(action)}</button>`);
        }).join('')}</ul>` : `<p>${language.span('Nema slobodnih profila.')}</p>`;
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

  function showNewAccount(section,show,reset=true) {
    const button=section.querySelector('[data-seller-new]');
    const editor=section.querySelector('#admin-new-account');
    editor.hidden=!show;
    button.setAttribute('aria-expanded',String(show));
    if (show) editor.querySelector('input').focus();
    else {
      if (reset) {
        editor.querySelector('form').reset();
        language.setText(editor.querySelector('[role=alert]'),'');
      }
      button.focus();
    }
  }

  document.addEventListener('click', event => {
    const create=event.target.closest('[data-seller-new],[data-seller-cancel]');
    if (create) {
      showNewAccount(create.closest('#'+panelId),create.getAttribute('aria-expanded')==='false',create.hasAttribute('data-seller-cancel'));
      return;
    }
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
    if (form.matches('[data-admin-profile]')) {
      event.preventDefault();
      const button=form.querySelector('button');
      if (!window.crmCanManageAccounts || button.disabled) return;
      button.disabled=true;
      const alert=form.querySelector('[role=alert]');
      language.setText(alert,'');
      try {
        const {salesProfileId}=await request('/api/admin/my-sales-profile',{
          method:'PATCH',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({salesProfileId:form.elements.salesProfileId.value || null}),
        });
        window.crmAccount.salesProfileId=salesProfileId;
        await load(form.closest('#'+panelId));
        toast(language.text('Prodajni profil je spremljen.'));
      } catch(error) {
        language.setText(alert,error.message);
      } finally { button.disabled=false; }
      return;
    }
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
        else showNewAccount(form.closest('#'+panelId),false);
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

  window.TractoSellerAccounts = { panel, activityPanel, load: loadAccounts };
})();
