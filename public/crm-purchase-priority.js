(()=>{
 const DAY=86400000;
 function day(value){if(!value)return null;let s=String(value).trim(),m=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);if(!m){const hr=s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\.?$/);if(hr)m=[null,hr[3],hr[2],hr[1]]}if(!m)return null;const y=+m[1],mo=+m[2],d=+m[3],v=Date.UTC(y,mo-1,d),date=new Date(v);return date.getUTCFullYear()===y&&date.getUTCMonth()===mo-1&&date.getUTCDate()===d?v:null}
 const todayFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zagreb',year:'numeric',month:'2-digit',day:'2-digit'});
 let todaySecond=-1,todayValue;
 function today(){const now=Date.now(),second=Math.floor(now/1000);if(second!==todaySecond){todaySecond=second;todayValue=todayFormatter.format(new Date(now))}return todayValue}
 function lastPurchase(record,allOrders,records,api,now=today()){const end=day(now),dates=[];const manual=day(record.lastPurchaseDate);if(manual!==null&&manual<=end)dates.push(manual);for(const order of allOrders){if(!api.isPurchase(order)||api.resolveOrder(order,records).record?.id!==record.id)continue;const v=day(order.createdAt||order.date);if(v!==null&&v<=end)dates.push(v)}return dates.length?new Date(Math.max(...dates)).toISOString().slice(0,10):null}
 function contact(record,allOrders,records,api,now=today()){if(api.stage(record)!=='customer')return record;const last=lastPurchase(record,allOrders,records,api,now);if(!last)return record;const days=Math.floor((day(now)-day(last))/DAY);if(days<=30)return record;const reason=`Bez narudžbe ${days} dana · zadnja narudžba ${last.split('-').reverse().join('.')}`;const due=new Date(day(last)+31*DAY).toISOString().slice(0,10);return {...record,done:false,priority:'Visok',reason:reason+(!record.done&&record.reason?' · '+record.reason:''),nextDate:!record.done&&record.nextDate&&record.nextDate<due?record.nextDate:due,purchaseReminder:{last,days}}}
 window.TractoPurchasePriority={day,lastPurchase,contact,today};
 window.crmContactRecord=l=>typeof TractoCRM==='undefined'?l:contact(l,orders,leads,TractoCRM);
})();
