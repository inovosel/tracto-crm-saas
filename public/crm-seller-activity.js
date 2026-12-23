(()=>{
  const tr=(hr,en)=>TractoCrmLanguage.current()==='en'?en:hr;
  const labels=()=>({
    calls:tr('Pozivi','Calls'),offers:tr('Nove ponude','New quotes'),
    sent:tr('Poslane ponude','Sent quotes'),orders:tr('Nove narudžbe','New orders'),
    contacts:tr('Novi zapisi','New records'),meetings:tr('Održani sastanci','Meetings held'),
    tasks:tr('Dovršeni zadaci','Tasks completed'),other:tr('Ostale izmjene','Other changes')
  });
  const today=()=>TractoPurchasePriority.today();
  let snapshot,failed=false,request=0,timer;
  const targets='[data-seller-today]';
  function content(id){
    if(failed)return tr('Statistika nije dostupna.','Statistics unavailable.');
    if(snapshot?.day!==today())return tr('Učitavam aktivnosti…','Loading activity…');
    const stats=snapshot.profiles[id]||{};
    const time=stats.updatedAt?new Intl.DateTimeFormat('hr-HR',{timeZone:'Europe/Zagreb',hour:'2-digit',minute:'2-digit'}).format(stats.updatedAt):'';
    const linked=Object.hasOwn(window.crmSellerNames||{},id);
    return `<dl>${Object.entries(labels()).map(([key,label])=>
      `<div><dt>${label}</dt><dd data-count="${key}">${stats[key]??0}</dd></div>`).join('')}</dl>
      <small>${!linked?tr('Profil bez povezanog računa','No linked account'):time?
        tr('Zadnja aktivnost','Last activity')+' · '+time:tr('Danas još nema aktivnosti','No activity today')}</small>`;
  }
  window.crmSellerToday=id=>`<div class="seller-today" data-seller-today="${esc(id)}">${content(id)}</div>`;
  function update(){
    for(const node of document.querySelectorAll(targets)){
      const html=content(node.dataset.sellerToday);
      if(node.innerHTML!==html)node.innerHTML=html;
    }
  }
  async function load(){
    clearTimeout(timer);
    if(document.hidden||!document.querySelector(targets))return;
    const serial=++request;
    try{
      const response=await fetch('/api/crm/seller-activity',{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(serial!==request)return;
      snapshot=data;
      failed=false;
    }catch{
      if(serial!==request)return;
      failed=true;
    }
    update();
    timer=setTimeout(load,30000);
  }
  function schedule(){
    clearTimeout(timer);
    if(document.querySelector(targets))timer=setTimeout(load,80);
  }
  const previous=render;
  render=function(){previous();schedule()};
  window.addEventListener('crm-saved',schedule);
  document.addEventListener('visibilitychange',schedule);
  window.addEventListener('focus',schedule);
})();
