/* Local document drafts are separate from completed purchases and booked turnover. */
(() => {
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const language = window.TractoCrmLanguage;
  const key = 'tracto_sales_documents_v1';
  const api = '/api/e-racuni/';
  const list = () => readStore(key, []);
  const orderById = id => list().find(order => order.id === id);
  const reference = (kind,id) => 'CRM-'+kind+'-'+id.slice(0,8).toUpperCase();
  const orderNumber = order => reference('NK',order.id);
  const quoteNumber = order => reference('PO',order.id);
  const quoteContent = order => {
    const content = order.quote?.content;
    if (!content) return order;
    // A sent standalone draft stays locked until conversion, so its address is still reliable.
    if (order.quoteOnly && order.quote.sentAt && !order.quote.convertedAt && !Object.hasOwn(content,'deliverySnapshot')) {
      return {...content,deliverySnapshot:order.deliverySnapshot ?? null};
    }
    return content;
  };
  const amountDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('.')+'.' : date;
  const total = order => order.items.reduce((sum,item) => sum + Math.round(item.quantity * item.netPrice * 100),0)/100;
  const statusLabels = {
    draft:'Lokalni nacrt',
    attempted:'Prijenos za provjeru',
    remote:'Nacrt u e-računima',
    sent:'Ponuda poslana',
    declined:'Ponuda odbijena',
    converted:'Zatvorena · pretvorena u narudžbu',
  };
  const documentStatus = document => document?.convertedAt ? 'converted' : document?.declinedAt ? 'declined'
    : document?.sentAt ? 'sent' : document?.remote ? 'remote' : document?.attempted ? 'attempted' : 'draft';
  const status = document => statusLabels[documentStatus(document)];
  const filtersByKind = {
    orders:{ query:'', status:'all' },
    quotes:{ query:'', status:'all' },
  };
  const searchDelay = 250;
  let searchTimer;
  const integrationStatus = () => integration===undefined ? 'Provjera dostupnosti prijenosa u e-račune…'
    : integration ? 'Dostupan je prijenos narudžbi u e-račune kao nacrta.'
    : 'Prijenos narudžbi u e-račune je isključen.';

  let integration;
  let checking;
  let currentDocument;
  const active = new Set();
  const pendingConversions = new Map();
  const visibleOrders = () => list().map(order=>pendingConversions.get(order.id)?.original ?? order);
  const checkingOrders = new Set();
  const checkingItemCodes = new Set();
  const itemBatches = new WeakMap();
  const itemReports = new Map();
  const itemCheckTime = new Intl.DateTimeFormat('hr-HR',{dateStyle:'short',timeStyle:'medium',timeZone:'Europe/Zagreb'});
  const completedItemChecks = new Set(['verified','product_inactive','product_not_found','invalid_code']);
  const itemCheckMessages = new Map([
    ['verified', 'Artikl je pronađen u e-računima.'],
    ['product_inactive', 'Artikl postoji u e-računima i označen je kao neaktivan.'],
    ['product_not_found', 'Artikl pod ovom šifrom nije pronađen u e-računima.'],
    ['not_configured', 'Provjera artikala postavlja se u Postavke → e-računi.'],
    ['credentials_rejected', 'e-računi nisu prihvatili API prijavu.'],
    ['provider_rejected', 'e-računi su odbili provjeru artikla. Provjeri ovlasti API računa.'],
    ['unavailable', 'e-računi trenutačno nisu dostupni. Pokušaj ponovno.'],
    ['invalid_response', 'e-računi nisu vratili očekivani odgovor za ovaj artikl.'],
    ['invalid_code', 'Stavka treba valjanu šifru artikla.'],
    ['item_unavailable', 'Stavka više nije dostupna u spremljenom nacrtu.'],
    ['draft_changed', 'Spremljena šifra ove stavke se promijenila. Ponovno učitaj nacrt.'],
    ['busy', 'Druga provjera je u tijeku ili je upravo završila. Pokušaj ponovno za trenutak.'],
    ['session_expired', 'Sesija je istekla. Prijavi se ponovno.'],
    ['incomplete', 'Provjera šifre nije dovršena. Pokušaj ponovno.'],
  ]);

  function itemReport(order,number) {
    const report=itemReports.get(order.id)?.get(number);
    return report && report.code===order.items[number-1]?.code?report:null;
  }

  function itemReportText(report) {
    return report?`${t(itemCheckMessages.get(report.result))} ${t('Zadnja provjera')} ${itemCheckTime.format(report.checkedAt)}.`:'';
  }

  function hasItemRetry(order) {
    const reports=order.items.map((_,index)=>itemReport(order,index+1));
    return reports.some(Boolean) && reports.some(report=>report?.result!=='verified');
  }

  function updateItemRetry(preview,order) {
    const retry=preview?.querySelector('[data-item-retry-wrap]');
    if (retry) retry.hidden=!hasItemRetry(order);
  }

  function applyItemOutcome(preview,order,number,result) {
    if (result==='draft_changed' || result==='item_unavailable') {
      itemReports.delete(order.id);
      for (const row of preview?.querySelectorAll('[data-item-check] [role=status]')||[]) row.textContent='';
    } else if (completedItemChecks.has(result)) {
      if (!itemReports.has(order.id)) itemReports.set(order.id,new Map());
      itemReports.get(order.id).set(number,{code:order.items[number-1]?.code,result,checkedAt:Date.now()});
    } else {
      itemReports.get(order.id)?.delete(number);
    }
    updateItemRetry(preview,order);
    return itemReportText(itemReport(order,number)) || t(itemCheckMessages.get(result));
  }

  function checkIntegration(refresh=false) {
    if (checking) return checking;
    if (integration!==undefined && (!refresh || integration)) return Promise.resolve(integration);
    checking=fetch(api+'status',{headers:{Accept:'application/json'},cache:'no-store'}).then(async response => {
      integration = response.ok && (await response.json()).enabled === true;
    }).catch(() => {integration = false;}).finally(() => {
      checking=undefined;
      if ($('#sales-erp-status')) $('#sales-erp-status').textContent = language.text(integrationStatus());
      if (currentDocument && !currentDocument.quote && $('#sales-document-preview')) showDocument(currentDocument.id);
    }).then(()=>integration);
    return checking;
  }

  function writeOrder(order) {
    const reports=itemReports.get(order.id);
    if (reports) {
      for (const number of reports.keys()) if (!itemReport(order,number)) reports.delete(number);
      if (!reports.size) itemReports.delete(order.id);
    }
    const orders = list();
    const index = orders.findIndex(entry => entry.id === order.id);
    if (index < 0) orders.unshift(order);
    else orders[index] = order;
    crmStore.setItem(key, JSON.stringify(orders));
  }

  const field = (name,label,value='',extra='') =>
    ui`<label class="field">${esc(t(label))}<input name="${name}" value="${esc(value ?? '')}" ${extra}></label>`;

  function priceTerms(base,discount) {
    const baseText=String(base??'').trim();
    const discountText=String(discount??'').trim();
    const decimal=/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/;
    const basePrice=baseText===''?null:Number(baseText);
    const discountRate=Number(discountText);
    if ((baseText&&(!decimal.test(baseText)||basePrice>999999)) ||
        (discountText&&(!decimal.test(discountText)||discountRate>100)) ||
        (basePrice===null&&discountRate!==0)) return null;
    const netPrice=basePrice===null?null:
      Math.round(Math.round(basePrice*100)*(10000-Math.round(discountRate*100))/10000)/100;
    return {basePrice,discountRate,netPrice};
  }

  function productTerms(buyer,id,catalogPrice) {
    const saved=buyer?.productPricing?.[id];
    return priceTerms(saved?.basePrice??catalogPrice,saved?.discountRate) ?? priceTerms();
  }

  function pricingFields(terms,suffix='') {
    const required=suffix?' required':'';
    return `${field('base'+suffix,'Jed. cijena bez PDV-a (€)',terms.basePrice,
        'type="number" inputmode="decimal" min="0" max="999999" step="0.01" data-crm-base'+required)}
      ${field('discount'+suffix,'Rabat (%)',terms.discountRate,
        'type="number" inputmode="decimal" min="0" max="100" step="0.01" data-crm-discount')}`;
  }

  const priceDisplay = terms => terms?.netPrice==null?'—':money(terms.netPrice);
  window.crmProductPricing={read:priceTerms,forProduct:productTerms,fields:pricingFields,display:priceDisplay};

  function buyerFields(buyer={}) {
    return field('name','Naziv kupca',buyer.name,'required maxlength="160"')+
      field('taxNumber','OIB / PDV ID',buyer.taxNumber,'maxlength="24"')+
      field('street','Ulica i kućni broj',buyer.street,'maxlength="160"')+
      field('city','Mjesto',buyer.city,'maxlength="90"')+
      field('postalCode','Poštanski broj',buyer.postalCode,'maxlength="16"')+
      field('country','Država (ISO oznaka)',buyer.country||'HR','required pattern="[A-Za-z]{2}" maxlength="2"');
  }

  function buyerFor(id) {
    const lead = leads.find(entry => String(entry.id) === String(id));
    if (!lead) return {};
    const raw = lead.tabidooId ? window.TRACTO_TABIDOO?.partners.find(p=>String(p.id)===String(lead.tabidooId))?.raw : null;
    const address = lead.businessAddress || raw?.['Adresa i sjedište poduzeća'] || '';
    const match = address.match(/^(.+),\s*(\d{4,5})\s+(.+)$/u);
    return {name:lead.name,taxNumber:lead.oib || raw?.OIB || '',street:match?.[1]||address,
      postalCode:match?.[2]||'',city:match?.[3]||lead.region||'',
      country:lead.country || TractoRegions.entries.find(region=>region.id===TractoRegions.territory(lead))?.country || ''};
  }

  function editOrder(order, customerId, initialItems=[], mode='order') {
    if (order?.attempted || (order?.quoteOnly && order.quote?.sentAt)) return;
    if (order?.items.some(item => !findProduct(item.productId))) {
      toast(t('Dio artikala više nije u katalogu. Ovaj nacrt ostaje dostupan za pregled.'));
      return;
    }
    const id = order?.id || crmRecordId();
    const initialId = order?.customerId ?? customerId ?? '';
    const quote = mode==='quote';
    const showOnSave = !order && (quote || (initialItems.length>0 && (location.hash.startsWith('#crm/partner/') || location.hash==='#crm/qualification')));
    orderDraft = order ? order.items.map(item => ({id:item.productId,qty:item.quantity,basePrice:item.basePrice??item.netPrice,discountRate:item.discountRate??0})) : initialItems;
    openOverlay(t(order?'Uredi narudžbu kupca':quote?'Nova ponuda':'Nova narudžba kupca'),
      ui`<form id="sales-order-draft" data-id="${id}" data-mode="${mode}" data-show-on-save="${showOnSave}">
      <p class="note">${t(quote?'Provjeri količine i cijene bez PDV-a. Ponudu možeš ispisati, spremiti u PDF ili kasnije pretvoriti u narudžbu.'
        :showOnSave?'Provjeri količine i cijene bez PDV-a prije spremanja nacrta.'
        :'Spremi narudžbu kupca kao nacrt. Zatim iz nje možeš izraditi ponudu.')}</p>
      <fieldset data-sales-draft-fields aria-label="Podaci nacrta" style="border:0;padding:0;margin:0;min-inline-size:0">
      <label class="field">CRM kupac<select name="customerId"><option value="">Ručni unos</option>
      ${leads.map(lead=>ui`<option value="${esc(lead.id)}" ${String(lead.id)===String(initialId)?'selected':''}>${esc(lead.name)}</option>`).join('')}</select></label>
      <div id="sales-buyer-fields">${buyerFields(order?.buyer || buyerFor(initialId))}</div>
      <label class="field">Pretraži artikle<input id="order-product-search" autocomplete="off" placeholder="Naziv, šifra ili brend…"></label>
      <div id="order-product-results"></div><div id="order-draft-lines"></div>
      <div id="sales-delivery-fields">${window.TractoDelivery?.fields(initialId,order?.deliverySnapshot)||''}</div>
      <label class="field">Napomena na dokumentu<textarea name="note" maxlength="1000">${esc(order?.note||'')}</textarea></label>
      </fieldset>
      <p role="alert" class="note" data-sales-error></p><button type="submit" class="btn blue full">${t(quote?'Spremi nacrt ponude':'Spremi nacrt narudžbe')}</button></form>`);
    renderOrderDraft();
  }

  newOrder = function (id,productId,quantity) {
    const first = productId ? findProduct(productId) : null;
    editOrder(null,id,first?[{id:first.id,qty:quantity||1}]:[]);
  };

  const cartDrafts=new WeakMap();
  window.crmQuoteFromCart=lines=>{
    if(!lines.length||lines.length>100||lines.some(line=>!findProduct(line.id))){
      toast(t('Odaberi od 1 do 100 artikala dostupnih u katalogu.'),'error');
      return;
    }
    editOrder(null,'',lines.map(line=>({...line})),'quote');
    cartDrafts.set($('#sales-order-draft'),lines);
  };

  window.crmNewQuoteFor = id => {
    const record = leads.find(entry=>String(entry.id)===String(id));
    if (record && ['lead','customer'].includes(crmStage(record))) editOrder(null,record.id,[],'quote');
  };

  window.crmDocumentFromProducts = (customerId,productIds,mode,quantity=1) => {
    const buyer = leads.find(record=>String(record.id)===String(customerId));
    const selected=[...new Set(productIds)].map(findProduct);
    if (!buyer || !['lead','customer'].includes(crmStage(buyer)) || !['quote','order'].includes(mode)) return;
    if (!selected.length || selected.length>100 || selected.some(product=>!product)) {
      toast(t('Odaberi od 1 do 100 artikala dostupnih u katalogu.'));
      return;
    }
    editOrder(null,buyer.id,selected.map(product=>({id:product.id,qty:quantity})),mode);
  };
  function resultButton(p,extra='') {
    return ui`<button type="button" class="order-result" data-action="order-add" data-id="${p.id}">
      <span><strong>${esc(p.name)}</strong><small>${esc(p.sku)}${esc(extra)}</small></span><b aria-hidden="true">＋</b></button>`;
  }
  const priorResults = updateOrderResults;
  updateOrderResults = function (query) {
    const form=$('#sales-order-draft');
    if (!form) return priorResults(query);
    const results=$('#order-product-results');
    const q=query.trim().toLowerCase();
    if (!q) {
      results.replaceChildren();
      const id=form.elements.customerId.value;
      const buyer=id && leads.find(r=>String(r.id)===id);
      if (!buyer) return;
      const entries=TractoCustomerSales.purchases(buyer).map(x=>({day:x.day,items:x.order.items}));
      for (const x of window.crmLoadedInvoiceItems?.(buyer)||[]) entries.push({...x,invoice:true});
      const selected=new Set(orderDraft.map(line=>Number(line.id)));
      const suggestions=TractoCustomerInsights.repeatProducts(entries,catalogIndex,
        TractoPurchasePriority.day(TractoPurchasePriority.today()))
        .filter(x=>!selected.has(Number(x.product.id))).slice(0,8);
      if (!suggestions.length) return;
      const en=language.current()==='en';
      results.innerHTML=`<details class="sales-repeat"><summary>${en?'Previously purchased':'Ranije kupljeni artikli'} (${suggestions.length})</summary>${
        suggestions.map(x=>resultButton(x.product,' · '+(en?'Last purchase ':'Zadnja kupnja ')+
          new Date(x.last).toLocaleDateString(en?'en-IE':'hr-HR',{timeZone:'UTC'}))).join('')
      }</details>`;
      return;
    }
    const matching = [...catalogIndex.values()].filter(p => p.sku &&
      [p.sku,p.name,p.brand].join(' ').toLowerCase().includes(q));
    matching.sort((a,b) => Number(String(b.sku).toLowerCase()===q)-Number(String(a.sku).toLowerCase()===q));
    results.innerHTML = matching.slice(0,8).map(p=>resultButton(p)).join('') ||
      ui`<p class="note">Nema artikala sa šifrom za taj pojam.</p>`;
  };

  const priorDraft = renderOrderDraft;
  renderOrderDraft = function () {
    const form=$('#sales-order-draft');
    if (!form) return priorDraft();
    const buyer=leads.find(record=>String(record.id)===form.elements.customerId.value);
    const search=$('#order-product-search');
    search.value='';
    updateOrderResults('');
    $('#order-draft-lines').innerHTML = orderDraft.map(line => {
      const p = findProduct(line.id);
      if (line.basePrice===undefined) Object.assign(line,productTerms(buyer,line.id,line.catalogPrice));
      return ui`<fieldset class="sales-draft-line" data-sales-line="${p.id}"><legend>${esc(p.name)}${p.sku?' · '+esc(p.sku):''}</legend>
      <div class="sales-draft-fields">
      ${field('qty-'+p.id,'Količina',line.qty,'type="number" min="0.001" max="999999" step="0.001" required data-sales-qty="'+p.id+'"')}
      ${pricingFields(line,'-'+p.id)}
      </div><p class="note">Jedinično nakon rabata: <strong data-crm-final>${priceDisplay(priceTerms(line.basePrice,line.discountRate))}</strong></p>
      <button type="button" class="btn soft small" data-action="order-remove" data-id="${p.id}">Ukloni stavku</button></fieldset>`;
    }).join('');
  };

  function printQuote(order) {
    const popup=window.open('','_blank','width=1000,height=800');
    if (!popup) return toast(t('Dopusti otvaranje novog prozora za ispis ponude.'),'error');
    popup.opener=null;
    const data=quoteContent(order);
    const number=quoteNumber(order);
    const address=[data.buyer.street,data.buyer.postalCode,data.buyer.city,data.buyer.country].filter(Boolean).join(' · ');
    const css=esc(new URL('/crm-sales-documents.css?v=quote-print-1',location.href).href);
    const logo=esc(new URL('/assets/logos/tracto-official.svg',location.href).href);
    const script=esc(new URL('/crm-quote-print.js?v=1',location.href).href);
    const html=ui`<!doctype html><html lang="${language.current()}"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>Ponuda ${esc(number)}</title>
      <link rel="stylesheet" href="${css}">
      <script defer src="${script}"></script></head><body class="quote-print-page">
      <div class="quote-print-toolbar"><button type="button" id="quote-print-button" disabled>Ispiši ili spremi kao PDF</button></div>
      <main class="quote-print-sheet">
        <header class="quote-print-header">
          <div><img src="${logo}" alt="TRACTO"><p>Tracto d.o.o. · tracto.hr</p></div>
          <div><h1>Informativna ponuda</h1><strong>${esc(number)}</strong><p>Datum ${esc(amountDate(order.quote.date))}</p></div>
        </header>
        <section class="quote-print-buyer"><h2>Kupac</h2><strong>${esc(data.buyer.name)}</strong>
          ${address?ui`<p>${esc(address)}</p>`:''}${data.buyer.taxNumber?ui`<p>OIB / PDV ID ${esc(data.buyer.taxNumber)}</p>`:''}</section>
        ${window.TractoDelivery?.summary(data)||''}<table><thead><tr><th scope="col">Artikl</th><th scope="col">Količina</th><th scope="col">Jed. bez PDV-a</th>
          <th scope="col">Rabat</th><th scope="col">Jed. nakon rabata</th><th scope="col">Iznos bez PDV-a</th></tr></thead>
          <tbody>${data.items.map(item=>ui`<tr><td><strong>${esc(item.name)}</strong>${item.code?ui`<small>${esc(item.code)}</small>`:''}</td>
            <td>${esc(item.quantity)}</td><td>${money(item.basePrice??item.netPrice)}</td>
            <td>${esc(item.discountRate??0)} %</td><td>${money(item.netPrice)}</td>
            <td>${money(Math.round(item.quantity*item.netPrice*100)/100)}</td></tr>`).join('')}</tbody></table>
        <div class="quote-print-total"><span>Ukupno bez PDV-a</span><strong>${money(total(data))}</strong></div>
        ${data.note?ui`<section class="quote-print-note"><h2>Napomena</h2><p>${esc(data.note)}</p></section>`:''}
      </main></body></html>`;
    const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
    popup.location.replace(url);
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }

  function updateQuoteSent(order,sent) {
    if (!order.quote || order.quote.convertedAt || order.quote.declinedAt || active.has(order.id) || Boolean(order.quote.sentAt)===sent) return;
    const quote={...order.quote};
    if (sent) {
      const {buyer,items,note,deliverySnapshot}=quoteContent(order);
      quote.sentAt=TractoPurchasePriority.today();
      quote.content={buyer,items,note,deliverySnapshot:deliverySnapshot ?? null};
    } else {
      delete quote.sentAt;
      delete quote.content;
      delete quote.followupDate;
    }
    try {
      writeOrder({...order,quote});
    } catch {
      return toast(t('Oznaka slanja trenutačno se ne može spremiti.'),'error');
    }
    crmRequestRender();
    showDocument(order.id,true);
    toast(t(sent?'Ponuda je označena kao poslana.':'Oznaka slanja je poništena.'));
  }

  const canSelectQuoteItems = order => order.quoteOnly && !order.attempted && !order.remote && !order.quote?.convertedAt && !order.quote?.declinedAt;

  async function convertQuote(order) {
    const id=order.id;
    if (!order.quote || order.quote.declinedAt || active.has(id)) return;
    let pending=pendingConversions.get(id);

    if (!pending) {
      if (order.quote.convertedAt) {
        showDocument(id);
        if (!order.remote) await syncOrder(id,true);
        return;
      }

      const convertedAt=TractoPurchasePriority.today();
      const {buyer,items,note,deliverySnapshot}=quoteContent(order);
      const quote={...order.quote,convertedAt,content:{buyer,items,note,deliverySnapshot}};
      let selected;
      let accepted=order.items;
      if (canSelectQuoteItems(order)) {
        const preview=$('#sales-document-preview');
        if (currentDocument?.id!==id || !currentDocument.quote || !preview) return showDocument(id,true);
        selected=new Set([...preview.querySelectorAll('[data-quote-item]:checked')].map(input=>Number(input.value)));
        accepted=items.filter((_,index)=>selected.has(index));
        if (!accepted.length) return toast(t('Označi barem jednu prihvaćenu stavku.'));
      }

      try {
        writeOrder({...order,items:accepted,quoteOnly:false,quote,
          date:order.quoteOnly&&!order.attempted?convertedAt:order.date,
          ...(order.quoteOnly?{deliverySnapshot:deliverySnapshot??null}:{}),
          brandOwnershipSnapshot:window.TractoBrandOwners?.snapshot(leads.find(r=>String(r.id)===String(order.customerId))||{})});
      } catch {
        return toast(t('Pretvorba ponude trenutačno se ne može spremiti.'),'error');
      }
      pending={original:order,selected,saving:false};
      pendingConversions.set(id,pending);
    }

    if (pending.saving) return;
    pending.saving=true;
    const previewIsOpen=()=>currentDocument?.id===id && $('#sales-document-preview');
    if (previewIsOpen()) showDocument(id,true);

    let confirmed;
    try {
      confirmed=await crmStore.flush();
    } catch {
      confirmed=false;
    } finally {
      pending.saving=false;
    }
    if (!confirmed) {
      if (previewIsOpen()) showDocument(id,true);
      else toast(t('Pretvorba ponude nije potvrđena. Ponovno otvori ponudu i provjeri spremanje.'),'error');
      return;
    }

    pendingConversions.delete(id);
    if (previewIsOpen()) {
      crmRequestRender();
      showDocument(id);
    } else if (['#crm/quotes','#crm/orders'].includes(location.hash)&&!$('#overlay .drawer')) {
      crmRequestRender();
    }
    toast(t('Ponuda je pretvorena u narudžbu kupca.'));
    if (!order.remote) await syncOrder(id,true);
  }

  function showDocument(id, quote=false) {
    const pending = pendingConversions.get(id);
    const order = pending?.original ?? orderById(id);
    if (pending) quote=true;
    if (!order || (quote && !order.quote)) return;
    currentDocument = {id,quote};
    const document = quote ? order.quote : order;
    const data = quote ? quoteContent(order) : order;
    const busy = active.has(id);
    const canSync = !order.demoScenario && integration===true && !quote && !order.quoteOnly && !busy && !order.remote;
    const canCheck = !quote && !order.quoteOnly && !order.demoScenario && !order.remote && !order.attempted;
    const chooseItems = quote && canSelectQuoteItems(order);
    const label = quote ? 'Ponuda' : 'Narudžba kupca';
    openOverlay(t(label),ui`<section id="sales-document-preview">
      <div class="successbox"><strong>${quote?quoteNumber(order):orderNumber(order)}</strong> · ${t(status(document))}
        ${quote&&document.sentAt ? ui`<br>Poslana ${esc(amountDate(document.sentAt))}` : ''}
        ${document.remote ? ui`<br>e-računi · ${esc(document.remote.number || document.remote.id)}` : ''}
        ${quote && (!order.quoteOnly || order.remote) ? ui`<br>Vezna narudžba · ${orderNumber(order)}${order.remote ? ' / '+esc(order.remote.number||order.remote.id) : ''}` : ''}</div>
      <p class="note"><strong>${esc(data.buyer.name)}</strong><br>${esc([data.buyer.street,data.buyer.postalCode,data.buyer.city,data.buyer.country].filter(Boolean).join(' · '))}</p>${window.TractoDelivery?.summary(data)||''}
      ${canCheck ? ui`<section class="sales-readiness" data-order-readiness="${esc(id)}" aria-labelledby="sales-readiness-heading">
        <h3 id="sales-readiness-heading">Provjera prije prijenosa</h3>
        <p>Provjeri podatke spremljenog nacrta u CRM-u i šifre u katalogu e-računa.</p>
        <button type="button" class="btn soft" data-sales-doc="check-readiness" data-id="${esc(id)}"
          aria-disabled="${checkingOrders.has(id)}">Provjeri podatke za e-račune</button>
        <div class="sales-readiness-result" role="status" aria-atomic="true"></div>
        ${data.items.length>0&&data.items.length<=100?ui`<button type="button" class="btn soft" data-sales-doc="check-all-item-codes"
          data-id="${esc(id)}">Provjeri sve šifre</button>
          <span data-item-retry-wrap ${hasItemRetry(order)?'':'hidden'}><button type="button" class="btn soft"
            data-sales-doc="retry-item-codes" data-id="${esc(id)}">Provjeri preostale šifre</button></span>
          <p class="note" role="status" data-item-batch-status></p>`:''}
      </section>` : ''}
      ${chooseItems?ui`<p class="note"><strong>Prihvaćene stavke</strong> · Ostavi označene samo artikle koje je kupac prihvatio.</p>`:''}
      ${data.items.map((item,index)=>{
        const number = index + 1;
        const description=ui`<span>${esc(item.name)}<br><small>${esc(item.code)} · ${item.quantity} × ${money(item.netPrice)}${item.discountRate?
          ` · ${t('osnovica')} ${money(item.basePrice)} · ${t('rabat')} ${item.discountRate} %`:''}</small></span>`;
        return ui`<div class="orderline">${chooseItems?ui`<label class="sales-quote-item">
          <input type="checkbox" data-quote-item value="${index}" ${(pending?.selected?.has(index)??true)?'checked':''} ${pending?'disabled':''}>${description}</label>`:description}
          <strong>${money(Math.round(item.quantity*item.netPrice*100)/100)}</strong></div>
          ${canCheck ? ui`<div class="sales-item-check" data-item-check="${number}">
            ${typeof item.code === 'string' && item.code.trim()?ui`<button type="button" class="btn soft small" data-sales-doc="check-item-code" data-id="${esc(id)}"
              data-item-number="${number}" aria-label="${esc(language.format('Provjeri šifru stavke {number} u e-računima',{number}))}"
              ${checkingItemCodes.has(id+':'+number) ? 'disabled' : ''}>Provjeri šifru</button>`:''}
            <span role="status" aria-atomic="true">${esc(itemReportText(itemReport(order,number)))}</span>
          </div>` : ''}`;
      }).join('')}
      <div class="total"><span>${t(quote?'Ukupno ponuda bez PDV-a':'Ukupno bez PDV-a')}</span><strong>${money(total(data))}</strong></div>
      ${data.note?ui`<p class="note">${esc(data.note)}</p>`:''}
            ${quote && document.declinedAt ? ui`<p class="note">Razlog odbijanja · ${esc(document.declineReason)}</p>` : ''}
      ${quote && document.sentAt && !document.convertedAt && !document.declinedAt && !busy && !pending ? ui`
        <details><summary>Zabilježi odgovor na ponudu</summary>
          <form id="quote-followup" data-id="${esc(id)}">
            <label class="field">Ishod<select name="response" required><option value="">Odaberi ishod</option><option value="pending">Kupac još odlučuje</option><option value="declined">Kupac je odbio ponudu</option></select></label>
            <label class="field" data-followup-date>Sljedeća provjera<input type="date" name="next" min="${TractoPurchasePriority.today()}" value="${esc((document.followupDate>=TractoPurchasePriority.today()?document.followupDate:'')||window.TractoSalesProcess?.workday(TractoPurchasePriority.today(),1)||'')}"></label>
            <label class="field">Bilješka ili razlog odbijanja<textarea name="note" required maxlength="1000"></textarea></label>
            <p class="note" role="alert" data-followup-error></p><button class="btn soft small">Spremi odgovor</button>
          </form>
        </details>` : ''}
      ${quote && document.followupNote ? ui`<p class="note">Zadnja bilješka · ${esc(document.followupNote)}</p>` : ''}
      ${document.error?ui`<p role="alert" class="note">${esc(t(document.error))}</p>`:''}
      ${quote?ui`<p class="note">Informativna ponuda. U e-račune prenosi se narudžba kupca nakon pretvorbe.</p>`:
        !order.remote&&integration===false?ui`<p class="note">Narudžba je spremljena u CRM-u. Prijenos će biti dostupan kad se aktivira veza s e-računima.</p>`:''}
      ${busy?ui`<p class="note" role="status">Prijenos je u tijeku…</p>`:''}
      ${pending?pending.saving?ui`<p class="note" role="status">Spremanje pretvorbe ponude…</p>`:
        ui`<p class="note" role="alert">Pretvorba ponude nije potvrđena. Odabrane stavke su zadržane. Ponovi spremanje ili provjeri obavijest prije ponovnog učitavanja.</p>`:''}
      ${pending ? pending.saving?'':actionButton('convert-quote',id,t('Ponovi spremanje pretvorbe'),'blue') : ui`<div class="buttons">
        ${!quote&&!order.attempted&&!(order.quoteOnly&&order.quote?.sentAt)?actionButton('edit',id,t('Uredi narudžbu'),'soft'):''}
        ${!quote?actionButton(order.quote?'quote':'create-quote',id,t(order.quote?'Otvori ponudu':'Izradi nacrt ponude'),'soft'):''}
        ${quote?actionButton('print-quote',id,t('Ispis / PDF'),'soft'):''}
        ${quote&&!busy&&!document.convertedAt&&!document.declinedAt?actionButton(document.sentAt?'undo-sent-quote':'mark-sent-quote',id,
          t(document.sentAt?'Poništi oznaku slanja':'Označi kao poslanu'),'soft'):''}
        ${quote&&!busy&&!document.declinedAt?actionButton(order.quote.convertedAt?'order':'convert-quote',id,t(order.quote.convertedAt?'Otvori narudžbu kupca':'Pretvori u narudžbu kupca'),'blue'):''}
        ${canSync?actionButton('sync-order',id,t(order.attempted?'Provjeri / ponovi prijenos':'Prenesi narudžbu u e-račune'),'blue'):''}
      </div>`}
      </section>`);
    if (!quote) checkIntegration();
  }

  window.TractoSalesSearch = {
    entries() {
      return visibleOrders().flatMap(order=>{
        const entries=[];
        if (typeof order.id!=='string') return entries;
        if (!order.quoteOnly && order.buyer?.name) entries.push({
          kind:'orders', id:order.id, label:order.buyer.name, number:orderNumber(order),
          reference:order.remote?.number||order.remote?.id,
        });
        const buyer=order.quote && quoteContent(order).buyer?.name;
        if (buyer) entries.push({kind:'quotes',id:order.id,label:buyer,number:quoteNumber(order)});
        return entries;
      });
    },
    open:showDocument,
  };

  const actionButton = (action,id,label,tone='soft') =>
    ui`<button type="button" class="btn ${tone} small" data-sales-doc="${action}" data-id="${esc(id)}">${label}</button>`;

  window.crmBuyerDocuments = id => visibleOrders().filter(order => String(order.customerId) === String(id));
  window.crmDocumentsByBuyer = () => {
    const documents = new Map();
    for (const order of visibleOrders()) {
      const id = String(order.customerId);
      if (!documents.has(id)) documents.set(id,[]);
      documents.get(id).push(order);
    }
    return documents;
  };
  window.crmSentQuoteItems = documents => documents.filter(order=>order.quote?.sentAt)
    .map(order=>quoteContent(order).items);
  function salesDocumentMatches(kind) {
    const quotes = kind==='quotes';
    const filters = filtersByKind[kind];
    const documents = visibleOrders().filter(order=>quotes?order.quote:!order.quoteOnly);
    const query = crmNormalizeSearch(filters.query.trim());
    const matches = documents.map(order=>({
      order,
      document:quotes?order.quote:order,
      data:quotes?quoteContent(order):order,
      number:quotes?quoteNumber(order):orderNumber(order),
    })).filter(({document,data,number})=>
      (filters.status==='all'||documentStatus(document)===filters.status)
      && (!query||[number,data.buyer.name,document.remote?.number,document.remote?.id]
        .some(value=>crmNormalizeSearch(value).includes(query)))
    );
    return {matches,totalDocuments:documents.length};
  }

  function salesDocumentResults(kind) {
    const quotes = kind==='quotes';
    const {matches,totalDocuments} = salesDocumentMatches(kind);
    const documentType = quotes?'quote':'order';
    const count = language.current()==='en'
      ? `${matches.length} of ${totalDocuments} ${documentType}${totalDocuments===1?'':'s'}`
      : `${matches.length} od ${totalDocuments} ${quotes?'ponuda':'narudžbi'}`;
    return {
      count,
      rows:matches.map(({order,document,data,number})=>
        ui`<tr role="row"><th scope="row" role="rowheader"><strong>${number}</strong>${document.remote?ui`<small>e-računi · ${esc(document.remote.number||document.remote.id)}</small>`:''}</th>
        <td role="cell" class="sales-document-buyer">${salesMobileLabel('Kupac')}${esc(data.buyer.name)}</td>
        <td role="cell">${salesMobileLabel('Datum')}${esc(amountDate(document.date))}</td>
        <td role="cell" class="sales-document-amount">${salesMobileLabel('Ukupno bez PDV-a')}<span>${money(total(data))}</span></td>
        <td role="cell" class="sales-document-stage">${salesMobileLabel('Status')}<span>${language.text(status(document))}</span></td>
        <td role="cell" class="sales-document-actions"><div>
          ${actionButton(quotes?'quote':'order',order.id,language.text('Otvori'))}
          ${quotes?actionButton(document.convertedAt?'order':'quote',order.id,language.text(document.convertedAt?'Narudžba kupca':'Pripremi narudžbu'))
            :actionButton(order.quote?'quote':'create-quote',order.id,language.text(order.quote?'Ponuda':'Izradi ponudu'))}
        </div></td></tr>`
      ).join('') || ui`<tr role="row"><td role="cell" colspan="6" class="empty sales-document-empty">${language.text(totalDocuments
        ? (quotes?'Nema ponuda za odabrane filtre.':'Nema narudžbi za odabrane filtre.')
        : (quotes?'Još nema ponuda. Odaberi Nova ponuda za prvi nacrt.':'Još nema nacrta narudžbi kupaca.'))}</td></tr>`,
    };
  }

  function exportSalesDocuments(button,kind) {
    const quotes = kind==='quotes';
    const {matches} = salesDocumentMatches(kind);
    const rows = [['Dokument','Kupac','Datum','Ukupno bez PDV-a (EUR)','Status','Referenca u e-računima']];
    for (const {number,document,data} of matches) {
      rows.push([number,String(data.buyer.name??''),String(document.date??''),total(data),
        status(document),String(document.remote?.number||document.remote?.id||'')]);
    }
    return window.TractoSpreadsheets.download(button,rows,{
      reportKind:kind,
      localized:true,
      filename:quotes?'tracto-ponude':'tracto-narudzbe',
      sheetName:quotes?'Ponude':'Narudžbe',
      widths:[22,40,14,25,36,24],
    });
  }

  function salesMobileLabel(label) {
    return ui`<span class="sales-document-mobile-label" aria-hidden="true">${language.text(label)}</span>`;
  }

  function documentsPage(quotes) {
    const kind = quotes?'quotes':'orders';
    const filters = filtersByKind[kind];
    const results = salesDocumentResults(kind);
    const title = quotes?'Ponude kupcima':'Narudžbe kupaca';
    const searchLabel = quotes?'Pretraži ponude':'Pretraži narudžbe';
    const choices = quotes?['draft','sent','declined','converted']:['draft','attempted','remote'];
    return ui`<div ${language.region()}>`+heading(language.text(title),
      language.text(quotes?'Izradi ponudu, ispiši je ili pretvori u narudžbu kupca.':'Izradi narudžbu kupca i iz nje pripremi ponudu.'),
      quotes?'sales-new-quote':'neworder',language.text(quotes?'Nova ponuda':'Nova narudžba kupca'))+
      ui`<nav class="buttons" aria-label="${language.text('Prodajni dokumenti')}">
        <a class="btn ${quotes?'soft':'blue'} small" href="#crm/orders" ${quotes?'':'aria-current="page"'}>${language.text('Narudžbe kupaca')}</a>
        <a class="btn ${quotes?'blue':'soft'} small" href="#crm/quotes" ${quotes?'aria-current="page"':''}>${language.text('Ponude kupcima')}</a>
        <a class="btn soft small" href="#crm/requests">${language.text('Upiti iz webshopa')}</a>
      </nav>
      <p id="sales-erp-status" class="sales-erp-status" role="status">${language.text(integrationStatus())}</p>
      <section class="card sales-document-list" data-sales-document-list="${kind}">
        <form id="sales-document-filters" role="search" aria-label="${language.text(searchLabel)}">
          <div class="sales-document-field">
            <label for="sales-document-query">${language.text(searchLabel)}</label>
            <input id="sales-document-query" name="query" type="search" value="${esc(filters.query)}" placeholder="${language.text('Kupac ili broj')}">
          </div>
          <div class="sales-document-field">
            <label for="sales-document-stage">${language.text('Status')}</label>
            <select id="sales-document-stage" name="stage">
              <option value="all">${language.text('Svi statusi')}</option>
              ${choices.map(value=>ui`<option value="${value}" ${filters.status===value?'selected':''}>${language.text(statusLabels[value])}</option>`).join('')}
            </select>
          </div>
        </form>
        <div class="sales-document-summary">
          <p class="sales-document-count" role="status" aria-atomic="true">${results.count}</p>
          <button type="button" form="sales-document-filters" class="btn soft small" data-sales-filter-reset>${language.text('Poništi filtre')}</button>
        </div>
        ${window.TractoSpreadsheets.exportPanel(quotes?'Izvoz ponuda':'Izvoz narudžbi',
          'Datoteka uključuje dokumente s ovog popisa prema trenutačnoj pretrazi i statusu.', true)}
        <div class="sales-document-table">
          <table role="table" aria-label="${language.text(title)}">
            <thead role="rowgroup"><tr role="row">
              <th scope="col" role="columnheader">${language.text('Dokument')}</th><th scope="col" role="columnheader">${language.text('Kupac')}</th>
              <th scope="col" role="columnheader">${language.text('Datum')}</th><th scope="col" role="columnheader">${language.text('Ukupno bez PDV-a')}</th>
              <th scope="col" role="columnheader">${language.text('Status')}</th><th scope="col" role="columnheader">${language.text('Radnje')}</th>
            </tr></thead>
            <tbody role="rowgroup">${results.rows}</tbody>
          </table>
        </div>
      </section></div>`;
  }

  function applySalesDocumentFilters(form) {
    clearTimeout(searchTimer);
    const root = form.closest('[data-sales-document-list]');
    const kind = root.dataset.salesDocumentList;
    const {query,stage} = form.elements;
    Object.assign(filtersByKind[kind],{query:query.value,status:stage.value});
    const results = salesDocumentResults(kind);
    root.querySelector('.sales-document-count').textContent = results.count;
    root.querySelector('tbody').innerHTML = results.rows;
  }

  function queueSalesDocumentSearch(event) {
    const input = event.target;
    if (input.id!=='sales-document-query' || event.isComposing) return;
    const form = input.form;
    const kind = form.closest('[data-sales-document-list]').dataset.salesDocumentList;
    filtersByKind[kind].query = input.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(()=>{
      if (form.isConnected) applySalesDocumentFilters(form);
    },searchDelay);
  }

  document.addEventListener('input',queueSalesDocumentSearch);
  document.addEventListener('compositionstart',event=>{
    if (event.target.id==='sales-document-query') clearTimeout(searchTimer);
  });
  document.addEventListener('compositionend',queueSalesDocumentSearch);
  document.addEventListener('submit',event=>{
    if (event.target.id!=='sales-document-filters') return;
    event.preventDefault();
    applySalesDocumentFilters(event.target);
  });
  document.addEventListener('change',event=>{
    if (event.target.id==='sales-document-stage') applySalesDocumentFilters(event.target.form);
  });
  document.addEventListener('click',event=>{
    const button = event.target.closest('[data-sales-document-list] [data-crm-sheet-export]');
    if (button) void exportSalesDocuments(button,button.closest('[data-sales-document-list]').dataset.salesDocumentList);
  });
  document.addEventListener('click',event=>{
    const reset = event.target.closest('[data-sales-filter-reset]');
    if (!reset) return;
    const form = reset.form;
    form.elements.query.value = '';
    form.elements.stage.value = 'all';
    applySalesDocumentFilters(form);
    form.elements.query.focus();
  });

  const legacyOrders = renderOrders;
  renderOrders = function () {
    if (!orders.length) return documentsPage(false);
    const previous = legacyOrders();
    return documentsPage(false)+ui`<details class="sales-legacy"><summary lang="${language.current()}">${language.text('Prethodne ogledne i webshop narudžbe')} (${orders.length})</summary>
      ${previous.slice(previous.indexOf('<section'))}</details>`;
  };

  const priorRender = render;
  render = function () {
    currentDocument = null;
    if (location.hash === '#crm/quotes') {
      closeOverlay();
      $('#app').innerHTML = crmShell(documentsPage(true));
      document.title = 'TRACTO CRM — '+language.text('Ponude kupcima');
      window.scrollTo(0,0);
    } else priorRender();
    if (location.hash === '#crm/orders') document.title = 'TRACTO CRM — '+language.text('Narudžbe kupaca');
    if (['#crm/orders','#crm/quotes'].includes(location.hash)) checkIntegration();
  };

  document.addEventListener('input',event => {
    const input=event.target;
    if (!input.matches('[data-crm-base], [data-crm-discount], [data-sales-qty]')) return;
    const fields=input.closest('[data-sales-line], [data-partner-price]');
    if (!fields) return;
    const base=fields.querySelector('[data-crm-base]').value;
    const discount=fields.querySelector('[data-crm-discount]').value;
    fields.querySelector('[data-crm-final]').textContent=priceDisplay(priceTerms(base,discount));
    const line=orderDraft.find(item=>item.id===Number(fields.dataset.salesLine));
    if (!line) return;
    line.basePrice=base;
    line.discountRate=discount;
    if (input.dataset.salesQty) line.qty=input.value;
  });
  document.addEventListener('change',event => {
    if (event.target.matches('#sales-order-draft [name=customerId]')) {
      $('#sales-buyer-fields').innerHTML = buyerFields(buyerFor(event.target.value));
      if ($('#sales-delivery-fields')) $('#sales-delivery-fields').innerHTML=window.TractoDelivery?.fields(event.target.value)||'';
      const buyer=leads.find(record=>String(record.id)===event.target.value);
      for (const line of orderDraft) Object.assign(line,productTerms(buyer,line.id,line.catalogPrice));
      renderOrderDraft();
    }
  });

  document.addEventListener('submit',async event => {
    const form = event.target;
    if (form.id !== 'sales-order-draft') return;
    event.preventDefault();
    const submit = form.querySelector('button[type=submit]');
    if (submit.disabled) return;
    const error = form.querySelector('[data-sales-error]');
    const values = Object.fromEntries(new FormData(form));
    const existing = orderById(form.dataset.id);
    if (existing?.attempted || (existing?.quoteOnly && existing.quote?.sentAt)) {
      error.textContent = t('Nacrt više nije dostupan za izmjene.');
      return;
    }
    const items = orderDraft.map(line => {
      const product = findProduct(line.id);
      const terms=priceTerms(values['base-'+line.id],values['discount-'+line.id]);
      return {productId:line.id,code:product.sku,name:product.name,
        quantity:Number(values['qty-'+line.id]),...terms};
    });
    const buyer = Object.fromEntries(['name','taxNumber','street','postalCode','city','country']
      .map(field=>[field,values[field].trim()]));
    buyer.country = buyer.country.toUpperCase();
    if (!buyer.name || !items.length || items.length>100 || items.some(item=>!(item.quantity>0)||!Number.isFinite(item.netPrice))) {
      error.textContent = t('Upiši kupca i dodaj od 1 do 100 stavki s količinom i neto cijenom.');
      return;
    }
    const order = {...existing,id:form.dataset.id,date:existing?.date||TractoPurchasePriority.today(),
      customerId:values.customerId,buyer,items,brandOwnershipSnapshot:existing?.brandOwnershipSnapshot||window.TractoBrandOwners?.snapshot(leads.find(r=>String(r.id)===String(values.customerId))||{}),deliverySnapshot:window.TractoDelivery?.snapshot(values)||null,note:values.note.trim()};
    const quote=form.dataset.mode==='quote';
    if (quote && !order.quote) {
      order.quote={date:order.date};
      order.quoteOnly=true;
    }
    const fields = form.querySelector('[data-sales-draft-fields]');
    error.textContent = '';
    submit.disabled = true;
    fields.disabled = true;
    try {
      writeOrder(order);
      if (!await crmStore.flush()) {
        error.textContent = t('Spremanje nacrta nije potvrđeno. Provjeri status spremanja prije ponovnog učitavanja.');
        return;
      }
    } catch {
      error.textContent = t('Nacrt se nije mogao spremiti. Pokušaj ponovno.');
      return;
    } finally {
      fields.disabled = false;
      submit.disabled = false;
    }
    const source=cartDrafts.get(form);
    if(source){
      window.TractoCart.complete(source,items);
      cartDrafts.delete(form);
    }
    if (!form.isConnected) return;
    if (form.dataset.showOnSave==='true') {
      crmRequestRender();
      showDocument(order.id,quote);
      toast(t(quote?'Nacrt ponude je spremljen.':'Nacrt narudžbe je spremljen.'));
      return;
    }
    closeOverlay();
    if (location.hash==='#crm/orders') crmRequestRender();
    else location.hash='#crm/orders';
    toast(t('Nacrt narudžbe je spremljen.'));
  });

  document.addEventListener('change', event => {
    if (!event.target.matches('#quote-followup [name="response"]')) return;
    const next = event.target.form.elements.next;
    const declined = event.target.value==='declined';
    next.disabled = declined;
    next.closest('label').style.display = declined?'none':'';
  });

  document.addEventListener('submit', event => {
    const form = event.target;
    if (form.id!=='quote-followup') return;
    event.preventDefault();
    const order = orderById(form.dataset.id);
    if (!order?.quote?.sentAt || order.quote.convertedAt || order.quote.declinedAt) return;
    const {response,next,note} = Object.fromEntries(new FormData(form));
    const today = TractoPurchasePriority.today();
    const declined = response==='declined';
    if (!note?.trim() || (!declined && (response!=='pending' || TractoPurchasePriority.day(next)===null || next<today))) {
      form.querySelector('[data-followup-error]').textContent=t('Unesi bilješku i datum sljedeće provjere ako kupac još odlučuje.');
      return;
    }
    const quote = {...order.quote};
    if (declined) {
      quote.declinedAt = today;
      quote.declineReason = note.trim();
    } else {
      quote.followupDate = next;
      quote.followupNote = note.trim();
    }
    try {writeOrder({...order,quote});}
    catch {form.querySelector('[data-followup-error]').textContent=t('Odgovor se trenutačno ne može spremiti.');return;}
    crmRequestRender();
    showDocument(order.id,true);
    toast(t(declined?'Ponuda je zaključena kao odbijena.':'Sljedeća provjera je spremljena.'));
  });

  async function syncOrder(id,automatic=false) {
    if (active.has(id)) return;
    active.add(id);
    const run=async()=>{
      const order=orderById(id);
      if (!order || order.quoteOnly || order.remote || order.demoScenario) return;
      if (!await checkIntegration(true)) {
        if (!automatic) toast(t('Narudžba je u CRM-u. API prijenos u e-račune nije aktivan.'));
        return;
      }
      if (order.items.some(item=>!String(item.code||'').trim())) {
        toast(t('Za prijenos u e-račune svaki artikl mora imati šifru.'));
        return;
      }
      if (!order.buyer.street || !/^\d{5}$/.test(order.buyer.postalCode) || !order.buyer.city ||
          !/^\d{11}$/.test(order.buyer.taxNumber) || order.buyer.country!=='HR') {
        toast(t('Za prijenos unesi OIB, potpunu adresu i državu HR.'));
        return;
      }
      const retry=Boolean(order.attempted);
      writeOrder({...order,attempted:true,error:undefined});
      if (!await crmStore.flush()) {
        writeOrder({...order,error:'Spremanje u CRM nije potvrđeno. Ponovi prijenos nakon što se podaci spreme.'});
        return;
      }
      try {
        const {buyer,items,note}=order;
        const response=await fetch(api+'order',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id,buyer,items,note,retry})});
        const result=await response.json();
        if (!response.ok || !result.document?.id) throw new Error(result.error||'Prijenos još nije potvrđen.');
        writeOrder({...orderById(id),remote:result.document,error:undefined});
        toast(t('Narudžba je prenesena u e-račune kao nacrt.'));
      } catch (error) {
        writeOrder({...orderById(id),error:error.message || 'Prijenos još nije potvrđen. Ponovi prijenos.'});
      }
      await crmStore.flush();
    };
    try {
      if (currentDocument?.id===id && $('#sales-document-preview')) showDocument(id);
      if (navigator.locks) await navigator.locks.request(key+'-'+id,run);
      else await run();
    } catch {
      toast(t('Status prijenosa nije spremljen. Ponovni pokušaj koristi istu referencu narudžbe.'),'error');
    } finally {
      active.delete(id);
      if (currentDocument?.id===id && $('#sales-document-preview')) {
        crmRequestRender();
        showDocument(id);
      }
    }
  }

  async function checkReadiness(id) {
    if (checkingOrders.has(id)) return;
    const update = (message, issues = []) => {
      const panel = $('#sales-document-preview [data-order-readiness]');
      if (panel?.dataset.orderReadiness !== id) return;
      panel.querySelector('button').setAttribute('aria-disabled',String(checkingOrders.has(id)));
      const result = panel.querySelector('[role="status"]');
      const title = document.createElement('strong');
      title.textContent = t(message);
      result.replaceChildren(title);
      if (issues.length) {
        const list = document.createElement('ul');
        for (const issue of issues) {
          const item = document.createElement('li');
          const line = /^Stavka (\d+) treba ispravak \((.+)\)\.$/.exec(issue);
          item.textContent = line
            ? language.format('Stavka {number} treba ispravak ({fields}).',{number:line[1],fields:line[2].split(', ').map(t).join(', ')})
            : t(issue);
          list.append(item);
        }
        result.append(list);
      }
    };
    checkingOrders.add(id);
    update('Provjera spremljenog nacrta…');
    let message = 'Provjera nije dovršena. Pokušaj ponovno.';
    let issues = [];
    try {
      if (!await crmStore.flush()) {
        message = 'Spremanje nacrta nije potvrđeno. Provjeri status spremanja i ponovi provjeru.';
        return;
      }
      const response = await fetch(api+'orders/'+encodeURIComponent(id)+'/readiness', { cache:'no-store' });
      if (response.status === 404) {
        message = 'Spremljeni nacrt nije dostupan za provjeru. Ponovno otvori narudžbu.';
      } else if (response.status === 401) {
        message = 'Sesija je istekla. Prijavi se ponovno.';
      } else if (response.ok) {
        const report = await response.json();
        if (typeof report.ready !== 'boolean' || !Array.isArray(report.issues)) return;
        issues = report.issues;
        message = report.ready
          ? 'Podaci spremljenog nacrta prošli su lokalnu provjeru.'
          : 'Prije prijenosa ispravi navedene podatke.';
      }
    } catch {
      // The local fallback remains visible if the check cannot be completed.
    } finally {
      checkingOrders.delete(id);
      update(message, issues);
    }
  }

  async function requestItemCheck(id, number, expectedCode, signal) {
    try {
      const response = await fetch(api+'orders/'+encodeURIComponent(id)+'/items/'+number+'/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedCode }),
        signal,
      });
      if (response.status===401) return 'session_expired';
      const {result} = await response.json();
      return itemCheckMessages.has(result)?result:'incomplete';
    } catch {
      return 'incomplete';
    }
  }

  async function checkAllItemCodes(order, button, retryOnly=false) {
    const preview=button.closest('#sales-document-preview');
    const activeBatch=itemBatches.get(preview);
    if (activeBatch) {
      activeBatch.abort();
      return;
    }
    const feedback=preview.querySelector('[data-item-batch-status]');
    if (order.items.some((_,index)=>checkingItemCodes.has(order.id+':'+(index+1)))) {
      feedback.textContent=t('Pričekaj da završi provjera pojedine stavke.');
      return;
    }
    const targets=order.items.flatMap(({code},index)=>
      retryOnly && itemReport(order,index+1)?.result==='verified'?[]:[{code,number:index+1}]);
    if (!targets.length) return;
    const controller=new AbortController();
    const isRunning=()=>preview.isConnected&&!controller.signal.aborted;
    const controls=[...preview.querySelectorAll('[data-sales-doc="check-item-code"], [data-sales-doc="check-all-item-codes"], [data-sales-doc="retry-item-codes"]')]
      .filter(control=>control!==button);
    const results=[...preview.querySelectorAll('[data-item-check] [role=status]')];
    const actionLabel=button.textContent;
    itemBatches.set(preview,controller);
    for (const control of controls) control.disabled=true;
    button.textContent=t('Zaustavi provjeru');
    feedback.textContent=t('Priprema provjere šifri…');

    let checked=0, verified=0, stopReason='';
    const progress=()=>language.format('Provjera {checked} od {total} stavki. Aktivnih artikala {verified}. Za ispravak {needsAttention}.',
      {checked,total:targets.length,verified,needsAttention:checked-verified});
    try {
      if (!await crmStore.flush()) {
        stopReason='Spremanje nacrta nije potvrđeno. Provjeri status spremanja.';
        return;
      }
      // Check repeated codes consecutively so the existing provider cache can serve them.
      const groups=new Map();
      for (const item of targets) {
        const {code}=item;
        const key=typeof code==='string'?code.trim():'';
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(item);
      }
      for (const {code,number} of [...groups.values()].flat()) {
        if (!isRunning()) return;
        let result='invalid_code';
        if (typeof code==='string'&&code.trim()) {
          result=await requestItemCheck(order.id,number,code,controller.signal);
          for (let retry=0; result==='busy' && retry<2 && isRunning(); retry++) {
            await new Promise(resolve=>setTimeout(resolve,1200));
            if (!isRunning()) return;
            result=await requestItemCheck(order.id,number,code,controller.signal);
          }
        }
        if (!isRunning()) return;
        results[number-1].textContent=applyItemOutcome(preview,order,number,result);
        if (!completedItemChecks.has(result)) {
          stopReason=itemCheckMessages.get(result);
          return;
        }
        checked++;
        if (result==='verified') verified++;
        feedback.textContent=progress();
      }
    } catch {
      stopReason='Provjera šifri nije dovršena. Pokušaj ponovno.';
    } finally {
      itemBatches.delete(preview);
      if (preview.isConnected) {
        for (const control of controls) control.disabled=false;
        button.textContent=actionLabel;
        feedback.textContent=controller.signal.aborted?`${t('Provjera je zaustavljena.')} ${progress()}`
          : [progress(),t(stopReason)].filter(Boolean).join(' ');
      }
    }
  }

  async function checkItemCode(order, number) {
    if (!Number.isInteger(number) || number < 1 || number > 100) return;
    const { id } = order;
    const expectedCode = order.items[number - 1]?.code;
    const requestKey = id + ':' + number;
    const preview=$('#sales-document-preview');
    if (!expectedCode || checkingItemCodes.has(requestKey) || itemBatches.has(preview)) return;
    const update = message => {
      if (currentDocument?.id !== id || currentDocument.quote) return;
      if (orderById(id)?.items[number-1]?.code!==expectedCode) return;
      const panel = $(`#sales-document-preview [data-item-check="${number}"]`);
      if (!panel) return;
      const control=panel.querySelector('button');
      if (control) control.disabled = checkingItemCodes.has(requestKey);
      panel.querySelector('[role="status"]').textContent = t(message);
    };
    checkingItemCodes.add(requestKey);
    update('Provjera šifre u e-računima…');
    let message = itemCheckMessages.get('incomplete');
    try {
      if (!await crmStore.flush()) {
        message = 'Spremanje nacrta nije potvrđeno. Provjeri status spremanja.';
        return;
      }
      const result=await requestItemCheck(id,number,expectedCode);
      if (orderById(id)?.items[number-1]?.code===expectedCode) {
        const currentPreview=currentDocument?.id===id&&!currentDocument.quote?$('#sales-document-preview'):null;
        message=applyItemOutcome(currentPreview,order,number,result);
      }
    } catch {
      // The fallback covers network failures and unexpected responses.
    } finally {
      checkingItemCodes.delete(requestKey);
      update(message);
    }
  }

  document.addEventListener('click',event => {
    if (event.target.closest('[data-action="sales-new-quote"]')) return editOrder(null,'',[],'quote');
    const button = event.target.closest('[data-sales-doc]');
    if (!button) return;
    const {salesDoc:action,id} = button.dataset;
    const order = orderById(id);
    if (!order) return;
    if (pendingConversions.has(id)&&!['convert-quote','quote','order'].includes(action)) return;
    if (action==='check-readiness') return void checkReadiness(id);
    if (action==='check-item-code') return void checkItemCode(order,Number(button.dataset.itemNumber));
    if (action==='check-all-item-codes'||action==='retry-item-codes') return checkAllItemCodes(order,button,action==='retry-item-codes');
    if (action==='print-quote'&&order.quote) return printQuote(order);
    if (action==='convert-quote') return convertQuote(order);
    if (action==='mark-sent-quote'||action==='undo-sent-quote') return updateQuoteSent(order,action==='mark-sent-quote');
    if (action==='edit') return editOrder(order);
    if (action==='order'||action==='quote') return showDocument(id,action==='quote');
    if (action==='create-quote') {
      if (!order.quote) {
        try {writeOrder({...order,quote:{date:TractoPurchasePriority.today()}});}
        catch {toast(t('Ponuda se nije mogla spremiti u preglednik.'),'error');return;}
        if (['#crm/orders','#crm/quotes'].includes(location.hash)) crmRequestRender();
      }
      return showDocument(id,true);
    }
    if (action==='sync-order') void syncOrder(id);
  });

  if (['#crm/orders','#crm/quotes'].includes(location.hash)) crmRequestRender();
})();
