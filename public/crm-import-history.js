(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const english = () => window.TractoCrmLanguage?.current() === 'en';
  const localHtml = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const formatDate = new Intl.DateTimeFormat('hr-HR',{dateStyle:'short',timeStyle:'medium'});
  const labels = {catalog:'Katalog artikala',partners:'Partneri'};

  function historyPanel() {
    if (window.crmCanManageAccounts !== true) return '';
    return localHtml`<section class="card partner-card-section crm-export-panel" aria-labelledby="crm-import-history-title" data-crm-import-history lang="${english()?'en':'hr'}">
      <h2 id="crm-import-history-title">Povijest uvoza</h2>
      <p>Posljednjih 50 potvrđenih uvoza artikala i partnera.</p>
      <button type="button" class="btn soft" data-crm-import-history-load>Učitaj povijest uvoza</button>
      <p class="crm-export-feedback" role="status"></p>
      <div class="tablewrap"><table hidden aria-labelledby="crm-import-history-title">
        <thead><tr><th scope="col">Vrijeme</th><th scope="col">Korisnik</th><th scope="col">Vrsta</th><th scope="col">Dodano</th><th scope="col">Ažurirano</th><th scope="col">Revizija baze</th></tr></thead>
        <tbody></tbody>
      </table></div>
    </section>`;
  }

  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-crm-import-history-load]');
    if(!button||button.disabled||window.crmCanManageAccounts!==true)return;
    const section=button.closest('[data-crm-import-history]');
    const feedback=section.querySelector('[role=status]');
    const table=section.querySelector('table');
    button.disabled=true;
    feedback.textContent=t('Učitavanje povijesti uvoza…');
    try {
      const response=await fetch('/api/admin/crm-imports',{cache:'no-store'});
      if(!response.ok)throw new Error('Povijest uvoza nije dostupna.');
      const {imports}=await response.json();
      const rows=imports.map(entry=>{
        const row=document.createElement('tr');
        for(const value of [formatDate.format(entry.occurredAt),entry.actorName,labels[entry.kind]?t(labels[entry.kind]):entry.kind,
          entry.added,entry.updated,entry.revision]){
          const cell=document.createElement('td');
          cell.textContent=value;
          row.append(cell);
        }
        return row;
      });
      table.tBodies[0].replaceChildren(...rows);
      table.hidden=!rows.length;
      feedback.textContent=rows.length?'':t('Još nema evidentiranih uvoza.');
      button.textContent=t('Osvježi povijest uvoza');
    } catch {
      feedback.textContent=t('Povijest uvoza se nije mogla učitati. Pokušaj ponovno.');
    } finally {
      button.disabled=false;
    }
  });
  window.TractoImports={historyPanel};
})();
