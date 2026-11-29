/* Legacy CRM views use this store synchronously after the private cloud snapshot loads. */
(() => {
  const allowed = new Set([
    'tracto_crm_products_v1','tracto_demo_leads','tracto_demo_orders','tracto_demo_activities','tracto_demo_rules',
    'tracto_company_dashboard_v1','tracto_sales_documents_v1','tracto_general_base_checks_v1',
    'tracto_requests','tracto_tabidoo_version','tracto_crm_qualification_v1','tracto_crm_campaigns_v1','tracto_crm_market_history_v1'
  ]);
  const endpoint = '/api/crm/state';
  const status = document.querySelector('#cloud-status');
  const tools = document.querySelector('#cloud-tools');
  let state = {};
  let revision = 0;
  let pending = false;
  let saving = false;
  let blocked = false;
  let starting = true;
  window.crmBooting=true;
  let timer;
  let inFlight;

  window.crmStore = {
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
        status.textContent='Spremanje u oblak…';
        schedule(200);
      }
    }
  };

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
    try {
      const result = await fetch(endpoint,{method:'PUT',cache:'no-store',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision,state})});
      if (result.status===409) {
        blocked=true;
        throw new Error('Na drugom uređaju spremljene su novije izmjene. Preuzmi kopiju ovih izmjena prije ponovnog učitavanja.');
      }
      if ([401,403,413].includes(result.status)) {
        blocked=true;
        throw new Error('Cloud nije prihvatio spremanje. Preuzmi kopiju prije ponovne prijave ili učitavanja.');
      }
      if (!result.ok) throw new Error('Cloud trenutačno nije dostupan. Pokušat ćemo ponovno.');
      ({revision} = await result.json());
      status.textContent=pending?'Spremanje u oblak…':'Spremljeno u oblaku';
      return true;
    } catch (error) {
      pending=true;
      status.textContent=error.message;
      return false;
    } finally {
      inFlight=undefined;
      saving=false;
      if (pending && !blocked) schedule(3000);
    }
  }

  function download() {
    const file = new Blob([JSON.stringify({format:'tracto-crm-v1',state})],{type:'application/json'});
    const url = URL.createObjectURL(file);
    const link = Object.assign(document.createElement('a'),{href:url,download:'tracto-crm-kopija.json'});
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  document.querySelector('#cloud-export').addEventListener('click',download);
  document.querySelector('#cloud-import').addEventListener('change',async event => {
    const file=event.target.files?.[0];
    event.target.value='';
    if (!file) return;
    if (revision || pending || saving) {
      status.textContent='Uvoz je dostupan samo prije prvog spremanja u novu cloud bazu.';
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
      status.textContent=error.message;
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
    try {
      const result=await fetch(endpoint,{cache:'no-store'});
      if (result.status===401) {
        status.textContent='Za pristup cloud CRM-u potrebna je prijava.';
        document.querySelector('#cloud-login').hidden=false;
        return;
      }
      if (result.status===403) {
        status.textContent='Ovaj CRM radni prostor dostupan je administratoru.';
        document.querySelector('#cloud-login').hidden=false;
        return;
      }
      if (!result.ok) throw new Error('Cloud CRM trenutačno se ne može učitati.');
      const loaded = await result.json();
      ({state,revision}=loaded);
      window.crmIsAdmin=loaded.isAdmin===true;
      window.crmCanManageAccounts=loaded.canManageAccounts===true;
      window.crmERacuniConfigured=loaded.eracuniCheckConfigured===true;
      window.crmAccount=loaded.account;
      if (!/^#crm(?:\/|$)/.test(location.hash)) history.replaceState(null,'','#crm');
      const sources=document.querySelector('#cloud-scripts').dataset.scripts.split(' ').filter(Boolean);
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
      window.TractoMarketMap?.capture();
      render();
      tools.hidden=false;
      if (!pending) status.textContent=revision?'Spremljeno u oblaku':'Cloud je spreman';
    } catch (error) {
      console.error("TRACTO CRM startup:", error);
      window.crmBooting=false;
      status.textContent='CRM se ne može učitati. Detalji: '+(error?.message || String(error));
    }
  }
  void start();
})();
