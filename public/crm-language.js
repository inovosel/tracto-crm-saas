(() => {
  const key = 'tracto_crm_language';
  const choices = ['hr','en'];
  const english = {
    'TRACTO dashboard': 'TRACTO dashboard',
    'Dashboard prodaje': 'Sales dashboard',
    'Potencijalni kupci': 'Prospects',
    'Opća baza': 'Company directory',
    'Potencijalni distributeri': 'Potential distributors',
    'Kupci': 'Customers',
    'Karta kontakata': 'Contact map',
    'Karta tržišta': 'Market map',
    'Kalendar': 'Calendar',
    'Zadaci i pozivi': 'Tasks and calls',
    'Kvalifikacija': 'Qualification',
    'Upiti za ponudu': 'Quote requests',
    'Prodaja i narudžbe': 'Sales and orders',
    'Ponude kupcima': 'Customer quotes',
    'Proizvodi': 'Products',
    'Postavke': 'Settings',
    'Pravila i postavke': 'Rules and settings',
    'Integracije i pravila prodajnog kontakta.': 'Integrations and sales follow-up rules.',
    'Novi potencijalni kupac': 'New prospect',
    'Izbornik': 'Menu',
    'CRM izbornik': 'CRM navigation',
    'Zatvori': 'Close',
    'Zatvori izbornik': 'Close navigation',
    'IMENIK · IZVAN PRODAJNOG LIJEVKA': 'CONTACT DIRECTORY · OUTSIDE THE PIPELINE',
    'Kontakti / imenik': 'Contacts / directory',
    'Pretraži CRM': 'Search CRM',
    'Pretraga CRM zapisa': 'Search CRM records',
    'Naziv, šifra ili broj dokumenta': 'Name, code or document number',
    'Upiši barem dva znaka.': 'Enter at least two characters.',
    'Nema rezultata.': 'No results.',
    'Otvori popis potencijalnih kupaca': 'Open prospect list',
    'Kupci i partneri': 'Customers and partners',
    'Kontakt osobe': 'Contact people',
    'Artikli': 'Products',
    'Narudžbe': 'Orders',
    'Ponude': 'Quotes',
    'Regija nadzorne ploče': 'Dashboard region',
    'Županija / regija': 'County / region',
    'Sve županije i regije': 'All counties and regions',
    'Pregled aktivnosti': 'Recent activity',
    'Korisnički račun': 'User account',
    'Korisnik': 'User',
    'Super administrator': 'Super administrator',
    'Prodavatelj': 'Seller',
    'Jezik sučelja': 'Interface language',
    'Jezik se pamti u ovom pregledniku. Engleski je zasad dostupan za izbornik, zaglavlje i globalnu pretragu.':
      'The language is saved in this browser. English currently covers navigation, the header and global search.',
  };
  let language = 'hr';
  try {
    const saved = localStorage.getItem(key);
    if (choices.includes(saved)) language = saved;
  } catch {}

  const current = () => language;
  const text = label => language === 'en' && Object.hasOwn(english,label) ? english[label] : label;
  const span = label => `<span data-crm-text="${esc(label)}">${esc(text(label))}</span>`;
  const attributes = { 'aria-label':'aria', title:'title', placeholder:'placeholder' };
  const attr = (name,label) => `data-crm-${attributes[name]}="${esc(label)}" ${name}="${esc(text(label))}"`;
  const region = () => `data-crm-lang lang="${language}"`;

  function apply() {
    for (const element of document.querySelectorAll('[data-crm-lang]')) element.lang = language;
    for (const element of document.querySelectorAll('[data-crm-text]')) {
      element.textContent = text(element.dataset.crmText);
    }
    for (const [name,suffix] of Object.entries(attributes)) {
      for (const element of document.querySelectorAll('[data-crm-'+suffix+']')) {
        element.setAttribute(name,text(element.getAttribute('data-crm-'+suffix)));
      }
    }
  }

  function panel() {
    return `<section class="card partner-card-section" ${region()}>
      <label class="field crm-language-field" for="crm-language">${span('Jezik sučelja')}
        <select id="crm-language" aria-describedby="crm-language-help">
          <option value="hr" lang="hr" ${language==='hr'?'selected':''}>Hrvatski</option>
          <option value="en" lang="en" ${language==='en'?'selected':''}>English</option>
        </select>
      </label>
      <p class="note" id="crm-language-help">${span('Jezik se pamti u ovom pregledniku. Engleski je zasad dostupan za izbornik, zaglavlje i globalnu pretragu.')}</p>
    </section>`;
  }

  document.addEventListener('change',event=>{
    const select = event.target;
    if (select.id!=='crm-language' || !choices.includes(select.value)) return;
    language = select.value;
    try { localStorage.setItem(key,language); } catch {}
    apply();
  });

  window.TractoCrmLanguage = { current,text,span,attr,region,apply,panel };
})();
