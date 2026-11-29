(() => {
  const months=['Sij','Velj','Ožu','Tra','Svi','Lip','Srp','Kol','Ruj','Lis','Stu','Pro'];
  const currency=new Intl.NumberFormat('hr-HR',{style:'currency',currency:'EUR',maximumFractionDigits:2});
  const ticks=new Intl.NumberFormat('hr-HR',{notation:'compact',maximumFractionDigits:1});
  let year=Number(TractoPurchasePriority.today().slice(0,4));
  function monthData(settings,seller,selectedYear) {
    const sums=Array.from({length:12},()=>({sales:0,newSales:0,offers:0,known:false}));
    for(const [date,entries] of Object.entries(settings.dailyResults||{})){
      if(!date.startsWith(selectedYear+'-')||TractoPurchasePriority.day(date)===null)continue;
      const month=Number(date.slice(5,7))-1;
      const rows=seller?[entries[seller.id]]:Object.values(entries);
      for(const row of rows){
        if(!row)continue;
        for(const field of ['sales','newSales','offers']){
          if(Number.isFinite(row[field])){sums[month][field]+=row[field];sums[month].known=true}
        }
      }
    }
    return sums;
  }
  function chart(seller) {
    const settings=readStore('tracto_company_dashboard_v1',{});
    const current=Number(TractoPurchasePriority.today().slice(0,4));
    const years=[...new Set([current,year,...Object.keys(settings.dailyResults||{}).map(date=>Number(date.slice(0,4))).filter(value=>value>=2020&&value<=current)])].sort((a,b)=>b-a);
    const rows=monthData(settings,seller,year);
    const max=Math.max(1,...rows.flatMap(row=>[row.sales,row.newSales]));
    const offersMax=Math.max(1,...rows.map(row=>row.offers));
    const left=62,top=18,height=182,step=47,base=top+height;
    const points=rows.map((row,index)=>[left+index*step+step/2,base-row.offers/offersMax*height]);
    return `<section class="card crm-panel monthly-revenue"><div class="cardhead"><h2>Prodaja po mjesecima</h2>
      <label>Godina <select id="crm-revenue-year" aria-label="Godina mjesečnog grafa">${years.map(value=>`<option ${value===year?'selected':''}>${value}</option>`).join('')}</select></label></div>
      <div class="crm-chart-legend"><span><i style="background:#1483ff"></i>Ukupni prihod</span><span><i style="background:#14a66a"></i>Promet novih kupaca</span><span><i style="background:#9564d8"></i>Broj ponuda · desna os</span></div>
      <div style="overflow-x:auto"><svg viewBox="0 0 680 245" style="width:100%;min-width:560px;display:block" role="img" aria-label="Mjesečni prihod i promet novih kupaca u eurima te broj ponuda">
        ${Array.from({length:5},(_,index)=>{
          const y=base-height*index/4;
          return `<line x1="${left}" x2="626" y1="${y}" y2="${y}" stroke="#e5edf5"/><text x="54" y="${y+4}" text-anchor="end" font-size="11" fill="#486078">${ticks.format(max*index/4)} €</text>
            <text x="634" y="${y+4}" font-size="11" fill="#8051b9">${Math.round(offersMax*index/4)}</text>`;
        }).join('')}
        ${rows.map((row,index)=>{
          const x=left+step*index;
          return `<g><title>${months[index]} · Prihod ${currency.format(row.sales)} · Novi kupci ${currency.format(row.newSales)} · Ponude ${row.offers}</title>
            <rect x="${x+6}" y="${base-row.sales/max*height}" width="15" height="${row.sales/max*height}" rx="2" fill="#1483ff"/>
            <rect x="${x+24}" y="${base-row.newSales/max*height}" width="15" height="${row.newSales/max*height}" rx="2" fill="#14a66a"/>
            <text x="${x+step/2}" y="222" text-anchor="middle" font-size="11" fill="#486078">${months[index]}</text></g>`;
        }).join('')}
        <polyline points="${points.map(point=>point.join(',')).join(' ')}" fill="none" stroke="#9564d8" stroke-width="2"/>
        ${points.map(([x,y],index)=>`<circle cx="${x}" cy="${y}" r="3" fill="#9564d8"><title>${months[index]} · ${rows[index].offers} ponuda</title></circle>`).join('')}
      </svg></div>
      <p class="note">Iznosi bez PDV-a iz evidentiranih dnevnih rezultata. Promet novih kupaca dio je ukupnog prihoda. Za mjesec bez unosa nema potvrđenog rezultata.</p>
      ${!rows.some(row=>row.known)?'<p class="note">Još nema dnevnih rezultata za odabranu godinu.</p>':''}
      <details><summary>Prikaži mjesečne iznose</summary><div class="tablewrap"><table><thead><tr><th>Mjesec</th><th>Prihod</th><th>Novi kupci</th><th>Ponude</th></tr></thead>
        <tbody>${rows.map((row,index)=>`<tr><td>${months[index]}</td><td>${row.known?currency.format(row.sales):'—'}</td><td>${row.known?currency.format(row.newSales):'—'}</td><td>${row.known?row.offers:'—'}</td></tr>`).join('')}</tbody></table></div></details>
    </section>`;
  }
  document.addEventListener('change',event=>{
    if(event.target.id!=='crm-revenue-year')return;
    year=Number(event.target.value);
    crmRequestRender();
  });
  window.TractoMonthlyRevenue={chart,monthData};
})();
