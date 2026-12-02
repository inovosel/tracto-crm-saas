(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const english = () => window.TractoCrmLanguage?.current() === 'en';
  const localHtml = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const key = 'tracto_crm_campaigns_v1';
  const modes = {sales:'Prodajna kampanja',email:'Grupni e-mail',hybrid:'E-mail pa poziv'};
  const today = TractoPurchasePriority.today;
  const campaigns = () => readStore(key,[]);
  const get = id => campaigns().find(campaign=>campaign.id===id);
  const selections = new WeakMap();
  const outcomeLabels = {response:'Odgovorio',quote:'Poslana ponuda',order:'Narudžba',declined:'Odbio'};
  const write = campaign => {
    const current = campaigns();
    const existing = current.some(entry=>entry.id===campaign.id);
    crmStore.setItem(key,JSON.stringify(existing ? current.map(entry=>entry.id===campaign.id?campaign:entry) : [campaign,...current]));
  };
  const byId = id => leads.find(record=>String(record.id)===String(id));
  const email = value => {
    const address=String(value||'').trim();
    return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)?address:'';
  };
  const phase = campaign => campaign.closed?'Završena':!campaign.active?'Nacrt':campaign.end<today()?'Istekla':campaign.start>today()?'Zakazana':'Aktivna';
  const programs = new Map(categories.map(({id,brand})=>[id,brand]));
  const normalize = value => String(value||'').trim().toLocaleLowerCase('hr');
  const field = (label,name,value='',attributes='') =>
    localHtml`<label class="field">${esc(t(label))}<input name="${name}" value="${esc(value)}" ${attributes}></label>`;
  const select = (label,name,options,value) => localHtml`<label class="field">${esc(t(label))}<select name="${name}">${options.map(([id,name])=>
    localHtml`<option value="${esc(id)}" ${String(id)===String(value)?'selected':''}>${esc(t(name))}</option>`).join('')}</select></label>`;
  const button = (action,id,label) => localHtml`<button class="btn soft small" type="button" data-campaign-action="${action}" data-id="${esc(id)}">${esc(t(label))}</button>`;

  function audience(filter, includeContacts=false) {
    return leads.flatMap(record=>{
      const stage = crmStage(record);
      if ((!includeContacts && stage==='contact') || (filter.stage && filter.stage!==stage)) return [];
      const segment = window.crmConfirmedSellerSegment?.(record);
      const program = segment?.program || record.program || record.productInterest?.primary?.brand;
      const country = record.country || TractoRegions.entries.find(region=>region.id===TractoRegions.territory(record))?.country;
      const group = segment?.label || record.customerGroup || record.segment;
      if ((filter.program && program!==filter.program) || (filter.country && country!==filter.country) ||
          (filter.group && !normalize(group).includes(normalize(filter.group)))) return [];
      return [{id:String(record.id),name:record.name,seller:String(record.sellerId||''),address:email(record.email),stage,group,country}];
    }).sort((a,b)=>a.name.localeCompare(b.name,'hr'));
  }

  function targetsFor(campaign) {
    if (!Array.isArray(campaign.selected)) {
      return audience(campaign.filter).filter(target=>campaign.mode==='sales'?target.seller:target.address);
    }
    const selected = new Set(campaign.selected);
    return audience({},true).filter(target=>selected.has(target.id));
  }

  function targetPreview(form) {
    const filter = Object.fromEntries(new FormData(form));
    const selected = selections.get(form);
    const pool = audience(filter,true).filter(target=>!filter.search ||
      normalize([target.name,target.address,target.group,target.country].join(' ')).includes(normalize(filter.search)));
    const picked = audience({},true).filter(target=>selected.has(target.id));
    form.querySelector('[data-picker-count]').textContent = selected.size+(english()?' selected':' odabrano');
    form.querySelector('[data-campaign-preview]').innerHTML = localHtml`<p class="note">${pool.length} rezultata · ${picked.filter(t=>!t.seller).length} odabranih bez prodavatelja · ${picked.filter(t=>!t.address).length} odabranih bez e-maila</p>
      ${pool.length>100?localHtml`<p class="note">Prikaz prvih 100. Suzi pretragu za ostale.</p>`:''}
      <div class="campaign-picker-list">${pool.slice(0,100).map(target=>localHtml`<label><input type="checkbox" data-target-id="${esc(target.id)}" ${selected.has(target.id)?'checked':''}>
        <span><strong>${esc(target.name)}</strong><small>${esc([t({lead:'Potencijalni kupac',customer:'Kupac',contact:'Kontakt'}[target.stage]),target.country,target.address||t('Bez e-maila'),crmSellerName(target.seller)||t('Bez prodavatelja')].filter(Boolean).join(' · '))}</small></span></label>`).join('')||localHtml`<p>Nema rezultata za ove filtre.</p>`}</div>`;
    form.querySelector('[data-selected-targets]').innerHTML = picked.length
      ? picked.map(target=>localHtml`<button class="btn soft small" type="button" data-remove-target="${esc(target.id)}" aria-label="${esc(t('Ukloni'))} ${esc(target.name)}">${esc(target.name)} ×</button>`).join('')
      : localHtml`<p class="note">Odaberi barem jednu tvrtku.</p>`;
  }

  function edit(campaign={}) {
    if (!window.crmIsAdmin || campaign.active) return;
    const value = campaign.filter || {};
    openOverlay(t('Postavke kampanje'),localHtml`<form id="crm-campaign-editor" data-id="${esc(campaign.id)}">
      ${field('Naziv','name',campaign.name,'required maxlength="100"')}
      ${select('Način','mode',Object.entries(modes),campaign.mode||'sales')}
      ${field('Početak','start',campaign.start||today(),'type="date" required')}
      ${field('Završetak','end',campaign.end||today(),'type="date" required')}
      ${field('Artikli / šifre','products',campaign.products,'maxlength="200"')}
      ${field('Akcijska cijena / uvjeti','terms',campaign.terms,'maxlength="200"')}
      ${select('Brend','program',[['','Svi brendovi'],...programs],value.program)}
      ${select('Vrsta kupca','stage',[['','Svi kupci'],['customer','Postojeći kupci'],['lead','Potencijalni kupci'],['contact','Kontakti iz imenika']],value.stage)}
      ${select('Država','country',[['','Sve države'],['HR','Hrvatska'],['SI','Slovenija'],...[...new Set(leads.map(record=>record.country).filter(code=>code&&!['HR','SI'].includes(code)))].sort().map(code=>[code,code])],value.country)}
      ${field('Skupina ili segment','group',value.group,`maxlength="80" placeholder="${esc(t('Npr. Samoposlužne autopraonice'))}"`)}
      ${field('Predmet e-maila','subject',campaign.subject,'maxlength="120"')}
      <label class="field">Poruka<textarea name="body" maxlength="650">${esc(campaign.body)}</textarea></label>
      <details class="campaign-picker" open>
        <summary>Odaberi tvrtke i kontakte · <strong data-picker-count></strong></summary>
        ${field('Pretraži tvrtku, e-mail ili segment','search','','type="search" autocomplete="off"')}
        <div data-campaign-preview></div>
      </details>
      <div class="buttons campaign-picked" data-selected-targets></div>
      <p class="base-import-error" role="alert"></p>
      <button class="btn blue full">Spremi nacrt</button>
    </form>`);
    const form = document.querySelector('#crm-campaign-editor');
    selections.set(form,new Set(campaign.selected || (campaign.id ? targetsFor(campaign).map(target=>target.id) : [])));
    form.addEventListener('input',event=>{
      if (event.target.name==='search') targetPreview(form);
    });
    form.addEventListener('change',event=>{
      const id = event.target.dataset.targetId;
      const selected = selections.get(form);
      if (id) event.target.checked?selected.add(id):selected.delete(id);
      if (id || ['program','stage','country','group'].includes(event.target.name)) targetPreview(form);
      if (id) [...form.querySelectorAll('[data-target-id]')].find(input=>input.dataset.targetId===id)?.focus();
    });
    form.addEventListener('click',event=>{
      const remove = event.target.closest('[data-remove-target]');
      if (!remove) return;
      selections.get(form).delete(remove.dataset.removeTarget);
      targetPreview(form);
    });
    targetPreview(form);
  }

  function gmail(campaign,addresses) {
    const url = new URL('https://mail.google.com/mail/');
    url.search = new URLSearchParams({view:'cm',fs:'1',bcc:addresses.join(','),su:campaign.subject,body:campaign.body}).toString();
    return url.href;
  }
  function batches(campaign) {
    const unique = [...new Map(campaign.targets.filter(target=>target.address).map(target=>[target.address.toLowerCase(),target.address])).values()];
    const groups = [];
    for (const address of unique) {
      const group = groups.at(-1);
      if (!group || group.length>=20 || gmail(campaign,[...group,address]).length>7000) groups.push([address]);
      else group.push(address);
    }
    return groups;
  }

  const euro = new Intl.NumberFormat('hr-HR',{style:'currency',currency:'EUR'});
  const names = ['Ogledna autopraonica Sjever','Ogledni hotel Jadran','Ogledni servis Zapad','Ogledna praonica Centar','Ogledni distributer Istok'];
  const demos = Object.keys(modes).map((mode,index)=>({
    id:'demo-'+mode,mode,demo:true,name:['TRACLAB · Aktivna pjena','TRACLEAN · Akcija za profesionalne kuhinje','SHINE ART · Mikrofibre'][index],
    start:'2026-11-02',end:'2026-11-30',products:['Aktivna pjena','Sredstva za perilice posuđa','Mikrofibre za staklo'][index],
    terms:['Akcija 1+1','10% na odabrano pakiranje','Količinski rabat'][index],
    subject:'Ogledna akcija',body:'Primjer poruke za odabrane tvrtke.',
    targets:names.map((name,i)=>({id:String(i+1),name,seller:String(i%3+1),address:'primjer'+(i+1)+'@example.invalid'})),
    sent:mode==='sales'?{}:{0:true},
    completed:mode==='email'?{}:{1:true,2:true,3:true},
    results:mode==='email'?{1:{status:'response'},2:{status:'quote'},3:{status:'order',amount:320}}:
      {1:{status:'order',amount:index===0?540:220},2:{status:'quote'},3:{status:'declined'},4:{status:'response'}}
  }));

  function report(campaign,targets) {
    const sent = new Set(batches({...campaign,targets}).flatMap((group,index)=>campaign.sent?.[index]?group.map(address=>address.toLowerCase()):[]));
    const results = targets.map(target=>campaign.results?.[target.id]||{});
    const count = (...statuses) => results.filter(result=>statuses.includes(result.status)).length;
    const orders = count('order');
    const revenue = results.reduce((sum,result)=>sum+(result.status==='order'?Number(result.amount)||0:0),0);
    const calls = targets.filter(target=>campaign.completed?.[target.id]).length;
    const reachedByMail = targets.filter(target=>sent.has(target.address?.toLowerCase())).length;
    const bars = (title,rows) => localHtml`<section><h4>${esc(t(title))}</h4>${rows.map(([label,n])=>localHtml`<div class="campaign-bar"><span>${esc(t(label))}</span><meter min="0" max="${Math.max(1,targets.length)}" value="${n}" aria-label="${esc(t(label))}"></meter><strong>${n}</strong></div>`).join('')}</section>`;
    return localHtml`<div class="campaign-report">
      ${campaign.demo?localHtml`<p class="note"><strong>Ogledni podaci</strong> · Izmišljene tvrtke i rezultati.</p>`:''}
      <div class="campaign-kpis"><div><span>Ciljane tvrtke</span><strong>${targets.length}</strong></div><div><span>Narudžbe</span><strong>${orders}</strong></div>
        <div><span>Konverzija u narudžbu</span><strong>${targets.length?Math.round(orders/targets.length*100):0}%</strong></div>
        <div><span>Evidentirana vrijednost</span><strong>${euro.format(revenue)}</strong></div></div>
      <div class="campaign-charts">${bars('Izvršenje kampanje',[[ 'Ciljane tvrtke',targets.length],...(campaign.mode==='sales'?[]:[['Potvrđeno slanje',reachedByMail]]),...(campaign.mode==='email'?[]:[['Evidentiran poziv',calls]])])}
      ${bars('Zadnji evidentirani ishod',[['Odgovorio',count('response')],['Poslana ponuda',count('quote')],['Narudžba',orders],['Odbio',count('declined')],['Bez ishoda',targets.length-count(...Object.keys(outcomeLabels))]])}</div>
      ${targets.length?localHtml`<details ${campaign.demo?'open':''}><summary>Ishodi po tvrtkama</summary><ul class="campaign-results">${targets.map(target=>{
        const result = campaign.results?.[target.id]||{};
        const call = campaign.completed?.[target.id];
        return localHtml`<li><div><strong>${esc(target.name)}</strong><small>${esc(t(outcomeLabels[result.status]||'Bez ishoda'))}${result.status==='order'?' · '+euro.format(result.amount||0):''}${call?.outcome?' · '+t('Poziv')+': '+esc(call.outcome):''}</small></div>
          ${!campaign.demo&&campaign.active&&window.crmIsAdmin?button('result',campaign.id+'|'+target.id,'Unesi ishod'):''}</li>`;
      }).join('')}</ul></details>`:''}
    </div>`;
  }

  function editResult(campaign,id) {
    const target = campaign.targets?.find(entry=>entry.id===id);
    if (!target || !campaign.active || !window.crmIsAdmin) return;
    const result = campaign.results?.[id]||{};
    openOverlay(t('Ishod kampanje'),localHtml`<p><strong>${esc(target.name)}</strong></p><form id="crm-campaign-result" data-id="${esc(campaign.id)}" data-target="${esc(id)}">
      ${select('Zadnji ishod','status',[['','Bez ishoda'],...Object.entries(outcomeLabels)],result.status)}
      ${field('Vrijednost narudžbe bez PDV-a (€)','amount',result.amount,'type="number" min="0" max="1000000000" step="0.01"')}
      <p class="base-import-error" role="alert"></p>
      <button class="btn blue full">Spremi ishod</button></form>`);
  }

  function show(campaign) {
    const targets = campaign.targets || targetsFor(campaign);
    const status = campaign.demo?'Simulacija':phase(campaign);
    const mail = campaign.mode!=='sales';
    openOverlay(t('Pregled kampanje'),localHtml`<section><h3>${esc(campaign.demo?t(campaign.name):campaign.name)}</h3>
      <p>${esc(t(modes[campaign.mode]))} · ${esc(t(status))} · ${esc(campaign.start)} – ${esc(campaign.end)}</p>
      <p>${esc(campaign.demo?t(campaign.products):campaign.products)} ${esc(campaign.demo?t(campaign.terms):campaign.terms)}</p>
      ${report(campaign,targets)}
      ${targets.length?localHtml`<details><summary>Pregled primatelja i dodjela</summary><ul>${targets.map(target=>localHtml`<li>${esc(target.name)} · ${esc(target.address||t('Bez e-maila'))} · ${esc(crmSellerName(target.seller)||t('Bez vlasnika'))}</li>`).join('')}</ul></details>`:''}
      ${mail?localHtml`<h3>${esc(campaign.demo?t(campaign.subject):campaign.subject)}</h3><p style="white-space:pre-wrap">${esc(campaign.demo?t(campaign.body):campaign.body)}</p>`:''}
      ${campaign.active && mail && status==='Aktivna'?localHtml`<p class="note">Gmail otvara poruku s primateljima u BCC-u. Nakon slanja potvrdi skupinu u CRM-u.</p>
        ${batches(campaign).map((group,index)=>localHtml`<div class="buttons"><a class="btn blue small" href="${esc(gmail(campaign,group))}" target="_blank" rel="noopener noreferrer">Gmail · skupina ${index+1} (${group.length})</a>
        ${campaign.sent?.[index]?t('Poslano'):button('sent',campaign.id+'|'+index,'Potvrdi da je poslano')}</div>`).join('')}`:''}
      <div class="buttons">${!campaign.demo&&!campaign.active?button('edit',campaign.id,'Uredi nacrt')+button('activate',campaign.id,'Aktiviraj kampanju'):''}
      ${!campaign.demo&&campaign.active&&!campaign.closed?button('close',campaign.id,'Završi kampanju'):''}</div>
    </section>`);
  }

  function panel(seller) {
    const assigned = campaigns().filter(campaign=>campaign.active&&!campaign.closed&&campaign.end>=today()&&campaign.targets.some(target=>target.seller===seller.id));
    return localHtml`<section class="card partner-card-section seller-day"><header><div><h2>Kampanje</h2><p>Akcije dodijeljene prodavatelju</p></div>
      <div class="seller-day-counts"><span>${assigned.filter(campaign=>campaign.start<=today()&&!campaign.seen?.[seller.id]).length} novih obavijesti</span></div></header>
      ${assigned.length?assigned.map(campaign=>{
        const targets = campaign.targets.filter(target=>target.seller===seller.id);
        const active = phase(campaign)==='Aktivna';
        const ready = active && campaign.mode!=='email';
        const sentAddresses = campaign.mode==='hybrid' ? new Set(batches(campaign).flatMap((group,index)=>campaign.sent?.[index]?group.map(address=>address.toLowerCase()):[])) : null;
        const calls = ready?targets.filter(target=>!sentAddresses || sentAddresses.has(target.address.toLowerCase())):[];
        return localHtml`<details ${active&&!campaign.seen?.[seller.id]?'open':''}><summary><strong>${esc(campaign.name)}</strong> · ${esc(t(modes[campaign.mode]))} · ${esc(t(phase(campaign)))}</summary>
          <p>${esc(campaign.products)} ${esc(campaign.terms)} · do ${esc(campaign.end)}</p>
          ${active&&!campaign.seen?.[seller.id]?button('seen',campaign.id+'|'+seller.id,'Označi obavijest pročitanom'):''}
          ${active && campaign.mode==='hybrid' && !calls.length?localHtml`<p>Čeka se potvrda slanja e-maila.</p>`:''}
          ${active && campaign.mode==='email'?localHtml`<p>Obavijest o grupnom e-mailu.</p>`:''}
          ${calls.length?localHtml`<ul>${calls.map(target=>localHtml`<li><div><a href="#crm/partner/${esc(target.id)}">${esc(target.name)}</a></div>
            ${campaign.completed?.[target.id]?t('Poziv evidentiran'):byId(target.id)?localHtml`<button type="button" class="btn soft small" data-campaign-call="${esc(campaign.id)}" data-partner="${esc(target.id)}">Zabilježi poziv</button>`:t('Zapis više nije dostupan')}</li>`).join('')}</ul>`:''}
        </details>`;
      }).join(''):localHtml`<p>Nema dodijeljenih kampanja.</p>`}
    </section>`;
  }

  renderCampaigns = () => localHtml`<div class="crmheading"><div><h1>Kampanje i akcije</h1><p>Prodajni pozivi, grupni e-mail i provjera odgovora.</p></div></div>`+
    localHtml`<section class="card partner-card-section seller-day">${window.crmIsAdmin?button('new','','Nova kampanja'):''}
      ${campaigns().length?localHtml`<ul>${campaigns().map(campaign=>localHtml`<li><div><strong>${esc(campaign.name)}</strong><small>${esc(t(modes[campaign.mode]))} · ${esc(t(phase(campaign)))}</small></div>${button('open',campaign.id,'Otvori kampanju')}</li>`).join('')}</ul>`:localHtml`<p>Nema spremljenih kampanja.</p>`}</section>
    <section class="card partner-card-section seller-day"><h2>Simulacije kampanja</h2><p>Tri primjera s po pet izmišljenih tvrtki.</p>
    <div class="campaign-demo-grid">${demos.map(demo=>localHtml`<article><small>${esc(t(modes[demo.mode]))}</small><h3>${esc(t(demo.name))}</h3>
      <p>5 tvrtki · ${Object.values(demo.results).filter(result=>result.status==='order').length} ogledna narudžba</p>${button('demo',demo.id,'Otvori simulaciju')}</article>`).join('')}</div></section>`;

  document.addEventListener('submit',async event=>{
    const form = event.target;
    if (!window.crmIsAdmin || !['crm-campaign-editor','crm-campaign-result'].includes(form.id)) return;
    event.preventDefault();
    if (form.dataset.crmSaving) return;
    if (form.id==='crm-campaign-result') {
      const campaign = get(form.dataset.id);
      const id = form.dataset.target;
      if (!campaign?.active || !campaign.targets.some(target=>target.id===id)) return;
      const {status,amount} = Object.fromEntries(new FormData(form));
      if (status && !Object.hasOwn(outcomeLabels,status)) return;
      if (status==='order' && (!amount || !Number.isFinite(Number(amount)) || Number(amount)<0)) return toast(t('Unesi vrijednost narudžbe.'));
      const results = {...campaign.results};
      if (status) results[id]={status,amount:status==='order'?Number(amount):0};
      else delete results[id];
      const updated = {...campaign,results};
      if (await crmConfirmFormSave(form, () => write(updated))) show(updated);
      return;
    }
    const {name,mode,start,end,products,terms,subject,body,search,...filter} = Object.fromEntries(new FormData(form));
    if (!name.trim() || !Object.hasOwn(modes,mode) || !start || end<start) return toast(t('Upiši naziv i ispravno razdoblje kampanje.'));
    if (mode!=='sales'&&(!subject.trim()||!body.trim())) return toast(t('Upiši predmet i poruku za e-mail kampanju.'));
    if (form.dataset.id && get(form.dataset.id)?.active) return;
    const selected = [...selections.get(form)];
    if (!selected.length) return toast(t('Odaberi barem jednu tvrtku.'));
    const campaign = {selected,id:form.dataset.id||crmRecordId(),name:name.trim(),mode,start,end,products,terms,subject,body,filter};
    const saved = await crmConfirmFormSave(form, () => {
      write(campaign);
      form.dataset.id = campaign.id;
    });
    if (!saved) return;
    crmRequestRender();
    show(campaign);
  });

  document.addEventListener('click',event=>{
    const callButton = event.target.closest('[data-campaign-call]');
    if (callButton) {
      const {campaignCall,partner} = callButton.dataset;
      if (!byId(partner)) return;
      call(Number(partner));
      const form = document.querySelector('#callform');
      if (form) form.dataset.crmCampaign = campaignCall;
      return;
    }
    const control = event.target.closest('[data-campaign-action]');
    if (!control) return;
    const {campaignAction:action,id} = control.dataset;
    const [campaignId,extra] = id.split('|');
    const campaign = get(campaignId);
    if (action==='new') return edit();
    if (action==='demo') { const demo = demos.find(entry=>entry.id===id); if(demo) show(demo); return; }
    if (!campaign) return;
    if (action==='open') return show(campaign);
    if (action==='seen') {
      if (!campaign.targets?.some(target=>target.seller===extra)) return;
      write({...campaign,seen:{...campaign.seen,[extra]:true}});
      return crmRequestRender();
    }
    if (!window.crmIsAdmin) return;
    if (action==='edit') return edit(campaign);
    if (action==='result') return editResult(campaign,extra);
    if (action==='activate' && !campaign.active) {
      const targets = targetsFor(campaign);
      if (!targets.some(target=>campaign.mode==='sales'?target.seller:target.address) || campaign.end<today()) {
        return toast(t('Za pozive treba barem jedna tvrtka s prodavateljem, a za e-mail tvrtka s adresom. Provjeri i datum završetka.'));
      }
      if (!window.confirm(english()?`Activate the campaign for ${targets.length} ${targets.length===1?'record':'records'}?`:'Aktivirati kampanju za '+targets.length+' zapisa?')) return;
      Object.assign(campaign,{active:true,targets});
    } else if (action==='sent' && phase(campaign)==='Aktivna' && batches(campaign)[Number(extra)]) {
      if (!window.confirm(t('Potvrđuješ da je ova skupina već poslana iz Gmaila?'))) return;
      campaign.sent = {...campaign.sent,[extra]:true};
    } else if (action==='close' && campaign.active) {
      if (!window.confirm(t('Završiti kampanju i maknuti je s popisa aktivnih kampanja?'))) return;
      campaign.closed = true;
    } else return;
    write(campaign);
    crmRequestRender();
    show(campaign);
  });

  function complete(id,partner,outcome) {
    const campaign=get(id);
    if (!campaign?.targets?.some(target=>target.id===String(partner)) || phase(campaign)!=='Aktivna') return;
    write({...campaign,completed:{...campaign.completed,[partner]:{date:today(),outcome}}});
  }
  window.TractoCampaigns = {panel,complete};
  if (location.hash==='#crm/campaigns'||location.hash.startsWith('#crm/sales')) crmRequestRender();
})();
