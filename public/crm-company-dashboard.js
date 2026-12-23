/* Company and seller reviews share the same weekly reports. */
(() => {
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const storageKey = 'tracto_company_dashboard_v1';
  const dayMs = 86400000;
  const dateLabel = new Intl.DateTimeFormat('hr-HR', {day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'});
  const number = new Intl.NumberFormat('hr-HR', {maximumFractionDigits:1});
  const metrics = [
    {id:'sales', label:'Promet', target:7000, weight:50, currency:true},
    {id:'newSales', label:'Promet novih kupaca', target:null, weight:0, currency:true},
    {id:'calls', label:'Pozivi', target:60, weight:20},
    {id:'contacts', label:'Novi kontakti', target:10, weight:10},
    {id:'meetings', label:'Sastanci', target:8, weight:10},
    {id:'offers', label:'Ponude', target:10, weight:10}
  ];
  const profiles = () => window.crmSalesProfiles ?? ['1','2','3','4'].map(id=>({id,active:true}));
  const activeIds = () => profiles().filter(profile=>profile.active).map(profile=>profile.id);
  window.crmActiveSellerIds = activeIds;
  const reportIds = entries => profiles().filter(({id,active})=>active || entries?.[id]).map(({id})=>id);
  const sample = {
    company:{actual:23940,target:28000},
    results:{
      1:{actual:{sales:7640,newSales:1500,calls:63,contacts:11,meetings:8,offers:12},targets:{newSales:1400}},
      2:{actual:{sales:6400,newSales:980,calls:55,contacts:10,meetings:7,offers:9},targets:{newSales:1400}},
      3:{actual:{sales:5200,newSales:1230,calls:42,contacts:6,meetings:6,offers:7},targets:{newSales:1400}},
      4:{actual:{sales:2920,newSales:800,calls:28,contacts:5,meetings:3,offers:3},targets:{newSales:1400}}
    }
  };
  const data = () => { const saved = readStore(storageKey, {}); return {...saved, names:saved?.names || {}, weeks:saved?.weeks || {}}; };
  const defaultWeights = Object.fromEntries(metrics.map(metric => [metric.id, metric.weight]));
  const defaultThresholds = {green:90,amber:70};
  function scoreWeights(report) {
    const weights={...defaultWeights,...report.weights};
    if (Object.hasOwn(report.weights||{},'newSales')) return weights;
    let remaining=15;
    for (const {id} of metrics) {
      if (id==='newSales' || !remaining) continue;
      const moved=Math.min(weights[id],remaining);
      weights[id]-=moved;
      remaining-=moved;
    }
    weights.newSales=15-remaining;
    return weights;
  }

  function sellerWeights(report,result) {
    if (result.targets.newSales>0 || Object.hasOwn(report.weights||{},'newSales')) return scoreWeights(report);
    return {...defaultWeights,...report.weights};
  }
  const isoDate = ms => new Date(ms).toISOString().slice(0,10);
  const asDate = TractoPurchasePriority.day;
  function monday(value) {
    const time = asDate(value);
    if (time === null) return null;
    return isoDate(time - ((new Date(time).getUTCDay() + 6) % 7) * dayMs);
  }
  let week = monday(TractoPurchasePriority.today());
  let demo = false;
  const profileLabel = (settings,id) => settings.names[id] || 'Prodavatelj '+id;
  const sellerName = (settings,id) => window.crmSellerNames?.[id] || settings.names[id] || t('Prodavatelj')+' '+id;
  const sellers = settings => activeIds().map(id => ({id,name:sellerName(settings,id)}));
  window.crmSellerName = id => profiles().some(profile=>profile.id===String(id)) ? sellerName(data(),String(id)) : '';
  window.crmSellerOptions = (id,availableOnly=false) => {
    const settings=data();
    return profiles().filter(profile => profile.id===String(id) || (profile.active && (!availableOnly || !profile.linked)))
      .map(profile => ui`<option value="${profile.id}" ${String(id)===profile.id?'selected':''}>${esc(sellerName(settings,profile.id))}${profile.active?'':' ('+t('Deaktiviran')+')'}</option>`).join('');
  };
  function ownerField(id) {
    return ui`<label class="field">Vlasnik zapisa<select name="sellerId">
      <option value="">Nije dodijeljen</option>${crmSellerOptions(id)}</select></label>`;
  }
  window.crmOwnerForm = record => ui`<form id="team-assign-record" data-id="${esc(record.id)}" class="team-assignment">
    ${ownerField(record.sellerId)}
    <button type="submit" class="btn soft small">Spremi vlasnika</button>
    <p role="alert" class="team-error"></p></form>`;
  const selectedSeller = () => sellers(data()).find(seller => location.hash === '#crm/sales/'+seller.id);
  const formatValue = (value, currency) => value == null ? '—' : currency ? money(value) : number.format(value);
  const pct = value => value == null ? '—' : number.format(value)+'%';
  const achievement = (actual, target) => actual == null || !(target > 0) ? null : actual / target * 100;
  const clampPercent = value => Math.max(0, Math.min(value ?? 0,100));
  const weekLabel = () => dateLabel.format(asDate(week))+' – '+dateLabel.format(asDate(week)+6*dayMs);

  function reportFor(report, id) {
    const result = report.results?.[id] || {};
    return {
      actual: result.actual || {},
      targets: {...Object.fromEntries(metrics.map(metric => [metric.id, metric.target])), ...result.targets}
    };
  }

  function score(result, weights, salesOnly=false) {
    const weighted = metrics.filter(({id,currency}) => weights[id]>0 && (!salesOnly || currency) &&
      (id!=='newSales' || result.targets.newSales>0));
    const values = weighted.map(({id}) => achievement(result.actual[id],result.targets[id]));
    if (!weighted.length || values.some(value => value === null)) return null;
    return weighted.reduce((sum,{id},i) => sum + clampPercent(values[i])*weights[id],0) /
      weighted.reduce((sum,{id}) => sum + weights[id],0);
  }

  function stars(salesPercent) {
    const fill = clampPercent(salesPercent);
    const label = salesPercent == null ? t('Prodajni ciljevi još nisu ocijenjeni') :
      number.format(fill/20)+' '+t('od 5 zvjezdica prema prodajnim ciljevima');
    return ui`<span class="team-stars" role="img" aria-label="${label}">
      <span aria-hidden="true">★★★★★</span><span aria-hidden="true" style="width:${fill}%">★★★★★</span></span>`;
  }

  function progressScale(value,label,tone="") {
    const caption=esc(label);
    if (value==null) return ui`<span class="team-scale" role="img" aria-label="${caption}: ${t('nema podataka')}"></span>`;
    const fill=clampPercent(value);
    return ui`<span class="team-scale${tone?' team-pace-'+tone:''}" role="meter" aria-label="${caption}" aria-valuemin="0" aria-valuemax="100"
      aria-valuenow="${fill}" aria-valuetext="${pct(value)}" style="--team-scale-fill:${fill}%"><i aria-hidden="true"></i></span>`;
  }

  function metricRows(result, weights, showScale=true) {
    return ui`<dl class="team-metrics">${metrics.map(metric => ui`<div${metric.id==='newSales'?' class="team-new-sales"':''}>
      <dt>${t(metric.label)}<small>${metric.id==='newSales'&&!(result.targets.newSales>0)?t('Cilj nije postavljen'):weights[metric.id]+t('% ocjene')}</small></dt>
      <dd>${formatValue(result.actual[metric.id],metric.currency)} <small>/ ${formatValue(result.targets[metric.id],metric.currency)}</small>
      ${showScale?progressScale(achievement(result.actual[metric.id],result.targets[metric.id]),t('Ostvarenje cilja')+' · '+t(metric.label)):''}</dd>
    </div>`).join('')}</dl>`;
  }

  function sellerCard(seller, report, thresholds) {
    const result = reportFor(report,seller.id);
    const weights = sellerWeights(report,result);
    const grade = score(result,weights);
    const salesPercent = result.targets.newSales>0 && weights.newSales>0
      ? score(result,weights,true) : achievement(result.actual.sales,result.targets.sales);
    const tone = grade == null ? 'neutral' : grade >= thresholds.green ? 'green' : grade >= thresholds.amber ? 'amber' : 'red';
    const initials = seller.name.split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase();
    return ui`<article class="team-card team-${tone}">
      <div class="team-card-top">${stars(salesPercent)}<span>${salesPercent == null ? t('Bez rezultata') : pct(salesPercent)+' '+t('prodajnih ciljeva')}</span></div>
      <a class="team-card-name" href="#crm/sales/${seller.id}" aria-label="${t('Otvori dashboard ·')} ${esc(seller.name)}">
        <span class="team-avatar">${esc(initials)}</span><h3>${esc(seller.name)}</h3><span aria-hidden="true">↗</span>
      </a>
      <div class="team-score"><span>Ukupna ocjena</span><strong>${grade == null ? t('Nedostaju podaci') : pct(grade)}</strong>
      ${progressScale(grade,t('Ukupna ocjena ·')+' '+seller.name)}</div>
      ${metricRows(result,weights)}
      <div class="team-card-actions"><a class="btn blue small" href="#crm/sales/${seller.id}">Prodajni dashboard →</a>
      </div>
    </article>`;
  }

  const yearOfWeek = date => new Date(asDate(date)+3*dayMs).getUTCFullYear();
  const cents = amount => Math.round(amount*100);
  const validAmount = amount => Number.isFinite(amount) && amount>=0;
  function splitCents(total, count, index) {
    return Math.floor(total/count)+(index<total%count ? 1 : 0);
  }

  function newCustomerActual(report) {
    const amounts=Object.values(report?.results||{}).map(result=>result.actual?.newSales).filter(validAmount);
    return amounts.length?amounts.reduce((sum,value)=>sum+cents(value),0)/100:null;
  }

  function annualPlan(settings, year, newSales=false) {
    const amount = (newSales?settings.annualNewSalesTargets:settings.annualTargets)?.[year];
    const target = validAmount(amount) ? cents(amount) : null;
    const quarters = Array.from({length:4}, (_,index) => ({
      target:target===null ? null : splitCents(target,4,index)/100,
      actual:null, weeks:[]
    }));
    const end = asDate(monday(`${year+1}-01-04`));
    const weekly = new Map();
    for (let time=asDate(monday(`${year}-01-04`));time<end;time+=7*dayMs) {
      const start=isoDate(time);
      const quarter=quarters[Math.floor(new Date(time+3*dayMs).getUTCMonth()/3)];
      const report=settings.weeks[start];
      const actual=newSales?newCustomerActual(report):report?.company?.actual;
      if (validAmount(actual)) quarter.actual=(quarter.actual??0)+cents(actual);
      const item={start,actual,number:weekly.size+1,target:null};
      quarter.weeks.push(item);
      weekly.set(start,item);
    }
    for (const quarter of quarters) {
      if (quarter.actual!==null) quarter.actual/=100;
      if (quarter.target===null) continue;
      quarter.weeks.forEach((item,index) => {
        item.target=splitCents(cents(quarter.target),quarter.weeks.length,index)/100;
      });
    }
    const actuals=quarters.map(quarter=>quarter.actual).filter(value=>value!==null);
    return {year, target:target===null?null:target/100,
      actual:actuals.length?actuals.reduce((sum,value)=>sum+cents(value),0)/100:null, quarters, weekly};
  }

  function paceToDate(weeks,today) {
    let planned = 0;
    let actual = null;
    for (const item of weeks) {
      const elapsedDays=Math.min(7,Math.max(0,(today-asDate(item.start))/dayMs+1));
      if (!elapsedDays) continue;
      planned+=cents(item.target??0)*elapsedDays;
      if (validAmount(item.actual)) actual=(actual??0)+cents(item.actual);
    }
    return achievement(actual===null?null:actual*7,planned);
  }

  function periodScale(weeks,today,label) {
    const value=paceToDate(weeks,today);
    const tone=value===null?'neutral':value>=100?'green':value<=80?'red':'amber';
    const wording={neutral:'Nema podataka',green:'U planu',amber:'Ispod plana',red:'Zaostatak 20% ili više'};
    return ui`<div class="team-period-scale team-pace-${tone}">
      <span><b>Tempo prema planu</b><b>${pct(value)} · ${t(wording[tone])}</b></span>
      ${progressScale(value,label,tone)}
    </div>`;
  }

  function annualOverview(plan,newSalesWeek) {
    const newSales=Boolean(newSalesWeek);
    const result = achievement(plan.actual,plan.target);
    const today = asDate(TractoPurchasePriority.today());
    const title = newSales?'Promet novih kupaca':'Godišnji skor';
    const headingId = newSales?'team-annual-new-sales':'team-annual-title';
    return ui`<section class="card partner-card-section team-annual" aria-labelledby="${headingId}">
      <div class="team-annual-head"><div><h2 id="${headingId}">${t(title)} · ${plan.year}.</h2><p>${newSales?t('Promet bez PDV-a od prvih kupnji, zbrojen iz tjednih rezultata prodavatelja.'):t('Ostvarenje prema godišnjem planu firme')}</p></div>
      ${window.crmIsAdmin?ui`<a class="btn soft small" href="#crm/admin" data-admin-jump="plans">Uredi godišnji plan u Adminu →</a>`:''}</div>
      <div class="team-annual-total"><strong>${pct(result)}</strong>
      <span>${formatValue(plan.actual,true)} ostvareno / ${formatValue(plan.target,true)} planirano</span>
      ${periodScale(plan.weekly.values(),today,newSales?t('Tempo godišnjeg plana novih kupaca'):t('Tempo godišnjeg plana'))}</div>
      <div class="team-quarter-grid">${plan.quarters.map((quarter,index) => {
        const result=achievement(quarter.actual,quarter.target);
        return ui`<article class="team-quarter"><h3>${t('K')}${index+1} <small>${t(['Sij – Ožu','Tra – Lip','Srp – Ruj','Lis – Pro'][index])}</small></h3>
          <strong>${pct(result)}</strong><span>Ostvareno <b>${formatValue(quarter.actual,true)}</b></span>
          <span>Plan <b>${formatValue(quarter.target,true)}</b></span>
          ${periodScale(quarter.weeks,today,t('Tempo kvartalnog plana K')+(index+1)+(newSales?' · '+t('novi kupci'):''))}</article>`;
      }).join('')}</div>
      ${newSales?ui`<div class="team-week-new-sales"><strong>Novi kupci · odabrani tjedan</strong>
        <span>${formatValue(newSalesWeek.actual,true)} / ${formatValue(newSalesWeek.target,true)} · ${pct(achievement(newSalesWeek.actual,newSalesWeek.target))}</span>
        ${progressScale(achievement(newSalesWeek.actual,newSalesWeek.target),t('Tjedni cilj firme · novi kupci'))}</div>`:ui`<p class="note">Tempo uspoređuje uneseni promet s planom do danas. Zelena je od 100%, žuta iznad 80% i ispod 100%, crvena na 80% ili manje. Tjedan pripada kvartalu u kojem je njegov četvrtak.</p>`}
    </section>`;
  }

  function renderTrendChart(rows,width,left,variant) {
    const compact=new Intl.NumberFormat('hr-HR',{notation:'compact',maximumFractionDigits:1});
    const peak=Math.max(1,...rows.flatMap(row=>[row.sales.value,row.newSales.value,row.target]));
    const right=width-22;
    const x=index=>left+6+index*(right-left-10)/(rows.length-1);
    const y=value=>142-128*value/(peak*1.12);
    const series=(key,read,label)=>{
      let path='';
      let previous=false;
      const dots=rows.map((row,index)=>{
        const value=read(row);
        if (value===null) {
          previous=false;
          return '';
        }
        path+=(previous?' L':' M')+x(index)+' '+y(value);
        previous=true;
        return ui`<circle cx="${x(index)}" cy="${y(value)}" r="4"><title>${row.day} · ${t(label)} · ${formatValue(value,true)}</title></circle>`;
      }).join('');
      return ui`<g class="team-trend-${key}"><path d="${path}"/>${dots}</g>`;
    };
    return ui`<svg class="team-trend-chart-${variant}" viewBox="0 0 ${width} 172" role="img"
      aria-label="Dnevni promet i cilj od ponedjeljka do nedjelje. Točni iznosi su u tablici ispod.">
      ${[0,0.5,1].map(level=>ui`<g class="team-trend-axis"><line x1="${left}" x2="${right}" y1="${y(peak*level)}" y2="${y(peak*level)}"/>
        <text x="${left-4}" y="${y(peak*level)+4}" text-anchor="end">${compact.format(peak*level)} €</text></g>`).join('')}
      ${rows.map((row,index)=>ui`<text class="team-trend-day" x="${x(index)}" y="164" text-anchor="middle">${row.day}</text>`).join('')}
      ${series('target',row=>row.target,'Dnevni cilj')}
      ${series('sales',row=>row.sales.value,'Ukupni promet')}
      ${series('new',row=>row.newSales.value,'Promet novih kupaca')}
    </svg>`;
  }

  const trendCell = (label, value) =>
    ui`<span class="team-trend-cell-label" aria-hidden="true">${t(label)}</span>${value}`;

  function weeklySalesTrend(settings,weeklyTarget) {
    const weekdays=['Pon','Uto','Sri','Čet','Pet','Sub','Ned'];
    const sumEntries=(entries,metric)=>{
      const values=entries.map(entry=>entry?.[metric]).filter(validAmount);
      return {expected:entries.length,value:values.length?values.reduce((sum,value)=>sum+cents(value),0)/100:null,count:values.length};
    };
    const rows=weekdays.map((day,index)=>{
      const date=isoDate(asDate(week)+index*dayMs);
      const ids=reportIds(settings.dailyResults?.[date]);
      const entries=ids.map(id=>settings.dailyResults?.[date]?.[id]);
      return {day:t(day),date,sales:sumEntries(entries,'sales'),newSales:sumEntries(entries,'newSales'),
        target:dailyTarget(metrics[0],weeklyTarget,date)};
    });
    const comparison=row=>{
      if (row.sales.value===null || row.target===null) return '—';
      const delta=cents(row.sales.value)-cents(row.target);
      const label=t(delta>0?'Iznad':delta<0?'Ispod':'Na cilju');
      const tone=delta>0?'above':delta<0?'below':'even';
      const amount=delta===0?'':` · ${formatValue(Math.abs(delta)/100,true)}`;
      return ui`<strong class="team-trend-${tone}">${label}${amount}</strong>`;
    };
    const actualCell=entry=>entry.value===null?'—':`${formatValue(entry.value,true)}
      ${entry.count<entry.expected?ui`<small>${entry.count}/${entry.expected} unosa</small>`:''}`;
    return ui`<section class="team-trend" aria-labelledby="team-trend-title">
      <h3 id="team-trend-title">Promet po danima</h3>
      <div class="team-trend-legend">
        <span class="team-trend-sales"><i></i>Ukupni promet</span>
        <span class="team-trend-new"><i></i>Promet novih kupaca</span>
        <span class="team-trend-target"><i></i>Dnevni cilj ukupnog prometa</span>
      </div>
      <div class="team-trend-chart">
        ${renderTrendChart(rows,720,70,'wide')}
        ${renderTrendChart(rows,320,56,'compact')}
      </div>
      <table class="team-trend-table" role="table" aria-label="Dnevni iznosi prometa">
        <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Dan</th><th scope="col" role="columnheader">Ukupno</th><th scope="col" role="columnheader">Novi kupci</th><th scope="col" role="columnheader">Cilj</th><th scope="col" role="columnheader">Prema cilju</th></tr></thead>
        <tbody role="rowgroup">${rows.map(row=>ui`<tr role="row"><th scope="row" role="rowheader"><time datetime="${row.date}">${row.day} ${dateLabel.format(asDate(row.date)).slice(0,6)}</time></th>
          <td role="cell">${trendCell('Ukupno',actualCell(row.sales))}</td>
          <td role="cell">${trendCell('Novi kupci',actualCell(row.newSales))}</td>
          <td role="cell">${trendCell('Cilj',formatValue(row.target,true))}</td>
          <td role="cell">${trendCell('Prema cilju',comparison(row))}</td></tr>`).join('')}</tbody>
      </table>
      <p class="note">Iznosi su bez PDV-a i zbrajaju dnevne unose prodavatelja. Prazni dani prekidaju liniju. Tjedni cilj firme dijeli se na ponedjeljak do petka.</p>
    </section>`;
  }

  const overviewAmount = value =>
    ui`<strong${Math.abs(value)>=1000000?' class="team-total-long"':''}>${formatValue(value,true)}</strong>`;

  function companyPage() {
    const settings = data();
    const stored = settings.weeks[week] || {};
    const report = demo ? sample : stored;
    const thresholds = stored.thresholds || defaultThresholds;
    const plan = annualPlan(settings,yearOfWeek(week));
    const newPlan = annualPlan(settings,plan.year,true);
    const newActual = newCustomerActual(report);
    const newTarget = newPlan.weekly.get(week)?.target;
    const company = {...report.company,target:report.company?.target ?? plan.weekly.get(week)?.target};
    const targetSource = demo ? 'Ogledni iznosi služe za prikaz ocjene.'
      : stored.company?.target!=null ? 'Tjedni cilj unesen ručno.'
      : company.target!=null ? 'Tjedni cilj izračunat je iz godišnjeg plana.' : 'Postavi godišnji plan ili tjedni cilj u Adminu.';
    const percent = achievement(company.actual,company.target);
    const remaining = percent == null ? null : Math.max(company.target-company.actual,0);
    return ui`<div class="team-page team-company-dashboard">
      <div class="team-toolbar"><div><p>UPRAVLJANJE PRODAJOM</p><h1>TRACTO dashboard</h1>
        <span>Tjedni pregled firme i prodajnog tima</span></div>
        <div class="team-toolbar-actions">
          <label>Tjedan<input type="date" id="team-week" value="${week}" aria-label="Odaberi tjedan"></label>
          ${window.crmIsAdmin?ui`<a class="btn soft" href="#crm/admin">Admin →</a>`:''}
          <button type="button" class="btn soft" data-team-demo aria-pressed="${demo}">${demo?t('Prikaži moje unose'):t('Prikaži ogledni primjer')}</button>
        </div>
      </div>
      <section class="team-overview" aria-label="Promet i target firme">
        <div class="team-overview-title"><div><span>${demo?t('OGLEDNI PODACI'):t('TJEDNI REZULTAT FIRME')}</span><h2>${weekLabel()}</h2></div>
          </div>
        <div class="team-totals">
          <div><span>Promet firme</span>${overviewAmount(company.actual)}</div>
          <div><span>Target firme</span>${overviewAmount(company.target)}</div>
          <div><span>Ostvarenje</span><strong>${pct(percent)}</strong></div>
          <div><span>Do targeta</span>${overviewAmount(remaining)}</div>
        </div>
        ${progressScale(percent,t('Ostvarenje tjednog cilja firme'))}
        <p>${t(targetSource)} ${demo?'':t('Ostvareni promet bez PDV-a zasad se unosi ručno.')}</p>
        ${demo?'':weeklySalesTrend(settings,company.target)}
      </section>
      <section aria-label="Prodajni tim">
        <div class="team-section-heading"><div><h2>Prodajni tim</h2><p>Zvjezdice prate ukupni promet i promet novih kupaca kad su oba cilja postavljena. Okvir prikazuje ponderiranu ukupnu ocjenu.</p></div>
          <div class="team-legend"><span class="team-green">≥ ${thresholds.green}%</span><span class="team-amber">${thresholds.amber}–&lt;${thresholds.green}%</span><span class="team-red">&lt; ${thresholds.amber}%</span></div>
        </div>
        <div class="team-grid">${sellers(settings).map(seller => sellerCard(seller,{...report,weights:stored.weights},thresholds)).join('')}</div>
        <section class="card team-seller-access" aria-labelledby="team-access-title">
          <div><h3 id="team-access-title">Prijava prodavatelja</h3>
          <p>Prodavatelji se prijavljuju vlastitim računom. Super administrator može povezati račun s postojećim prodajnim profilom.</p></div>
          <a class="btn soft small" target="_top" href="/login?return_to=%2Fcrm.html%23crm%2Fsales">Prijavi se</a>
        </section>
      </section>
      ${window.TractoProductNews?.panel() || ''}
      ${window.TractoLeadReview?.panel(null)||''}
      ${window.TractoSalesProcess?.exceptions() || ''}
      ${annualOverview(plan)}
      ${annualOverview(newPlan,{actual:newActual,target:newTarget})}
      ${window.TractoTurnoverMap?.panel() || ''}
    </div>`;
  }

  function previousWorkday(date) {
    let time=asDate(date)-dayMs;
    while ([0,6].includes(new Date(time).getUTCDay())) time-=dayMs;
    return isoDate(time);
  }

  function dailyTarget(metric,target,date) {
    const weekday=new Date(asDate(date)).getUTCDay();
    if (!(target>0) || weekday===0 || weekday===6) return null;
    const units=metric.currency?100:1;
    return splitCents(Math.round(target*units),5,weekday-1)/units;
  }

  function sellerFocus(seller) {
    const today=TractoPurchasePriority.today();
    const previous=previousWorkday(today);
    const settings=data();
    const current=reportFor(settings.weeks[monday(today)]||{},seller.id);
    const prior=reportFor(settings.weeks[monday(previous)]||{},seller.id);
    const logged=settings.dailyResults?.[today]?.[seller.id] || {};
    const priorLogged=settings.dailyResults?.[previous]?.[seller.id] || {};
    const yesterday=isoDate(asDate(today)-dayMs)===previous;
    const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Zagreb',hour:'numeric',hourCycle:'h23'}).format(new Date()));
    const greeting=hour<11?'Dobro jutro':hour<18?'Dobar dan':'Dobra večer';
    const rows=metrics.map(metric=>{
      const target=dailyTarget(metric,current.targets[metric.id],today);
      const priorTarget=dailyTarget(metric,prior.targets[metric.id],previous);
      const actual=logged[metric.id];
      const past=priorLogged[metric.id];
      const previousRatio=achievement(past,priorTarget);
      const weeklyRatio=achievement(current.actual[metric.id],current.targets[metric.id]);
      return {metric,target,actual,past,priorTarget,previousRatio,weeklyRatio};
    });
    const missed=rows.filter(row=>row.previousRatio!==null&&row.previousRatio<100)
      .sort((a,b)=>a.previousRatio-b.previousRatio).slice(0,2);
    const elapsed=Math.min(5,Math.max(0,(asDate(today)-asDate(monday(today)))/dayMs));
    const behind=rows.filter(row=>row.weeklyRatio!==null&&row.weeklyRatio<elapsed*20)
      .sort((a,b)=>a.weeklyRatio-b.weeklyRatio).slice(0,2);
    const weekend=[0,6].includes(new Date(asDate(today)).getUTCDay());
    const belowToday = row => row.target>0 && !(row.actual>=row.target);
    const priorities = (missed.length?missed:behind).filter(belowToday);
    const headline=weekend?t('Danas nema dnevnog cilja.'):
      priorities.length?t('Danas u fokusu —')+' '+priorities.map(row=>t(row.metric.label).toLowerCase()).join(' '+t('i')+' ')+'.':
      rows.some(row=>row.target>0)&&!rows.some(belowToday)?t('Današnji ciljevi su ostvareni.'):t('Prati današnje ciljeve.');
    const reason=missed.length?t(yesterday?'Jučer':'Zadnji radni dan')+' '+t('ispod cilja')+' · '+missed.map(({metric,past,priorTarget})=>
      t(metric.label)+' '+formatValue(past,metric.currency)+' / '+formatValue(priorTarget,metric.currency)).join(' · '):
      behind.length?t('Tjedni rezultati zaostaju za planom.'):
      rows.some(row=>row.previousRatio!==null)?t('Pregled prema evidentiranim dnevnim rezultatima.'):t('Nema dnevnih rezultata za zadnji radni dan.');
    return ui`<section class="card partner-card-section team-seller-focus" aria-labelledby="team-focus-title">
      <div class="team-focus-top"><div><p>PRODAJNI FOKUS · ${dateLabel.format(asDate(today))}</p><h1 id="team-focus-title">${t(greeting)}, ${esc(seller.name)}!</h1></div>
      ${window.crmIsAdmin?ui`<button class="btn soft small" type="button" data-team-edit="daily" data-seller="${seller.id}">Unesi dnevni rezultat</button>`:''}</div>
      <h2>${window.TractoCrmLanguage?.current()==='en'?'CRM activity today':'Današnje aktivnosti u CRM-u'}</h2>
      ${window.crmSellerToday?.(seller.id)||''}
      <h2>${window.TractoCrmLanguage?.current()==='en'?'Manual results and targets':'Ručni rezultati i ciljevi'}</h2>
      <strong class="team-focus-action">${esc(headline)}</strong><p class="team-focus-reason">${esc(reason)}</p>
      <div class="team-focus-metrics">${rows.map(({metric,target,actual,previousRatio})=>{
        const ratio=achievement(actual,target);
        const remaining=ratio===null?null:Math.max(0,Math.round((target-actual)*100)/100);
        return ui`<article><h2>${t(metric.label)}</h2><strong>${formatValue(actual,metric.currency)} / ${formatValue(target,metric.currency)}</strong>
          ${progressScale(ratio,t('Danas')+' · '+t(metric.label))}
          <small>${remaining===null?(target===null?t('Bez dnevnog cilja'):t('Nema današnjeg unosa')):
            remaining>0?t('Još')+' '+formatValue(remaining,metric.currency):t('Cilj ostvaren')}</small>
          ${previousRatio!==null&&previousRatio<100?ui`<small class="team-focus-miss">Zadnji radni dan · ${pct(previousRatio)}</small>`:''}</article>`;
      }).join('')}</div></section>`;
  }

  function sellerPanel(seller) {
    const report = data().weeks[week] || {};
    const result = reportFor(demo ? sample : report,seller.id);
    return ui`<section class="card crm-panel team-seller-panel"><div class="cardhead"><h2>Tjedni ciljevi</h2>
      </div>
      <p>${weekLabel()} · ${demo?'ogledni podaci':'ručni unos'}</p>${metricRows(result,sellerWeights(report,result))}</section>`;
  }

  function annualSchedule(plan,weeklyReports,label) {
    if (plan.target===null) return '';
    return ui`<details><summary>${label}</summary>
      <div class="team-quarter-grid">${plan.quarters.map((quarter,index)=>ui`<section class="team-quarter">
        <h3>${t('K')}${index+1} · ${money(quarter.target)}</h3>
        <ul>${quarter.weeks.map(item=>{
          const override=weeklyReports[item.start]?.company?.target;
          return ui`<li>T${String(item.number).padStart(2,'0')} · ${dateLabel.format(asDate(item.start))} <strong>${money(override??item.target)}</strong>${override!=null?' '+t('(ručno)'):''}</li>`;
        }).join('')}</ul></section>`).join('')}</div></details>`;
  }

  function weeklyReport(settings,start,plans) {
    const stored=settings.weeks[start]||{};
    const year=yearOfWeek(start);
    if (!plans.has(year)) plans.set(year,annualPlan(settings,year));
    const plan=plans.get(year).weekly.get(start);
    const total=validAmount(stored.company?.actual)?stored.company.actual:null;
    const target=validAmount(stored.company?.target)?stored.company.target:plan?.target??null;
    const newSales=newCustomerActual(stored);
    const ids=reportIds(stored.results);
    const newCount=ids.filter(id=>validAmount(stored.results?.[id]?.actual?.newSales)).length;
    const existing=total!==null&&newCount===ids.length&&cents(total)>=cents(newSales)
      ?(cents(total)-cents(newSales))/100:null;
    return {start,period:`${dateLabel.format(asDate(start))} – ${dateLabel.format(asDate(start)+6*dayMs)}`,
      total,target,newSales,existing,newCount,sellerCount:ids.length,achievement:achievement(total,target)};
  }

  function weeklyPdfArchive(settings) {
    const plans=new Map();
    const reports=Object.keys(settings.weeks).filter(start=>monday(start)===start).sort().reverse()
      .map(start=>weeklyReport(settings,start,plans))
      .filter(report=>report.total!==null||report.newSales!==null||report.target!==null);
    return ui`<section class="card partner-card-section team-weekly-pdfs">
      <h2>Tjedni PDF izvještaji</h2>
      <p class="note">Izvještaji se automatski pripremaju iz spremljenih tjednih unosa. Za izračun prometa postojećih kupaca unesi ukupan promet firme i promet novih kupaca za svakog prodavatelja, uključujući nulu gdje je primjenjivo.</p>
      ${reports.length?ui`<div class="team-trend-scroll"><table>
        <thead><tr><th scope="col">Tjedan</th><th scope="col">Ukupni promet</th><th scope="col">Postojeći kupci</th>
          <th scope="col">Novi kupci</th><th scope="col">Target</th><th scope="col">Izvještaj</th></tr></thead>
        <tbody>${reports.map(report=>ui`<tr>
          <th scope="row">${report.period}</th>
          <td>${formatValue(report.total,true)}</td><td>${formatValue(report.existing,true)}</td>
          <td>${formatValue(report.newSales,true)}${report.newSales!==null&&report.newCount<report.sellerCount?
            ui` <small>(${report.newCount}/${report.sellerCount} unosa)</small>`:''}</td>
          <td>${formatValue(report.target,true)}</td>
          <td><button type="button" class="btn soft small" data-team-pdf="${report.start}"
            aria-label="${t('Preuzmi PDF za')} ${report.period}">Preuzmi PDF</button></td></tr>`).join('')}</tbody>
      </table></div>`:ui`<p>Izvještaj će se pojaviti nakon prvog tjednog unosa prometa ili targeta.</p>`}
    </section>`;
  }

  function adminPage() {
    if (!window.crmIsAdmin) return ui`<section class="card partner-card-section"><h1>Admin</h1><p>Ovaj dio dostupan je administratoru.</p><a href="#crm">Natrag na dashboard</a></section>`;
    const settings = data();
    const report = settings.weeks[week] || {};
    const plan = annualPlan(settings,yearOfWeek(week));
    const plannedWeek = plan.weekly.get(week)?.target;
    const newPlan = annualPlan(settings,plan.year,true);
    const thresholds = report.thresholds || defaultThresholds;
    const weights = scoreWeights(report);
    const planning = ui`<div class="admin-period">
      <label for="team-week">Odaberi tjedan</label><input type="date" id="team-week" value="${week}">
      <span>${weekLabel()}</span>
    </div>
      <section class="card partner-card-section team-annual-admin">
        <h2>Godišnji plan firme · ${plan.year}.</h2>
        <p><strong>${formatValue(plan.target,true)}</strong> · ${plan.weekly.size} tjedana. Plan se dijeli jednako na četiri kvartala, zatim na tjedne svakog kvartala.</p>
        <p>Godišnji plan za promet novih kupaca · <strong>${formatValue(newPlan.target,true)}</strong></p>
        <button class="btn blue small" type="button" data-team-edit="annual">Uredi godišnji plan</button>
        ${annualSchedule(plan,settings.weeks,t('Prikaži kvartalni i tjedni plan'))}
        ${annualSchedule(newPlan,{},t('Prikaži kvartalni i tjedni plan za nove kupce'))}
      </section>
      <div class="crm-admin-grid">
        <section class="card partner-card-section"><h2>Target firme</h2><p>${weekLabel()} · promet i target bez PDV-a</p>
          <p><strong>${formatValue(report.company?.target??plannedWeek,true)}</strong> target · ${formatValue(report.company?.actual,true)} ostvareno</p>
          <button class="btn blue small" type="button" data-team-edit="company">Uredi target firme</button></section>
        <section class="card partner-card-section"><h2>Pravila ocjenjivanja</h2>
          <p>${metrics.map(metric=>t(metric.label)+' '+weights[metric.id]+'%').join(' · ')}</p>
          <p>Zelena od ${thresholds.green}% · Žuta od ${thresholds.amber}%</p>
          <button class="btn blue small" type="button" data-team-edit="settings">Uredi težine, pragove i imena</button></section>
      </div>
      <section class="card partner-card-section"><h2>Prodavatelji i tjedni targeti</h2>
        <p>Unesi ciljeve i ostvarenje za svakog prodavatelja. Za nove kupce unesi promet bez PDV-a iz njihovih prvih kupnji. Taj je iznos dio ukupnog prometa.</p>
        <div class="admin-goals">${sellers(settings).map(seller=>{
          const result=reportFor(report,seller.id);
          return ui`<article class="admin-goal">
          <details><summary><strong data-admin-seller-name="${seller.id}">${esc(seller.name)}</strong>
            <span>${t('Promet')} · ${formatValue(result.actual.sales,true)} / ${formatValue(result.targets.sales,true)}</span>
          </summary>${metricRows(result,sellerWeights(report,result),false)}</details>
          <div class="admin-actions">
          <button class="btn soft small" type="button" data-team-edit="seller" data-seller="${seller.id}">Uredi target i ostvarenje</button>
          <button class="btn soft small" type="button" data-team-edit="daily" data-seller="${seller.id}">Unesi dnevni rezultat</button>
          </div></article>`;
        }).join('')}</div></section>
      ${weeklyPdfArchive(settings)}`;
    const accounts = window.TractoSellerAccounts;
    const sections = [
      ['team','Tim',accounts?.panel() || ''],
      ['plans','Plan i rezultati',planning],
      ['rules','Prodajna pravila',[
        window.TractoSalesProcess?.settings(), window.TractoPriorityRules?.form(), window.TractoLeadReview?.admin(),
      ].join('')],
      ['questions','Upitnici',window.renderCrmQualificationAdmin?.()],
      ['news','Novosti o proizvodima',window.TractoProductNews?.admin()],
      ['erp','e-računi',window.TractoERacuniAdmin?.panel()],
      ['history','Povijest',[accounts?.activityPanel?.(),window.TractoImports?.historyPanel(),window.TractoExports?.historyPanel()].join('')],
    ].filter(([, , content])=>content);
    if (!sections.some(([key])=>key===adminSection)) adminSection=sections[0][0];
    return ui`<div class="team-page crm-admin">
      <header class="admin-heading"><h1>Administracija</h1>
        <a href="#crm">← TRACTO dashboard</a>
      </header>
      <div class="admin-switch">
        <div role="tablist" aria-label="${t('Administracija')}">
          ${sections.map(([key,label])=>`<button type="button" role="tab" id="admin-tab-${key}"
            aria-controls="admin-view-${key}" aria-selected="${key===adminSection}" tabindex="${key===adminSection?0:-1}"
            data-admin-tab="${key}">${esc(t(label))}</button>`).join('')}
        </div>
        <label for="admin-section-select">${esc(t('Odjeljak administracije'))}</label>
        <select id="admin-section-select" data-admin-select>
          ${sections.map(([key,label])=>`<option value="${key}" ${key===adminSection?'selected':''}>${esc(t(label))}</option>`).join('')}
        </select>
      </div>
      ${sections.map(([key,,content])=>`<div id="admin-view-${key}" role="tabpanel"
        aria-labelledby="admin-tab-${key}" ${key===adminSection?'':'hidden'}>${content}</div>`).join('')}
    </div>`;
  }

  let adminSection = 'team';
  function selectAdminSection(root,key) {
    adminSection=key;
    root.querySelector('[data-admin-select]').value=key;
    for (const tab of root.querySelectorAll('[data-admin-tab]')) {
      const current=tab.dataset.adminTab===key;
      tab.setAttribute('aria-selected',String(current));
      tab.tabIndex=current?0:-1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden=!current;
    }
  }
  document.addEventListener('click',event=>{
    const jump=event.target.closest('[data-admin-jump]');
    if (jump) adminSection=jump.dataset.adminJump;
    const tab=event.target.closest('[data-admin-tab]');
    if (tab) selectAdminSection(tab.closest('.crm-admin'),tab.dataset.adminTab);
  });
  document.addEventListener('change',event=>{
    if (event.target.matches('[data-admin-select]')) selectAdminSection(event.target.closest('.crm-admin'),event.target.value);
  });
  document.addEventListener('keydown',event=>{
    if (!event.target.matches?.('[data-admin-tab]')) return;
    const tabs=[...event.target.parentElement.children];
    const index=tabs.indexOf(event.target);
    const next={ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  });

  function sellerDay(seller) {
    const today = TractoPurchasePriority.today();
    const owned = leads.filter(record => TractoBrandOwners.assigned(record,seller.id) &&
      ['lead','customer'].includes(crmStage(record)));
    const completed = owned.filter(record => record.lastLoggedCallDay === today);
    const rank = {Visok:0,Srednji:1,Nizak:2};
    const process = window.TractoSalesProcess;
    const processRules = process?.rules();
    const documents = window.crmDocumentsByBuyer?.();
    const queue = owned.flatMap(record => {
      const tasks = process?.inspect(record,processRules,documents?.get(String(record.id))||[]).tasks || [];
      const dueTasks = tasks.filter(task=>task.due && task.due<=today).map(task=>({...task,contact:record}));
      if (record.salesClosedAt || record.salesNextAction && record.salesNextAction.kind!=='contact') return dueTasks;
      const contact = crmContactRecord(record);
      const scheduled = record.done && asDate(record.nextDate) !== null;
      const dueTime = asDate(scheduled ? record.nextDate : contact.nextDate);
      const due = dueTime === null ? '' : isoDate(dueTime);
      if ((due && due > today) || (contact.done && !scheduled)) return dueTasks;
      const priority = rank[contact.priority] ?? 3;
      return [...dueTasks,{contact,due,priority,critical:priority===0 && !!due && due<today}];
    }).sort((a,b) => Number(b.critical)-Number(a.critical) || a.priority-b.priority ||
      (a.due || '9999').localeCompare(b.due || '9999') || a.contact.name.localeCompare(b.contact.name,'hr'));
    const limit = Math.max(8, queue.filter(entry => entry.critical).length);
    const row = ({contact,due,priority,...task}) => ui`<li>
      <div><a href="#crm/partner/${esc(contact.id)}"><strong>${esc(contact.name)}</strong></a>
      <small>${esc(task.label || contact.reason || t('Kontaktirati kupca'))}</small></div>
      <span class="seller-day-priority" data-rank="${priority}">${esc(task.kind ? (priority===0?t('Kasni'):t('Danas')) : t(contact.priority || 'Bez prioriteta'))}</span>
      <span class="seller-day-date">${due ? dateLabel.format(asDate(due)) : t('Bez roka')}</span>
      <div class="seller-day-actions">${task.kind ? process.control(task) : ui`<button type="button" class="btn soft small" data-seller-day-call="${esc(contact.id)}">Zabilježi poziv</button>`}
      ${crmGmailLink(contact.email)}</div>
    </li>`;
    return ui`<section class="card partner-card-section seller-day" aria-labelledby="seller-day-title">
      <header><div><h2 id="seller-day-title">Moj dan</h2><p>${dateLabel.format(asDate(today))} · ${esc(seller.name)}</p></div>
      <div class="seller-day-counts"><span><strong>${queue.length}</strong> dospjelih radnji</span><span><strong>${completed.length}</strong> zapisa s evidentiranim pozivom danas</span></div></header>
      ${queue.length ? ui`<ul>${queue.slice(0,limit).map(row).join('')}</ul>` : ui`<p>Nema dospjelih radnji za ovog prodavatelja.</p>`}
      ${queue.length > limit ? ui`<details><summary>Još radnji (${queue.length-limit})</summary><ul>${queue.slice(limit).map(row).join('')}</ul></details>` : ''}
    </section>`;
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-seller-day-call]');
    if (!button) return;
    const seller = selectedSeller();
    const record = leads.find(entry => String(entry.id) === button.dataset.sellerDayCall);
    if (!seller || !record || !TractoBrandOwners.assigned(record,seller.id)) return;
    call(record.id);

  });

  const previousRender = render;
  render = function () {
    const route = location.hash;
    if (route !== '#crm/admin' && route !== '#crm' && route !== '#crm/sales' && !route.startsWith('#crm/sales/')) return previousRender();
    if(route==='#crm/sales'||route.startsWith('#crm/sales/')){
      return TractoPurchasePriority.withOrderIndex(orders,leads,TractoCRM,()=>renderDashboard(route));
    }
    return renderDashboard(route);
  };
  function renderDashboard(route){
    selectCatalogLanguage();
    closeOverlay();
    const seller = selectedSeller();
    const content = route === '#crm/admin' ? adminPage() : route === '#crm' ? companyPage() :
      ui`<div class="team-crumb"><a href="#crm">← TRACTO dashboard</a>${seller ? ui`<a href="#crm/sales">Svi prodajni zapisi →</a>` : ''}</div>
      ${seller ? sellerFocus(seller) :
        ui`<section class="card partner-card-section seller-day"><h2>Moj dan</h2><p>Odaberi prodavatelja za dnevni plan.</p>
          <div class="seller-day-picker">${sellers(data()).map(entry => ui`<a class="btn soft small" href="#crm/sales/${entry.id}">${esc(entry.name)}</a>`).join('')}</div></section>`}
      ${dashboard(seller, seller ? sellerPanel(seller) : '',sellers(data()),seller ? (window.TractoSellerShortcuts?.panel(seller)||'')+sellerDay(seller)+(window.TractoLeadReview?.panel(seller)||'')+(window.TractoCampaigns?.panel(seller)||'')+(window.TractoSellerDemo?.panel(seller)||'') : '')}`;
    $('#app').innerHTML = crmShell(content);
    if (route === '#crm/admin') void window.TractoSellerAccounts?.load();
    document.title = 'TRACTO CRM — '+(route==='#crm/admin'?'Admin':route==='#crm'?'TRACTO dashboard':seller?.name||t('Dashboard prodaje'));
    window.scrollTo(0,0);
  };

  function numericField(name,label,value,step=1,min=0,required=false,max=1000000000) {
    return ui`<label class="field">${label}<input type="number" name="${name}" min="${min}" max="${max}" step="${step}"
      value="${esc(value ?? '')}" ${required?'required':''}></label>`;
  }

  function edit(action,id,dailyDate=TractoPurchasePriority.today()) {
    if (!window.crmIsAdmin) return;
    const settings = data();
    const report = settings.weeks[week] || {};
    let title, fields, dailySellerName;
    if (action === 'daily') {
      const seller=sellers(settings).find(entry=>entry.id===id);
      if (!seller) return;
      const today=TractoPurchasePriority.today();
      const logged=settings.dailyResults?.[dailyDate]?.[id] || {};
      const targets=reportFor(settings.weeks[monday(dailyDate)]||{},id).targets;
      title=t('Dnevni rezultat');
      dailySellerName = seller.name;
      fields=ui`<label class="field">Datum<input type="date" name="daily-date" value="${esc(dailyDate)}" max="${today}" required></label>
        <p class="note">Dnevni ciljevi dijele se iz tjednih na ponedjeljak do petka. Prazno znači da nema unosa. Upiši 0 kad je ostvarenje stvarno nula.</p>`+
        metrics.map(metric=>numericField('actual-'+metric.id,t(metric.label)+(metric.currency?' '+t('bez PDV-a'):'')+
          ' · '+t('cilj')+' '+formatValue(dailyTarget(metric,targets[metric.id],dailyDate),metric.currency),
          logged[metric.id],metric.currency ? .01 : 1)).join('');
    } else if (action === 'annual') {
      const year=yearOfWeek(week);
      title=t('Godišnji plan firme')+' · '+year+'.';
      fields=ui`<p class="note">Prazno polje uklanja godišnji plan. Ručno uneseni tjedni ciljevi imaju prednost.</p>`+
        numericField('annual-target',t('Godišnji target bez PDV-a (€)'),settings.annualTargets?.[year],.01,.01)
        + numericField('annual-new-sales',t('Godišnji target za promet novih kupaca (€)'),settings.annualNewSalesTargets?.[year],.01,.01);
    } else if (action === 'company') {
      title = t('Promet i target firme');
      const planned=annualPlan(settings,yearOfWeek(week)).weekly.get(week)?.target;
      fields = ui`<p class="note">Ostavi tjedni target prazan za automatski cilj iz godišnjeg plana (${formatValue(planned,true)}).</p>`+
        numericField('actual',t('Promet firme bez PDV-a (€)'),report.company?.actual,.01)
        + numericField('target',t('Target firme bez PDV-a (€)'),report.company?.target,.01,.01);
    } else if (action === 'settings') {
      title = t('Postavke ocjene');
      const weights = scoreWeights(report);
      const thresholds = report.thresholds || defaultThresholds;
      fields = ui`<p class="note">Imena vrijede za sve tjedne. Težine vrijede za odabrani tjedan i moraju ukupno iznositi 100%. Nula izuzima parametar iz ocjene. Promet novih kupaca ulazi u ocjenu i zvjezdice kad ima zaseban cilj i pozitivnu težinu.</p>`
        + sellers(settings).map(seller => ui`<label class="field">${esc(window.crmSellerNames?.[seller.id] || t('Ime prodavatelja')+' '+seller.id)}
          <input name="name-${seller.id}" value="${esc(profileLabel(settings,seller.id))}" maxlength="60" required></label>`).join('')
        + metrics.map(metric => numericField('weight-'+metric.id,t(metric.label)+' · '+t('težina (%)'),weights[metric.id],1,0,true,100)).join('')
        + numericField('threshold-green',t('Zelena od (%)'),thresholds.green,1,1,true,100)
        + numericField('threshold-amber',t('Žuta od (%)'),thresholds.amber,1,0,true,99);
    } else {
      const seller = sellers(settings).find(entry => entry.id === id);
      if (!seller) return;
      title = t('Rezultat prodavatelja');
      const result = reportFor(report,id);
      fields = ui`<p class="note">${esc(seller.name)} · promet bez PDV-a. Prazno ostvarenje označava da podatak još nije unesen.</p>`
        + metrics.map(metric => ui`<fieldset class="team-form-pair"><legend>${t(metric.label)}${metric.currency?' (€)':''}</legend>
          ${numericField('actual-'+metric.id,t('Ostvareno'),result.actual[metric.id],metric.currency ? .01 : 1)}
          ${numericField('target-'+metric.id,t('Target'),result.targets[metric.id],metric.currency ? .01 : 1,metric.currency ? .01 : 1,metric.id!=='newSales')}</fieldset>`).join('');
    }
    openOverlay(title,ui`<form id="team-dashboard-edit" data-edit="${action}" data-seller="${esc(id||'')}" data-week="${week}">
      ${action==='daily'?'':ui`<p class="note">Tjedan ${weekLabel()}</p>`}
      <fieldset class="team-dashboard-fields" data-team-dashboard-fields aria-label="Podaci o rezultatima">${fields}</fieldset>
      <p class="team-error" role="alert"></p>
      <button type="submit" class="btn blue full">Spremi</button></form>`);
    if (dailySellerName) {
      const heading = $('#overlay .drawerhead h2');
      heading.textContent = title + ' · ' + dailySellerName;
      heading.closest('[role="dialog"]').setAttribute('aria-label',heading.textContent);
    }
  }

  document.addEventListener('click', event => {
    const pdf=event.target.closest('[data-team-pdf]');
    if (pdf) {
      if (!window.crmIsAdmin || location.hash!=='#crm/admin') return;
      const start=pdf.dataset.teamPdf;
      const settings=data();
      if (monday(start)!==start || !Object.hasOwn(settings.weeks,start)) return;
      const url=URL.createObjectURL(crmWeeklySalesPdf(weeklyReport(settings,start,new Map())));
      const download=document.createElement('a');
      download.href=url;
      download.download=`TRACTO_tjedni_promet_${start}.pdf`;
      download.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      return;
    }
    const button = event.target.closest('[data-team-edit],[data-team-demo]');
    if (!button) return;
    if (button.hasAttribute('data-team-demo')) {
      demo = !demo;
      crmRequestRender();
    } else edit(button.dataset.teamEdit,button.dataset.seller);
  });

  document.addEventListener('change', event => {
    if (event.target.matches('#team-dashboard-edit [name="daily-date"]')) {
      if (event.target.checkValidity()) edit('daily',event.target.form.dataset.seller,event.target.value);
      return;
    }
    if (event.target.id !== 'team-week') return;
    const next = monday(event.target.value);
    if (next) week = next;
    crmRequestRender();
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id === 'team-dashboard-edit') {
      event.preventDefault();
      if (!window.crmIsAdmin) return;
      const submit = form.querySelector('button[type=submit]');
      if (submit.disabled) return;
      const error = form.querySelector('[role=alert]');
      error.textContent = '';
      const fields = new FormData(form);
      const readNumber = name => fields.get(name)==='' ? null : Number(fields.get(name));
      const settings = data();
      const report = ['daily','annual'].includes(form.dataset.edit) ? null : (settings.weeks[form.dataset.week] ||= {});
      if (form.dataset.edit === 'daily') {
        const date=fields.get('daily-date');
        const id=form.dataset.seller;
        if (!activeIds().includes(id) || asDate(date)===null || date>TractoPurchasePriority.today()) return;
        const actual=Object.fromEntries(metrics.map(metric=>[metric.id,readNumber('actual-'+metric.id)]));
        if (actual.sales!==null && actual.newSales!==null && actual.newSales>actual.sales) {
          error.textContent=t('Promet novih kupaca mora biti uključen u ukupni promet.');
          return;
        }
        settings.dailyResults ||= {};
        settings.dailyResults[date] ||= {};
        settings.dailyResults[date][id]=actual;
      } else if (form.dataset.edit === 'annual') {
        const target=readNumber('annual-target'), newTarget=readNumber('annual-new-sales');
        if ([target,newTarget].some(value=>value!==null && (!validAmount(value) || value<.01 || value>1000000000))) return;
        settings.annualTargets ||= {};
        settings.annualNewSalesTargets ||= {};
        const year=yearOfWeek(form.dataset.week);
        if (target===null) delete settings.annualTargets[year];
        else settings.annualTargets[year]=cents(target)/100;
        if (newTarget===null) delete settings.annualNewSalesTargets[year];
        else settings.annualNewSalesTargets[year]=cents(newTarget)/100;
      } else if (form.dataset.edit === 'company') {
        report.company = {actual:readNumber('actual'), target:readNumber('target')};
      } else if (form.dataset.edit === 'settings') {
        const weights = Object.fromEntries(metrics.map(metric => [metric.id,readNumber('weight-'+metric.id)]));
        const names = Object.fromEntries(activeIds().map(id => [id,fields.get('name-'+id).trim()]));
        if (Object.values(weights).reduce((sum,value) => sum+value,0)!==100 || Object.values(names).some(name=>!name)) {
          error.textContent = t('Unesi sva imena i postavi težine tako da zbroj bude 100%.');
          return;
        }
        const green=readNumber('threshold-green'), amber=readNumber('threshold-amber');
        if (!Number.isInteger(green) || !Number.isInteger(amber) || amber<0 || green>100 || amber>=green) {
          error.textContent=t('Prag žute mora biti niži od praga zelene.');
          return;
        }
        settings.names = {...settings.names,...names};
        report.weights = weights;
        report.thresholds = {green,amber};
      } else {
        const actual=Object.fromEntries(metrics.map(metric => [metric.id,readNumber('actual-'+metric.id)]));
        const targets=Object.fromEntries(metrics.map(metric => [metric.id,readNumber('target-'+metric.id)]));
        if (actual.newSales!==null && (actual.sales===null || actual.newSales>actual.sales)) {
          error.textContent=t('Promet novih kupaca mora biti uključen u ukupni promet prodavatelja.');
          return;
        }
        report.results ||= {};
        report.results[form.dataset.seller] = {actual,targets};
      }
      const controls = form.querySelector('[data-team-dashboard-fields]');
      submit.disabled = true;
      controls.disabled = true;
      try {
        crmStore.setItem(storageKey, JSON.stringify(settings));
        if (!await crmStore.flush()) {
          error.textContent = t('Spremanje rezultata nije potvrđeno. Provjeri obavijest o spremanju prije ponovnog učitavanja.');
          return;
        }
      } catch {
        error.textContent = t('Rezultati se nisu mogli spremiti. Pokušaj ponovno.');
        return;
      } finally {
        controls.disabled = false;
        submit.disabled = false;
      }
      if (!form.isConnected) return;
      demo = false;
      crmRequestRender();
      toast(t(({annual:'Godišnji plan je spremljen.',daily:'Dnevni rezultat je spremljen.'})[form.dataset.edit]||'Tjedni podaci su spremljeni.'));
    }
    if (form.id === 'team-assign-record') {
      event.preventDefault();
      const submit = form.querySelector('button[type=submit]');
      if (submit.disabled) return;
      const owner = form.elements.sellerId;
      const sellerId = owner.value;
      const current = readStore('tracto_demo_leads',leads);
      const record = current.find(entry => String(entry.id)===form.dataset.id);
      if (!record || (sellerId && !activeIds().includes(sellerId) && String(record.sellerId)!==sellerId)) return;
      const updated = current.map(entry => entry===record ? {...entry,sellerId} : entry);
      const error = form.querySelector('[role=alert]');
      error.textContent = '';
      submit.disabled = true;
      owner.disabled = true;
      try {
        crmStore.setItem('tracto_demo_leads',JSON.stringify(updated));
        leads = updated;
        if (!await crmStore.flush()) {
          error.textContent = t('Spremanje vlasnika nije potvrđeno. Provjeri obavijest o spremanju prije ponovnog učitavanja.');
          return;
        }
      } catch {
        error.textContent = t('Dodjela se trenutačno ne može spremiti.');
        return;
      } finally {
        submit.disabled = false;
        owner.disabled = false;
      }
      if (!form.isConnected) return;
      const inDrawer = Boolean(form.closest('#overlay'));
      crmRequestRender();
      if (inDrawer) detail(record.id);
      else $('#team-assign-record select')?.focus();
      toast(t('Vlasnik zapisa je spremljen.'));
    }
  });

  const priorDetail = detail;
  detail = function (id) {
    priorDetail(id);
    const record = leads.find(entry => entry.id===id);
    if (!record) return;
    if (location.hash!==`#crm/partner/${id}`) $('#overlay .drawer')?.insertAdjacentHTML('beforeend',crmOwnerForm(record));
  };

  const priorNewLead = newLead;
  newLead = function () {
    priorNewLead();
    const seller = selectedSeller();
    $('#newlead button[type=submit], #newlead button.btn.full')?.insertAdjacentHTML('beforebegin',ownerField(seller?.id));
  };

  if (['#crm','#crm/leads','#crm/clients','#crm/calls','#crm/directory'].includes(location.hash) || location.hash.startsWith('#crm/sales')) crmRequestRender();
})();
