(() => {
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const key = 'tracto_crm_market_history_v1';
  const route = '#crm/market-map';
  const countries = {HR:'Hrvatska',SI:'Slovenija',HU:'Mađarska'};
  const shapes = window.TRACTO_MARKET_SHAPES;
  const areas = new Map(TractoRegions.entries.filter(entry=>countries[entry.country]).map(entry=>[entry.id,entry]));
  const format = new Intl.NumberFormat('hr-HR',{maximumFractionDigits:1});
  const monthFormat = new Intl.DateTimeFormat('hr-HR',{month:'long',year:'numeric',timeZone:'UTC'});
  const monthName = month => monthFormat.format(new Date(month+'-01T12:00:00Z'));
  const today = TractoPurchasePriority.today;
  const history = () => readStore(key,{});
  const empty = () => ({all:0,customers:0,potential:0});
  let country = 'all';
  let area = '';
  let baseline = '';
  let layer = 'today';
  let marketView = 'crm';
  let washType = '';
  let washPageIndex = 0;
  let changeMetric = 'customers';
  const changeLabels = {customers:'Naši kupci',all:'Kontakti',potential:'Potencijalni kupci',share:'Udio kupaca'};
  const dateLabel = value => value.split('-').reverse().join('.')+'.';

  function aggregate(records) {
    const totals = {};
    for (const record of records) {
      const territory = areas.get(TractoRegions.territory(record));
      const code = territory?.country || String(record.country||'').toUpperCase();
      if (!Object.hasOwn(countries,code)) continue;
      const group = territory?.id || code+'-unassigned';
      const counts = totals[group] ||= empty();
      counts.all++;
      const status = crmStage(record);
      if (status==='customer') counts.customers++;
      if (status==='lead') counts.potential++;
    }
    return totals;
  }

  function capture() {
    const day = today();
    const month = day.slice(0,7);
    const snapshots = history();
    const totals = aggregate(readStore('tracto_demo_leads',leads));
    const previous = snapshots[month];
    if (previous?.day===day && previous.days?.[day] && JSON.stringify(previous.totals)===JSON.stringify(totals)) return;
    const days = {...previous?.days};
    if (previous?.day && previous.day!==day) days[previous.day] ??= previous.totals;
    days[day] = totals;
    crmStore.setItem(key,JSON.stringify({...snapshots,[month]:{day,totals,days}}));
  }

  function summarize(totals, scope) {
    if (!totals) return null;
    if (areas.has(scope)) return totals[scope] || empty();
    return Object.entries(totals).reduce((sum,[id,counts])=>{
      if (scope==='all' || (areas.get(id)?.country || id.slice(0,2))===scope) {
        for (const metric of Object.keys(sum)) sum[metric]+=counts[metric];
      }
      return sum;
    },empty());
  }

  const share = counts => counts?.all ? counts.customers/counts.all*100 : null;
  const pct = value => value===null?'—':format.format(value)+'%';
  const difference = (now,before) => now===null || before===null ? null : Math.round((now-before)*10)/10;
  const signed = (delta,suffix='') => delta===null ? '—' : (delta>0?'+':'')+format.format(delta||0)+suffix;
  const diff = (now,before,suffix='') => signed(difference(now,before),suffix);
  const tone = delta => delta===null||!delta ? 'flat' : delta>0?'up':'down';
  const metricValue = (counts,metric) => metric==='share'?share(counts):counts?.[metric]??null;
  const bands = [
    ['#ee7e82','Ispod 15%'],['#f4cc60','15% do ispod 25%'],['#79b3f6','25% do 35%'],['#67ca98','Iznad 35%'],['#e4ebf2','Bez zapisa']
  ];
  const color = value => bands[value===null?4:value<15?0:value<25?1:value<=35?2:3][0];

  function svg(totals,current,previous,washes=false,points=[]) {
    const visible=shapes.filter(shape=>country==='all'||shape.country===country);
    const left=Math.min(...visible.map(shape=>shape.bounds[0]))-13;
    const top=Math.min(...visible.map(shape=>shape.bounds[1]))-13;
    const width=Math.max(...visible.map(shape=>shape.bounds[2]))-left+13;
    const height=Math.max(...visible.map(shape=>shape.bounds[3]))-top+13;
    return ui`<svg class="market-svg" viewBox="${left} ${top} ${width} ${height}" role="group" aria-label="Pokrivenost po regijama">
      ${visible.map(shape=>{
        const name=areas.get(shape.id)?.name || shape.id;
        const counts=summarize(totals,shape.id);
        const now=summarize(current,shape.id);
        const before=summarize(previous,shape.id);
        const delta=difference(metricValue(now,changeMetric),metricValue(before,changeMetric));
        const label=esc(name+' · '+pct(share(counts))+' · '+(counts?.customers??0)+' '+t('kupaca od')+' '+(counts?.all??0)+' '+t(washes?'lokacija':'zapisa')+
          (previous?' · '+t(changeLabels[changeMetric])+': '+signed(delta,changeMetric==='share'?' p. b.':''):''));
        const badge=washes?String(counts.all):signed(delta);
        const [x,y]=shape.center;
        const badgeWidth=Math.max(18,badge.length*6+7);
        return ui`<a href="${route}" data-market-area="${shape.id}" aria-label="${label}" aria-current="${area===shape.id?'true':'false'}">
          <title>${label}</title><path fill="${color(share(counts))}" fill-rule="evenodd" d="${shape.path}"/>${previous||washes&&counts.all?ui`<g class="market-delta-tag ${tone(delta)}" aria-hidden="true" transform="translate(${x} ${y})">
            <rect x="${-badgeWidth/2}" y="-8" width="${badgeWidth}" height="16" rx="5"/><text y=".5" text-anchor="middle" dominant-baseline="central">${badge}</text></g>`:''}</a>`;
      }).join('')}
      ${points.map(({point,name,status})=>ui`<circle class="market-wash-point" cx="${(point[1]-13)*65}" cy="${(49-point[0])*94}" r="2.6"
        fill="${status==='customer'?'#137043':'#154573'}" stroke="#fff" stroke-width="1" vector-effect="non-scaling-stroke"><title>${esc(name)}</title></circle>`).join('')}</svg>`;
  }

  function timeline(snapshots, scope) {
    const recent=Object.entries(snapshots).sort(([a],[b])=>a.localeCompare(b)).slice(-12);
    return ui`<section class="card partner-card-section market-trend"><h2>Udio kupaca po spremljenim mjesecima</h2>
      ${recent.length?ui`<ul>${recent.map(([month,entry])=>{
        const value=share(summarize(entry.totals,scope));
        return ui`<li><button type="button" class="companylink" data-market-month="${month}">${esc(monthName(month))}</button>
          <meter min="0" max="100" value="${value??0}" aria-label="Udio kupaca"></meter><strong>${pct(value)}</strong></li>`;
      }).join('')}</ul>`:ui`<p>Još nema spremljenih mjesečnih stanja.</p>`}</section>`;
  }

  const viewTabs = () => ui`<div class="dashboard-tabs" aria-label="Podaci na karti">${[['crm','Kontakti iz CRM-a'],['washes','Autopraonice']].map(([id,label])=>
    ui`<button type="button" class="${id===marketView?'active':''}" data-market-view="${id}" aria-pressed="${id===marketView}">${t(label)}</button>`).join('')}</div>`;
  const countryTabs = () => ui`<div class="dashboard-tabs" aria-label="Odabir države">${[['all','Sve tri'],...Object.entries(countries)].map(([id,label])=>
    ui`<button class="${country===id?'active':''}" type="button" data-market-country="${id}" aria-pressed="${country===id}">${t(label)}</button>`).join('')}</div>`;

  function washPage() {
    const model=window.TractoMarketWashes;
    const rows=model.rows(leads);
    if (!rows) model.load(()=>{if(location.hash===route&&marketView==='washes') render()});
    const filtered=(rows||[]).filter(row=>(country==='all'||row.country===country)&&(!washType||row.types.includes(washType)));
    const selected=filtered.filter(row=>!area||row.area===area).sort((a,b)=>a.name.localeCompare(b.name,'hr'));
    const totals={};
    for (const row of filtered) {
      const id=areas.has(row.area)?row.area:row.country+'-unassigned';
      const count=totals[id] ||= empty();
      count.all++;
      if(row.status==='customer') count.customers++;
      if(row.status==='lead') count.potential++;
    }
    const title=areas.get(area)?.name||t(countries[country]||'Hrvatska, Slovenija i Mađarska');
    const count=summarize(totals,area||country);
    const pageSize=35;
    const pageCount=Math.max(1,Math.ceil(selected.length/pageSize));
    washPageIndex=Math.min(washPageIndex,pageCount-1);
    const other=selected.filter(row=>!areas.has(row.area)).length;
    return ui`<main class="market-page">
      <header class="market-header"><div><p>PRODAJA PO REGIJAMA</p><h1>Karta tržišta</h1>
        <p>Autopraonice iz Opće baze, otvorenih izvora i Tractova CRM-a.</p></div></header>
      <section class="card partner-card-section market-filters">${viewTabs()}${countryTabs()}
        <label class="field">Vrsta autopraonice<select id="market-wash-type"><option value="">Sve vrste</option>
          ${model.types.map(type=>ui`<option value="${esc(type)}" ${type===washType?'selected':''}>${esc(t(type))}</option>`).join('')}</select></label></section>
      ${!rows?ui`<section class="card partner-card-section" role="status">Učitavanje lokacija autopraonica…</section>`:ui`
      <div class="market-cards"><article class="card"><span>Lokacije</span><strong>${count.all}</strong></article>
        <article class="card"><span>Lokacije naših kupaca</span><strong>${count.customers}</strong></article>
        <article class="card"><span>Potencijalni kupci u CRM-u</span><strong>${count.potential}</strong></article>
        <article class="card"><span>Udio naših kupaca u popisu</span><strong>${pct(share(count))}</strong></article></div>
      <section class="card market-workspace"><div class="market-canvas"><strong>${esc(title)}</strong>${svg(totals,totals,null,true,area?selected.filter(row=>row.point):[])}
        <div class="market-legend">${bands.map(([value,label])=>ui`<span><i style="background:${value}"></i>${t(label)}</span>`).join('')}</div>
        <small>Podaci o lokacijama uključuju <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors · ODbL</a>.</small></div>
        <aside class="market-detail"><h2>${esc(title)}</h2>${area?ui`<button type="button" class="btn soft small" data-market-clear>Prikaži cijelo tržište</button>`:''}
        <p>Broj na karti prikazuje lokacije odabrane vrste. Boja prikazuje udio Tractovih kupaca u tom popisu. Klik na regiju prikazuje i točke za lokacije s poznatim koordinatama.</p>
        <p>Lokacije s više potvrđenih vrsta pojavljuju se u svakom pripadajućem filtru i broje se jednom u prikazu svih vrsta.</p>
        ${other?ui`<p><strong>${other}</strong> lokacija čeka dodjelu regije i prikazana je u popisu.</p>`:''}
        ${model.missing()?ui`<p class="note">Dio izvora trenutno nije dostupan.</p>`:''}</aside></section>
      <section class="card partner-card-section"><h2>Autopraonice · ${esc(title)}</h2>
        <div class="tablewrap"><table><thead><tr><th>Praonica</th><th>Lokacija</th><th>Vrste</th><th>Status</th><th>Izvor</th></tr></thead>
        <tbody>${selected.slice(washPageIndex*pageSize,(washPageIndex+1)*pageSize).map(row=>ui`<tr>
          <td>${row.recordId?ui`<button type="button" class="companylink" data-action="detail" data-id="${esc(row.recordId)}">${esc(row.name)}</button>`:esc(row.name)}</td>
          <td>${esc([t(countries[row.country]),row.city,row.address].filter(Boolean).join(' · '))}</td><td>${esc(row.types.map(t).join(', '))}</td>
          <td>${t(({customer:'Naš kupac',lead:'Potencijalni kupac',contact:'Kontakt iz imenika'})[row.status]||'Lokacija iz Opće baze')}</td>
          <td>${/^https:\/\//i.test(row.url||'')?ui`<a href="${esc(row.url)}" target="_blank" rel="noopener noreferrer">Otvori izvor ↗</a>`:row.recordId?'CRM':t('Opća baza')}</td>
        </tr>`).join('')||ui`<tr><td colspan="5">Nema lokacija za odabrani prikaz.</td></tr>`}</tbody></table></div>
        ${pageCount>1?ui`<div class="buttons"><button type="button" class="btn soft small" data-market-wash-page="prev" ${washPageIndex?'':'disabled'}>Prethodna</button>
          <span>${washPageIndex+1} / ${pageCount}</span><button type="button" class="btn soft small" data-market-wash-page="next" ${washPageIndex+1<pageCount?'':'disabled'}>Sljedeća</button></div>`:''}</section>`}
    </main>`;
  }

  function page() {
    if(marketView==='washes') return washPage();
    const snapshots=history();
    const month=today().slice(0,7);
    const keys=Object.keys(snapshots).sort().reverse();
    if (!baseline) baseline=keys.find(value=>value<month)||keys[0]||'';
    const dates = new Map();
    for (const entry of Object.values(snapshots)) {
      for (const [day,totals] of Object.entries(entry.days||{})) dates.set(day,totals);
      dates.set(entry.day,entry.totals);
    }
    const comparison = baseline.length===10
      ? (dates.has(baseline)?{day:baseline,totals:dates.get(baseline)}:null)
      : snapshots[baseline];
    const current=aggregate(leads);
    const old=comparison?.totals;
    const scope=area||country;
    const now=summarize(current,scope);
    const before=summarize(old,scope);
    const geographicAreas=[...areas.values()].filter(entry=>country==='all'||entry.country===country);
    const unassigned=Object.keys(countries).filter(code=>country==='all'||country===code)
      .reduce((sum,code)=>sum+(current[code+'-unassigned']?.all||0),0);
    const title=areas.get(area)?.name || t(countries[country] || 'Hrvatska, Slovenija i Mađarska');
    const rows=geographicAreas.sort((a,b)=>(current[b.id]?.all||0)-(current[a.id]?.all||0)||a.name.localeCompare(b.name,'hr'));
    return ui`<main class="market-page">
      <header class="market-header"><div><p>PRODAJA PO REGIJAMA</p><h1>Karta tržišta</h1>
        <p>Usporedi trenutačno stanje sa spremljenim mjesecom ili datumom po državi, županiji ili regiji.</p></div>
        <a class="btn soft" href="#crm/map">Karta kontakata</a></header>
      <section class="card partner-card-section market-filters">
        ${viewTabs()}${countryTabs()}
        <label class="field">Usporedi s mjesecom ili datumom<select id="market-baseline">
          ${keys.length?ui`<optgroup label="${t('Mjesečno stanje')}">${keys.map(value=>ui`<option value="${value}" ${value===baseline?'selected':''}>${esc(monthName(value))}</option>`).join('')}</optgroup>
          <optgroup label="${t('Spremljeni datumi')}">${[...dates.keys()].sort().reverse().map(value=>ui`<option value="${value}" ${value===baseline?'selected':''}>${dateLabel(value)}</option>`).join('')}</optgroup>`:ui`<option value="Nema spremljenih stanja">Nema spremljenih stanja</option>`}</select></label>
        ${comparison?ui`<small>Usporedba s ${dateLabel(comparison.day)}</small>`:''}
      </section>
      <div class="market-cards" aria-label="${esc(title)}">
        ${[['Kontakti',now.all,before?.all??null],['Potencijalni kupci',now.potential,before?.potential??null],['Naši kupci',now.customers,before?.customers??null]]
          .map(([label,value,prev])=>ui`<article class="card"><span>${t(label)}</span><strong>${value}</strong><small>Promjena ${diff(value,prev)}</small></article>`).join('')}
        <article class="card"><span>Pokrivenost CRM baze</span><strong>${pct(share(now))}</strong><small>Promjena ${diff(share(now),share(before),' p. b.')}</small></article>
      </div>
      <section class="card market-workspace"><div class="market-canvas"><div class="market-map-tools"><strong>${esc(title)}</strong>
        <div class="dashboard-tabs" aria-label="Stanje na karti"><button type="button" class="${layer==='today'?'active':''}" aria-pressed="${layer==='today'}" data-market-layer="today">Danas</button>
          <button type="button" class="${layer==='month'?'active':''}" aria-pressed="${layer==='month'}" data-market-layer="month" ${old?'':'disabled'}>Odabrano stanje</button></div></div>
        <label class="field market-change-filter">Promjena na karti<select id="market-change-metric">
          ${Object.entries(changeLabels).map(([id,label])=>ui`<option value="${id}" ${id===changeMetric?'selected':''}>${t(label)}${id==='share'?' (p. b.)':''}</option>`).join('')}
        </select></label>
        ${svg(layer==='month'&&old?old:current,current,old)}
        <p class="market-change-note">Oznake prikazuju razliku danas prema odabranom stanju. <span class="market-delta up">+ rast</span> <span class="market-delta down">− pad</span></p>
        <div class="market-legend">${bands.map(([value,label])=>ui`<span><i style="background:${value}"></i>${t(label)}</span>`).join('')}</div>
        <small>Granice · geoBoundaries, OpenStreetMap, GURS i Natural Earth.</small></div>
        <aside class="market-detail"><h2>${esc(title)}</h2>${area?ui`<button type="button" class="btn soft small" data-market-clear>Prikaži cijelo tržište</button>`:''}
          <dl class="market-compare-list">${Object.entries(changeLabels).map(([id,label])=>{
            const value=metricValue(now,id);
            const earlier=metricValue(before,id);
            const delta=difference(value,earlier);
            const display=id==='share'?pct:value=>value??'—';
            return ui`<div><dt>${t(label)}</dt><dd><strong>${display(value)}</strong> <span class="market-delta ${tone(delta)}">${signed(delta,id==='share'?' p. b.':'')}</span>
              <small>Prije ${display(earlier)}</small></dd></div>`;
          }).join('')}</dl>
          <p>Pokrivenost je udio naših kupaca među tvrtkama i zapisima u CRM-u. Za udio na cijelom tržištu potreban je neovisan ukupan broj relevantnih tvrtki.</p>
          <p>${unassigned} zapisa u odabranim državama još nema dodijeljenu regiju.</p></aside></section>
      ${timeline(snapshots,scope)}
      <section class="card partner-card-section"><h2>Usporedba po županijama i regijama</h2><div class="tablewrap"><table>
        <thead><tr><th>Područje</th><th>Kontakti</th><th>Δ kontakti</th><th>Naši kupci</th><th>Δ kupci</th><th>Udio danas</th><th>Udio ranije</th><th>Promjena udjela</th></tr></thead>
        <tbody>${rows.map(entry=>{
          const data=summarize(current,entry.id);
          const previous=summarize(old,entry.id);
          return ui`<tr><td><button type="button" class="companylink" data-market-area="${entry.id}">${esc(entry.name)}</button><small class="companysub">${countries[entry.country]}</small></td>
          <td>${data.all}</td><td>${diff(data.all,previous?.all??null)}</td><td>${data.customers}</td><td>${diff(data.customers,previous?.customers??null)}</td><td>${pct(share(data))}</td><td>${pct(share(previous))}</td><td>${diff(share(data),share(previous),' p. b.')}</td></tr>`;
        }).join('')}</tbody></table></div></section>
      <p class="note">Usporedba koristi zadnje spremljeno stanje u svakom mjesecu. Povijest počinje prvim spremanjem ove karte. Mjeseci bez snimke nemaju podatke za usporedbu.</p>
    </main>`;
  }

  const prior=render;
  render=function(){
    if(location.hash!==route) return prior();
    selectCatalogLanguage();
    closeOverlay();
    document.querySelector('#app').innerHTML=crmShell(page());
    document.title=t('TRACTO CRM — Karta tržišta');
  };
  document.addEventListener('click',event=>{
    if(location.hash!==route) return;
    const button=event.target.closest('[data-market-country],[data-market-area],[data-market-layer],[data-market-month],[data-market-clear],[data-market-view],[data-market-wash-page]');
    if(!button) return;
    event.preventDefault();
    const target=button.dataset;
    if(target.marketView){marketView=target.marketView;washPageIndex=0;}
    if(target.marketCountry){country=target.marketCountry;area='';washPageIndex=0;}
    if(target.marketWashPage) washPageIndex+=target.marketWashPage==='next'?1:-1;
    if(target.marketArea) {area=target.marketArea;washPageIndex=0;}
    if(target.marketLayer) layer=target.marketLayer;
    if(target.marketMonth) baseline=target.marketMonth;
    if(button.hasAttribute('data-market-clear')) {area='';washPageIndex=0;}
    const active=button.getAttributeNames().find(name=>name.startsWith('data-market-'));
    const value=button.getAttribute(active);
    crmRequestRender();
    document.querySelector(`[${active}="${value}"]`)?.focus({preventScroll:true});
  });
  document.addEventListener('change',event=>{
    if(event.target.id==='market-baseline') baseline=event.target.value;
    else if(event.target.id==='market-change-metric') changeMetric=event.target.value;
    else if(event.target.id==='market-wash-type') {washType=event.target.value;washPageIndex=0;}
    else return;
    const id=event.target.id;
    crmRequestRender();
    document.getElementById(id)?.focus({preventScroll:true});
  });
  window.TractoMarketMap={capture};
  if(location.hash===route) crmRequestRender();
})();
