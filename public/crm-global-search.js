(() => {
  const language = window.TractoCrmLanguage;
  const dialog = document.getElementById('crm-global-search');
  const input = dialog.querySelector('input');
  const status = dialog.querySelector('[role="status"]');
  const results = dialog.querySelector('.crm-global-search-results');
  const customerList = dialog.querySelector('[data-crm-global-search-customers]');
  const groups = {
    partners:'Kupci i partneri',
    contacts:'Kontakt osobe',
    products:'Artikli',
    orders:'Narudžbe',
    quotes:'Ponude',
  };
  let index = [];
  let matches = [];
  let timer;

  function searchIndex() {
    const entries = [];
    const partnersByTabidooId = new Map(leads.filter(record=>record.tabidooId!=null)
      .map(record=>[String(record.tabidooId), record]));
    const add = (kind,id,label,description,values=[],legacy=false) => {
      if (!label) return;
      entries.push({
        kind,id,label,description,legacy,
        first:crmNormalizeSearch(label),
        key:crmNormalizeSearch(description),
        text:[label,description,...values].map(crmNormalizeSearch).join(' '),
      });
    };

    for (const record of leads) {
      add('partners',record.id,record.name,record.person||record.region||'',
        [record.email,record.phone,record.oib,record.segment]);
    }
    for (const contact of window.TRACTO_TABIDOO?.contacts || []) {
      const raw = contact.raw || {};
      const company = partnersByTabidooId.get(String(contact.partnerId));
      add('contacts',contact.id,raw['Ime i prezime'],company?.name||raw.Funkcija||'',
        [raw['E-mail'],raw['mob/tel_1:'],raw['mob/tel_2'],raw.Funkcija]);
    }
    for (const product of products) {
      add('products',product.id,product.name,[product.sku,product.brand].filter(Boolean).join(' · '),
        (product.variants||[]).map(variant=>variant.sku));
    }
    for (const entry of window.TractoSalesSearch?.entries() || []) {
      add(entry.kind,entry.id,entry.number,entry.label,[entry.reference]);
    }
    for (const order of orders) {
      add('orders',order.id,order.id,order.customer,[],true);
    }
    return entries;
  }

  function refresh() {
    clearTimeout(timer);
    timer = undefined;
    matches = [];
    const query = crmNormalizeSearch(input.value.trim());
    if (query.length<2) {
      status.textContent = language.text('Upiši barem dva znaka.');
      results.replaceChildren();
      return;
    }
    const words = query.split(/\s+/);
    const grouped = new Map(Object.keys(groups).map(kind=>[kind,[]]));
    const score = entry => entry.first===query || entry.key===query ? 2
      : entry.first.startsWith(query) || entry.key.startsWith(query) ? 1 : 0;
    let total = 0;
    for (const entry of index) {
      if (!words.every(word=>entry.text.includes(word))) continue;
      grouped.get(entry.kind).push(entry);
      total++;
    }
    results.innerHTML = [...grouped].map(([kind,entries])=>{
      if (!entries.length) return '';
      return `<section><h3>${language.text(groups[kind])}</h3><ul>${entries
        .sort((a,b)=>score(b)-score(a)).slice(0,5).map(entry=>{
          const position = matches.push(entry)-1;
          return `<li><button type="button" data-crm-search-result="${position}">
            <strong>${esc(entry.label)}</strong>
            ${entry.description?`<span>${esc(entry.description)}</span>`:''}
          </button></li>`;
        }).join('')}</ul></section>`;
    }).join('');
    if (!total) status.textContent = language.text('Nema rezultata.');
    else if (language.current() === 'en') {
      status.textContent = total===1 ? '1 result.'
        : total===matches.length ? `${total} results.` : `Showing ${matches.length} of ${total} results.`;
    } else {
      status.textContent = total===1 ? '1 rezultat.'
        : total===matches.length ? `${total} rezultata.` : `Prikazano ${matches.length} od ${total} rezultata.`;
    }
    results.scrollTop = 0;
  }

  function openSearch(trigger) {
    if (window.crmBooting || dialog.open || document.querySelector('dialog[open], #overlay .scrim')) return;
    language.apply();
    index = searchIndex();
    input.value = '';
    refresh();
    trigger.focus({preventScroll:true});
    dialog.showModal();
    input.focus();
  }

  function navigate(hash, go) {
    const focusMain = () => requestAnimationFrame(()=>{
      const heading = document.querySelector('.crmcontent h1');
      if (!heading) return;
      heading.tabIndex = -1;
      heading.focus({preventScroll:true});
    });
    if (location.hash!==hash) window.addEventListener('hashchange',focusMain,{once:true});
    else focusMain();
    go();
  }

  function openResult(entry) {
    if (!entry) return;
    dialog.close();
    if (entry.kind==='products') return showProduct(Number(entry.id));
    if (entry.kind==='contacts') return window.TractoTabidooContacts?.open(entry.id);
    if (entry.kind==='orders' && entry.legacy) return showLegacyCrmOrder(entry.id);
    if (entry.kind!=='partners') return window.TractoSalesSearch?.open(entry.id,entry.kind==='quotes');
    const partner = leads.find(record=>record.id===entry.id);
    if (!partner) return;
    if (crmStage(partner)==='contact') return detail(partner.id);
    const hash = '#crm/partner/'+partner.id;
    navigate(hash,()=>{location.hash=hash;});
  }

  document.addEventListener('click',event=>{
    const trigger = event.target.closest('[data-crm-global-search-open]');
    if (trigger) openSearch(trigger);
  });

  document.addEventListener('keydown',event=>{
    if (event.key.toLowerCase()!=='k' || !(event.ctrlKey||event.metaKey)
      || event.altKey || event.shiftKey || event.isComposing) return;
    const trigger = document.querySelector('[data-crm-global-search-open]');
    if (!trigger||document.querySelector('dialog[open], #overlay .scrim')) return;
    event.preventDefault();
    openSearch(trigger);
  });

  dialog.addEventListener('click',event=>{
    if (event.target===dialog || event.target.closest('[data-crm-global-search-close]')) return dialog.close();
    const button = event.target.closest('[data-crm-search-result]');
    if (button) return openResult(matches[Number(button.dataset.crmSearchResult)]);
    if (event.target===customerList) {
      dialog.close();
      navigate('#crm/leads',()=>searchCrmLeads(input.value));
    }
  });

  dialog.querySelector('form').addEventListener('submit',event=>{
    event.preventDefault();
    if (timer!==undefined) refresh();
    openResult(matches[0]);
  });

  function queueSearch(event) {
    if (event.isComposing) return;
    clearTimeout(timer);
    timer = setTimeout(refresh,250);
  }
  input.addEventListener('input',queueSearch);
  input.addEventListener('compositionstart',()=>{
    clearTimeout(timer);
    timer = undefined;
  });
  input.addEventListener('compositionend',queueSearch);

  dialog.addEventListener('keydown',event=>{
    if (!['ArrowDown','ArrowUp'].includes(event.key) || event.isComposing) return;
    if (event.target===input && timer!==undefined) refresh();
    const buttons = [...results.querySelectorAll('button')];
    const current = buttons.indexOf(event.target);
    if (!buttons.length || (event.target!==input && current<0)) return;
    event.preventDefault();
    if (event.key==='ArrowDown') buttons[(current+1)%buttons.length].focus();
    else if (current===0) input.focus();
    else buttons[current<0?buttons.length-1:current-1].focus();
  });

  dialog.addEventListener('close',()=>{
    if (dialog.open) return;
    clearTimeout(timer);
    timer = undefined;
    index = [];
    matches = [];
    input.value = '';
    results.replaceChildren();
  });
  window.addEventListener('hashchange',()=>{if(dialog.open) dialog.close();});
})();
