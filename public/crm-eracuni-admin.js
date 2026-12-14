(() => {
  const language = window.TractoCrmLanguage;
  const setup = 'Za provjeru popuni navedene postavke na serveru i ponovno izradi CRM kontejner.';
  const messages = new Map([
    ['paused', ['Integracija je zaustavljena', 'Otvori Potrošnja API-ja za provjeru i nastavak.']],
    ['ready', ['Veza još nije provjerena', 'Provjera čita jedan artikl prema šifri postavljenoj na serveru.']],
    ['setup_required', ['Veza nije postavljena', setup]],
    ['checking', ['Provjera veze je u tijeku…', '']],
    ['verified', ['Veza je potvrđena', 'e-računi su vratili traženi artikl.']],
    ['not_configured', ['Provjera nije pokrenuta', setup]],
    ['credentials_rejected', ['e-računi nisu prihvatili API prijavu', 'Provjeri API korisničko ime i API tajni ključ za isti račun u datoteci .env.']],
    ['product_not_found', ['Artikl nije pronađen u e-računima', 'U .env prekopiraj šifru postojećeg artikla iz iste tvrtke u ERACUNI_PROBE_PRODUCT_CODE.']],
    ['provider_rejected', ['e-računi su odbili provjeru', 'Provjeri vjerodajnice, ovlasti za artikle i šifru artikla.']],
    ['unavailable', ['Veza trenutačno nije dostupna', 'Pokušaj ponovno.']],
    ['invalid_response', ['Odgovor e-računa nije očekivan', 'Provjeri šifru provjernog artikla.']],
    ['sign_in', ['Za provjeru je potrebna prijava', 'Prijavi se kao super administrator.']],
    ['failed', ['Provjera nije dovršena', 'Pokušaj ponovno.']],
  ]);
  let result;
  const message = () => messages.get(result || (window.crmERacuniConfigured ? 'ready' : 'setup_required'));

  const tr=(hr,en)=>language.current()==='en'?en:hr;
  const usageUrl='/api/admin/e-racuni/usage';
  function usageHtml(data){
    const reason={
      manual:tr('Ručno zaustavljeno','Manually paused'),
      auth:tr('Pristup odbijen. Prije nastavka provjeri API račun.','Access denied. Check the API account before resuming.'),
      interrupted:tr('Prekinut zahtjev. Provjeri stanje računa.','Interrupted request. Check the account.')
    }[data.reason]||tr('Slanje zahtjeva omogućeno','Requests enabled');
    const metrics=[
      [tr('Pozivi','Calls'),data.calls],[tr('Greške','Errors'),data.errors],
      [tr('Prosječno trajanje','Average duration'),data.mean+' ms']
    ];
    const outcomes={ok:tr('Uspjeh','Success'),error:tr('Greška','Error'),empty:tr('Bez zapisa','No records'),
      auth:tr('Odbijen pristup','Access denied'),rate:tr('Ograničenje','Rate limited'),timeout:tr('Istek vremena','Timeout'),
      interrupted:tr('Prekinuto','Interrupted'),network:tr('Mrežna greška','Network error'),pending:tr('U tijeku','Pending'),
      invalid:tr('Neispravan odgovor','Invalid response'),oversize:tr('Prevelik odgovor','Oversized response')};
    const labels=[tr('Vrijeme','Time'),tr('Metoda','Method'),'HTTP',tr('Trajanje','Duration'),tr('Ishod','Outcome')];
    const rows=data.recent.map(r=>[new Date(r.started_at).toLocaleString(tr('hr-HR','en-GB')),r.operation,r.http_status??'—',
      r.duration_ms==null?'—':r.duration_ms+' ms',outcomes[r.outcome]||'—']);
    return `<p class="erp-indicator" data-paused="${Boolean(data.reason)}"><strong>${reason}</strong></p>
      <div class="erp-actions"><button type="button" class="btn soft small" data-erp-action="reload">${tr('Osvježi prikaz','Refresh view')}</button>
      <button type="button" class="btn soft small" data-erp-action="${data.reason?'resume':'pause'}">${data.reason?tr('Provjeri vezu i nastavi','Verify and resume'):tr('Zaustavi integraciju','Pause integration')}</button></div>
      <h3>${tr('Posljednja 24 sata','Last 24 hours')}</h3>
      <dl class="erp-metrics">${metrics.map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(String(value))}</dd></div>`).join('')}</dl>
      <p>${tr('U obradi i na čekanju','Active and queued')}: ${esc(String(data.queued))}</p>
      <p>${tr('Dohvati iz predmemorije računa od pokretanja servera','Invoice cache hits since server start')}: ${esc(String(data.cacheHits))}</p>
      <h3>${tr('Zadnjih 30 poziva u 7 dana','Last 30 calls in 7 days')}</h3>
      ${!rows.length?tr('Još nema poziva.','No calls yet.'):`<div class="tablewrap" tabindex="0"><table><thead><tr>${labels.map(l=>'<th scope="col">'+l+'</th>').join('')}</tr></thead>
        <tbody>${rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(String(v))+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`}`;
  }
  async function usage(container,action='reload'){
    if(!container||container.getAttribute('aria-busy')==='true'||window.crmCanManageAccounts!==true)return;
    if(action==='resume'&&!window.confirm(tr('Poslati jedan testni zahtjev? Uspješna provjera ponovno uključuje i automatske dohvate.','Send one test request? A successful check also resumes background requests.')))return;
    if(action==='pause'&&!window.confirm(tr('Zaustaviti nove zahtjeve svim korisnicima CRM-a?','Pause new requests for all CRM users?')))return;
    container.setAttribute('aria-busy','true');
    const status=container.querySelector('[role=status]');
    status.textContent=tr('Učitavanje…','Loading…');
    try{
      let message='';
      if(action!=='reload'){
        const change=await fetch(usageUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});
        const data=await change.json();
        if(!change.ok)message=tr('Promjena nije uspjela. Provjeri stanje integracije.','Change failed. Check integration status.');
        if(messages.has(data.result))updateResult(data.result);
      }
      const response=await fetch(usageUrl,{cache:'no-store'});
      if(!response.ok)throw Error();
      const data=await response.json();
      container.querySelector('[data-erp-report]').innerHTML=usageHtml(data);
      if(data.reason)updateResult('paused');
      else if(result==='paused')updateResult('ready');
      status.textContent=message;
    }catch{status.textContent=tr('Pregled nije dostupan. Pokušaj ponovno.','Overview unavailable. Retry.')}
    finally{container.setAttribute('aria-busy','false')}
  }
  document.addEventListener('toggle',event=>{
    if(event.target.matches?.('[data-erp-usage]')&&event.target.open)void usage(event.target);
  },true);

  function panel() {
    if (window.crmCanManageAccounts !== true) return '';
    const [title, description] = message();
    return `<section class="card partner-card-section crm-eracuni-panel" data-eracuni-panel ${language.region()} aria-labelledby="eracuni-settings-heading">
      <h2 id="eracuni-settings-heading">e-računi</h2>
      <div class="crm-eracuni-status" role="status" aria-atomic="true">
        <strong data-eracuni-status-title ${language.textMarker(title)}>${esc(language.text(title))}</strong>
        <span data-eracuni-status-text ${language.textMarker(description)}>${esc(language.text(description))}</span>
      </div>
      <button type="button" class="btn blue" data-eracuni-check ${result === 'checking' ? 'disabled' : ''}>${language.span('Provjeri vezu s e-računima')}</button>
      <details class="settings-setup" data-erp-usage><summary>${tr('Potrošnja API-ja','API usage')}</summary>
        <div role="status"></div><div data-erp-report></div></details>
      <details class="settings-setup"><summary>${language.span('Postavljanje na serveru')}</summary>
      <p>${language.span('U privatnu datoteku ')}<code>.env</code>${language.span(' unesi podatke iz e-računa i šifru artikla za provjeru.')}</p>
      <dl class="crm-eracuni-config">
        <div><dt>${language.span('API korisničko ime')}</dt><dd><code>ERACUNI_API_USERNAME</code></dd></div>
        <div><dt>${language.span('API tajni ključ')}</dt><dd><code>ERACUNI_API_SECRET_KEY</code></dd></div>
        <div><dt>${language.span('API token tvrtke')}</dt><dd><code>ERACUNI_API_TOKEN</code></dd></div>
        <div><dt>${language.span('Šifra postojećeg artikla')}</dt><dd><code>ERACUNI_PROBE_PRODUCT_CODE</code></dd></div>
      </dl></details>
    </section>`;
  }

  function updateResult(next) {
    result = next;
    const section = document.querySelector('[data-eracuni-panel]');
    if (!section) return;
    const [title, description] = message();
    language.setText(section.querySelector('[data-eracuni-status-title]'),title);
    language.setText(section.querySelector('[data-eracuni-status-text]'),description);
    section.querySelector('[data-eracuni-check]').disabled = next === 'checking';
  }

  document.addEventListener('click', async event => {
    const action=event.target.closest('[data-erp-action]')?.dataset?.erpAction;
    if(action)return usage(event.target.closest('[data-erp-usage]'),action);
    const button = event.target.closest('[data-eracuni-check]');
    if (!button || result === 'checking' || window.crmCanManageAccounts !== true) return;
    updateResult('checking');
    try {
      const response = await fetch('/api/admin/e-racuni/check', { method: 'POST', cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        updateResult('sign_in');
        return;
      }
      const { result: outcome } = await response.json();
      updateResult(messages.has(outcome) ? outcome : 'failed');
    } catch {
      updateResult('failed');
    } finally {
      const current=document.querySelector('[data-erp-usage][open]');
      if(current)void usage(current);
    }
  });

  window.TractoERacuniAdmin = { panel };
})();
