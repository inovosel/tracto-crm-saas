/* Isolated presentation data: never written to contacts, orders or targets. */
(()=>{
 if (window.crmDemo?.enabled === false) return;
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const groups=window.TractoCustomerGroups.groups;
 let visible=true;
 const phases=['Kvalifikacija','Prezentacija','Demonstracija','Zatvaranje'];
 const actions=['Nazvati i potvrditi potrebe','Dogovoriti prezentaciju','Provjeriti rezultat testiranja','Kontaktirati za potvrdu ponude'];
 const examples=Object.entries(groups).flatMap(([program,g])=>Object.values(g.sections).flat().map((segment,i)=>({program,segment,phase:phases[i%4],action:actions[i%4],priority:i%3===0?'Visok':i%3===1?'Srednji':'Nizak',name:`Primjer · ${segment}`,value:(i%5+1)*1200})));
 const color=p=>p==='Visok'?'#dc2626':p==='Srednji'?'#a16207':'#15803d';
 const original=window.crmSellerSegmentPanel;
 window.crmSellerSegmentPanel=function(seller,records){
  if(String(seller.id)!=='3'||window.TractoScenario?.active())return original(seller,records);
  const banner=ui`<div style="display:flex;gap:16px;justify-content:space-between;align-items:center;flex-wrap:wrap"><div><h2>Ogledne aktivnosti po segmentima</h2><p>SIMULACIJA · Prodavatelj 3 · Izmišljeni primjeri za pregled izgleda.</p></div><button class="btn soft small" type="button" data-seller-demo-toggle>${visible?t('Prikaži stvarne podatke'):t('Prikaži simulaciju')}</button></div>`;
  if(!visible)return ui`<section class="card partner-card-section">${banner}</section>`+original(seller,records);
  return ui`<section class="card partner-card-section crm-seller-segments">${banner}<p class="note">Svaka podskupina ima jedan primjer. Ovi zapisi ne ulaze u promet, targete ni ocjene prodavatelja.</p><div class="crm-segment-grid">${Object.entries(groups).map(([program,g])=>ui`<details class="crm-segment-program" open><summary>${esc(g.label)} <b>${examples.filter(r=>r.program===program).length}</b></summary>${Object.entries(g.sections).map(([section,labels])=>ui`<div class="crm-segment-section"><h3>${esc(section)}</h3>${labels.map(label=>{const r=examples.find(r=>r.program===program&&r.segment===label);return ui`<details class="crm-segment-group"><summary>${esc(label)} <b>1</b></summary><div style="padding:12px"><strong>${esc(r.name)}</strong><p><span style="font-weight:700;color:${color(r.priority)}">${r.priority} prioritet</span> · ${esc(r.phase)}</p><p>${esc(r.action)} · danas</p><p>Godišnji potencijal: <strong>${r.value.toLocaleString('hr-HR')} €</strong></p><small>Ogledni zapis · bez stvarnog slanja ili narudžbe</small></div></details>`}).join('')}</div>`).join('')}</details>`).join('')}</div></section>`;
 };
 window.TractoSellerDemo={examples,panel:seller=>String(seller.id)!=='3'||window.TractoScenario?.active()?'':ui`<section class="card partner-card-section" style="border:2px solid #3b82f6"><h2>Primjer dnevnih aktivnosti · SIMULACIJA</h2><p>Otvori dolje „Ogledne aktivnosti po segmentima” za sve programe i podskupine.</p><div class="tablewrap"><table><thead><tr><th>Program</th><th>Prioritet</th><th>Faza</th><th>Zadatak za danas</th></tr></thead><tbody>${Object.entries(groups).map(([key,g],i)=>ui`<tr><td>${esc(g.label)}</td><td style="color:${color(i<2?t('Visok'):t('Srednji'))};font-weight:700">${i<2?t('Visok'):t('Srednji')}</td><td>${phases[i%4]}</td><td>${actions[i%4]}</td></tr>`).join('')}</tbody></table></div></section>`};
 document.addEventListener('click',ev=>{if(ev.target.closest('[data-seller-demo-toggle]')){visible=!visible;crmRequestRender()}});
})();
