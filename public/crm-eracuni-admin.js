(() => {
  const messages = new Map([
    ['verified', 'Veza je potvrđena. e-računi su vratili traženi artikl.'],
    ['not_configured', 'Postavi API podatke i šifru provjernog artikla u postavkama servera.'],
    ['provider_rejected', 'e-računi su odbili provjeru. Provjeri vjerodajnice, ovlasti za artikle i šifru artikla.'],
    ['unavailable', 'Veza s e-računima trenutačno nije dostupna. Pokušaj ponovno.'],
    ['invalid_response', 'e-računi nisu vratili očekivani odgovor za provjerni artikl.'],
  ]);

  function panel() {
    if (window.crmCanManageAccounts !== true) return '';
    return `<section class="card partner-card-section" data-eracuni-panel>
      <h2>e-računi</h2>
      <p class="note">Provjera čita jedan artikl prema šifri postavljenoj na serveru.</p>
      <button type="button" class="btn soft small" data-eracuni-check>Provjeri vezu s e-računima</button>
      <p class="note" role="status"></p>
    </section>`;
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-eracuni-check]');
    if (!button || button.disabled || window.crmCanManageAccounts !== true) return;
    const status = button.closest('[data-eracuni-panel]').querySelector('[role="status"]');
    status.textContent = 'Provjera veze je u tijeku…';
    button.disabled = true;
    try {
      const response = await fetch('/api/admin/e-racuni/check', { method: 'POST', cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        status.textContent = 'Za provjeru se prijavi kao super administrator.';
        return;
      }
      const { result } = await response.json();
      status.textContent = messages.get(result) ?? 'Provjera nije dovršena. Pokušaj ponovno.';
    } catch {
      status.textContent = 'Provjera nije dovršena. Pokušaj ponovno.';
    } finally {
      button.disabled = false;
    }
  });

  window.TractoERacuniAdmin = { panel };
})();
