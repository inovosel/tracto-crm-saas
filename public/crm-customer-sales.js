/* The existing CRM order history is a preview source. Drafts are kept separately. */
(() => {
  const dayMs = 86400000;
  const recentDays = 45;
  const baselineDays = 90;
  const alertThreshold = 0.5;

  function salesPace(entries, today, cadence) {
    if (cadence === 'seasonal') return {state:'seasonal'};
    const end = today + dayMs;
    const boundary = end - recentDays * dayMs;
    const start = boundary - baselineDays * dayMs;
    const prior = entries.filter(entry => entry.day >= start && entry.day < boundary);
    const dates = [...new Set(prior.map(entry => entry.day))].sort((a,b) => a-b);
    const regular = dates.length >= 3 && dates.at(-1)-dates[0] >= 30 * dayMs &&
      dates.slice(1).every((date,index) => date-dates[index] <= recentDays*dayMs);
    if (!regular) return {state:'insufficient'};
    const baselineCents = prior.reduce((total,entry) => total+Math.round(entry.amount*100),0);
    const baseline = baselineCents / 100 / (baselineDays/30);
    if (!(baseline > 0)) return {state:'insufficient'};
    const actualCents = entries.filter(entry => entry.day >= boundary && entry.day < end)
      .reduce((total,entry) => total+Math.round(entry.amount*100),0);
    const actual = actualCents/100;
    const current = actual / (recentDays/30);
    const decline = 1-actualCents * (baselineDays/recentDays) / baselineCents;
    return {state:decline >= alertThreshold ? 'alert' : 'normal', baseline, current, actual, decline};
  }

  const {day,today} = TractoPurchasePriority;
  let cache;
  function orderHistory(record) {
    if (cache?.orders !== orders || cache.size !== orders.length || cache.records !== leads || cache.recordCount !== leads.length) {
      const byRecord = new Map();
      for (const order of orders) {
        const {record:linked} = TractoCRM.resolveOrder(order,leads);
        if (!linked) continue;
        const entries = byRecord.get(linked.id) || [];
        entries.push(order);
        byRecord.set(linked.id, entries);
      }
      cache = {orders, size:orders.length, records:leads, recordCount:leads.length, byRecord};
    }
    return cache.byRecord.get(record.id) || [];
  }

  function purchases(record, date=today()) {
    const end = day(date);
    return orderHistory(record).flatMap(order => {
      const date = day(order.createdAt || order.date);
      const amount = Number(order.total);
      return date !== null && date <= end && Number.isFinite(amount) && TractoCRM.isPurchase(order)
        ? [{day:date, amount, order}] : [];
    }).sort((a,b) => b.day-a.day);
  }

  function pace(record, date=today()) {
    return salesPace(purchases(record,date),day(date),record.purchaseCadence);
  }

  function yearComparison(entries, plan, date=today()) {
    const end = new Date(day(date));
    const year = end.getUTCFullYear();
    const years = [year-1,year,year+1];
    const currentMonth = end.getUTCMonth();
    const amounts = years.slice(0,2).map(() => Array(12).fill(0));
    const known = [false,false];
    for (const entry of entries) {
      const date = new Date(entry.day);
      const index = date.getUTCFullYear()-years[0];
      if (index < 0 || index > 1 || entry.day > end.getTime()) continue;
      amounts[index][date.getUTCMonth()] += Math.round(entry.amount*100);
      known[index] = true;
    }
    const months = Array.from({length:12}, (_,month) => {
      const planned = plan?.[years[2]]?.[month];
      return {month, current:month===currentMonth, amounts:[
        known[0] ? amounts[0][month]/100 : null,
        known[1] && month<=currentMonth ? amounts[1][month]/100 : null,
        Number.isFinite(planned) && planned>=0 ? planned : null
      ]};
    });
    return {years,months};
  }

  function purchaseProducts(entries) {
    const items = new Map();
    for (const entry of entries) {
      const counted = new Set();
      for (const item of entry.order.items) {
        if (!(item.qty > 0) || !(item.price > 0)) continue;
        const product = findProduct(item.id);
        const key = product?.sku || item.sku || item.id || item.name;
        const group = items.get(key) || {
          name:item.name || product?.name || 'Artikl', sku:product?.sku || item.sku,
          brand:product?.brand, quantity:0, count:0, days:new Set(), last:entry.day
        };
        group.quantity += Number(item.qty);
        group.days.add(entry.day);
        if (!counted.has(key)) group.count++;
        counted.add(key);
        items.set(key,group);
      }
    }
    return [...items.values()].map(({days,...item}) => ({...item,
      typicalDays:days.size > 1 ? Math.round((item.last-Math.min(...days))/dayMs/(days.size-1)) : null
    })).sort((a,b) => b.count-a.count || b.last-a.last);
  }

  const previousContactRecord = crmContactRecord;
  window.crmContactRecord = record => {
    const current = previousContactRecord(record);
    if (crmStage(record) !== 'customer' || !orderHistory(record).length) return current;
    const date = today();
    if (record.salesAlertFollowup && date < record.salesAlertFollowup) return current;
    const result = pace(record,date);
    if (result.state !== 'alert') return current;
    const reason = 'Pad prometa '+Math.floor(result.decline*100)+'% prema evidentiranim narudžbama';
    return {...current, done:false, priority:'Visok',
      reason:!current.done && current.reason ? current.reason+' · '+reason : reason,
      nextDate:!current.done && current.nextDate && current.nextDate < date ? current.nextDate : date,
      salesDrop:result};
  };

  document.addEventListener('submit', event => {
    const form = event.target;
    if (form.id !== 'callform') return;
    const record = leads.find(entry => String(entry.id) === form.dataset.id);
    const next = form.elements.next.value;
    if (record && day(next) !== null && crmContactRecord(record).salesDrop) record.salesAlertFollowup = next;
  }, true);

  window.TractoCustomerSales = {orderHistory, purchases, salesPace, pace, yearComparison, purchaseProducts};
})();
