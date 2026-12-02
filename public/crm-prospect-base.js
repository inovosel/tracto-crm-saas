/* Market research stays separate from the CRM pipeline and contact directory. */
(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const route = '#crm/general-base';
  const distributorsRoute = '#crm/general-base/distributors';
  const isDistributorView = () => location.hash === distributorsRoute;
  const isBaseRoute = () => location.hash === route || isDistributorView();
  const storageKey = 'tracto_general_base_checks_v1';
  const programs = window.TractoCustomerGroups.groups;
  const state = {view: 'review', program: '', country: '', activity: '', query: '', page: 1, message: '', layout: 'list'};
  const distributorState = {program: '', country: '', activity: '', role: '', query: '', page: 1, layout: 'list'};
  const countries = [['HR', 'Hrvatska'], ['SI', 'Slovenija'], ['BA', 'Bosna i Hercegovina'], ['RS', 'Srbija'], ['ME', 'Crna Gora']];
  const regionNames = new Intl.DisplayNames(['hr'], {type: 'region'});
  const countryName = code => code ? regionNames.of(code) : 'Država za provjeru';
  const brandNames = {auto: 'TRACLAB', parts: 'SPARE PARTS', horeca: 'TRACLEAN', cloth: 'SHINE ART'};
  const distributorChannels = {
    'Deterdženti za autopraonice': {brands: ['auto', 'cloth'], direct: true},
    'Deterdženti za HoReCa': {brands: ['horeca', 'cloth'], direct: true},
    'Oprema i inventar za HoReCa': {brands: ['horeca', 'cloth'], direct: true},
    'Dijelovi i oprema za autopraonice': {brands: ['parts', 'auto'], direct: true},
    'Visokotlačni perači (miniwashevi)': {brands: ['parts', 'auto'], direct: true},
    'Usisavači': {brands: ['parts', 'cloth'], direct: true},
    'Krpe i pribor za čišćenje': {brands: ['cloth'], direct: true},
    'Prodaja sustava za autopraonice': {brands: ['auto', 'parts'], direct: true},
    'Montaža i servis autopraonica': {brands: ['parts', 'auto'], direct: true},
    'Rezervni dijelovi za autopraonice': {brands: ['parts'], direct: true},
    'Profesionalni kuhinjski uređaji': {brands: ['horeca'], direct: true},
    'Veleprodaja mikrofibre i pribora': {brands: ['cloth'], direct: true},
    'Autodijelovi i oprema za servise': {brands: ['auto', 'parts', 'cloth'], direct: false},
    'Papirnati asortiman': {brands: ['cloth', 'horeca'], direct: false},
    'Uredski materijal': {brands: ['cloth'], direct: false},
    'Hrana i piće za HoReCa': {brands: ['horeca'], direct: false}
  };
  const pageSize = 30;
  const washActivities = [
    'Autopraonice', 'Samoposlužne autopraonice', 'Ručne autopraonice',
    'Automatske autopraonice', 'Tunelske autopraonice', 'Auto detailing',
    'Pranje kamiona i autobusa', 'Mobilno pranje vozila'
  ];
  const legacyLocationTypes = washActivities.slice(0, 2);
  let registry = null;
  let registryLoading = false;
  let unavailableSources = [];
  let europe = null;
  let europeLoading = false;
  let europeUnavailable = false;
  let mapRows = [];
  const leadTargets = [];
  const pendingWrites = new WeakMap();
  const leadStorageKey = 'tracto_demo_leads';

  async function loadDataset(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Izvor nije dostupan.');
    const data = await response.json();
    if (!Array.isArray(data.companies) || !Array.isArray(data.sources)) {
      throw new Error('Popis firmi nije ispravan.');
    }
    return data;
  }

  function loadEurope() {
    if (europe || europeLoading || europeUnavailable) return;
    europeLoading = true;
    loadDataset('crm-distributors-europe.json?v=1').then(data => {
      europe = data;
    }).catch(() => {
      europeUnavailable = true;
    }).finally(() => {
      europeLoading = false;
      if (isDistributorView()) crmRequestRender();
    });
  }

  function loadRegistry() {
    if (registry || registryLoading) return;
    registryLoading = true;
    const files = [
      ['javni registri', 'crm-prospect-registry.json?v=1'],
      ['web izvori', 'crm-prospect-web.json?v=2'],
      ['OpenStreetMap', 'crm-prospect-osm.json?v=2'],
      ['OpenStreetMap · SI/BA/RS', 'crm-prospect-regional-osm.json?v=1'],
      ['dodatne lokacije · OpenStreetMap', 'crm-prospect-wash-osm-extra.json?v=1'],
      ['lokacije operatera', 'crm-prospect-wash-web.json?v=5'],
      ['dodatne praonice · OpenStreetMap', 'crm-prospect-wash-more.json?v=1']
    ];
    Promise.allSettled(files.map(([, path]) => loadDataset(path))).then(results => {
      registry = {sources: [], companies: []};
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          registry.sources.push(...result.value.sources);
            const companies = files[index][0] === 'web izvori' ? result.value.companies.map(company => ({
              ...company, salesChannels: activityLabels(company.activity).filter(label => Object.hasOwn(distributorChannels, label))
            })) : result.value.companies;
            registry.companies.push(...companies);
        } else {
          unavailableSources.push(files[index][0]);
        }
      });
      registryLoading = false;
      if (isBaseRoute()) crmRequestRender();
    });
  }

  const columns = ['drzava', 'id', 'naziv', 'mjesto', 'grupe', 'aktivan', 'blokada', 'provjereno', 'izvor'];
  const normalizedText=new Map();
  function normalize(value) {
    const input=String(value??'');
    if(normalizedText.has(input))return normalizedText.get(input);
    const normalized=input.normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('hr').trim().replace(/\s+/g,' ');
    if(normalizedText.size>=30000)normalizedText.clear();
    normalizedText.set(input,normalized);
    return normalized;
  }
  const nameKey = value => normalize(value)
    .replace(/(?:^|[\s,])(?:j[. ]*d[. ]*o[. ]*o|d[. ]*o[. ]*o|d[. ]*d|d[. ]*n[. ]*o|k[. ]*d)[. ]*$/u, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
  const idKey = (country, id) => country && id ? country + ':' + id : '';
  const companyNames = company => [...new Set([company.name, ...(company.aliases || [])].map(nameKey).filter(Boolean))];
  const today = () => TractoPurchasePriority.today();

  function suggestPrograms(record) {
    const tags = [record.segment, record.customerGroup, ...(record.sourceSegments || [])];
    const activity = normalize(tags.join(' '));
    const matches = new Set();
    if (Object.hasOwn(programs, record.program)) matches.add(record.program);
    if (/praonic|\bpraonica\b|detailing|salon|vulkaniz|auto servis|\bservis\b|transport|benzinsk|voznim parkom/.test(activity)) matches.add('auto');
    if (/autopraonic|\bpraonica\b|visokotlac|servis pump|\bservis\b|auto servis/.test(activity)) matches.add('parts');
    if (/horeca|hotel|restoran|ugostitelj|catering|ciscenj|praonic\w* rublja/.test(activity)) matches.add('horeca');
    if (/praonic|detailing|salon|servis|vulkaniz|horeca|hotel|restoran|ugostitelj|ciscenj|trgovin|industrij|komunaln/.test(activity)) matches.add('cloth');
    return [...matches];
  }

  const activityNames = {
    praonica: 'Autopraonice',
    autopraonica: 'Autopraonice',
    detailing: 'Auto detailing',
    autodetailing: 'Auto detailing',
    servis: 'Servis i njega vozila',
    salon: 'Saloni vozila',
    vulkanizacija: 'Vulkanizacija',
    transport: 'Cestovni prijevoz',
    benzinska: 'Benzinske postaje',
    trgovina: 'Trgovina',
    'horeca kupci': 'Ugostiteljstvo i smještaj',
    'horeca distributeri': 'HoReCa distributeri'
  };

  window.TractoBaseActivityGroups = [
    ['Pranje vozila i ostale djelatnosti', [...washActivities,...Object.values(activityNames)]],
    ['Potencijalni distributeri', Object.keys(distributorChannels)]
  ];

  function activityLabels(activity) {
    const labels = String(activity || '').split(/[,/]/u)
      .map(value => value.split('·')[0].trim())
      .filter(value => value && normalize(value) !== 'nije uneseno')
      .map(value => {
        const key = normalize(value);
        return Object.hasOwn(activityNames, key) ? activityNames[key] : value;
      });
    return labels.length ? [...new Set(labels)] : ['Bez podatka o djelatnosti'];
  }

  function companyRecord(record, source) {
    const territory = TractoRegions.territory(record);
    const country = record.country || TractoRegions.entries.find(region => region.id === territory)?.country || '';
    const id = String(source?.OIB || record.oib || '').replace(/\D/g, '');
    const activity = record.sourceSegments?.join(', ') || record.segment || '';
    return {
      country, id, name: record.name, city: record.region === 'Nije uneseno' ? '' : record.region,
      programs: suggestPrograms(record), activity, aliases: record.generalBaseSource?.name ? [record.generalBaseSource.name] : [],
      priority:record.priority,territoryId:record.territoryId,marketStatus:record.generalBaseReview?.label||({lead:'Potencijalni kupac',customer:'Kupac',contact:'Kontakt'})[crmStage(record)],
      email:record.email, phone:record.phone,
      reviewed:Boolean(record.generalBaseReview),
      origin: 'Tabidoo / CRM'
    };
  }

  const emptyExtraCompanies=[];
  let baseCache;
  function buildBase(extraCompanies = emptyExtraCompanies) {
    const dependencies=[
      crmStore.getItem(leadStorageKey),crmStore.getItem('tracto_demo_orders'),
      crmStore.getItem(storageKey),leads,orders,registry,extraCompanies,today(),window.TRACTO_TABIDOO
    ];
    if(baseCache && dependencies.every((value,index)=>value===baseCache.dependencies[index])) return baseCache.value;

    const source = window.TRACTO_TABIDOO || {partners: [], branches: []};
    const rawById = new Map(source.partners.map(partner => [String(partner.id), partner.raw]));
    const customerNames = new Set();
    const customerIds = new Set();
    const recordById = new Map(leads.map(record => [String(record.id), record]));
    for (const branch of source.branches) {
      if (['kupuje sve', 'kupuje dio'].includes(normalize(branch.raw.Stat))) {
        customerNames.add(nameKey(branch.raw['Partneri (Naziv poduzeća)']));
        customerNames.add(nameKey(rawById.get(String(branch.partnerId))?.['Naziv poduzeća']));
      }
    }
    for (const order of orders) {
      if (!TractoCRM.isPurchase(order)) continue;
      customerNames.add(nameKey(order.customer));
      customerNames.add(nameKey(recordById.get(String(order.customerId))?.name));
    }
    const rows = leads.map(record => {
      const company = companyRecord(record, rawById.get(String(record.tabidooId)));
      if (crmStage(record) === 'customer' ||
          record.sourceStatuses?.some(status => ['kupuje sve', 'kupuje dio'].includes(normalize(status))) ||
          customerNames.has(nameKey(company.name))) {
        customerNames.add(nameKey(company.name));
        if (company.id) customerIds.add(company.id);
      }
      return company;
    });
    customerNames.delete('');
    const sourceLabels = new Map((registry?.sources || []).map(source => [source.id, source.label]));
    for (const company of registry?.companies || []) {
      rows.push({...company, origin: sourceLabels.get(company.source)});
    }
    for (const company of extraCompanies) rows.push({...company});
    const isCustomer = company => companyNames(company).some(name => customerNames.has(name)) || customerIds.has(company.id);
    // A known operator can also appear under its car wash or storefront name.
    const companiesWithAliases = rows.filter(company => company.aliases?.length);
    let previousNameCount;
    do {
      previousNameCount = customerNames.size;
      for (const company of companiesWithAliases) {
        if (!isCustomer(company)) continue;
        for (const name of companyNames(company)) customerNames.add(name);
      }
    } while (customerNames.size > previousNameCount);

    const imports = readStore(storageKey, []);
    const importedRows = Array.isArray(imports) ? imports : [];
    const importedById = new Map(importedRows.map(company => [idKey(company.country, company.id), company]));
    const importedByTaxId = new Map(importedRows.map(company => [company.id, company]));
    const importedByName = new Map(importedRows.map(company => [nameKey(company.name), company]));
    const importedDetails = new Map();
    const candidates = new Set();
    const candidatesById = new Map();
    const candidatesByName = new Map();
    for (const company of rows) {
      const keys = companyNames(company);
      if (!keys.length || isCustomer(company) || !company.programs.length) continue;
      const imported = importedById.get(idKey(company.country, company.id)) ||
        importedByTaxId.get(company.id) || keys.map(key => importedByName.get(key)).find(Boolean);
      if (imported) {
        const details = importedDetails.get(imported) || [];
        details.push(company);
        importedDetails.set(imported, details);
        continue;
      }
      const previous = candidatesById.get(company.id) || keys
        .map(key => candidatesByName.get(company.country + ':' + key) || candidatesByName.get(':' + key))
        .find(Boolean);
      const entry = previous || company;
      if (previous) {
        previous.programs = [...new Set([...previous.programs, ...company.programs])];
        previous.id ||= company.id;
        previous.country ||= company.country;
        previous.city ||= company.city;
        previous.priority ||= company.priority;
        previous.territoryId ||= company.territoryId;
        previous.marketStatus ||= company.marketStatus;
        previous.reviewed ||= company.reviewed;
        previous.email ||= company.email;
        previous.phone ||= company.phone;
        previous.distributorSite ||= company.distributorSite;
        if (company.roles?.length) previous.roles = [...new Set([...(previous.roles || []), ...company.roles])];
        previous.references = mergeReferences([previous, company]);
        if (company.locations?.length) previous.locations = mergeLocations([previous, company]);
        if (company.salesChannels?.length) {
          previous.salesChannels = [...new Set([...(previous.salesChannels || []), ...company.salesChannels])];
        }
        previous.aliases = [...new Set([...(previous.aliases || []), company.name, ...(company.aliases || [])])]
          .filter(name => name !== previous.name);
        if (company.activity && company.activity !== previous.activity) {
          previous.activity = [previous.activity, company.activity].filter(Boolean).join(' / ');
        }
      }
      candidates.add(entry);
      if (company.id) candidatesById.set(company.id, entry);
      for (const key of keys) candidatesByName.set(entry.country + ':' + key, entry);
    }

    const verified = [];
    const review = [...candidates];
    for (const company of importedRows) {
      if (isCustomer(company) || !company.active || company.blocked || !company.programs.length) continue;
      const details = importedDetails.get(company) || [];
      const processedContact = details.find(row => row.reviewed);
      const activity = [company.activity, ...details.map(row => row.activity)].filter(Boolean).join(' / ');
      const relatedPrograms = details.filter(row => row.references?.length).flatMap(row => row.programs);
      const entry = {...company, activity, references: mergeReferences(details),
        reviewed: Boolean(processedContact),
        marketStatus: processedContact?.marketStatus,
        email: company.email || details.find(row=>row.email)?.email,
        phone: company.phone || details.find(row=>row.phone)?.phone,
        locations: mergeLocations(details),
        distributorSite: details.find(row => row.distributorSite)?.distributorSite,
        roles: [...new Set(details.flatMap(row => row.roles || []))],
        salesChannels: [...new Set(details.flatMap(row => row.salesChannels || []))],
        programs: [...new Set([...company.programs, ...relatedPrograms])]};
      if (company.checked === today()) verified.push(entry);
      else review.push(entry);
    }
    const processed = [...review, ...verified].filter(company => company.reviewed);
    const value={verified,review,processed};
    baseCache={dependencies,value};
    return value;
  }

  function mergeReferences(companies) {
    return [...new Map(companies.flatMap(company => company.references || [])
      .map(reference => [reference.url, reference])).values()];
  }

  function mergeLocations(companies) {
    const locations = new Map();
    for (const location of companies.flatMap(company => company.locations || [])) {
      const previous = locations.get(location.key);
      const types = [...new Set([...(previous?.types || []), ...(location.types || legacyLocationTypes)])];
      locations.set(location.key, {...location, types});
    }
    return [...locations.values()];
  }

  function locationsFor(company, activity) {
    const locations = company.locations || [];
    return activity ? locations.filter(location =>
      (location.types || legacyLocationTypes).some(type => normalize(type) === activity)
    ) : locations;
  }

  function sourceLink(url, label) {
    return /^https:\/\//i.test(url || '')
      ? ui`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`
      : esc(label || '');
  }

  function leadTarget(company, location) {
    return leadTargets.push({company, location}) - 1;
  }

  function leadButton(company, location, label, className = 'companylink') {
    return ui`<button type="button" class="${className}" data-base-lead="${leadTarget(company, location)}">${esc(label)}</button>`;
  }

  function openBaseCall(targetId) {
    const target = leadTargets[targetId];
    if (!target) return;
    const {company,location} = target;
    const key = 'base:'+company.country+':'+(company.id||nameKey(company.name)+':'+nameKey(company.city));
    crmLogDirectoryCall({key,name:company.name,phone:location?.phone||company.phone||company.distributorSite?.phone});
  }

  function baseContactActions(targetId) {
    const target = leadTargets[targetId];
    if (!target) return '';
    const {company,location} = target;
    return ui`<div class="buttons">
      <button type="button" class="btn soft small" data-base-call="${targetId}">Zabilježi poziv</button>
      ${crmGmailLink(location?.email || company.email || company.distributorSite?.email,undefined,undefined,true)}
    </div>`;
  }

  function matchingRecords(records, company, name = company.name, taxId = '') {
    const partners = new Map((window.TRACTO_TABIDOO?.partners || [])
      .map(partner => [String(partner.id), partner.raw]));
    const names = new Set([...companyNames(company), nameKey(name)]);
    const ids = [company.id, taxId].filter(Boolean);
    return records.filter(record => {
      const crmCompany = companyRecord(record, partners.get(String(record.tabidooId)));
      if (company.country && crmCompany.country && company.country !== crmCompany.country) return false;
      return (crmCompany.id && ids.includes(crmCompany.id)) || names.has(nameKey(record.name)) ||
        companyNames(company).includes(nameKey(record.generalBaseSource?.name));
    });
  }

  function openProspect(targetId) {
    const target = leadTargets[targetId];
    if (!target) return;
    const {company, location: place} = target;
    const current = readStore(leadStorageKey, leads);
    const matches = matchingRecords(current, company);
    if (matches.length > 1) {
      toast(t("Više postojećih CRM zapisa odgovara ovoj firmi. Provjerite ih u imeniku."));
      return;
    }
    const existing = matches[0];
    if (existing && crmStage(existing) !== 'contact') {
      leads = current;
      detail(existing.id);
      return;
    }
    const types = place?.types || activityLabels(company.activity);
    const program = existing?.program || company.programs[0];
    const groups = Object.values(programs[program]?.sections || {}).flat();
    const group = existing?.customerGroup || [...types, 'Autopraonice']
      .find(label => groups.includes(label) && (label !== 'Autopraonice' || types.some(type => washActivities.includes(type))));
    openOverlay(t("Dodaj u potencijalne kupce"), ui`<form id="base-lead-form" data-target="${targetId}">
      <p class="note">${existing ? t('Postojeći kontakt iz imenika prebacit će se u prodajni lijevak. Njegova povijest ostaje na kartici.') : t('Dopunite ono što ste saznali o firmi i spremite je u prodajni lijevak.')}</p>
      <fieldset class="crm-import-fields" data-base-write-fields aria-label="Podaci o potencijalnom kupcu">
      <label class="field">Naziv tvrtke<input name="name" required maxlength="160" value="${esc(existing?.name || company.name)}"></label>
      <label class="field">Kontakt osoba<input name="person" maxlength="150" value="${esc(existing?.person)}"></label>
      <label class="field">Telefon<input name="phone" type="tel" maxlength="50" value="${esc(existing?.phone)}"></label>
      <label class="field">E-mail<input name="email" type="email" maxlength="150" value="${esc(existing?.email)}"></label>
      <label class="field">Grad / mjesto<input name="region" maxlength="100" value="${esc(company.distributorSite?.city || company.city || existing?.region)}"></label>
      ${crmRegionFields(existing?.territoryId || '')}
      <label class="field">Poslovna adresa<input name="businessAddress" maxlength="180" value="${esc(existing?.businessAddress)}"></label>
      <label class="field">OIB / identifikacijski broj<input name="oib" maxlength="25" value="${esc(existing?.oib || company.id)}"></label>
      ${crmGroupFields(false, program, group, false)}
      ${crmLeadProfileFields({...existing,program,businessActivities:existing?.businessActivities||company.activity||''})}
      <label class="field">Bilješka prodavatelja<textarea name="note" maxlength="2000" placeholder="Što ste saznali i što je dogovoreno?"></textarea></label>
      ${place ? ui`<p class="note">Odabrana lokacija · ${sourceLink(place.url, place.label)}</p>` : ''}
      </fieldset>
      <p class="base-import-error" role="alert"></p>
      <button type="submit" class="btn blue full">Spremi potencijalnog kupca</button>
    </form>`);
  }

  function saveProspect(target, data) {
    const {company, location: place} = target;
    const profile=crmReadLeadProfile(data);
    const {name, person, phone, email, region, businessAddress, oib, program, customerGroup, territoryId, note} = data;
    if (!name || !Object.hasOwn(programs, program)) throw new Error('Unesite naziv tvrtke i odaberite prodajni program.');
    if (customerGroup && !Object.values(programs[program].sections).flat().includes(customerGroup)) {
      throw new Error('Odaberite skupinu koja pripada prodajnom programu.');
    }
    const current = readStore(leadStorageKey, leads);
    const matches = matchingRecords(current, company, name, oib.replace(/\D/g, ''));
    if (matches.length > 1 || (matches[0] && crmStage(matches[0]) !== 'contact')) {
      throw new Error('Firma već ima odgovarajući zapis u CRM-u. Otvorite ga iz popisa ili provjerite imenik.');
    }
    const existing = matches[0];
    let id = existing?.id ?? Date.now();
    while (!existing && current.some(record => record.id === id)) id++;
    const source = {name: company.name, country: company.country, location: place?.label || '',
      url: place?.url || company.references?.[0]?.url || ''};
    const record = TractoCRM.startLead({
      last: 'Bez kontakta', revenue: 0, qualified: 0, businessActivities: company.activity || '', ...existing, ...profile, id,
      name, person, phone, email, region, businessAddress, oib, program, customerGroup, territoryId,
      country: company.country || existing?.country || '',
      segment: customerGroup || existing?.segment || place?.types?.at(-1) || activityLabels(company.activity)[0],
      generalBaseSource: source
    }, ['Dodano iz Opće baze', source.location, note].filter(Boolean).join(' · '));
    const updated = [record, ...current.filter(entry => entry.id !== id)];
    crmStore.setItem(leadStorageKey, JSON.stringify(updated));
    leads = updated;
  }

  // Accept quoted CSV/TSV including embedded line breaks and escaped quotes.
  function parseTable(input) {
    const content = input.replace(/^\uFEFF/, '');
    const header = content.split(/\r?\n/, 1)[0];
    const delimiter = header.includes('\t') ? '\t' : header.includes(';') ? ';' : ',';
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < content.length; i++) {
      const char = content[i];
      if (char === '"' && quoted && content[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"' && (quoted || !field)) {
        quoted = !quoted;
      } else if (!quoted && char === delimiter) {
        row.push(field.trim());
        field = '';
      } else if (!quoted && (char === '\r' || char === '\n')) {
        row.push(field.trim());
        if (row.some(Boolean)) rows.push(row);
        row = [];
        field = '';
        if (char === '\r' && content[i + 1] === '\n') i++;
      } else {
        field += char;
      }
    }
    if (quoted) throw new Error('Datoteka sadrži nezatvoren navodnik.');
    row.push(field.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }

  function importChecks(input) {
    const [header, ...rows] = parseTable(input);
    const names = header?.map(normalize) || [];
    if (!columns.every(column => names.includes(column))) {
      throw new Error('Datoteka mora sadržavati sve stupce navedene u predlošku.');
    }
    if (!rows.length) throw new Error('Datoteka nema zapisa.');
    const existing = readStore(storageKey, []);
    const merged = new Map((Array.isArray(existing) ? existing : []).map(company => [idKey(company.country, company.id), company]));
    let accepted = 0, rejected = 0;
    for (const row of rows) {
      const get = column => row[names.indexOf(column)] || '';
      const country = get('drzava').toUpperCase();
      const id = get('id').replace(/^(HR|SI)\s*/i, '').trim();
      const name = get('naziv');
      const choices = [...new Set(get('grupe').toLowerCase().split('|').map(value => value.trim()).filter(Boolean))];
      const checked = get('provjereno');
      const origin = get('izvor');
      const active = normalize(get('aktivan'));
      const blocked = normalize(get('blokada'));
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(checked) &&
        new Date(checked).toString() !== 'Invalid Date' &&
        new Date(checked).toISOString().slice(0, 10) === checked && checked <= today();
      if (!/^(HR|SI)$/.test(country) || !/^\d{8,12}$/.test(id) || !name || !origin ||
          !validDate || !['da', 'ne'].includes(active) || !['da', 'ne'].includes(blocked) ||
          (active === 'da' && blocked === 'ne' && !choices.length) ||
          choices.some(value => !Object.hasOwn(programs, value))) {
        rejected++;
        continue;
      }
      const key = idKey(country, id);
      const previous = merged.get(key);
      if (previous && previous.checked > checked) {
        rejected++;
        continue;
      }
      merged.set(key, {
        country, id, name, city: get('mjesto'), programs: choices,
        activity: get('djelatnost') || previous?.activity || '',
        active: active === 'da', blocked: blocked === 'da', checked, origin
      });
      accepted++;
    }
    if (accepted) crmStore.setItem(storageKey, JSON.stringify([...merged.values()]));
    return {accepted, rejected};
  }

  document.addEventListener('crm-list-sort-change',event=>{
    if(event.detail==='general-base')state.page=1;
    if(event.detail==='distributors')distributorState.page=1;
  });

  function rowHtml(company, distributorView = false, locations = company.locations || []) {
    const tags = company.programs.map(program =>
      ui`<span class="base-tag base-tag-${program}">${esc(distributorView ? brandNames[program] : t(programs[program].label))}</span>`
    ).join('');
    const status = company.checked && company.checked === today()
      ? ui`<span class="base-status base-ok">Aktivna · bez blokade</span>`
      : ui`<span class="base-status">Za provjeru</span>`;
    return ui`<tr>
      <td>${leadButton(company, null, company.name)}<small>${esc(company.activity || company.id || '')}</small>${distributorView
        ? ui`<small>${esc(company.roles?.map(t).join(' · ') || t(company.direct ? 'Izravno srodna ponuda' : 'Dopunski prodajni kanal'))}</small>` : ''}</td>
      <td>${esc(distributorView ? t(countryName(company.country)) : company.country || '—')}<small>${esc(company.distributorSite?.city || company.city || '')}</small>${!distributorView && locations.length
        ? ui`<details class="base-locations"><summary>Lokacije (${locations.length})</summary>
          <ul>${locations.map(location => ui`<li>${leadButton(company, location, location.label)} · ${sourceLink(location.url, t('Izvor ↗'))}</li>`).join('')}</ul></details>` : ''}</td>
      <td><div class="base-tags">${tags}</div></td>
      <td>${company.marketStatus?esc(t(company.marketStatus))+ui`<br>`:''}${status}<small>${esc(company.checked || '')}</small></td>
      <td>${esc(company.origin || '')}${(company.references || []).map(({url, label}) => ui`<small>${sourceLink(url, label)}</small>`).join('')}
        <small>${leadButton(company, null, t('Otvori / dodaj u potencijalne kupce'))}</small>
        ${baseContactActions(leadTarget(company,null))}</td>
    </tr>`;
  }

  function pageHtml() {
    const base = buildBase();
    const sourceLinks = (registry?.sources || []).map(source =>
      sourceLink(source.url, source.label) +
        (source.license ? ` (${sourceLink(source.licenseUrl, source.license)})` : '')
    ).join(' · ');
    const registryNote = registryLoading ? 'Učitavanje dodatnih izvora…' : [
      sourceLinks,
      unavailableSources.length ? `Trenutno nedostaju izvori (${esc(unavailableSources.join(', '))}). Osvježite stranicu za ponovni pokušaj.` : ''
    ].filter(Boolean).join(' · ');

    const list = base[state.view];
    const activities = new Map();
    for (const company of [...base.review, ...base.verified]) {
      for (const label of activityLabels(company.activity)) {
        activities.set(normalize(label), label);
      }
    }
    if (state.activity && !activities.has(state.activity)) state.activity = '';
    const activityOptions = [...activities].sort((a, b) => a[1].localeCompare(b[1], 'hr'))
      .map(([value, label]) =>
        ui`<option value="${esc(value)}" ${state.activity === value ? 'selected' : ''}>${esc(t(label))}</option>`
      ).join('');
    const query = normalize(state.query);
    const locationActivity = washActivities.some(label => normalize(label) === state.activity) ? state.activity : '';
    const filtered = list.filter(company =>
      (!state.program || company.programs.includes(state.program)) &&
      (!state.country || company.country === state.country) &&
      (!state.activity || activityLabels(company.activity).some(label => normalize(label) === state.activity)) &&
      (!query || normalize([company.name, company.city, company.id, ...(company.aliases || []),
        ...locationsFor(company, locationActivity).map(location => location.label)].join(' ')).includes(query))
    );
    const date=today();
    const ordered=TractoListSort.sort(filtered.map(company=>({...company,region:company.city,marketStatus:company.marketStatus||(company.checked===date?'Aktivna · bez blokade':'Za provjeru')})),'general-base');
    filtered.splice(0,filtered.length,...ordered);
    if (state.layout === 'map') {
      mapRows = filtered.flatMap(company => locationsFor(company, locationActivity).map(location => ({
        ...location, types: location.types || legacyLocationTypes, company: company.name, country: company.country,
        leadTarget: leadTarget(company, location)
      })));
    }
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.page = Math.min(pages, state.page);
    const visible = filtered.slice((state.page - 1) * pageSize, state.page * pageSize);
    const programCards = Object.entries(programs).map(([id, program]) =>
      ui`<button type="button" class="base-program base-tag-${id}" data-base-program="${id}" aria-pressed="${state.program === id}">
        <span>${esc(t(program.label))}</span><strong>${list.filter(company => company.programs.includes(id)).length}</strong>
      </button>`
    ).join('');
    const controls = [['verified', 'Provjerene firme'], ['review', 'Kandidati za provjeru'],['processed','Obrađeni']].map(([id, label]) =>
      ui`<button type="button" class="btn ${state.view === id ? 'blue' : 'soft'}" data-base-view="${id}" aria-pressed="${state.view === id}">${esc(t(label))} · ${base[id].length}</button>`
    ).join('');
    const empty = state.view === 'verified' && !base.verified.length
      ? 'Uvezite evidenciju s današnjom potvrdom aktivnosti i statusa blokade.'
      : 'Nema firmi koje odgovaraju odabranim filtrima.';
    return ui`<section class="general-base">
      <div class="crmheading"><div><a class="base-back" href="#crm/leads">← Potencijalni kupci</a><h1>Opća baza</h1>
      <p>Zaseban popis firmi za istraživanje po prodajnim programima.</p></div>
      <button type="button" class="btn blue" data-base-import>Uvezi provjeru</button></div>
      <div class="base-views">${controls}<a class="btn soft" href="${distributorsRoute}">Potencijalni distributeri →</a></div>
      <p class="base-explain">${esc(t(state.view === 'verified'
        ? 'Prikazane su firme koje su prema današnjoj uvezenoj provjeri aktivne i bez blokade. Poznati kupci iz CRM-a izuzeti su iz prikaza.'
        : 'Prijedlozi iz registara, poslovnih web-stranica, OpenStreetMapa, Tabidooa i CRM-a. Naziv autopraonice na karti može biti naziv lokacije. Prije obrade provjerite pravnog operatera, aktivnost i status blokade.'))}</p>
      ${registryNote ? ui`<p class="base-explain" role="status">${registryNote}</p>` : ''}
      <div class="base-programs">${programCards}</div>
      ${TractoListSort.controls('general-base')}
      <form id="base-filter" class="base-filter">
        <label>Firma, mjesto ili ID<input name="q" value="${esc(state.query)}" placeholder="Pretraži opću bazu"></label>
        <label>Država<select name="country"><option value="">Sve države</option>
          ${countries.map(([id, label]) => ui`<option value="${id}" ${state.country === id ? 'selected' : ''}>${esc(t(label))}</option>`).join('')}
        </select></label>
        <label>Djelatnost<select name="activity" aria-label="Djelatnost">
          <option value="">Sve djelatnosti</option>${activityOptions}
        </select></label>
        <button class="btn blue" type="submit">Prikaži</button>
        ${state.program ? ui`<button class="btn soft" type="button" data-base-program="">Sve grupe</button>` : ''}
      </form>
      ${state.message ? ui`<p role="status" class="base-explain">${esc(t(state.message))}</p>` : ''}
      <div class="base-views" aria-label="Prikaz rezultata">
        ${[['list', 'Popis'], ['map', 'Karta lokacija']].map(([id, label]) =>
          ui`<button type="button" class="btn ${state.layout === id ? 'blue' : 'soft'}" data-base-layout="${id}" aria-pressed="${state.layout === id}">${esc(t(label))}</button>`
        ).join('')}
      </div>
      ${state.layout === 'map' ? ui`<section class="card base-map-card">
        <h2>Karta lokacija iz Opće baze</h2>
        <p class="base-map-status" role="status">Učitavanje karte…</p>
        <div class="base-map-legend">
          <span><i class="base-map-dot base-map-self"></i> Samoposlužne</span>
          <span><i class="base-map-dot base-map-manual"></i> Ručne</span>
          <span><i class="base-map-dot base-map-auto"></i> Automatske</span>
          <span><i class="base-map-dot base-map-detail"></i> Auto detailing</span>
          <span><i class="base-map-dot base-map-truck"></i> Kamioni i autobusi</span>
          <span><i class="base-map-dot base-map-mobile"></i> Mobilno pranje</span>
          <span><i class="base-map-dot"></i> Vrsta za provjeru</span>
          <span><i class="base-map-dot approximate"></i> Približno · središte mjesta</span>
        </div>
        <div class="base-map-canvas" aria-label="Interaktivna karta pranja vozila"></div>
        <details class="base-map-missing" hidden><summary>Lokacije bez koordinata</summary><ul></ul></details>
      </section>` : ui`<div class="card base-table"><div class="cardhead"><h2>${filtered.length} zapisa</h2><small>${locationActivity
        ? `${filtered.reduce((count, company) => count + locationsFor(company, locationActivity).length, 0)} lokacija s poveznicom na izvor`
        : esc(t('Firma može pripadati više grupa.'))}</small></div>
        ${visible.length ? ui`<div class="tablewrap"><table><thead><tr><th>Firma</th><th>Država / mjesto</th><th>Prodajni programi</th><th>Status provjere</th><th>Izvor</th></tr></thead><tbody>${visible.map(company => rowHtml(company, false, locationsFor(company, locationActivity))).join('')}</tbody></table></div>`
          : ui`<p class="base-empty">${esc(t(empty))}</p>`}
        ${pages > 1 ? ui`<div class="base-pages"><button class="btn soft" data-base-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''}>Prethodna</button>
          <span>Stranica ${state.page} / ${pages}</span><button class="btn soft" data-base-page="${state.page + 1}" ${state.page === pages ? 'disabled' : ''}>Sljedeća</button></div>` : ''}
      </div>`}
    </section>`;
  }

  function distributorRows(base) {
    return [...base.review, ...base.verified].filter(company => company.salesChannels?.length).map(company => ({
      ...company,
      activity: company.salesChannels.join(', '),
      roles: company.roles?.length ? company.roles : ['Za kvalifikaciju'],
      programs: [...new Set(company.salesChannels.flatMap(label => distributorChannels[label].brands))],
      direct: company.salesChannels.some(label => {
        const channel = distributorChannels[label];
        return channel.direct && (!distributorState.program || channel.brands.includes(distributorState.program)) &&
          (!distributorState.activity || label === distributorState.activity);
      })
    }));
  }

  function distributorPageHtml() {
    const list = distributorRows(buildBase(europe?.companies));
    const filters = distributorState;
    const query = normalize(filters.query);
    const filtered = list.filter(company =>
      (!filters.program || company.programs.includes(filters.program)) &&
      (!filters.country || company.country === filters.country) &&
      (!filters.activity || company.salesChannels.includes(filters.activity)) &&
      (!filters.role || company.roles.includes(filters.role)) &&
      (!query || normalize([company.name, company.distributorSite?.city, company.city, company.id, ...(company.aliases || [])].join(' ')).includes(query))
    );
    const date=today();
    const ordered=TractoListSort.sort(filtered.map(company=>({...company,region:company.city||company.distributorSite?.city,marketStatus:company.marketStatus||(company.checked===date?'Aktivna · bez blokade':'Za provjeru')})),'distributors');
    filtered.splice(0,filtered.length,...ordered);
    const sorted = values => [...new Set(values)].sort((a, b) => a.localeCompare(b, 'hr'));
    const channels = sorted(list.flatMap(company => company.salesChannels));
    const roles = sorted(list.flatMap(company => company.roles));
    const markets = [...new Set(list.map(company => company.country).filter(Boolean))]
      .sort((a, b) => countryName(a).localeCompare(countryName(b), 'hr'));
    if (filters.layout === 'map') {
      mapRows = filtered.map(company => {
        const regional = europe?.regionalSites?.[company.country];
        const site = company.distributorSite?.point ? company.distributorSite
          : companyNames(company).map(key => regional?.[key]).find(Boolean) || company.distributorSite;
        const url = site?.url || company.references?.[0]?.url || '';
        const place = {label: site?.city || company.city || countryName(company.country), url};
        return {...place, company: company.name, country: countryName(company.country), point: site?.point,
          countryPoint: europe?.countryPoints?.[company.country],
          types: [...company.salesChannels, ...(company.roles || [])], leadTarget: leadTarget(company, place)};
      });
    }
    const option = (value, label, current) => ui`<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(t(label))}</option>`;
    const cards = Object.entries(brandNames).map(([id, name]) =>
      ui`<button type="button" class="base-program base-tag-${id}" data-base-program="${id}" aria-pressed="${filters.program === id}">
        <span>${esc(t(name))}</span><strong>${list.filter(company => company.programs.includes(id)).length}</strong>
      </button>`).join('');
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    filters.page = Math.min(filters.page, pages);
    const visible = filtered.slice((filters.page - 1) * pageSize, filters.page * pageSize);
    return ui`<section class="general-base">
      <div class="crmheading"><div><a class="base-back" href="${route}">← Opća baza</a><h1>Potencijalni distributeri · Europa</h1>
        <p>${list.length} kandidata · ${markets.length} država i tržišta · 4 TRACTO brenda</p></div></div>
      <p class="base-explain">Izvori uz firmu upućuju na ponudu ili prodajnu mrežu. Oznaka brenda pokazuje mogući smjer suradnje. Interes za distribuciju, aktualnu ponudu i status firme provjerite prije kontakta.</p>
      ${registryLoading || europeLoading ? ui`<p role="status">Učitavanje kandidata…</p>` : ''}
      ${europeUnavailable || unavailableSources.includes('web izvori') ? ui`<p role="status">Dio izvora trenutno nije dostupan. Osvježite stranicu za ponovni pokušaj.</p>` : ''}
      <div class="base-programs">${cards}</div>
      ${TractoListSort.controls('distributors')}
      <form id="base-filter" class="base-filter">
        <label>Firma, mjesto ili ID<input name="q" value="${esc(filters.query)}" placeholder="Pretraži distributere"></label>
        <label>Država<select name="country">${option('', 'Sve države', filters.country)}${markets.map(value => option(value, countryName(value), filters.country)).join('')}</select></label>
        <label>Djelatnost<select name="activity">${option('', 'Sve djelatnosti', filters.activity)}${channels.map(label => option(label, label, filters.activity)).join('')}</select></label>
        <label>Uloga<select name="role">${option('', 'Sve uloge', filters.role)}${roles.map(label => option(label, label, filters.role)).join('')}</select></label>
        <button class="btn blue" type="submit">Prikaži</button>
        ${filters.program ? ui`<button class="btn soft" type="button" data-base-program="">Svi brendovi</button>` : ''}
      </form>
      <div class="base-views" aria-label="Prikaz distributera">
        ${[['list', 'Popis'], ['map', 'Karta distributera']].map(([id, label]) => ui`<button type="button"
          class="btn ${filters.layout === id ? 'blue' : 'soft'}" data-base-layout="${id}" aria-pressed="${filters.layout === id}">${esc(t(label))}</button>`).join('')}
      </div>
      ${filters.layout === 'map' ? ui`<section class="card base-map-card">
        <h2>Karta distributera · ${filtered.length} kandidata</h2>
        <p class="base-map-status" role="status">Učitavanje karte…</p>
        <p class="base-explain">Približna oznaka prikazuje središte grada. Ljubičasta oznaka grupira kandidate bez oznake grada po državi. Klikom se otvaraju firme, djelatnosti i izvori. Podaci o mjestima · <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a>.</p>
        <div class="base-map-canvas" aria-label="Interaktivna karta potencijalnih distributera u Europi"></div>
        <details class="base-map-missing" hidden><summary>Lokacije bez koordinata</summary><ul></ul></details>
      </section>` : ui`<div class="card base-table"><div class="cardhead"><h2>${filtered.length} kandidata</h2><small>Firma može odgovarati više brendova.</small></div>
        ${visible.length ? ui`<div class="tablewrap"><table><thead><tr><th>Firma i prodajni kanal</th><th>Država / mjesto</th><th>Brendovi za suradnju</th><th>Status provjere</th><th>Izvor</th></tr></thead><tbody>${visible.map(company => rowHtml(company, true)).join('')}</tbody></table></div>`
          : ui`<p class="base-empty">Nema kandidata koji odgovaraju odabranim filtrima.</p>`}
        ${pages > 1 ? ui`<div class="base-pages"><button class="btn soft" data-base-page="${filters.page - 1}" ${filters.page === 1 ? 'disabled' : ''}>Prethodna</button>
          <span>Stranica ${filters.page} / ${pages}</span><button class="btn soft" data-base-page="${filters.page + 1}" ${filters.page === pages ? 'disabled' : ''}>Sljedeća</button></div>` : ''}
      </div>`}
    </section>`;
  }

  const priorRender = render;
  render = function () {
    window.TractoProspectMap?.clear();
    leadTargets.length = 0;
    if (!isBaseRoute()) return priorRender();
    loadRegistry();
    if (isDistributorView()) loadEurope();
    selectCatalogLanguage();
    closeOverlay();
    document.querySelector('#app').innerHTML = crmShell(isDistributorView() ? distributorPageHtml() : pageHtml());
    const map = document.querySelector('.base-map-card');
    if (map) {
      const selectedType = isDistributorView() ? null : washActivities.slice(1).find(label => normalize(label) === state.activity);
      window.TractoProspectMap?.show(map, mapRows, selectedType, openProspect, baseContactActions, openBaseCall);
    }
    document.title = isDistributorView() ? t("TRACTO CRM — Potencijalni distributeri") : t("TRACTO CRM — Opća baza");
    window.scrollTo(0, 0);
  };

  document.addEventListener('click', event => {
    if (!isBaseRoute()) return;
    const filters = isDistributorView() ? distributorState : state;
    const button = event.target.closest('[data-base-view],[data-base-program],[data-base-page],[data-base-import],[data-base-layout],[data-base-lead],[data-base-call]');
    if (!button) return;
    if (button.dataset.baseCall != null) {
      openBaseCall(button.dataset.baseCall);
      return;
    }
    if (button.dataset.baseLead != null) {
      openProspect(button.dataset.baseLead);
      return;
    }
    if (button.hasAttribute('data-base-import')) {
      openOverlay(t("Uvoz provjere firmi"), ui`<p class="note">Uvezite CSV ili TSV s provjerom iz službene evidencije. Status vrijedi za navedeni datum. Potvrđeni uvoz sprema se u zajedničku bazu CRM-a.</p>
        <form id="base-import-form">
          <fieldset class="crm-import-fields" data-base-write-fields aria-label="Datoteka provjere">
          <label class="field">Datoteka<input name="file" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" required></label>
          <p class="note">Zaglavlje datoteke</p><code class="base-schema">${columns.join(';')}</code>
          <p class="note">Država HR ili SI, ID tvrtke, grupe auto|parts|horeca|cloth, aktivan i blokada kao da ili ne, datum GGGG-MM-DD te naziv izvora. Stupac djelatnost možete dodati po potrebi.</p>
          </fieldset>
          <p class="base-import-error" role="alert"></p>
          <button type="submit" class="btn blue full">Uvezi u opću bazu</button>
        </form>`);
      return;
    }
    if (button.dataset.baseView) state.view = button.dataset.baseView;
    if (button.dataset.baseLayout) filters.layout = button.dataset.baseLayout;
    if (button.hasAttribute('data-base-program')) {
      filters.program = filters.program === button.dataset.baseProgram ? '' : button.dataset.baseProgram;
    }
    filters.page = Number(button.dataset.basePage) || 1;
    crmRequestRender();
  });

  async function saveBaseForm(form, prepare, finish) {
    const submit = form.querySelector('button[type=submit]');
    if (submit.disabled) return;
    const fields = form.querySelector('[data-base-write-fields]');
    const feedback = form.querySelector('[role=alert]');
    let result = pendingWrites.get(form);
    submit.disabled = true;
    feedback.textContent = '';
    try {
      if (!result) {
        const preparation = prepare();
        fields.disabled = true;
        result = await preparation;
        if (!result) return;
        if (result.written) pendingWrites.set(form, result);
      }
      if (result.written && !await crmStore.flush()) {
        feedback.textContent = t("Spremanje nije potvrđeno. Ponovite spremanje ili provjerite obavijest prije ponovnog učitavanja.");
        submit.textContent = t("Ponovi spremanje");
        return;
      }
      pendingWrites.delete(form);
      if (form.isConnected) finish(result);
    } catch (failure) {
      feedback.textContent = failure.name === 'QuotaExceededError'
        ? t("Preglednik nema dovoljno prostora za spremanje.") : t(failure.message);
    } finally {
      if (!pendingWrites.has(form)) fields.disabled = false;
      submit.disabled = false;
    }
  }

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id === 'base-lead-form' && isBaseRoute()) {
      event.preventDefault();
      await saveBaseForm(form, async () => {
        const target = leadTargets[form.dataset.target];
        if (!target) return;
        const data = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
        if (navigator.locks) await navigator.locks.request(leadStorageKey, () => saveProspect(target, data));
        else saveProspect(target, data);
        return {written:true,name:data.name};
      }, ({name}) => {
        state.message = `${name} · spremljen u potencijalne kupce.`;
        crmRequestRender();
        toast(t("Potencijalni kupac je spremljen."));
      });
      return;
    }
    if (form.id === 'base-filter' && isBaseRoute()) {
      event.preventDefault();
      const data = new FormData(form);
      const filters = isDistributorView() ? distributorState : state;
      filters.query = data.get('q');
      filters.country = data.get('country');
      filters.activity = data.get('activity');
      if (isDistributorView()) filters.role = data.get('role') || '';
      filters.page = 1;
      crmRequestRender();
    }
    if (form.id !== 'base-import-form') return;
    event.preventDefault();
    await saveBaseForm(form, async () => {
      const file = form.elements.file.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) throw new Error('Podijelite datoteku na dijelove do 5 MB.');
      const {accepted, rejected} = importChecks(await file.text());
      return {written:accepted>0,accepted,rejected};
    }, ({accepted,rejected}) => {
      state.message = `Uvezeno ili osvježeno ${accepted} redaka. Preskočeno ${rejected} neispravnih ili starijih redaka.`;
      state.view = 'verified';
      state.page = 1;
      if (isBaseRoute()) crmRequestRender();
    });
  });

  const priorDetail = detail;
  detail = function (id) {
    priorDetail(id);
    const record = leads.find(entry => entry.id === id);
    const source = record?.generalBaseSource;
    if (!source) return;
    document.querySelector('#overlay .drawer')?.insertAdjacentHTML('beforeend', ui`<section class="base-lead-source">
      <h3>Podaci iz Opće baze</h3>
      ${record.oib ? ui`<p>OIB / identifikacijski broj · ${esc(record.oib)}</p>` : ''}
      ${record.businessAddress ? ui`<p>Poslovna adresa · ${esc(record.businessAddress)}</p>` : ''}
      <p>Izvor · ${sourceLink(source.url, [source.name, source.location].filter(Boolean).join(' · '))}</p>
    </section>`);
  };

  if (isBaseRoute()) crmRequestRender();
})();
