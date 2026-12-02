async function crmConfirmFormSave(form, write) {
  if (form.dataset.crmSaving) return false;

  const error = form.querySelector('[role=alert]');
  const controls = [...form.elements].filter(control => typeof control.disabled === 'boolean' && !control.disabled);
  form.dataset.crmSaving = 'true';
  error.textContent = '';
  for (const control of controls) control.disabled = true;

  try {
    write();
    if (!await crmStore.flush()) {
      error.textContent = 'Spremanje nije potvrđeno. Provjeri obavijest o spremanju prije ponovnog učitavanja.';
      return false;
    }
    return form.isConnected;
  } catch {
    error.textContent = 'Podaci se trenutačno ne mogu spremiti. Pokušaj ponovno.';
    return false;
  } finally {
    for (const control of controls) control.disabled = false;
    delete form.dataset.crmSaving;
  }
}
