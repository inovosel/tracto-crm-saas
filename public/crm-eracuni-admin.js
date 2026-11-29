(() => {
  const setup = 'Na serveru postavi API korisničko ime, tajni ključ, token tvrtke i šifru provjernog artikla.';
  const messages = new Map([
    ['ready', ['Veza još nije provjerena', 'Provjera čita jedan artikl prema šifri postavljenoj na serveru.']],
    ['setup_required', ['Veza nije postavljena', setup]],
    ['checking', ['Provjera veze je u tijeku…', '']],
    ['verified', ['Veza je potvrđena', 'e-računi su vratili traženi artikl.']],
    ['not_configured', ['Provjera nije pokrenuta', setup]],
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
    return `<section class="card partner-card-section" data-eracuni-panel>
      <h2>e-računi</h2>
      <div class="crm-eracuni-status" role="status" aria-atomic="true">
        <strong data-eracuni-status-title>${title}</strong>
        <span data-eracuni-status-text>${description}</span>
      </div>
      <button type="button" class="btn soft small" data-eracuni-check ${result === 'checking' ? 'disabled' : ''}>Provjeri vezu s e-računima</button>
    </section>`;
  }

  function updateResult(next) {
    result = next;
    const section = document.querySelector('[data-eracuni-panel]');
    if (!section) return;
    const [title, description] = message();
    section.querySelector('[data-eracuni-status-title]').textContent = title;
    section.querySelector('[data-eracuni-status-text]').textContent = description;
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
