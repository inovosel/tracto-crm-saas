/* Legacy CRM views use this store synchronously after the private cloud snapshot loads. */
(() => {
  const allowed = new Set([
    'tracto_crm_products_v1','tracto_demo_leads','tracto_demo_orders','tracto_demo_activities','tracto_demo_rules',
    'tracto_company_dashboard_v1','tracto_sales_documents_v1','tracto_general_base_checks_v1',
    'tracto_requests','tracto_tabidoo_version','tracto_crm_qualification_v1','tracto_crm_campaigns_v1','tracto_crm_market_history_v1'
  ]);
  const endpoint = '/api/crm/state';
  const importKeys = new Map([['catalog','tracto_crm_products_v1'],['partners','tracto_demo_leads']]);
  const pendingImports = [];
  const status = document.querySelector('#cloud-status');
  const bootText = label => window.TractoCrmLanguage?.text(label) ?? label;
  let state = {};
  let revision = 0;
  let pending = false;
  let saving = false;
  let blocked = false;
  let starting = true;
  window.crmBooting=true;
  let timer;
  let saveProgressTimer;
  let inFlight;
  let exporting = false;

  window.crmStore = {
    currentRevision() { return pending||inFlight||blocked||saving ? null : revision; },
    acceptPartner(expected,{record,activity}) {
      if(window.crmStore.currentRevision()!==expected)return false;
      const records=JSON.parse(state.tracto_demo_leads);
      const index=records.findIndex(r=>String(r.id)===String(record.id));
      if(index<0)return false;
      records[index]=record;
      state.tracto_demo_leads=JSON.stringify(records);
      state.tracto_demo_activities=JSON.stringify([activity,...JSON.parse(state.tracto_demo_activities||'[]')]);
      revision++;
      return true;
    },
    stageImport(kind, value, added, updated) {
      const key = importKeys.get(kind);
      if (!key) throw new Error('Nepoznata vrsta uvoza.');
      const next = String(value);
      if (state[key] === next) return;
      window.crmStore.setItem(key,next);
      pendingImports.push({kind,added,updated});
    },
    async markActivitiesRead(count) {
      if ((pending||inFlight)&&!await window.crmStore.flush()) return false;
      const response=await fetch('/api/crm/activities/read',{
        method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
        body:JSON.stringify({revision,count}),signal:AbortSignal.timeout(10000)
      });
      return response.ok;
    },
    async flush() {
      while (pending || inFlight) {
        if (!await save()) return false;
      }
      return !blocked && !saving;
    },
    getItem(key) {
      return allowed.has(key) ? state[key] ?? null : localStorage.getItem(key);
    },
    setItem(key,value) {
      if (!allowed.has(key)) {
        if (key !== 'tracto_before_tabidoo_leads') localStorage.setItem(key,value);
        return;
      }
      const next = String(value);
      if (state[key]===next) return;
      state[key]=next;
      if (starting) return;
      if (key==='tracto_demo_leads') queueMicrotask(()=>window.TractoMarketMap?.capture());
      pending=true;
      if (!blocked) {
        showSlowSave();
        schedule(200);
      }
    }
  };

  function saveNotice(message='', failed=false) {
    if (window.TractoNotifications) window.TractoNotifications.save(message,failed);
    else if (failed || !message || !status.textContent) status.textContent=message;
  }

  function showSlowSave() {
    if (saveProgressTimer!==undefined) return;
    saveProgressTimer = setTimeout(()=>{
      saveProgressTimer = undefined;
      if (pending || saving) saveNotice('Spremanje izmjena…');
    },600);
  }

  function clearSaveProgress() {
    clearTimeout(saveProgressTimer);
    saveProgressTimer = undefined;
  }

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(save,delay);
  }

  function save() {
    if (inFlight) return inFlight;
    if (saving || blocked) return Promise.resolve(false);
    if (!pending) return Promise.resolve(true);
    clearTimeout(timer);
    inFlight=savePending();
    return inFlight;
  }

  async function savePending() {
    saving=true;
    pending=false;
    const imports=pendingImports.splice(0);
    let failure = 'Izmjene još nisu spremljene. CRM će pokušati ponovno.';
    try {
      const result = await fetch(endpoint,{method:'PUT',cache:'no-store',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision,state,...(imports.length?{imports}:{})})});
      if (result.status===409) {
        blocked=true;
        failure='Na drugom uređaju spremljene su novije izmjene. U korisničkom računu preuzmi kopiju prije ponovnog učitavanja.';
      }
      if ([401,403,413].includes(result.status)) {
        blocked=true;
        failure='Poslužitelj nije prihvatio izmjene. U korisničkom računu preuzmi kopiju prije ponovne prijave ili učitavanja.';
      }
      if (!result.ok) throw new Error(failure);
      ({revision} = await result.json());
      window.dispatchEvent(new Event('crm-saved'));
      if (!pending) {
        clearSaveProgress();
        saveNotice();
      }
      return true;
    } catch {
      pendingImports.unshift(...imports);
      pending=true;
      clearSaveProgress();
      saveNotice(failure,true);
      return false;
    } finally {
      inFlight=undefined;
      saving=false;
      if (pending && !blocked) schedule(3000);
    }
  }

  function download(file) {
    const url = URL.createObjectURL(file);
    const link = Object.assign(document.createElement('a'),{href:url,download:'tracto-crm-kopija.json'});
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  async function exportCopy(button) {
    if (exporting) return;
    const language = window.TractoCrmLanguage;
    const feedback = button.closest('[data-crm-export-controls]').querySelector('[role="status"]');
    exporting = true;
    button.disabled = true;
    try {
      if (button.dataset.crmExport === 'saved' && !pending && !saving && !blocked) {
        language.setText(feedback,'Priprema JSON kopije…');
        try {
          const response = await fetch('/api/crm/exports', {
            method:'POST', cache:'no-store', signal:AbortSignal.timeout(8000),
          });
          if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
            download(await response.blob());
            language.setText(feedback,'JSON kopija iz baze je pripremljena.');
            return;
          }
        } catch {
          // Keep the browser copy available if the server cannot deliver the export.
        }
      }
      download(new Blob([JSON.stringify({format:'tracto-crm-v1',state})],{type:'application/json'}));
      language.setText(feedback,'Pripremljena je kopija iz preglednika. Taj izvoz nije evidentiran na serveru.');
    } finally {
      button.disabled = false;
      exporting = false;
    }
  }

  const exportTypes = new Map([['orders','Narudžbe'],['quotes','Ponude'],['catalog','Katalog artikala'],['partners','Partneri']]);
  const exportDate = new Intl.DateTimeFormat('hr-HR', {dateStyle:'short',timeStyle:'medium'});
  async function loadExportHistory(button) {
    if (button.disabled || window.crmCanManageAccounts !== true) return;
    const language = window.TractoCrmLanguage;
    const section = button.closest('[data-crm-export-history]');
    const feedback = section.querySelector('[role="status"]');
    const table = section.querySelector('table');
    button.disabled = true;
    language.setText(feedback,'Učitavanje povijesti izvoza…');
    try {
      const response = await fetch('/api/admin/crm-exports', {cache:'no-store'});
      if (response.status === 401 || response.status === 403) {
        language.setText(feedback,'Za pregled povijesti prijavi se kao super administrator.');
        return;
      }
      if (!response.ok) throw new Error('Export history unavailable');
      const {exports} = await response.json();
      const rows = exports.map(entry => {
        const row = document.createElement('tr');
        const type = exportTypes.get(entry.kind) ?? 'CRM kopija';
        const values = [exportDate.format(entry.occurredAt),entry.actorName,type,
          entry.format?.toUpperCase()||'JSON',entry.rowCount??'—',entry.revision??'—'];
        for (const [index,value] of values.entries()) {
          const cell = document.createElement('td');
          if (index === 2) language.setText(cell,value);
          else cell.textContent = value;
          row.append(cell);
        }
        return row;
      });
      table.tBodies[0].replaceChildren(...rows);
      table.hidden = !rows.length;
      language.setText(feedback,rows.length ? '' : 'Još nema evidentiranih izvoza.');
      language.setText(button,'Osvježi povijest');
    } catch {
      language.setText(feedback,'Povijest se nije mogla učitati. Pokušaj ponovno.');
    } finally {
      button.disabled = false;
    }
  }

  function historyPanel() {
    if (window.crmCanManageAccounts !== true) return '';
    const language = window.TractoCrmLanguage;
    return `<section class="card partner-card-section crm-export-panel" aria-labelledby="crm-export-history-title"
      data-crm-export-history ${language.region()}>
      <h2 id="crm-export-history-title">${language.span('Povijest izvoza')}</h2>
      <p>${language.span('Posljednjih 50 evidentiranih izvoza. Broj redaka za izvještaje dolazi iz preglednika.')}</p>
      <button type="button" class="btn soft" data-crm-export-history-load ${language.textMarker('Učitaj povijest')}>${language.text('Učitaj povijest')}</button>
      <p class="crm-export-feedback" role="status"></p>
      <div class="tablewrap"><table hidden aria-labelledby="crm-export-history-title">
        <thead><tr>${['Vrijeme','Korisnik','Vrsta','Format','Redaka','Revizija baze']
          .map(label=>`<th scope="col">${language.span(label)}</th>`).join('')}</tr></thead>
        <tbody></tbody>
      </table></div>
    </section>`;
  }

  window.TractoExports = {
    historyPanel,
    accountActions() {
      const language = window.TractoCrmLanguage;
      return `<section class="crm-account-data" data-crm-export-controls ${language.region()}>
        <h3>${language.span('CRM podaci')}</h3>
        <button type="button" class="btn soft full" data-crm-export="saved">${language.span('Preuzmi kopiju CRM podataka')}</button>
        <p class="crm-export-feedback" role="status"></p>
        <label class="field" for="cloud-import">${language.span('Uvezi kopiju stare verzije')}</label>
        <input id="cloud-import" type="file" accept=".json,application/json" aria-describedby="crm-account-import-feedback">
        <p id="crm-account-import-feedback" class="crm-export-feedback" role="status"></p>
      </section>`;
    },
    panel() {
      const language = window.TractoCrmLanguage;
      return `<section class="card partner-card-section crm-export-panel" aria-labelledby="crm-export-title" data-crm-export-controls ${language.region()}>
        <h2 id="crm-export-title">${language.span('Kopije CRM podataka')}</h2>
        <p>${language.span('JSON kopija obuhvaća poslovne podatke cijelog radnog prostora.')}</p>
        <div class="crm-export-actions">
          <button type="button" class="btn blue" data-crm-export="saved">${language.span('Preuzmi JSON kopiju')}</button>
          <button type="button" class="btn soft" data-crm-export="browser" aria-describedby="crm-browser-copy-help">${language.span('Kopija iz preglednika')}</button>
        </div>
        <p id="crm-browser-copy-help">${language.span('Kopiju iz preglednika koristi za nespremljene izmjene ili kad server nije dostupan.')}</p>
        <p class="crm-export-feedback" role="status"></p>
      </section>${historyPanel()}`;
    },
  };

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-crm-export], [data-crm-export-history-load]');
    if (!button) return;
    return button.dataset.crmExport ? exportCopy(button) : loadExportHistory(button);
  });
  const importMessages = new Set([
    'Kopija je prevelika.',
    'Datoteka nije valjana TRACTO CRM kopija.',
    'Cloud već sadrži novije izmjene.',
    'Uvoz nije spremljen. Provjeri je li cloud baza još prazna.',
  ]);
  document.addEventListener('change',async event => {
    if (event.target.id!=='cloud-import') return;
    const language = window.TractoCrmLanguage;
    const feedback = document.querySelector('#crm-account-import-feedback');
    const file=event.target.files?.[0];
    event.target.value='';
    if (!file) return;
    if (revision || pending || saving) {
      language.setText(feedback,'Uvoz je dostupan samo prije prvog spremanja u novu cloud bazu.');
      return;
    }
    try {
      if (file.size>7_000_000) throw new Error('Kopija je prevelika.');
      const copy=JSON.parse(await file.text());
      if (copy.format!=='tracto-crm-v1' || !copy.state || !Object.keys(copy.state).length ||
          Object.entries(copy.state).some(([key,value])=>!allowed.has(key)||typeof value!=='string')) {
        throw new Error('Datoteka nije valjana TRACTO CRM kopija.');
      }
      if (revision || pending || saving) throw new Error('Cloud već sadrži novije izmjene.');
      const candidate={...state,...copy.state};
      saving=true;
      const result=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision,state:candidate})});
      if (!result.ok) throw new Error('Uvoz nije spremljen. Provjeri je li cloud baza još prazna.');
      ({revision}=await result.json());
      location.reload();
    } catch (error) {
      const message = error instanceof SyntaxError ? 'Datoteka nije valjana TRACTO CRM kopija.'
        : importMessages.has(error.message) ? error.message : 'Uvoz nije dovršen. Pokušaj ponovno.';
      language.setText(feedback,message);
    } finally {
      saving=false;
      if (pending && !blocked) schedule(200);
    }
  });

  addEventListener('beforeunload',event=>{
    if (!pending && !saving) return;
    event.preventDefault();
    event.returnValue='';
  });

  async function start() {
    status.textContent = bootText('Učitavanje CRM-a…');
    try {
      const result=await fetch(endpoint,{cache:'no-store'});
      if (result.status===401) {
        status.textContent=bootText('Za pristup CRM-u potrebna je prijava.');
        const login = document.querySelector('#cloud-login');
        login.textContent = bootText('Prijavi se');
        login.hidden=false;
        return;
      }
      if (result.status===403) {
        status.textContent=bootText('Ovaj račun nema pristup CRM-u.');
        const login = document.querySelector('#cloud-login');
        login.textContent = bootText('Prijavi se');
        login.hidden=false;
        return;
      }
      if (!result.ok) throw new Error(bootText('CRM se trenutačno ne može učitati.'));
      const loaded = await result.json();
      ({state,revision}=loaded);
      window.crmReadActivities=loaded.readActivities||0;
      window.crmIsAdmin=loaded.isAdmin===true;
      window.crmCanManageAccounts=loaded.canManageAccounts===true;
      window.crmERacuniConfigured=loaded.eracuniCheckConfigured===true;
      window.crmERacuniCatalogConfigured=loaded.eracuniCatalogConfigured===true;
      window.crmAutoImages=loaded.autoImages===true;
      window.crmCatalogMedia=new Map();
      for (const file of loaded.catalogMedia || []) {
        if (!window.crmCatalogMedia.has(file.sku)) window.crmCatalogMedia.set(file.sku,[]);
        window.crmCatalogMedia.get(file.sku).push(file);
      }
      window.crmCartScope=loaded.cartScope;
      window.crmAccount=loaded.account;
      window.crmGoogleSsoConfigured=loaded.googleSsoConfigured===true;
      window.crmGoogleSsoLinked=loaded.googleSsoLinked===true;
      window.crmSellerNames=loaded.sellerNames || {};
      window.crmSalesProfiles=loaded.salesProfiles;
      window.crmBuildInfo=loaded.buildInfo;
      window.crmStaging=loaded.staging===true;
      window.crmDemo=loaded.demo;
      if (!/^#crm(?:\/|$)/.test(location.hash)) history.replaceState(null,'','#crm');
      const sources=document.querySelector('#cloud-scripts').dataset.scripts.split(' ')
        .filter(src=>src&&(loaded.bundledCatalog!==false||src.split('?')[0]!=='catalog-data.js'));
      for(const src of sources){
        const preload=document.createElement('link');
        preload.rel='preload';
        preload.as='script';
        preload.href=src;
        document.head.append(preload);
      }
      for (const src of sources) {
        await new Promise((resolve,reject)=>{
          const script=Object.assign(document.createElement('script'),{src,onload:resolve,onerror:reject});
          document.body.append(script);
        });
      }
      starting=false;
      window.crmBooting=false;
      status.textContent='';
      window.TractoMarketMap?.capture();
      render();
    } catch (error) {
      console.error("TRACTO CRM startup:", error);
      window.crmBooting=false;
      status.textContent=bootText('CRM se ne može učitati. Detalji:')+' '+(error?.message || String(error));
    }
  }
  void start();
})();
