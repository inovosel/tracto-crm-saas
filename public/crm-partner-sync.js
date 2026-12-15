/* Only local job status is polled. Starting a batch requires an explicit admin action. */
window.mountPartnerSync=function(root,refresh){
  const tr=(hr,en)=>TractoCrmLanguage.current()==='en'?en:hr;
  const url='/api/admin/partners/sync';
  const panel=document.createElement('details');
  panel.className='pr-sync card';
  panel.innerHTML=`<summary>${tr('Provjera računa u pozadini','Background invoice checks')} <span></span></summary>
    <p class="note">${tr('Provjerava sve izvore, neovisno o filtrima. Preskače kupce, evidentirane kupnje, nejasne veze i provjere iz zadnjih 30 dana. Status kupca potvrđuješ zasebno.','Checks all sources regardless of filters. Skips customers, recorded purchases, ambiguous links and checks from the last 30 days. Confirm customer status separately.')}</p>
    <p class="note">${tr('Najmanje 5 sekundi između partnera. Možeš zatvoriti stranicu.','At least 5 seconds between partners. You can close this page.')}</p>
    <progress></progress><p data-result role="status"></p><div class="pr-controls-sync">
    <label class="field">${tr('Broj partnera','Batch size')}<select>
      <option value="10">${tr('10 · probna serija','10 · trial run')}</option><option value="100">100</option>
      <option value="all">${tr('Svi preostali','All remaining')}</option></select></label>
    ${[['start',tr('Pokreni provjeru','Start checks')],['pause',tr('Pauziraj','Pause')],['resume',tr('Nastavi','Resume')],['skip',tr('Preskoči zapis','Skip record')],['cancel',tr('Prekini seriju','End batch')]].map(([action,label])=>
      `<button hidden type="button" class="btn small ${['skip','cancel'].includes(action)?'soft':'blue'}" data-sync="${action}">${label}</button>`).join('')}
    <button class="btn small soft" type="button" data-sync="">${tr('Osvježi','Refresh')}</button></div>
    <p class="note" data-reason></p>`;
  root.querySelector('.pr-tabs').after(panel);
  const el=sel=>panel.querySelector(sel);
  const names={idle:tr('Spremno','Ready'),running:tr('U tijeku','Running'),paused:tr('Pauzirano','Paused'),complete:tr('Dovršeno','Complete')};
  let timer,busy=false,last;
  function show(job){
    const {status,total,done,skipped,found,active,blocked,configured}=job;
    const canStart=['idle','complete'].includes(status);
    const progress=total?' · '+done+' / '+total:'';
    el('summary span').textContent=names[status]+progress;
    el('progress').hidden=!total;
    el('progress').max=total||1;
    el('progress').value=done||0;
    el('[data-result]').textContent=total?tr('S kupnjom','With purchases')+' '+found+' · '+tr('Bez pozitivnog računa','No positive invoice')+' '+(done-found-skipped)+' · '+tr('Preskočeno','Skipped')+' '+skipped:
      status==='complete'?tr('Nema preostalih partnera za provjeru.','No eligible partners left.'):'';
    el('label').hidden=!canStart;
    el('[data-sync=start]').hidden=!canStart||blocked||!configured;
    el('[data-sync=pause]').hidden=status!=='running';
    el('[data-sync=resume]').hidden=status!=='paused'||blocked||active||!configured;
    el('[data-sync=skip]').hidden=status!=='paused'||active||job.reason!=='error';
    el('[data-sync=cancel]').hidden=status!=='paused'||active;
    el('[data-reason]').textContent=!configured?tr('Integracija nije konfigurirana.','Integration not configured.'):
      blocked?tr('Integracija je zaustavljena. Provjeri postavke e-računa.','Integration paused. Check e-računi settings.'):
      status==='paused'&&active?tr('Čekam završetak aktivnog zahtjeva.','Waiting for active request.'):
      job.reason==='cooldown'?tr('Dosegnuto je ograničenje API-ja. Nastavak će poštovati vrijeme čekanja.','API rate limit reached. Resume will respect the cooldown.'):
      job.reason==='error'?tr('Dohvat nije uspio. Provjeri potrošnju API-ja prije nastavka. Nastavak ponavlja isti zapis.','Request failed. Check API usage before resuming. Resume retries this record.'):
      job.reason==='interrupted'?tr('Prekinut zahtjev. Provjeri integraciju prije nastavka.','Interrupted request. Check the integration before resuming.'):
      job.reason==='integration'?tr('Provjeri postavke integracije. Ako je račun promijenjen, prekini seriju.','Check integration settings. End this batch if the account changed.'):'';
    if(last!==undefined&&last!==done)void refresh();
    last=done;
    if(status==='running'||active)timer=setTimeout(()=>update(),10000);
  }
  async function update(action=''){
    if(busy||!panel.isConnected)return;
    const limit=el('select').value;
    if(action==='start'&&!confirm(tr('Pokrenuti provjeru računa za odabranu seriju neovisno o filtrima? ','Start invoice checks regardless of filters? ')+el('select').selectedOptions[0].textContent))return;
    if(action==='skip'&&!confirm(tr('Preskočiti trenutnog partnera u ovoj seriji?','Skip the current partner in this batch?')))return;
    if(action==='cancel'&&!confirm(tr('Prekinuti seriju? Dovršene provjere ostaju spremljene.','End the batch? Completed checks will be kept.')))return;
    clearTimeout(timer);
    busy=true;
    const buttons=panel.querySelectorAll('button');
    buttons.forEach(b=>b.disabled=true);
    try{
      const response=await fetch(url,action?{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,limit:limit==='all'?limit:Number(limit)})}:{cache:'no-store'});
      if(!response.ok&&response.status!==409)throw Error();
      const job=await response.json();
      if(!panel.isConnected)return;
      show(job);
      if(response.status===409)toast(tr('Stanje serije se promijenilo.','Batch state changed.'),'error');
      if(!action&&panel.open&&job.status!=='running'&&job.done===undefined)void refresh();
    }catch{el('[data-reason]').textContent=tr('Stanje nije dostupno. Osvježi pregled.','Status unavailable. Refresh the view.')}
    finally{busy=false;buttons.forEach(b=>b.disabled=false)}
  }
  panel.addEventListener('click',e=>{
    const button=e.target.closest('[data-sync]');
    if(button)void update(button.dataset.sync);
  });
  panel.ontoggle=()=>{if(panel.open)void update()};
  void update();
};
