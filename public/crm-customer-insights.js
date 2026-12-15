/* Forecast from one selected source. Invoice balances are independent of order totals. */
(() => {
  const ms=86400000;
  const cents=n=>Math.round(Number(n)*100);
  const iso=day=>new Date(day).toISOString().slice(0,10);
  function cycle(days) {
    const dates=[...new Set(days)].sort((a,b)=>a-b);
    const last=dates.at(-1);
    const average=dates.length>1 ? Math.round((last-dates[0])/ms/(dates.length-1)) : null;
    return {last:last==null?null:iso(last),average,next:average?iso(last+average*ms):null,count:dates.length};
  }

  function reorderStatus(item,today,cadence) {
    if (cadence==='seasonal') return 'seasonal';
    if (!item.next || !(item.average>0)) return 'unknown';
    const remaining=(Date.parse(item.next)-Date.parse(today))/ms;
    if (!Number.isFinite(remaining)) return 'unknown';
    const warningDays=Math.min(7,Math.ceil(item.average/5));
    if (remaining<0) return 'late';
    return remaining<=warningDays?'soon':'covered';
  }

  function analyze(entries,journal,today,lookup) {
    const year=today.slice(0,4);
    const months=Array(12).fill(0);
    const items=new Map(),groups=new Map();
    for (const {day,amount,order} of entries) {
      const date=iso(day);
      if (date>today) continue;
      if (date.startsWith(year)) months[Number(date.slice(5,7))-1]+=cents(amount);
      for (const item of order.items) {
        if (!(item.qty>0 && item.price>0)) continue;
        const product=lookup(item.id,item.sku);
        const sku=item.sku||product?.sku;
        const key=sku?'sku:'+sku:'id:'+(item.id??item.name);
        const category=product?.subcategory||item.category||product?.cat||'';
        const brand=product?.brand||item.brand||'';
        const row=items.get(key)||{name:item.name||product?.name||sku,sku,brand,category,productId:product?.id,history:[]};
        row.history.push({day,date,unit:item.unit||'',qty:Number(item.qty),price:Number(item.price),order:order.id});
        items.set(key,row);
        const group=[brand,category].filter(Boolean).join(' · ');
        groups.set(group,(groups.get(group)||0)+Math.round(item.qty*item.price*100));
      }
    }
    const products=[...items.values()].map(item=>{
      item.history.sort((a,b)=>b.day-a.day);
      return {...item,...cycle(item.history.map(line=>line.day))};
    }).sort((a,b)=>(a.next||'9999').localeCompare(b.next||'9999')||b.count-a.count);
    const invoices=journal.filter(x=>x.kind==='invoice' && x.date<=today);
    let outstanding=0,overdue=0,net=0,cost=0,expenses=0;
    const delays=[];
    const annual=invoices.filter(x=>x.date.startsWith(year));
    for (const x of invoices) {
      const balance=cents(x.amount)-cents(x.paid);
      outstanding+=Math.max(0,balance);
      if (x.due<today) overdue+=Math.max(0,balance);
      if (!balance && x.paidOn) delays.push(Math.max(0,(Date.parse(x.paidOn)-Date.parse(x.due))/ms));
    }
    for (const x of annual) {
      net+=cents(x.net);
      cost+=cents(x.cost);
      expenses+=cents(x.expense);
    }
    const complete=annual.length && annual.every(x=>x.cost!=='' && x.cost!=null);
    const profit=complete?net-cost:null;
    const full=complete && annual.every(x=>x.expense!=='' && x.expense!=null);
    const finance={count:invoices.length,outstanding,overdue,net:annual.length?net:null,
      cost:complete?cost:null,expenses:full?expenses:null,profit,margin:complete&&net?profit/net:null,
      result:full?profit-expenses:null,delay:delays.length?Math.round(delays.reduce((a,b)=>a+b)/delays.length):null};
    return {months,total:months.reduce((a,b)=>a+b),products,groups:[...groups].sort((a,b)=>b[1]-a[1]),
      cycle:cycle(entries.filter(x=>iso(x.day)<=today).map(x=>x.day)),finance};
  }
  // Count purchase dates, so an order and its invoice on the same day only count once.
  function repeatProducts(entries,catalog,until) {
    if (!entries.length) return [];
    const key=value=>String(value??'').trim().toUpperCase();
    const codes=new Map(),aliases=new Map();
    function index(map,code,p) {
      const sku=key(code);
      if (sku) map.set(sku,map.has(sku)&&map.get(sku)!==p?null:p);
    }
    for (const p of catalog.values()) {
      index(codes,p.sku,p);
      for (const old of p.previousSkus||[]) index(aliases,old,p);
    }
    const days=new Map();
    for (const {day,items,invoice} of entries) {
      if (!Number.isFinite(day)||day>until) continue;
      for (const item of items) {
        if (!(item.qty>0 && item.price>0)) continue;
        const sku=key(item.sku);
        const product=sku ? (codes.has(sku)?codes.get(sku):aliases.get(sku))
          : !invoice && item.id!=null ? catalog.get(Number(item.id)) : null;
        if (!product?.sku || product.erp?.some(x=>x.name==='status' && x.value==='inactive')) continue;
        if (!days.has(product)) days.set(product,new Set());
        days.get(product).add(day);
      }
    }
    return [...days].map(([product,dates])=>({product,count:dates.size,last:Math.max(...dates)}))
      .sort((a,b)=>b.count-a.count || b.last-a.last);
  }
  window.TractoCustomerInsights={analyze,cycle,reorderStatus,repeatProducts};
})();
