(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const {groups,options} = window.TractoCustomerGroups;

  document.addEventListener('change', event => {
    const control = event.target;
    const classification = control.closest('.customer-classification');
    if (!classification) return;
    const segment = classification.querySelector('input[name=segment]');
    if (control.matches('[data-customer-program]')) {
      const group = classification.querySelector('[data-customer-group]');
      group.innerHTML = options(control.value);
      group.disabled = !control.value;
      if (segment) segment.value = '';
    }
    if (control.matches('[data-customer-group]') && segment) segment.value = control.value;
  });

  const originalDetail = detail;
  detail = function (id) {
    originalDetail(id);
    const record = leads.find(entry => entry.id === id);
    if (!record) return;
    const summary = record.customerGroup
      ? esc(groups[record.program]?.label || record.program) + ' · ' + esc(record.customerGroup)
      : 'Nova skupina još nije odabrana. Postojeći segment: ' + esc(record.segment || '—');
    document.querySelector('#overlay .drawer')?.insertAdjacentHTML('beforeend',ui`
      <section class="card" style="margin-top:20px;padding:18px">
        <h3>Program i skupina kupca</h3>
        <p class="note">${summary}</p>
        <form id="customer-group-edit" data-id="${esc(id)}">
          <fieldset class="crm-import-fields" aria-label="Klasifikacija kupca">
            ${crmGroupFields(false, record.program, record.customerGroup)}
          </fieldset>
          <p class="base-import-error" role="alert"></p>
          <button type="submit" class="btn blue full">Spremi skupinu kupca</button>
        </form>
        <small>Promjena skupine ne mijenja status kontakta, potencijalnog kupca ili kupca.</small>
      </section>`);
  };

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'customer-group-edit') return;
    event.preventDefault();
    if (form.dataset.crmSaving) return;
    const record = leads.find(entry => String(entry.id) === form.dataset.id);
    if (!record) return;

    let write = () => {};
    if (!form.dataset.groupQueued) {
      const {program,customerGroup} = Object.fromEntries(new FormData(form));
      const group = Object.hasOwn(groups, program) ? groups[program] : null;
      if (!group || !Object.values(group.sections).flat().includes(customerGroup)) {
        form.querySelector('[role=alert]').textContent = t("Odaberi skupinu koja pripada prodajnom programu.");
        return;
      }
      write = () => {
        record.program = program;
        record.customerGroup = customerGroup;
        record.segment = customerGroup;
        record.history = ['Skupina kupca: ' + group.label + ' · ' + customerGroup,
          ...(Array.isArray(record.history) ? record.history : [])];
        save();
        form.dataset.groupQueued = 'true';
      };
    }

    if (!await crmConfirmFormSave(form, write)) {
      if (form.isConnected && form.dataset.groupQueued) {
        form.querySelector('fieldset').disabled = true;
        form.querySelector('button[type=submit]').textContent = t("Ponovi spremanje");
      }
      return;
    }
    crmRequestRender();
    detail(record.id);
    toast(t("Program i skupina kupca spremljeni."));
  });
})();
