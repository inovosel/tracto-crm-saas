(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const originalDetail = detail;
  detail = function (id) {
    originalDetail(id);
    const record = leads.find(entry => entry.id === id);
    if (!record) return;
    document.querySelector('#overlay .drawer .drawerhead')?.insertAdjacentHTML('afterend',ui`
      <section class="card" style="padding:16px;margin:16px 0">
        <h3>Županija / regija</h3>
        <p><strong>${esc(TractoRegions.label(record))}</strong><br><small>Grad / mjesto: ${esc(record.region || 'Nije uneseno')}</small></p>
        <form id="crm-territory-edit" data-id="${esc(id)}">
          ${crmRegionFields(record.territoryId || '')}
          <p class="base-import-error" role="alert"></p>
          <button type="submit" class="btn blue full">Spremi županiju / regiju</button>
        </form>
        <p class="note">Automatska podjela prema jednoznačnom nazivu mjesta. Nejasni unosi su za provjeru. Izvorni grad, adresa i prodajna zona ostaju sačuvani.</p>
      </section>`);
  };

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'crm-territory-edit') return;
    event.preventDefault();
    if (form.dataset.crmSaving) return;
    const record = leads.find(entry => String(entry.id) === form.dataset.id);
    if (!record) return;
    const territoryId = form.elements.territoryId.value;
    if (territoryId && !TractoRegions.entries.some(entry => entry.id === territoryId)) {
      form.querySelector('[role=alert]').textContent = t("Odaberi dostupnu županiju ili regiju.");
      return;
    }
    if (!await crmConfirmFormSave(form, () => {
      if (record.territoryId === territoryId) return;
      record.territoryId = territoryId;
      save();
    })) return;

    crmRequestRender();
    detail(record.id);
    toast(t("Županija / regija spremljena."));
  });
})();
