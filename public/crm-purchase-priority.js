(()=>{
 const DAY=86400000;
 function day(value){if(!value)return null;let s=String(value).trim(),m=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);if(!m){const hr=s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\.?$/);if(hr)m=[null,hr[3],hr[2],hr[1]]}if(!m)return null;const y=+m[1],mo=+m[2],d=+m[3],v=Date.UTC(y,mo-1,d),date=new Date(v);return date.getUTCFullYear()===y&&date.getUTCMonth()===mo-1&&date.getUTCDate()===d?v:null}
 const todayFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zagreb',year:'numeric',month:'2-digit',day:'2-digit'});
 let todaySecond=-1,todayValue;
 function today(){const now=Date.now(),second=Math.floor(now/1000);if(second!==todaySecond){todaySecond=second;todayValue=todayFormatter.format(new Date(now))}return todayValue}
 // This index lives only during a synchronous dashboard render. Never reuse it across edits.
 let activeIndex;
 function withOrderIndex(allOrders,records,api,renderPage){
   const previous=activeIndex;
   const byCustomer=new Map();
   for(const order of allOrders){
     if(!api.isPurchase(order))continue;
     const {record}=api.resolveOrder(order,records);
     if(!record)continue;
     if(!byCustomer.has(record.id))byCustomer.set(record.id,[]);
     byCustomer.get(record.id).push(order);
   }
   activeIndex={allOrders,records,api,byCustomer};
   try{return renderPage()}finally{activeIndex=previous}
 }
 function lastPurchase(record,allOrders,records,api,now=today()){
   const end=day(now),manual=day(record.lastPurchaseDate);
   let last=manual!==null&&manual<=end?manual:null;
   const indexed=activeIndex?.allOrders===allOrders&&activeIndex.records===records&&activeIndex.api===api;
   const candidates=indexed?activeIndex.byCustomer.get(record.id)||[]:allOrders;
   for(const order of candidates){
     if(!indexed&&(!api.isPurchase(order)||api.resolveOrder(order,records).record?.id!==record.id))continue;
     const v=day(order.createdAt||order.date);
     if(v!==null&&v<=end&&(last===null||v>last))last=v;
   }
   return last===null?null:new Date(last).toISOString().slice(0,10);
 }
 function contact(record,allOrders,records,api,now=today()){if(api.stage(record)!=='customer')return record;const last=lastPurchase(record,allOrders,records,api,now);if(!last)return record;const days=Math.floor((day(now)-day(last))/DAY);if(days<=30)return record;const reason=`Bez narudžbe ${days} dana · zadnja narudžba ${last.split('-').reverse().join('.')}`;const due=new Date(day(last)+31*DAY).toISOString().slice(0,10);return {...record,done:false,priority:'Visok',reason:reason+(!record.done&&record.reason?' · '+record.reason:''),nextDate:!record.done&&record.nextDate&&record.nextDate<due?record.nextDate:due,purchaseReminder:{last,days}}}
 window.TractoPurchasePriority={day,lastPurchase,contact,today,withOrderIndex};
 window.crmContactRecord=l=>typeof TractoCRM==='undefined'?l:contact(l,orders,leads,TractoCRM);
})();
