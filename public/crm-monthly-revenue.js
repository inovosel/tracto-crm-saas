(() => {
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const months=['Sij','Velj','Ožu','Tra','Svi','Lip','Srp','Kol','Ruj','Lis','Stu','Pro'];
  const currency=new Intl.NumberFormat('hr-HR',{style:'currency',currency:'EUR',maximumFractionDigits:2});
  const ticks=new Intl.NumberFormat('hr-HR',{notation:'compact',maximumFractionDigits:1});
  const metrics=['sales','newSales','offers'];
  const displayMoney=value=>value===null?'—':currency.format(value);
  let year=Number(TractoPurchasePriority.today().slice(0,4));

  function monthData(settings,seller,selectedYear) {
    const sums=Array.from({length:12},()=>({sales:null,newSales:null,offers:null}));
    for (const [date,entries] of Object.entries(settings.dailyResults||{})) {
      if (!date.startsWith(selectedYear+'-') || TractoPurchasePriority.day(date)===null) continue;
      const month=Number(date.slice(5,7))-1;
      const rows=seller?[entries?.[seller.id]]:Object.values(entries||{});
      for (const row of rows) {
        for (const field of metrics) {
          const value=row?.[field];
          if (!Number.isFinite(value) || value<0) continue;
          const units=field==='offers'?value:Math.round(value*100);
          if (Number.isSafeInteger(units)) sums[month][field]=(sums[month][field]??0)+units;
        }
      }
    }
    return sums.map(({sales,newSales,offers})=>({
      sales:sales===null?null:sales/100,
      newSales:newSales===null?null:newSales/100,
      offers
    }));
  }

  function chart(seller,tableOpen=false) {
    const settings=readStore('tracto_company_dashboard_v1',{});
    const current=Number(TractoPurchasePriority.today().slice(0,4));
    const years=[...new Set([current,year,...Object.keys(settings.dailyResults||{})
      .map(date=>Number(date.slice(0,4))).filter(value=>value>=2020&&value<=current)])].sort((a,b)=>b-a);
    const rows=monthData(settings,seller,year);
    const max=Math.max(1,...rows.flatMap(row=>[row.sales??0,row.newSales??0]));
    const offersStep=Math.max(1,Math.ceil(Math.max(...rows.map(row=>row.offers??0))/4));
    const offersMax=offersStep*4;
    const left=62,top=18,height=182,step=47,base=top+height;
    const points=rows.map(({offers},index)=>offers===null?null:
      [left+index*step+step/2,base-offers/offersMax*height]);
    const offersPath=points.map((point,index)=>point
      ?(points[index-1]?'L':'M')+point.join(' '):'').filter(Boolean).join(' ');
    function column(x,amount,color) {
      if (amount===null) return '';
      const size=amount===0?2:amount/max*height;
      return ui`<rect x="${x}" y="${base-size}" width="15" height="${size}" rx="2" fill="${color}"/>`;
    }

    return ui`<section class="card crm-panel monthly-revenue" data-seller-id="${esc(seller?.id||'')}"><div class="cardhead"><h2>Prodaja po mjesecima</h2>
      <label>Godina <select id="crm-revenue-year" aria-label="Godina mjesečnog grafa">${years.map(value=>ui`<option ${value===year?'selected':''}>${value}</option>`).join('')}</select></label></div>
      <div class="crm-chart-legend"><span><i style="background:#1483ff"></i>Ukupni prihod</span><span><i style="background:#14a66a"></i>Promet novih kupaca</span><span><i style="background:#9564d8"></i>Broj ponuda · desna os</span></div>
      <div style="overflow-x:auto" tabindex="0" role="region" aria-label="Graf mjesečne prodaje">
      <svg viewBox="0 0 680 245" style="width:100%;min-width:560px;display:block" role="img" aria-label="Mjesečni prihod i promet novih kupaca u eurima te broj ponuda">
        ${Array.from({length:5},(_,index)=>{
          const y=base-height*index/4;
          return ui`<line x1="${left}" x2="626" y1="${y}" y2="${y}" stroke="#e5edf5"/><text x="54" y="${y+4}" text-anchor="end" font-size="11" fill="#486078">${ticks.format(max*index/4)} €</text>
            <text x="634" y="${y+4}" font-size="11" fill="#8051b9">${offersStep*index}</text>`;
        }).join('')}
        ${rows.map((row,index)=>{
          const x=left+step*index;
          return ui`<g><title>${t(months[index])} · Prihod ${displayMoney(row.sales)} · Novi kupci ${displayMoney(row.newSales)} · Ponude ${row.offers??'—'}</title>
            ${column(x+6,row.sales,'#1483ff')}${column(x+24,row.newSales,'#14a66a')}
            <text x="${x+step/2}" y="222" text-anchor="middle" font-size="11" fill="#486078">${t(months[index])}</text></g>`;
        }).join('')}
        ${offersPath?ui`<path d="${offersPath}" fill="none" stroke="#9564d8" stroke-width="2"/>`:''}
        ${points.map((point,index)=>point?ui`<circle cx="${point[0]}" cy="${point[1]}" r="3" fill="#9564d8"><title>${t(months[index])} · ${rows[index].offers} ponuda</title></circle>`:'').join('')}
      </svg></div>
      <p class="note">Iznosi bez PDV-a iz evidentiranih dnevnih rezultata. Promet novih kupaca dio je ukupnog prihoda. Crtica označava pokazatelj bez unosa.</p>
      ${!rows.some(row=>metrics.some(metric=>row[metric]!==null))?ui`<p class="note">Još nema dnevnih rezultata za odabranu godinu.</p>`:''}
      <details${tableOpen?' open':''}><summary>Prikaži mjesečne iznose</summary><div class="tablewrap"><table>
        <caption class="sr-only">Mjesečni iznosi za ${year}${window.TractoCrmLanguage?.current()==='en'?'':'. godinu'}</caption><thead><tr><th scope="col">Mjesec</th><th scope="col">Prihod</th><th scope="col">Novi kupci</th><th scope="col">Ponude</th></tr></thead>
        <tbody>${rows.map((row,index)=>ui`<tr><th scope="row">${t(months[index])}</th><td>${displayMoney(row.sales)}</td><td>${displayMoney(row.newSales)}</td><td>${row.offers??'—'}</td></tr>`).join('')}</tbody></table></div></details>
    </section>`;
  }
  document.addEventListener('change',event=>{
    const select=event.target;
    if (select.id!=='crm-revenue-year') return;
    const panel=select.closest('.monthly-revenue');
    const sellerId=panel.dataset.sellerId;
    const tableOpen=panel.querySelector('details').open;
    const scrollLeft=panel.querySelector('[role=region]').scrollLeft;
    year=Number(select.value);
    panel.outerHTML=chart(sellerId?{id:sellerId}:null,tableOpen);
    const current=document.getElementById('crm-revenue-year');
    current.closest('.monthly-revenue').querySelector('[role=region]').scrollLeft=scrollLeft;
    current.focus({preventScroll:true});
  });
  window.TractoMonthlyRevenue={chart,monthData};
})();
