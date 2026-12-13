const renderSettings = (() => {
  const language=window.TractoCrmLanguage;
  const {span,attr}=language;
  language.register({
    'Moj račun':'My account',
    'Jezik, izgled i prijava':'Language, appearance and sign-in',
    'Jezik i izgled':'Language and appearance',
    'Pravila kontakta':'Follow-up rules',
    'Rokovi i prioriteti':'Timing and priorities',
    'Veza i uvoz':'Connection and imports',
    'Kopije i povijest':'Backups and history',
    'Preuzimanje kopije':'Download a copy',
    'Rokovi za kontakt':'Follow-up intervals',
    'Ovi se rokovi spremaju za buduću automatizaciju. Trenutačno ne mijenjaju prioritete.':'These intervals are saved for future automation. They do not currently affect priorities.',
    'Spremi rokove':'Save intervals',
    'Od 31. dana bez narudžbe kupac dobiva visok prioritet za kontakt. Nova narudžba uklanja taj razlog i zadržava ostale zadatke.':'On day 31 without an order, the customer becomes a high priority for follow-up. A new order clears this reason and keeps other tasks.',
    'Za ovo pravilo koristi se datum iz CRM narudžbe ili s kartice kupca. Računi iz e-računa ne ulaze u izračun.':'This rule uses the date from a CRM order or the customer record. Invoices from e-računi are excluded.',
    'Uvoz iz e-računa':'Import from e-računi',
    'Otvori upravljanje katalogom':'Open catalogue management',
    'Otvori uvoz partnera':'Open partner import'
  });
  const intervals=[
    ['callDays','Redoviti kontakt s kupcem','Broj dana od prethodnog kontakta','Interval kontakta u danima',365],
    ['quoteDays','Ponovno javljanje nakon ponude','Broj radnih dana nakon slanja','Interval nakon ponude',60],
    ['newDays','Prvi kontakt za novi upit','Željeni rok obrade novog potencijalnog kupca','Rok za novi upit',30]
  ];

  function personal(){
    const linked=window.crmGoogleSsoLinked;
    return language.panel()+(window.TractoCrmAppearance?.panel()||'')+
      (window.crmGoogleSsoConfigured?`<section class="settings-google" aria-labelledby="crm-google-settings-heading">
        <div><h2 id="crm-google-settings-heading">${span('Google prijava')}</h2>
          <p>${span(linked?'Google račun je povezan.':'Google račun nije povezan.')}</p></div>
        <a class="btn soft" href="/auth/google/settings">${span(linked?'Upravljaj Google vezom':'Poveži Google račun')}</a>
      </section>`:'');
  }

  function followUp(){
    return `<section><h2>${span('Rokovi za kontakt')}</h2>
      <p>${span('Ovi se rokovi spremaju za buduću automatizaciju. Trenutačno ne mijenjaju prioritete.')}</p>
      <form id="rules">
        ${intervals.map(([name,label,description,inputLabel,max])=>`<label class="settings-rule">
          <span><strong>${span(label)}</strong><small>${span(description)}</small></span>
          <input ${attr('aria-label',inputLabel)} name="${name}" type="number" min="1" max="${max}" value="${esc(rules[name])}" required>
          ${span('dana')}
        </label>`).join('')}
        <div class="settings-actions">
          <button class="btn blue">${span('Spremi rokove')}</button>
          <button type="button" class="btn soft" data-action="newlead">+ ${span('Novi potencijalni kupac')}</button>
        </div>
      </form></section>
      <section><h2>${span('Kupac bez narudžbe više od 30 dana')}</h2>
        <p>${span('Od 31. dana bez narudžbe kupac dobiva visok prioritet za kontakt. Nova narudžba uklanja taj razlog i zadržava ostale zadatke.')}</p>
        <p>${span('Za ovo pravilo koristi se datum iz CRM narudžbe ili s kartice kupca. Računi iz e-računa ne ulaze u izračun.')}</p>
      </section>`;
  }

  function selectTab(tab){
    const root=tab.closest('.settings-layout');
    for(const button of root.querySelectorAll('[data-settings-tab]')){
      const active=button===tab;
      button.tabIndex=active?0:-1;
      button.setAttribute('aria-selected',String(active));
      document.getElementById(button.getAttribute('aria-controls')).hidden=!active;
    }
  }
  document.addEventListener('click',event=>{
    const tab=event.target.closest('[data-settings-tab]');
    if(tab)selectTab(tab);
    if(event.target.closest('[data-settings-catalog]')&&!event.ctrlKey&&!event.metaKey)crmCatalogManagementOpen=true;
  });
  document.addEventListener('keydown',event=>{
    const current=event.target.closest('[data-settings-tab]');
    if(!current||event.ctrlKey||event.metaKey||event.altKey)return;
    const tabs=[...current.parentElement.querySelectorAll('[data-settings-tab]')];
    const index=tabs.indexOf(current);
    const grid=tabs[0].offsetTop===tabs[1].offsetTop;
    const step=grid?2:1;
    const next={Home:0,End:tabs.length-1,ArrowDown:index+step,ArrowRight:index+1,ArrowUp:index-step,ArrowLeft:index-1}[event.key];
    if(next===undefined)return;
    event.preventDefault();
    const tab=tabs[(next+tabs.length)%tabs.length];
    selectTab(tab);
    tab.focus();
  });

  return function settingsPage(){
    const admin=window.crmCanManageAccounts;
    const connection=window.TractoERacuniAdmin?.panel();
    const erp=connection && connection+`<section><h2>${span('Uvoz iz e-računa')}</h2>
      <div class="settings-actions">
        <a class="btn soft" data-settings-catalog href="#crm/products">${span('Otvori upravljanje katalogom')}</a>
        <a class="btn soft" href="#crm/import">${span('Otvori uvoz partnera')}</a>
      </div></section>`;
    const sections=[
      ['account','user','Moj račun',window.crmGoogleSsoConfigured?'Jezik, izgled i prijava':'Jezik i izgled',personal()],
      ['rules','calendar','Pravila kontakta','Rokovi i prioriteti',followUp()],
      ['erp','box','e-računi','Veza i uvoz',erp],
      ['data','file','CRM podaci',admin?'Kopije i povijest':'Preuzimanje kopije',window.TractoExports?.panel()]
    ].filter(section=>section[4]);
    return `<div class="settings-page" ${language.region()}>
      <div class="crmheading"><h1>${span('Postavke')}</h1></div>
      <div class="settings-layout">
        <div class="settings-nav" role="tablist" aria-orientation="vertical" ${attr('aria-label','Postavke')}>
          ${sections.map(([key,symbol,title,description],i)=>`<button type="button" role="tab"
            id="settings-tab-${key}" aria-controls="settings-view-${key}" aria-selected="${i===0}"
            data-settings-tab="${key}" tabindex="${i===0?0:-1}">
            ${icon(symbol)}<span><strong>${span(title)}</strong><small>${span(description)}</small></span>
          </button>`).join('')}
        </div>
        ${sections.map(([key,,,,content],i)=>`<div class="settings-view" id="settings-view-${key}" role="tabpanel"
          aria-labelledby="settings-tab-${key}" ${i?'hidden':''}>${content}</div>`).join('')}
      </div>
    </div>`;
  };
})();
