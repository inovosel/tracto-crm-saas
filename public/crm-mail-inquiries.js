(() => {
  const route = '#crm/requests';
  const date = new Intl.DateTimeFormat('hr-HR',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Zagreb'});
  const inboxUrl='https://mail.google.com/mail/u/vedran@tracto.hr/';
  const search = new URL(inboxUrl);
  search.hash='search/'+encodeURIComponent('{to:info@tracto.hr deliveredto:info@tracto.hr cc:info@tracto.hr} -in:sent');
  const external = (url,label) => `<a class="btn soft small" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  let messages = [];
  let nextPage = '';
  let connected;
  let loading = false;
  let failure = '';
  let sequence = 0;
  let lastRefresh = 0;

  async function request(input) {
    const response=await fetch('/api/crm/mail-inquiries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    const result=await response.json();
    if (response.status===503 && result.connected===false) return result;
    if (!response.ok) throw Error(result.error||'Gmail nije dostupan.');
    return result;
  }

  function panel() {
    const container=document.querySelector('#crm-mail-inquiries');
    if(!container) return;
    container.innerHTML=`<header><h2>Upiti pristigli na info@tracto.hr</h2><p>Gmail sandučić · vedran@tracto.hr</p></header>
      <div class="buttons">${external(search.href,'Otvori upite u Gmailu')}
        <button type="button" class="btn soft small" data-inquiry-refresh ${loading?'disabled':''}>Osvježi</button></div>
      ${loading?'<p role="status">Dohvaćanje upita…</p>':''}
      ${failure?`<p class="note" role="alert">${esc(failure)}</p>`:''}
      ${connected===false?'<p class="note" role="status">Izravni prikaz poruka nije povezan. Upite možeš otvoriti u Gmailu.</p>':''}
      ${connected&&!loading&&!failure&&!messages.length?'<p>Nema pronađenih poruka za ovu adresu.</p>':''}
      ${messages.length?`<div class="tablewrap"><table><thead><tr><th>Predmet</th><th>Pošiljatelj</th><th>Primljeno</th></tr></thead>
        <tbody>${messages.map(row=>`<tr><td><button class="companylink" type="button" data-inquiry-open="${esc(row.id)}">${esc(row.subject)}</button></td>
        <td>${esc(row.from)}</td><td>${row.date?date.format(new Date(row.date)):'—'}</td></tr>`).join('')}</tbody></table></div>`:''}
      ${nextPage?`<button type="button" class="btn soft small" data-inquiry-more ${loading?'disabled':''}>Učitaj starije poruke</button>`:''}`;
  }

  async function refresh(page='') {
    if(loading) return;
    loading=true;
    lastRefresh=Date.now();
    failure='';
    panel();
    try {
      const result=await request(page?{page}:{});
      connected=result.connected;
      messages=[...new Map([...(page?messages:[]),...(result.messages||[])].map(row=>[row.id,row])).values()];
      nextPage=result.nextPage||'';
    } catch(error) {
      failure=error.message;
    } finally {
      loading=false;
      panel();
    }
  }

  async function open(id) {
    const current=++sequence;
    openOverlay('E-mail upit','<p id="inquiry-loading" role="status">Dohvaćanje poruke…</p>');
    try {
      const {message,connected:available}=await request({id});
      if(current!==sequence||!document.querySelector('#inquiry-loading')) return;
      if (available===false) throw Error('Izravni prikaz poruka nije povezan. Otvori upite u Gmailu.');
      const link=inboxUrl+'#all/'+encodeURIComponent(message.threadId||id);
      openOverlay('E-mail upit',`<h3>${esc(message.subject)}</h3><p>${esc(message.from)}${message.date?' · '+date.format(new Date(message.date)):''}</p>
        ${message.body?`<div style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(message.body)}</div>`:`<p>${esc(message.snippet)}</p>`}
        <div class="buttons">${external(link,'Cijela poruka i privici u Gmailu')}</div>`);
    } catch(error) {
      if(current===sequence && document.querySelector('#inquiry-loading')) openOverlay('E-mail upit',`<p role="alert">${esc(error.message)}</p>`);
    }
  }

  const prior=render;
  render=function(){
    prior();
    if(location.hash!==route||!window.crmIsAdmin) return;
    const heading=document.querySelector('#app .crmheading');
    if(!heading||document.querySelector('#crm-mail-inquiries')) return;
    heading.insertAdjacentHTML('afterend','<section class="card partner-card-section" id="crm-mail-inquiries" aria-label="Upiti iz Gmaila"></section>');
    panel();
    if(Date.now()-lastRefresh>=30000) void refresh();
  };
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-inquiry-refresh]')) void refresh();
    if(event.target.closest('[data-inquiry-more]')&&nextPage) void refresh(nextPage);
    const button=event.target.closest('[data-inquiry-open]');
    if(button) void open(button.dataset.inquiryOpen);
  });
  if(location.hash===route) crmRequestRender();
})();
