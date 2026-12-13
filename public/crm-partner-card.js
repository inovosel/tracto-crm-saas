/* Dedicated profile for a sales prospect or customer, keyed by the existing CRM record. */
(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const cardPrefix = '#crm/partner/';
  const partnerSource = new Map((window.TRACTO_TABIDOO?.partners || []).map(partner => [partner.id, partner.raw]));

  const interests = categories.map(({id,name,brand}) => ({
    id, brand, label: `${brand} · ${name}`,
    groups: [...new Set(baseProducts.filter(product=>product.cat===id)
      .map(product=>product.subcategory).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'hr'))
  }));
  const choiceKey = (brand,group='') => JSON.stringify([brand,group]);
  const interestChoices = new Map(interests.flatMap(({id,groups}) =>
    ['',...groups].map(group=>[choiceKey(id,group),{brand:id,group}])));
  const annualPlanLimit = 999999999 * 12;
  const amountSaved = amount => Number.isFinite(amount) && amount>=0;
  function annualPlanFor(record) {
    if (amountSaved(record.annualPlan)) return record.annualPlan;
    if (amountSaved(record.monthlyPotential)) return Math.round(record.monthlyPotential*100)*12/100;
    return null;
  }

  function interestSelect(name,label,interest) {
    const selected = interest ? choiceKey(interest.brand,interest.group) : '';
    const option = (id,group,text) => {
      const value=choiceKey(id,group);
      return ui`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(text)}</option>`;
    };
    return ui`<label class="field">${label}<select name="${name}">
      <option value="">Odaberi brend ili skupinu</option>
      ${interests.map(({id,brand,label,groups})=>ui`<optgroup label="${esc(label)}">
        ${option(id,'',label+' · sve skupine')}${groups.map(group=>option(id,group,brand+' · '+group)).join('')}</optgroup>`).join('')}
      </select></label>`;
  }

  const searchKey = text => String(text??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('hr');
  const activitySlots = ['activity1','activity2','activity3'];
  const activityKey = text => searchKey(text).trim().replace(/\s+/g,' ');
  const activityCatalog = new Map();
  function activityOptions(label, values) {
    const unique = values.filter(value=>{
      const key=activityKey(value);
      if (activityCatalog.has(key)) return false;
      activityCatalog.set(key,value);
      return true;
    });
    return [label,unique];
  }
  const activitySections = [
    ...Object.values(TractoCustomerGroups.groups).map(group=>[group.label,Object.values(group.sections).flat()]),
    ...window.TractoBaseActivityGroups
  ].map(([label,values])=>activityOptions(label,values));

  const legacyActivities = record => (record.businessActivities || (record.sourceSegments||[]).join(', '))
    .split(/[,\n;]+/u).map(value=>value.trim()).filter(Boolean);
  const knownActivity = value => typeof value==='string' && activityCatalog.get(activityKey(value))===value;
  function activitiesFor(record) {
    const candidates=[...legacyActivities(record),record.customerGroup,record.segment];
    return record.activityGroups ?? [...new Set(candidates.map(value=>activityCatalog.get(activityKey(value))).filter(Boolean))].slice(0,3);
  }
  window.TractoPartnerActivities={sections:activitySections,forRecord:activitiesFor,has:knownActivity};

  function activityFields(record) {
    const oldValues=legacyActivities(record);
    const selected=activitiesFor(record);
    const earlier=record.businessActivities && oldValues.some(value=>!activityCatalog.has(activityKey(value)));
    return ui`<fieldset class="partner-lead-activities partner-activity-fields">
      <legend>Djelatnosti · do 3 odabira</legend>
      <div class="partner-activity-grid">
        ${activitySlots.map((name,index)=>ui`<label class="field">Djelatnost ${index+1}
          <select name="${name}"><option value="">Odaberi djelatnost</option>
            ${activitySections.map(([label,values])=>ui`<optgroup label="${esc(label)}">${values.map(value=>
              ui`<option value="${esc(value)}"${selected[index]===value?' selected':''}>${esc(value)}</option>`).join('')}</optgroup>`).join('')}
          </select></label>`).join('')}
      </div>
      ${earlier?ui`<small>Prethodni opis djelatnosti · ${esc(record.businessActivities)}</small>`:''}
    </fieldset>`;
  }

  window.crmLeadProfileFields = function (record={},activitiesFirst=false) {
    return ui`<div class="partner-lead-profile-grid">
      ${activitiesFirst?activityFields(record):''}
      ${interestSelect('primaryInterest','Primarni brend ili skupina proizvoda',record.productInterest ? record.productInterest.primary : (record.program?{brand:record.program,group:''}:null))}
      ${interestSelect('secondaryInterest','Sekundarni brend ili skupina proizvoda',record.productInterest?.secondary)}
      <label class="field">Godišnji plan (€ bez PDV-a) · obavezno
        <input name="annualPlan" type="number" min="0" max="${annualPlanLimit}" step="0.01" inputmode="decimal"
          value="${annualPlanFor(record)??''}" required>
        ${!amountSaved(record.annualPlan)&&amountSaved(record.monthlyPotential)?
          ui`<small>Početna procjena iz prethodnog unosa. Možeš je urediti.</small>`:''}
      </label>
      ${activitiesFirst?'':activityFields(record)}
    </div>`;
  };

  window.crmReadLeadProfile = function (data) {
    const raw=String(data.annualPlan??'').trim();
    const amount=Number(raw);
    if (!raw || !amountSaved(amount) || amount>annualPlanLimit || !/^\d+(?:\.\d{0,2})?$|^\.\d{1,2}$/.test(raw)) {
      throw new Error('Unesi godišnji plan u eurima, s najviše dvije decimale.');
    }
    const primary=interestChoices.get(data.primaryInterest)||null;
    const secondary=interestChoices.get(data.secondaryInterest)||null;
    if ((data.primaryInterest&&!primary)||(data.secondaryInterest&&!secondary)) throw new Error('Odaberi skupinu iz kataloga.');
    if (primary&&primary===secondary) throw new Error('Primarni i sekundarni odabir moraju se razlikovati.');
    const activityGroups=activitySlots.map(name=>data[name]).filter(Boolean);
    if (activityGroups.some(value=>!knownActivity(value))) {
      throw new Error('Odaberi djelatnost iz izbornika.');
    }
    if (new Set(activityGroups).size!==activityGroups.length) {
      throw new Error('Svaku djelatnost možeš odabrati samo jednom.');
    }
    return {productInterest:{primary,secondary},activityGroups,annualPlan:Math.round(amount*100)/100};
  };

  function salesProfile(record) {
    const annualPlan=annualPlanFor(record);
    return ui`<section class="card partner-card-section partner-lead-profile" aria-labelledby="partner-lead-profile-title">
      <header><h2 id="partner-lead-profile-title">Djelatnosti i prodajni plan</h2><span class="pill ${annualPlan!==null?'blue':'amber'}">
        ${annualPlan!==null?money(annualPlan)+' / god.':'Godišnji plan nedostaje'}</span></header>
      <form id="partner-lead-profile" data-id="${esc(record.id)}">
        ${crmLeadProfileFields(record,true)}
        <button type="submit" class="btn blue small">Spremi prodajni potencijal</button>
        <p class="base-import-error" role="alert"></p>
      </form>
    </section>`;
  }

  document.addEventListener('submit',async event=>{
    const form=event.target;
    if (form.id!=='partner-lead-profile') return;
    event.preventDefault();
    if (form.dataset.crmSaving) return;
    let change;
    try {
      change=crmReadLeadProfile(Object.fromEntries(new FormData(form)));
    } catch (error) {
      form.querySelector('[role=alert]').textContent=t(error.message);
      return;
    }
    const current=readStore('tracto_demo_leads',leads);
    const record=current.find(entry=>String(entry.id)===form.dataset.id && ['lead','customer'].includes(crmStage(entry)));
    if (!record) return;
    const updated=current.map(entry=>entry===record?{...entry,...change}:entry);
    if (await crmConfirmFormSave(form, () => {
      crmStore.setItem('tracto_demo_leads',JSON.stringify(updated));
      leads=updated;
    })) {
      crmRequestRender();
      toast(t("Prodajni potencijal je spremljen."));
    }
  });

  const usedProductIds = record => Array.isArray(record.usedProductIds) ? record.usedProductIds : [];

  function documentProducts(record) {
    const items=new Map();
    const documents=window.crmBuyerDocuments(record.id);
    const purchases=TractoCustomerSales.orderHistory(record).filter(TractoCRM.isPurchase);
    const groups=[
      ['purchased',purchases.map(order=>order.items)],
      ['ordered',documents.filter(order=>!order.quoteOnly).map(order=>order.items)],
      ['offered',window.crmSentQuoteItems(documents)]
    ];
    for (const [status,lists] of groups) {
      for (const list of lists) {
        for (const line of list||[]) {
          if (!(Number(line.quantity??line.qty)>0)) continue;
          const id=Number(line.productId??line.id);
          const sku=line.code||line.sku;
          const product=findProduct(id);
          const key=Number.isFinite(id)&&id>0?id:sku||line.name;
          if (key==null || items.has(key)) continue;
          items.set(key,{id:product?.id??id,name:product?.name||line.name||'Artikl',sku:product?.sku||sku,brand:product?.brand,status});
        }
      }
    }
    return items;
  }

  const pricingSummary = terms => terms.netPrice===null?'Cijena i rabat':`${crmProductPricing.display(terms)} bez PDV-a · rabat ${terms.discountRate} %`;

  function productPricingForm(record,id) {
    const terms=crmProductPricing.forProduct(record,id);
    return ui`<details class="partner-product-pricing"><summary>${pricingSummary(terms)}</summary>
      <form data-partner-price="${esc(id)}">
        <div class="partner-price-fields">${crmProductPricing.fields(terms)}</div>
        <p class="note">Jedinično nakon rabata: <strong data-crm-final>${crmProductPricing.display(terms)}</strong></p>
        <button type="submit" class="btn soft small">Spremi cijenu i rabat</button>
        <p role="status" class="note" data-partner-price-status></p>
        <p role="alert" class="base-import-error"></p>
      </form>
    </details>`;
  }

  document.addEventListener('submit',async event=>{
    const form=event.target;
    if (!form.matches('[data-partner-price]')) return;
    event.preventDefault();
    if (form.dataset.crmSaving) return;
    const id=Number(form.dataset.partnerPrice);
    const partnerId=form.closest('.partner-products').dataset.partnerId;
    const status=form.querySelector('[data-partner-price-status]');
    status.textContent='';
    const terms=crmProductPricing.read(form.elements.base.value,form.elements.discount.value);
    if (!terms) {
      form.querySelector('[role=alert]').textContent=t("Unesi cijenu bez PDV-a i rabat od 0 do 100 %.");
      return;
    }
    const current=readStore('tracto_demo_leads',leads);
    const record=current.find(entry=>String(entry.id)===partnerId && ['lead','customer'].includes(crmStage(entry)));
    if (!record || !findProduct(id)) return;
    const productPricing={...record.productPricing};
    if (terms.basePrice===null) delete productPricing[id];
    else productPricing[id]={basePrice:terms.basePrice,discountRate:terms.discountRate};
    const next=current.map(entry=>entry===record?{...record,productPricing}:entry);
    if (!await crmConfirmFormSave(form, () => {
      crmStore.setItem('tracto_demo_leads',JSON.stringify(next));
      leads=next;
    })) return;
    form.closest('details').querySelector('summary').textContent=pricingSummary(terms);
    status.textContent=terms.basePrice===null?t("Cijena je uklonjena."):t("Cijena i rabat su spremljeni.");
  });

  function productTile(record, product, {used=false, selected=false}={}) {
    const meta=[product.sku,product.brand].filter(Boolean).join(' · ');
    const ordered=['ordered','purchased'].includes(product.status);
    const offered=product.status==='offered';
    return ui`<li class="partner-product-tile ${ordered?'ordered':offered?'offered':''}">
      ${findProduct(product.id)?ui`<label class="partner-product-choice">
        <input type="checkbox" data-partner-product-select value="${esc(product.id)}" ${selected?'checked':''}>
        <span><strong>${esc(product.name)}</strong>${meta?ui`<small>${esc(meta)}</small>`:''}</span>
      </label>`:ui`<strong>${esc(product.name)}</strong>${meta?ui`<small>${esc(meta)}</small>`:''}`}
      <span class="pill ${ordered?'green':offered?'amber':'blue'}">${ordered?(product.status==='purchased'?'Evidentirana kupnja':'U narudžbi kupca'):offered?'Ponuda poslana':'Koristi · bez ponude ili narudžbe'}</span>
      ${used&&product.status?ui`<small>Označen kao proizvod koji koristi</small>`:''}
      ${findProduct(product.id)?productPricingForm(record,product.id):''}
      ${used?ui`<button type="button" class="btn soft small" data-partner-product="remove" data-product-id="${esc(product.id)}">Makni iz proizvoda koje koristi</button>`:''}
    </li>`;
  }

  function partnerProducts(record,selection=new Set(),products=documentProducts(record)) {
    const used=new Set(usedProductIds(record));
    const ordered=[...products.values()].filter(product=>product.status!=='offered');
    const offered=[...products.values()].filter(product=>product.status==='offered');
    const usedOnly=[...used].filter(id=>!products.has(id));
    const tiles=list=>ui`<ul class="partner-product-grid">${list.map(product=>productTile(record,product,
      {used:used.has(product.id),selected:selection.has(product.id)})).join('')}</ul>`;
    return ui`<section class="card partner-card-section partner-products" data-partner-id="${esc(record.id)}" aria-labelledby="partner-products-title">
      <h2 id="partner-products-title">Proizvodi kupca</h2>
      <div class="partner-product-actions">
        <span role="status" data-partner-product-count>Odabrano 0</span>
        <button type="button" class="btn blue small" data-partner-document="quote" disabled>Izradi ponudu</button>
        <button type="button" class="btn soft small" data-partner-document="order" disabled>Izradi narudžbu kupca</button>
      </div>
      <label class="field">Dodaj proizvod koji koristi
        <input type="search" data-partner-product-search autocomplete="off" placeholder="Traži po nazivu, šifri ili brendu">
      </label>
      <div data-partner-product-results></div>
      <p class="base-import-error" role="alert" data-partner-products-error></p>
      <h3>Naručeno od Tracta · ${ordered.length}</h3>
      ${ordered.length?tiles(ordered):ui`<p class="note">Još nema artikala u povezanim narudžbama.</p>`}
      <h3>Poslane ponude · bez narudžbe · ${offered.length}</h3>
      ${offered.length?tiles(offered):ui`<p class="note">Artikl se ovdje prikazuje kad ponudu označiš kao poslanu.</p>`}
      <h3>Koristi · bez ponude ili narudžbe · ${usedOnly.length}</h3>
      ${usedOnly.length?tiles(usedOnly.map(id=>findProduct(id)||{id,name:'Artikl više nije u katalogu'}))
        :ui`<p class="note">Još nema drugih ručno dodanih proizvoda.</p>`}
    </section>`;
  }

  const selectedProducts = section => new Set([...section.querySelectorAll('[data-partner-product-select]:checked')]
    .map(input=>Number(input.value)));

  function updateProductActions(section) {
    const count=selectedProducts(section).size;
    section.querySelector('[data-partner-product-count]').textContent='Odabrano '+count;
    for (const button of section.querySelectorAll('[data-partner-document]')) button.disabled=count===0;
  }

  document.addEventListener('change',event=>{
    if (event.target.matches('[data-partner-product-select]')) updateProductActions(event.target.closest('.partner-products'));
  });

  document.addEventListener('input',event=>{
    const input=event.target;
    if (!input.matches('[data-partner-product-search]')) return;
    const section=input.closest('.partner-products');
    const results=section.querySelector('[data-partner-product-results]');
    const query=searchKey(input.value).trim();
    if (!query) {
      results.innerHTML='';
      return;
    }
    const record=leads.find(entry=>String(entry.id)===section.dataset.partnerId);
    if (!record) return;
    const used=new Set(usedProductIds(record));
    const terms=query.split(/\s+/);
    const matches=[...catalogIndex.values()].filter(product=>{
      if (used.has(product.id)) return false;
      const text=searchKey([product.name,product.sku,product.brand].join(' '));
      return terms.every(term=>text.includes(term));
    }).slice(0,12);
    results.innerHTML=matches.length?ui`<ul class="partner-product-results">${matches.map(product=>
      ui`<li><span><strong>${esc(product.name)}</strong><small>${esc([product.sku,product.brand].filter(Boolean).join(' · '))}</small></span>
      <button type="button" class="btn soft small" data-partner-product="add" data-product-id="${esc(product.id)}" aria-label="Dodaj ${esc(product.name)}${product.sku?' · '+esc(product.sku):''}">Dodaj</button></li>`).join('')}</ul>`
      :ui`<p class="note">Nema novih proizvoda koji odgovaraju pretrazi.</p>`;
  });

  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-partner-product], [data-partner-document]');
    if (!button) return;
    const section=button.closest('.partner-products');
    if (button.dataset.partnerDocument) {
      crmDocumentFromProducts(section.dataset.partnerId,[...selectedProducts(section)],button.dataset.partnerDocument);
      return;
    }
    if (section.dataset.savingProducts) return;
    const current=readStore('tracto_demo_leads',leads);
    const record=current.find(entry=>String(entry.id)===section.dataset.partnerId && ['lead','customer'].includes(crmStage(entry)));
    if (!record) return;
    const id=Number(button.dataset.productId);
    const used=new Set(usedProductIds(record));
    const adding=button.dataset.partnerProduct==='add';
    if (adding) {
      if (!findProduct(id)) return;
      used.add(id);
    } else used.delete(id);
    const error=section.querySelector('[data-partner-products-error]');
    error.textContent='';
    section.dataset.savingProducts='true';
    button.disabled=true;
    try {
      const next=current.map(entry=>entry===record?{...record,usedProductIds:[...used]}:entry);
      crmStore.setItem('tracto_demo_leads',JSON.stringify(next));
      leads=next;
      if (!await crmStore.flush()) {
        error.textContent=t("Spremanje popisa nije potvrđeno. Provjeri obavijest o spremanju ili pokušaj ponovno.");
        return;
      }
    } catch {
      error.textContent=t("Promjena se trenutačno ne može spremiti.");
      return;
    } finally {
      delete section.dataset.savingProducts;
      button.disabled=false;
    }
    if (!section.isConnected) return;
    const updated=leads.find(entry=>entry.id===record.id);
    if (!updated) return;
    const parent=section.parentElement;
    section.outerHTML=partnerProducts(updated,selectedProducts(section));
    const refreshed=parent.querySelector('.partner-products');
    updateProductActions(refreshed);
    refreshed.querySelector('[data-partner-product-search]').focus();
    toast(adding?t("Proizvod je dodan na karticu."):t("Proizvod je maknut s popisa onih koje koristi."));
  });

  function fields(entries) {
    return ui`<dl class="partner-card-fields">${entries.map(([label, value, tone]) =>
      ui`<div${tone?` class="${tone}"`:''}><dt>${label}</dt><dd>${esc(value || '—')}</dd></div>`
    ).join('')}</dl>`;
  }

  function directionsUrl(address, city, country) {
    const street = String(address ?? '').trim();
    if (!street || /^(?:[-–—]+|n\/?a)$/i.test(street)) return '';
    const destination = [street,city,country].reduce((parts,value)=>{
      const part = String(value ?? '').trim();
      if (part && !parts.join(', ').toLocaleLowerCase('hr').includes(part.toLocaleLowerCase('hr'))) parts.push(part);
      return parts;
    },[]).join(', ');
    const url = new URL('https://www.google.com/maps/dir/');
    url.search = new URLSearchParams({api:'1',destination,travelmode:'driving'}).toString();
    return url.href;
  }

  function profile(record,openDetails) {
    const customer = crmStage(record) === 'customer';
    const view = crmContactRecord(record);
    const source = partnerSource.get(record.tabidooId);
    const businessAddress = record.businessAddress?.trim() || source?.['Adresa i sjedište poduzeća'];
    const country = record.country || TractoRegions.entries.find(region=>region.id===TractoRegions.territory(record))?.country;
    const directions = directionsUrl(record.branchAddress,'',country) || directionsUrl(record.businessAddress,record.region,country) || directionsUrl(source?.['Adresa i sjedište poduzeća'],record.region,country);
    const label = customer ? 'Kupac' : 'Potencijalni kupac';
    const listName = customer ? 'Kupci' : 'Potencijalni kupci';
    const listRoute = customer ? '#crm/clients' : '#crm/leads';
    const docProducts = documentProducts(record);
    const suggestions = usedProductIds(record).filter(id=>!docProducts.has(id)).map(findProduct).filter(Boolean).slice(0,3);
    const activity = view.done && !view.nextDate ? 'Nema zakazanog kontakta' : view.reason;
    return ui`<article class="partner-card-page" data-partner-record="${esc(record.id)}">
      <nav aria-label="Povratak na popis"><a href="${listRoute}">← ${listName}</a></nav>
      <header class="card partner-card-hero">
        <div class="partner-card-title">
          <span class="avatar" aria-hidden="true">${esc(record.name.trim().slice(0, 2).toUpperCase())}</span>
          <div><span class="lifecycle-label ${customer ? 'customer' : 'lead'}">${label}</span>
          <h1>${esc(record.name)}</h1>
          <p>${esc([record.segment, TractoRegions.label(record)].filter(Boolean).join(' · '))}</p></div>
        </div>
        <div class="partner-card-actions">
          ${directions ? ui`<a class="btn soft small" href="${esc(directions)}" target="_blank" rel="noopener noreferrer">Upute do kupca</a>` : ''}
          ${crmGmailLink(record.email,undefined,undefined,true)}
          <button type="button" class="btn blue small" data-action="call" data-id="${record.id}">Zabilježi poziv</button>
          <button type="button" class="btn soft small" data-action="neworder" data-id="${record.id}">Nova narudžba kupca</button>
        </div>
      </header>
      ${window.TractoPriorityRules?.flowPanel(record) || ''}
      ${window.TractoLeadReview?.card(record)||''}
      ${customer ? ui`<section class="card partner-card-section partner-assortment" aria-label="Širenje asortimana">
        <div><h2>Širenje asortimana</h2><span class="pill ${record.assortmentClosedAt?'gray':'blue'}">${record.assortmentClosedAt?'Zatvoreno · asortiman pokriven':'Otvoreno · u prodajnom lijevku'}</span></div>
        <button type="button" class="btn ${record.assortmentClosedAt?'soft':'blue'} small" data-partner-assortment="${esc(record.id)}">${record.assortmentClosedAt?'Ponovno otvori širenje':'Zatvori širenje asortimana'}</button>
      </section>` : ''}
      ${window.TractoSalesProcess?.summary(record,record.assortmentClosedAt?[]:suggestions) || ''}
      <div class="partner-card-grid">
        <section class="card partner-card-section">
          <h2>Osnovni podaci</h2>
          ${fields([
            ['Kontakt osoba', record.person], ['Telefon', record.phone], ['E-mail', record.email],
            ['OIB', record.oib || source?.OIB], ['Adresa dostave', record.deliveryAddress], ['Adresa poduzeća', businessAddress], ['Adresa poslovnice', record.branchAddress], ['Mjesto', record.region]
          ])}
          <button type="button" class="btn soft small partner-basic-edit" data-action="detail" data-id="${record.id}">Dodatni podaci i uređivanje</button>
        </section>
        <section class="card partner-card-section">
          <h2>Prodajni pregled</h2>
          ${fields([
            ['Status', record.status], ['Vlasnik zapisa', crmSellerName(record.sellerId)||'Nije dodijeljen'],
            ['Zadnji kontakt', record.last],
            ...(customer ? [['Zadnja kupnja', TractoPurchasePriority.lastPurchase(record,orders,leads,TractoCRM)]] : []),
            ['Prioritet', view.done ? '' : view.priority], ['Termin kontakta', view.nextDate], ['Sljedeći korak', activity, 'next-step']
          ])}
          <details class="partner-owner-edit" data-partner-sales-detail="owner" ${openDetails.has('owner')?'open':''}>
            <summary>Dodjela prodavatelja</summary>${crmOwnerForm(record)}
          </details>
        </section>
      </div>
      ${customer ? renderCustomerOrderPulse(record) : ''}
      <div class="partner-workspace">
        ${partnerProducts(record,undefined,docProducts)}
        ${salesProfile(record)}
      </div>
      ${customer ? renderCustomerSales(record,openDetails) :
        ui`<details class="card partner-sales-disclosure" data-partner-sales-detail="documents" ${openDetails.has('documents')?'open':''}>
          <summary>Narudžbe i dokumenti</summary>${renderBuyerDocuments(record)}</details>`}
    </article>`;
  }

  document.addEventListener('click',event=>{
    const button = event.target.closest('[data-partner-assortment]');
    if (!button) return;
    const record = leads.find(entry=>String(entry.id)===button.dataset.partnerAssortment && crmStage(entry)==='customer');
    if (!record) return;
    const reopen = Boolean(record.assortmentClosedAt);
    if (!reopen && !window.confirm(t("Zatvoriti širenje asortimana i maknuti kupca iz prodajnog lijevka?"))) return;
    if (reopen) delete record.assortmentClosedAt;
    else record.assortmentClosedAt = TractoPurchasePriority.today();
    record.history = [reopen?'Ponovno otvoreno širenje asortimana':'Zatvoreno širenje asortimana · asortiman pokriven',...(Array.isArray(record.history)?record.history:[])];
    save();
    crmRequestRender();
    toast(reopen?t("Kupac je vraćen u prodajni lijevak."):t("Širenje asortimana je zatvoreno."));
  });

  const priorDetail = detail;
  detail = function (id) {
    const record = leads.find(entry => entry.id === id);
    if (!record) return;
    priorDetail(id);
    const target = cardPrefix + id;
    if (crmStage(record) === 'contact' || location.hash === target) return;
    document.querySelector('#overlay .drawerhead')?.insertAdjacentHTML('afterend',
      ui`<a class="btn soft small partner-card-drawer-link" href="${target}">Otvori punu karticu →</a>`);
  };

  const priorRender = render;
  render = function () {
    const route = location.hash;
    if (!route.startsWith(cardPrefix)) return priorRender();
    const id = route.slice(cardPrefix.length);
    const record = leads.find(entry => String(entry.id) === id && crmStage(entry) !== 'contact');
    selectCatalogLanguage();
    closeOverlay();
    const app=$('#app');
    const current=app.querySelector('[data-partner-record]');
    const openDetails=new Set(current?.dataset.partnerRecord===id?
      [...current.querySelectorAll('[data-partner-sales-detail][open]')].map(detail=>detail.dataset.partnerSalesDetail):[]);
    app.innerHTML = crmShell(record ? profile(record,openDetails) :
      ui`<section class="card partner-card-section"><h1>Kartica nije dostupna</h1>
      <p>Otvori karticu iz popisa potencijalnih kupaca ili kupaca.</p>
      <a class="btn soft small" href="#crm/leads">Potencijalni kupci</a>
      <a class="btn soft small" href="#crm/clients">Kupci</a></section>`);
    document.title = record ? `TRACTO CRM — ${record.name}` : t("TRACTO CRM — Kartica");
    window.scrollTo(0, 0);
  };
  if (location.hash.startsWith(cardPrefix)) crmRequestRender();
})();
