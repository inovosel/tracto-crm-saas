(() => {
  const language = window.TractoCrmLanguage;
  const setup = 'Za provjeru popuni navedene postavke na serveru i ponovno izradi CRM kontejner.';
  const messages = new Map([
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
    }
  });

  window.TractoERacuniAdmin = { panel };
})();
