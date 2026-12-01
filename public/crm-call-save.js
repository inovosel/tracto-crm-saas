function crmBindCallSubmit(form, queueCall, onSaved) {
  const t = globalThis.TractoCrmLanguage?.text ?? (label=>label);
  const button = form.querySelector('button[type=submit]');
  const fields = form.querySelector('[data-crm-call-fields]');
  const error = form.querySelector('[role=alert]');
  let confirmation;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;

    button.disabled = true;
    error.textContent = '';
    try {
      if (!confirmation) {
        confirmation = queueCall(Object.fromEntries(new FormData(form)));
        if (!confirmation) {
          error.textContent = t('Odaberi ishod i upiši bilješku te datum kad je potreban.');
          return;
        }
        // The queued call stays intact so a retry cannot create a second activity.
        fields.disabled = true;
      }

      if (!await crmStore.flush()) {
        error.textContent = t('Spremanje poziva nije potvrđeno. Ponovi spremanje ili provjeri obavijest prije ponovnog učitavanja.');
        button.textContent = t('Ponovi spremanje');
        return;
      }
    } catch {
      error.textContent = t('Poziv se trenutačno ne može spremiti. Pokušaj ponovno.');
      return;
    } finally {
      button.disabled = false;
    }

    if (!form.isConnected) return;
    onSaved();
    toast(confirmation);
  });
}
