(() => {
  const { text:t, html } = window.TractoCrmLanguage;
  const endpoint = '/api/admin/e-racuni/catalog-media';
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  let running = false, pausing = false;
  let total = null, checked = 0, added = 0, skipped = 0, failed = 0, message = '';

  function update() {
    const panel = document.querySelector('[data-media-batch]');
    if (!panel) return;
    panel.querySelector('[data-media-start]').setAttribute('aria-disabled',String(running));
    panel.querySelector('[data-media-pause]').setAttribute('aria-disabled',String(!running||pausing));
    const progress = panel.querySelector('progress');
    progress.hidden = total === 0 || (total === null && !running);
    if (total === null) progress.removeAttribute('value');
    else {
      progress.max = total || 1;
      progress.value = checked;
    }
    panel.querySelector('[data-media-counts]').textContent = total > 0
      ? `${checked}/${total} ${t('provjerenih artikala')} · ${added} ${t('novih datoteka')} · ${skipped} ${t('preskočenih datoteka')} · ${failed} ${t('neuspjelih artikala')}`
      : '';
    const status = panel.querySelector('[role="status"]');
    if (status.textContent !== t(message)) status.textContent = t(message);
  }

  function mount() {
    const tools = document.getElementById('crm-catalog-management-tools');
    if (!tools || !window.crmCanManageAccounts || !window.crmERacuniCatalogConfigured) return;
    tools.insertAdjacentHTML('beforeend',html`<section class="card partner-card-section" data-media-batch>
      ${window.crmAutoImages?'<p class="note" data-auto-images role="status"></p>':''}
      <h2>Skupni uvoz slika i privitaka</h2>
      <p class="note">Uvoz provjerava prethodno uvezene artikle iz e-računa. Ostavi ovu karticu otvorenu. Nakon prekida ponovno pokreni uvoz za preostale artikle.</p>
      <div class="buttons">
        <button type="button" class="btn soft" data-media-start aria-disabled="false">Pokreni skupni uvoz</button>
        <button type="button" class="btn soft" data-media-pause aria-disabled="true">Pauziraj uvoz</button>
      </div>
      <progress hidden ${window.TractoCrmLanguage.attr('aria-label','Napredak skupnog uvoza')}></progress>
      <p class="note" data-media-counts></p>
      <p class="note" role="status"></p>
    </section>`);
    update();
    showAutomatic();
  }

  async function importArticle(id) {
    for (let attempt=0; attempt<3 && !pausing; attempt++) {
      const response = await fetch(endpoint,{
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id,batch:true}), signal:AbortSignal.timeout(35000),
      });
      if (response.status !== 429 || attempt === 2) return response;
      await response.body?.cancel();
      const seconds = Number(response.headers.get('Retry-After')) || 2;
      await wait(Math.max(1,Math.min(seconds,10))*1000);
    }
  }

  function updatePhoto(id) {
    const button=document.querySelector(`.product-open[data-id="${id}"]`);
    let image=button?.querySelector('img');
    const product = findProduct(id);
    const source = product && catalogPhoto(product);
    if(!image&&source&&button?.querySelector('.ct-photo')){
      image=new Image(44,44);
      image.alt='';
      image.loading='lazy';
      button.querySelector('.ct-photo').replaceChildren(image);
    }
    if (image && source && image.getAttribute('src') !== source) {
      image.src = source;
      image.style.removeProperty('display');
    }
  }

  async function run() {
    running = true;
    pausing = false;
    total = null;
    checked = added = skipped = failed = 0;
    message = 'Pripremam skupni uvoz…';
    update();
    try {
      const response = await fetch(endpoint,{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error('Pending media import could not be loaded');
      const pending = await response.json();
      total = pending.total;
      checked = total-pending.products.length;
      message = pending.products.length ? 'Skupni uvoz je u tijeku.' : 'Nema artikala za skupni uvoz.';
      update();

      for (const [index,id] of pending.products.entries()) {
        if (pausing) break;
        const article = await importArticle(id);
        if (!article) break;
        if (article.ok) {
          const result = await article.json();
          checked++;
          added += result.added;
          skipped += result.skipped;
          if (result.media) {
            window.crmCatalogMedia.set(result.sku,result.media);
            updatePhoto(id);
          }
        } else {
          failed++;
          if (![404,409,502].includes(article.status)) throw new Error('Media import interrupted');
        }
        update();
        if (!pausing && index+1<pending.products.length) await wait(1500);
      }

      if (pausing) message = 'Skupni uvoz je pauziran.';
      else if (failed) message = 'Skupni uvoz je završio s neuspjelim artiklima. Pokušaj ponovno.';
      else if (pending.products.length) message = 'Skupni uvoz je završen.';
    } catch {
      message = pausing ? 'Skupni uvoz je pauziran.' : 'Skupni uvoz je prekinut. Pokušaj ponovno.';
    } finally {
      running = false;
      update();
    }
  }

  document.addEventListener('click',event=>{
    const button = event.target.closest('[data-media-start],[data-media-pause]');
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    if (button.matches('[data-media-start]')) void run();
    else {
      pausing = true;
      message = 'Pauziranje nakon trenutačnog artikla…';
      update();
    }
  });

  let status=null, since=0, polling=false, next=0;
  function showAutomatic(){
    const node=document.querySelector('[data-auto-images]');
    if(!node)return;
    const en=window.TractoCrmLanguage.current()==='en';
    const title=en?'Missing photos are fetched in the background, even after you close this tab.':'Slike koje nedostaju dohvaćaju se u pozadini i nakon zatvaranja kartice.';
    node.textContent=title+(status?' '+(en?'Pending':'Na čekanju')+' '+status.pending+
      ' · '+(en?'Check later':'Ponovna provjera')+' '+status.waiting+
      (status.paused?(en?' · Paused':' · Privremena stanka'):''):'');
  }
  async function refreshImages(){
    if(!window.crmAutoImages||document.hidden||polling||Date.now()<next||
       !document.querySelector('.crm-catalog,[data-photo-sku]'))return;
    polling=true;
    next=Date.now()+15000;
    try{
      const response=await fetch('/api/crm/catalog-images?since='+since,{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!response.ok)return;
      const data=await response.json();
      status=data.status;
      showAutomatic();
      for(const file of data.images){
        const files=window.crmCatalogMedia.get(file.sku)||[];
        if(!files.some(entry=>entry.id===file.id))window.crmCatalogMedia.set(file.sku,[...files,file]);
        since=Math.max(since,Number(file.checkedAt));
      }
      if(!data.images.length)return;
      document.querySelectorAll('.product-open[data-id]').forEach(button=>updatePhoto(Number(button.dataset.id)));
      for(const thumb of document.querySelectorAll('[data-photo-sku]')){
        if(thumb.querySelector('img'))continue;
        const src=catalogPhoto({sku:thumb.dataset.photoSku});
        if(!src)continue;
        const image=new Image(44,44);
        image.alt='';
        image.loading='lazy';
        image.src=src;
        thumb.append(image);
      }
    }catch{next=Date.now()+60000}
    finally{polling=false}
  }
  if(window.crmAutoImages){
    setInterval(refreshImages,15000);
    document.addEventListener('visibilitychange',refreshImages);
  }
  const previousRender = render;
  render = function () { previousRender(); mount(); void refreshImages(); };
})();
