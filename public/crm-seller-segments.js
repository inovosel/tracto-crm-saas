/* Show confirmed ownership and classification without rewriting the import. */
(() => {
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const {groups}=window.TractoCustomerGroups;
  const normalize = value => String(value??'').normalize('NFC').trim().toLocaleLowerCase('hr').replace(/\s+/gu,' ');
  const segments = Object.entries(groups).flatMap(([program,{sections}])=>
    Object.values(sections).flatMap(labels=>labels.map(label=>({program,label}))));
  const importedLabels = new Map([
    ['praonica','Autopraonice'],
    ['autopraonica','Autopraonice'],
    ['salon','Saloni vozila'],
    ['auto servis','Auto servisi'],
    ['auto detailing','Autodetaileri'],
    ['detailing','Autodetaileri']
  ]);
  const owner = record => window.TractoBrandOwners?.labels(record)||crmSellerName(record.sellerId);
  const dateText = date => date ? esc(date) : '—';

  function classification(record) {
    const program = record.program;
    if (program && !Object.hasOwn(groups,program)) return null;
    function matches(label,allowAliases=false) {
      const value = normalize(label);
      const key = normalize(allowAliases ? importedLabels.get(value)||value : value);
      const found = segments.filter(segment=>(!program || segment.program===program) && normalize(segment.label)===key);
      return found.length===1?found[0]:null;
    }
    if (record.customerGroup) return matches(record.customerGroup);
    const imported = (record.sourceSegments||[]).flatMap(value=>String(value).split(',')).map(normalize).filter(Boolean);
    const labels = [...new Set(imported.length?imported:[normalize(record.segment)].filter(Boolean))];
    const found = labels.map(label=>matches(label,Boolean(record.tabidooId)));
    if (!found.length || !found[0] || found.some(segment=>segment!==found[0])) return null;
    return found[0];
  }

  window.crmConfirmedSellerSegment = classification;

  function entries(records) {
    return records.map(record=>({record,segment:classification(record)}))
      .sort((a,b)=>a.record.name.localeCompare(b.record.name,'hr'));
  }

  function recordTable(records,review=false) {
    return ui`<div class="tablewrap"><table><thead><tr>
      <th scope="col">Potencijalni kupac</th><th scope="col">Mjesto / regija</th><th scope="col">Sljedeći kontakt</th>
      ${review?ui`<th scope="col">Dodjela</th>`:''}</tr></thead><tbody>
      ${records.map(({record,segment})=>ui`<tr><td><a class="companylink" href="#crm/partner/${esc(record.id)}">${esc(record.name)}</a></td>
        <td>${esc(record.region||'—')}</td><td>${dateText(record.nextDate)}</td>
        ${review?ui`<td><small>${esc(owner(record)||t('Bez vlasnika'))} · ${esc(segment?.label||t('Segment za provjeru'))}</small>
          <button type="button" class="btn soft small" data-segment-review="${esc(record.id)}">Uredi dodjelu</button></td>`:''}</tr>`).join('')}
      </tbody></table></div>`;
  }

  window.crmSellerSegmentPanel = (seller,records) => {
    const grouped = new Map();
    for (const entry of entries(records)) {
      if (!entry.segment) continue;
      const bucket = grouped.get(entry.segment) || [];
      bucket.push(entry);
      grouped.set(entry.segment,bucket);
    }
    const total = [...grouped.values()].reduce((count,bucket)=>count+bucket.length,0);
    return ui`<section class="card partner-card-section crm-seller-segments" aria-label="Potencijalni kupci po segmentima">
      <div class="crm-segment-head"><div><h2>Potencijalni kupci po segmentima</h2>
      <p>${esc(seller.name)} · ${total} zapisa s potvrđenim segmentom</p></div>
      ${window.crmIsAdmin?ui`<a class="btn soft small" href="#crm/sales">Pregled dodjela →</a>`:''}</div>
      <div class="crm-segment-grid">${Object.entries(groups).map(([program,{label,sections}])=>{
        const programSegments=segments.filter(segment=>segment.program===program);
        const count=programSegments.reduce((sum,segment)=>sum+(grouped.get(segment)?.length||0),0);
        return ui`<details class="crm-segment-program" ${count?'open':''}><summary>${esc(t(label))} <b>${count}</b></summary>
          ${Object.entries(sections).map(([section,labels])=>ui`<div class="crm-segment-section"><h3>${esc(section)}</h3>
            ${labels.map(label=>{
              const bucket=grouped.get(programSegments.find(segment=>segment.label===label))||[];
              return ui`<details class="crm-segment-group"><summary>${esc(t(label))} <b>${bucket.length}</b></summary>
                ${bucket.length?recordTable(bucket):ui`<p class="note">Nema dodijeljenih potencijalnih kupaca u ovom segmentu.</p>`}</details>`;
            }).join('')}</div>`).join('')}</details>`;
      }).join('')}</div>
    </section>`;
  };

  window.crmSegmentOverview = (sellers,records) => {
    const prospects = entries(records);
    const review = prospects.filter(({record,segment})=>!owner(record)||!segment);
    return ui`<section class="card partner-card-section crm-seller-segments"><h2>Prodavatelji i segmenti</h2>
      <p>${window.TractoCrmLanguage?.current()==='en'?'Today · CRM activity by signed-in seller. Open a seller to see their segments.':'Danas · Aktivnosti u CRM-u prema prijavljenom prodavatelju. Odaberi prodavatelja za pregled segmenata.'}</p>
      ${window.crmAccount?.salesProfileId?'':`<p class="note">${TractoCrmLanguage.current()==='en'?'Your activity is excluded until your account is linked to a sales profile.':'Tvoje aktivnosti ne ulaze u statistiku dok račun nije povezan s prodajnim profilom.'}</p>`}
      <div class="crm-segment-grid">${sellers.map(seller=>ui`<a class="crm-segment-program seller-card" href="#crm/sales/${seller.id}">
        <strong>${esc(seller.name)} <span aria-hidden="true">↗</span></strong>
        <span>${t('Potencijalni kupci')} · ${prospects.filter(({record,segment})=>segment&&TractoBrandOwners.assigned(record,seller.id)).length}
          · ${t('Kupci')} · ${leads.filter(r=>crmStage(r)==='customer'&&TractoRegions.matches(r)&&TractoBrandOwners.assigned(r,seller.id)).length}</span>
        ${window.crmSellerToday?.(seller.id)||''}</a>`).join('')}</div>
      ${window.crmIsAdmin&&review.length?ui`<details class="crm-segment-review"><summary>Za provjeru · ${review.length}</summary>
        <p>Ovi zapisi trebaju potvrdu segmenta ili vlasnika prije prikaza u segmentu prodavatelja.</p>${recordTable(review,true)}</details>`:''}
    </section>`;
  };

  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-segment-review]');
    if (!button || !window.crmIsAdmin) return;
    const record=leads.find(item=>String(item.id)===button.dataset.segmentReview && crmStage(item)==='lead');
    if (!record) return;
    const segment=classification(record);
    openOverlay(t('Potvrdi prodavatelja i segment'),ui`<p class="note">${esc(record.name)}</p>
      <form id="crm-segment-review" data-id="${esc(record.id)}">
      <label class="field">Vlasnik zapisa<select name="sellerId" required><option value="">Odaberi prodavatelja</option>
      ${crmSellerOptions(record.sellerId)}</select></label>
      ${crmGroupFields(false,segment?.program||record.program||'',segment?.label||'')}
      <p class="note">${esc((record.sourceSegments||[]).join(' · ')||record.segment||'')}</p>
      <button type="submit" class="btn blue full">Potvrdi dodjelu</button></form>`);
  });

  document.addEventListener('submit',event=>{
    const form=event.target;
    if (form.id!=='crm-segment-review' || !window.crmIsAdmin) return;
    event.preventDefault();
    const {sellerId,program,customerGroup}=Object.fromEntries(new FormData(form));
    if (!crmSellerName(sellerId)||!segments.some(segment=>segment.program===program&&segment.label===customerGroup)) return;
    const current=readStore('tracto_demo_leads',leads);
    const record=current.find(item=>String(item.id)===form.dataset.id && crmStage(item)==='lead');
    if (!record) return;
    const updated=current.map(item=>item===record?{...item,sellerId,program,customerGroup,segment:customerGroup}:item);
    crmStore.setItem('tracto_demo_leads',JSON.stringify(updated));
    leads=updated;
    crmRequestRender();
    toast(t('Prodavatelj i segment su spremljeni.'));
  });

  if (location.hash.startsWith('#crm/sales')) crmRequestRender();
})();
