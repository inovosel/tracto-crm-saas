/* One company/directory record is counted once, regardless of contact persons. */
(()=>{
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
 const metrics=[['all','Svi kontakti','#087cff'],['potential','Potencijalni kupci','#7857dc'],['customers','Naši kupci','#0ba77c'],['processing','Kupci u obradi','#ed9617'],['noncustomers','Još nisu kupci','#e05e78']];
 let metric='all',country='all',selected='all';
 const defaultMapViewBox = '0 0 720 500';
 const mobileMap = matchMedia('(max-width: 760px)');

 const shareBands = [
   {color: '#ef7777', label: 'Ispod 15%'},
   {color: '#f4ce58', label: '15% do ispod 25%'},
   {color: '#73aef2', label: '25% do 35%'},
   {color: '#63c891', label: 'Iznad 35%'},
   {color: '#e6edf4', label: 'Bez kontakata'}
 ];
 const percentFormat = new Intl.NumberFormat('hr-HR', {maximumFractionDigits: 2});
 function customerShare(counts) {
   if (!counts.all) return null;
   return 100 * counts.customers / counts.all;
 }
 function shareBand(share) {
   if (share === null) return shareBands[4];
   if (share < 15) return shareBands[0];
   if (share < 25) return shareBands[1];
   if (share <= 35) return shareBands[2];
   return shareBands[3];
 }
 function shareText(share) {
   return share === null ? '—' : percentFormat.format(share) + '%';
 }
 function shareLegend() {
   return ui`<div class="map-share-legend" aria-label="Legenda udjela kupaca">` +
     shareBands.map(({color, label}) =>
       ui`<span><i style="background:${color}" aria-hidden="true"></i>${t(label)}</span>`
     ).join('') + ui`</div>`;
 }

 const emptyCounts=()=>({all:0,potential:0,customers:0,processing:0,noncustomers:0,directory:0});
 function count(result,stage,processing){
   result.all++;
   if(stage==='customer'){
     result.customers++;
     if(processing)result.processing++;
   }else{
     result.noncustomers++;
     if(stage==='lead')result.potential++;
     else result.directory++;
   }
 }
 function summarize(records){
   const result=emptyCounts();
   for(const record of records){
     const stage=crmStage(record);
     count(result,stage,stage==='customer'&&!crmContactRecord(record).done);
   }
   return result;
 }
 function aggregate(records,total){
   const result=Object.fromEntries(TractoRegions.entries.map(entry=>[entry.id,emptyCounts()]));
   for(const record of records){
     const stage=crmStage(record),processing=stage==='customer'&&!crmContactRecord(record).done;
     count(result[TractoRegions.territory(record)],stage,processing);
     if(total)count(total,stage,processing);
   }
   return result;
 }
 const title=id=>TractoRegions.entries.find(r=>r.id===id)?.name||t('Cijela baza');
 function rowsForCountry(){
   if(country==='all')return leads.slice();
   const ids=new Set(TractoRegions.entries.filter(r=>r.country===country).map(r=>r.id));
   return leads.filter(l=>ids.has(TractoRegions.territory(l)));
 }
 function selectedRows(){return rowsForCountry().filter(l=>selected==='all'||TractoRegions.territory(l)===selected)}
 function tooltip(name,c){return `${name}: ${c.all} ${t('kontakata')} · ${c.potential} ${t('potencijalnih kupaca')} · ${c.customers} ${t('kupaca')} · ${c.processing} ${t('kupaca u obradi')} · ${c.noncustomers} ${t('još nisu kupci')}`}
 function mapSvg(data, compact = false) {
   const shapes = (window.TRACTO_MAP_SHAPES || []).filter(
     shape => compact || country === 'all' || shape.country === country
   );
   let viewBox = defaultMapViewBox;
   let mobileViewBox;
   if (!compact && shapes.length) {
     const x = Math.min(...shapes.map(shape => shape.bounds[0])) - 15;
     const y = Math.min(...shapes.map(shape => shape.bounds[1])) - 15;
     const right = Math.max(...shapes.map(shape => shape.bounds[2])) + 15;
     const bottom = Math.max(...shapes.map(shape => shape.bounds[3])) + 15;
     const fittedViewBox = [x, y, right - x, bottom - y].join(' ');
     if (country==='all') mobileViewBox=fittedViewBox;
     if (country!=='all'||mobileMap.matches) viewBox=fittedViewBox;
   }
   const regions = shapes.map(shape => {
     const counts = data[shape.id] || summarize([]);
     const share = customerShare(counts);
     const {color} = shareBand(share);
     const shareLabel = share === null ? 'Bez kontakata' : 'Udio kupaca ' + shareText(share);
     const label = esc(tooltip(title(shape.id), counts) + ' · ' + shareLabel);
     const active = selected === shape.id;
     const marker = metric === 'all' ? shareText(share) : counts[metric];
     return ui`<a href="#crm/map" data-map-area="${shape.id}" aria-label="${label}" aria-current="${active}" class="map-region ${active?'selected':''}">
       <title>${label}</title>
       <path d="${shape.path}" fill="${color}"/>
       ${!compact && counts.all ? ui`<text x="${shape.center[0]}" y="${shape.center[1]}" class="map-count" aria-hidden="true">${marker}</text>` : ''}
     </a>`;
   }).join('');
   return ui`<svg class="contact-map-svg ${compact?'compact':''}" viewBox="${viewBox}" ${mobileViewBox?`data-map-mobile-viewbox="${mobileViewBox}"`: ''} aria-label="Karta udjela kupaca po županijama i regijama" role="group">
     ${!compact?ui`<text x="75" y="62" class="map-country-label">SLOVENIJA</text><text x="410" y="310" class="map-country-label map-country-label-hr">HRVATSKA</text>`:''}
     ${regions}
   </svg>`;
 }
 function miniList(c){return metrics.filter(m=>m[0]!=='customers').map(([key,label,color])=>ui`<div class="map-mini-stat"><i style="background:${color}"></i><span>${t(label)}</span><strong>${c[key]}</strong></div>`).join('')}
 function preview(records){const c=emptyCounts(),areas=aggregate(records,c);return ui`<section class="card crm-panel contact-map-preview"><div class="cardhead"><h2>Karta kontakata</h2><a href="#crm/map">Otvori kartu →</a></div><div class="map-preview-content"><div>${mapSvg(areas,true)}</div><div>${miniList(c)}</div></div>${shareLegend()}<p class="panel-footnote">Boja označava udio kupaca među svim kontaktima. Klikni područje za pregled. Broji se svaka tvrtka / zapis u imeniku jednom.</p></section>`}
 function detailPanel(c){return ui`<aside class="map-detail"><p class="map-eyebrow">${selected==='all'?t('PREGLED ODABRANOG TRŽIŠTA'):t('ODABRANO PODRUČJE')}</p><h2>${esc(selected==='all'?(country==='HR'?t('Hrvatska'):country==='SI'?t('Slovenija'):t('Cijela baza')):title(selected))}</h2>${selected!=='all'?ui`<button class="map-reset" data-map-clear>Prikaži sva područja ×</button>`:''}<strong class="map-area-total">${c.all}<small>kontakata</small></strong><div class="map-sharebar" aria-label="${c.customers} ${t('kupaca,')} ${c.potential} ${t('potencijalnih,')} ${c.directory} ${t('ostalih kontakata')}">${[['customers','#0ba77c'],['potential','#7857dc'],['directory','#cad5e4']].map(([key,color])=>ui`<span style="width:${c.all?c[key]/c.all*100:0}%;background:${color}"></span>`).join('')}</div><div class="map-detail-stats"><div class="map-mini-stat"><i style="background:${shareBand(customerShare(c)).color}"></i><span>Udio kupaca</span><strong>${shareText(customerShare(c))}</strong></div>${miniList(c)}<div class="map-mini-stat"><i style="background:#0ba77c"></i><span>Naši kupci ukupno</span><strong>${c.customers}</strong></div></div><button class="btn blue full" data-map-open-list ${selected==='all'?'disabled':''}>${selected==='all'?t('Odaberi područje na karti'):t('Otvori kontakte u području →')}</button><p class="note">Potencijalni kupci dio su skupine „Još nisu kupci”. Kupci u obradi dio su naših kupaca s otvorenim zadatkom, uključujući podsjetnik nakon 30 dana bez narudžbe.</p></aside>`}
 function renderPage(){const base=rowsForCountry(),c=summarize(selectedRows()),data=aggregate(base),areas=TractoRegions.entries.filter(r=>country==='all'||r.country===country).sort((a,b)=>data[b.id][metric]-data[a.id][metric]||a.name.localeCompare(b.name,'hr'));return ui`<div class="map-page"><div class="crm-dashboard-title"><div><p class="map-eyebrow">PRODAJA PO PODRUČJIMA</p><h1>Karta kontakata</h1><p class="map-subtitle">Gdje su naši kupci, a gdje prostor za novu prodaju.</p></div><a class="btn soft" href="#crm">← Dashboard</a></div><div class="map-metrics">${metrics.map(([key,label,color])=>ui`<button data-map-metric="${key}" class="map-metric ${metric===key?'active':''}" aria-pressed="${metric===key}" style="--map-color:${color}"><span>${t(label)}</span><strong>${c[key]}</strong><small>${key==='processing'?t('Naši kupci s otvorenim zadatkom'):key==='noncustomers'?t('Potencijalni + kontakti iz imenika'):key==='all'?t('Tvrtke / zapisi u imeniku'):key==='potential'?t('U prodajnom lijevku'):t('Status kupac')}</small></button>`).join('')}</div><section class="card map-workspace"><div class="map-canvas"><div class="map-toolbar"><div class="map-country-tabs" aria-label="Država na karti">${[['all','Cijela baza'],['HR','Hrvatska'],['SI','Slovenija']].map(([id,name])=>ui`<button data-map-country="${id}" aria-pressed="${country===id}" class="${country===id?'active':''}">${t(name)}</button>`).join('')}</div><span>Boja prikazuje udio kupaca među svim kontaktima</span></div>${mapSvg(data)}${shareLegend()}<p class="map-share-note">${metric==='all'?t('Broj na karti prikazuje udio kupaca.'):t('Broj na karti prikazuje odabranu skupinu.')} Klikni područje za detalje.</p><div class="map-unplaced">${[['review','Za provjeru / bez regije'],['other','Druge države']].filter(()=>country==='all').map(([id,label])=>ui`<button data-map-area="${id}" class="${selected===id?'active':''}">${t(label)} <strong>${data[id].all}</strong></button>`).join('')}</div><small class="map-attribution">${window.TRACTO_MAP_ATTRIBUTION||''}</small></div>${detailPanel(c)}</section><section class="card map-region-table"><div class="cardhead"><h2>Županije i regije · pregled</h2><span>${summarize(base).all} kontakata ukupno</span></div><p class="note">Klikni redak za odabir područja na karti. Zapisi bez poznate regije uključeni su u ukupni broj i izdvojeni za provjeru.</p><div class="tablewrap"><table><thead><tr><th>Područje</th>${metrics.map(m=>ui`<th>${t(m[1])}</th>`).join('')}<th>Udio kupaca</th></tr></thead><tbody>${areas.map(r=>ui`<tr class="${selected===r.id?'map-selected-row':''}"><td><button class="companylink" data-map-area="${r.id}">${esc(r.name)}</button><small class="companysub">${r.country==='HR'?t('Hrvatska'):r.country==='SI'?t('Slovenija'):r.country==='HU'?t('Mađarska'):t('Izvan karte')}</small></td>${metrics.map(m=>ui`<td>${data[r.id][m[0]]}</td>`).join('')}<td><span class="map-share-chip" style="background:${shareBand(customerShare(data[r.id])).color}">${shareText(customerShare(data[r.id]))}</span></td></tr>`).join('')}</tbody></table></div></section><p class="map-data-note">Izvor brojeva: trenutačna CRM baza i lokalne promjene ovog preglednika. Kontakt osobe ne povećavaju broj tvrtki. Podaci iz e-racuna još nisu povezani.</p></div>`}
 mobileMap.addEventListener('change',()=>{
   const map=document.querySelector('.map-page [data-map-mobile-viewbox]');
   if (map) map.setAttribute('viewBox',mobileMap.matches?map.dataset.mapMobileViewbox:defaultMapViewBox);
 });
 window.TractoContactMap={summarize,aggregate,preview};
 const originalRender=render;render=function(){if(location.hash!=='#crm/map'){originalRender();return}selectCatalogLanguage();closeOverlay();document.querySelector('#app').innerHTML=crmShell(renderPage());document.title=t('TRACTO CRM — Karta kontakata');window.scrollTo(0,0)};
 document.addEventListener('click',ev=>{const area=ev.target.closest('[data-map-area]'),m=ev.target.closest('[data-map-metric]'),co=ev.target.closest('[data-map-country]');if(area){ev.preventDefault();selected=area.dataset.mapArea;if(location.hash!=='#crm/map'){country='all';location.hash='#crm/map'}render()}if(m){metric=m.dataset.mapMetric;render()}if(co){country=co.dataset.mapCountry;selected='all';render()}if(ev.target.closest('[data-map-clear]')){selected='all';render()}if(ev.target.closest('[data-map-open-list]')){location.hash='#crm/directory';crmRequestRender();const filter=document.querySelector('#crm-region');if(filter){filter.value=selected;filter.dispatchEvent(new Event('change',{bubbles:true}))}}});
 crmRequestRender();
})();
