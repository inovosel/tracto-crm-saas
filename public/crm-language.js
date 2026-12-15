(() => {
  const key = 'tracto_crm_language';
  const choices = ['hr','en'];
  const english = {
    'Svi partneri': 'All partners',
    'Administracija': 'Administration',
    'Odjeljak administracije': 'Administration section',
    'Tim': 'Team',
    'Plan i rezultati': 'Plans and results',
    'Prodajna pravila': 'Sales rules',
    'Upitnici': 'Questionnaires',
    'Novosti o proizvodima': 'Product news',
    'Povijest': 'History',
    '← TRACTO dashboard': '← TRACTO dashboard',
    'Ovi profili mogu imati prodajne ciljeve i kupce. Za prijavu im poveži korisnički račun.': 'These profiles can have sales targets and customers. Link an account to enable sign-in.',
    'Nema slobodnih profila.': 'There are no unlinked profiles.',
    'Odustani': 'Cancel',
    'Dodaj profil bez računa': 'Add profile without account',
    'Moj prodajni dan': 'My sales day',
    'Baze i kontakti': 'Lists and contacts',
    'Karte': 'Maps',
    'Moj prodajni profil': 'My sales profile',
    'Administratorske ovlasti ostaju nepromijenjene.': 'You keep your administrator permissions.',
    'Spremi profil': 'Save profile',
    'Prodajni profil je spremljen.': 'Sales profile saved.',
    'Odaberi aktivan prodajni profil.': 'Select an active sales profile.',
    'Novi prodajni profil': 'New sales profile',
    'Profili bez računa': 'Profiles without accounts',
    'Ukloni iz tima': 'Remove from team',
    'Vrati u tim': 'Restore to team',
    'Deaktivacija uklanja prodavatelja iz aktivnog tima i čuva njegove dodjele i rezultate.': 'Deactivation removes the seller from the active team and retains their assignments and results.',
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
    'Dohvati iz e-računa': 'Fetch from e-računi',
    'Uvoz partnera': 'Import partners',
    'Pregled prije spremanja': 'Preview before saving',
    'Redci pregleda': 'Preview rows',
    'Dohvati sve partnere iz e-računa': 'Fetch all partners from e-računi',
    'Za dohvat partnera potrebno je konfigurirati integraciju s e-računima.': 'Configure the e-računi integration to fetch partners.',
    'Izvor podataka: e-računi': 'Data source: e-računi',
    'ID partnera u e-računima': 'e-računi partner ID',
    'Ponavljanje unutar izvora': 'Duplicate in the source data',
    'E-računi nisu prihvatili pristupne podatke.': 'e-računi rejected the credentials.',
    'E-računi su odbili dohvat partnera. Provjeri API ovlasti.': 'e-računi denied the request. Check the API permissions.',
    'Dohvat partnera već traje. Pokušaj ponovno za nekoliko trenutaka.': 'A partner request is already in progress. Try again shortly.',
    'Odgovor e-računa za popis partnera nije valjan.': 'The e-računi partner list response is invalid.',
    'Dohvaćam partnere iz e-računa…': 'Fetching partners from e-računi…',
    'Partneri dohvaćeni iz e-računa': 'Partners fetched from e-računi',
    'E-računi nisu vratili partnere.': 'e-računi returned no partners.',
    'Dohvat partnera trenutačno nije dostupan.': 'Fetching partners is currently unavailable.',
    'Dohvaćam katalog iz e-računa…': 'Fetching the e-računi catalog…',
    'Podaci e-računa': 'e-računi data',
    'Slike i privitci': 'Images and attachments',
    'Uvezi slike i privitke iz e-računa': 'Import images and attachments from e-računi',
    'Dohvaćam slike i privitke…': 'Fetching images and attachments…',
    'Dohvat je u tijeku. Pokušaj ponovno.': 'A request is in progress. Try again.',
    'Uvoz slika i privitaka nije uspio.': 'Images and attachments could not be imported.',
    'Dodane datoteke': 'Files added',
    'Preskočene datoteke': 'Files skipped',
    'Nema novih datoteka.': 'No new files.',
    'Skupni uvoz slika i privitaka': 'Bulk import images and attachments',
    'Uvoz provjerava prethodno uvezene artikle iz e-računa. Ostavi ovu karticu otvorenu. Nakon prekida ponovno pokreni uvoz za preostale artikle.': 'The import checks products previously imported from e-računi. Keep this tab open. If interrupted, start the import again to check the remaining products.',
    'Pokreni skupni uvoz': 'Start bulk import',
    'Pauziraj uvoz': 'Pause import',
    'Napredak skupnog uvoza': 'Bulk import progress',
    'provjerenih artikala': 'products checked',
    'novih datoteka': 'new files',
    'preskočenih datoteka': 'files skipped',
    'neuspjelih artikala': 'failed products',
    'Pripremam skupni uvoz…': 'Preparing bulk import…',
    'Skupni uvoz je u tijeku.': 'Bulk import is in progress.',
    'Nema artikala za skupni uvoz.': 'No products are pending import.',
    'Skupni uvoz je pauziran.': 'Bulk import is paused.',
    'Skupni uvoz je završio s neuspjelim artiklima. Pokušaj ponovno.': 'Some products could not be checked. Start the import again to retry them.',
    'Skupni uvoz je završen.': 'Bulk import is complete.',
    'Skupni uvoz je prekinut. Pokušaj ponovno.': 'Bulk import was interrupted. Try again.',
    'Pauziranje nakon trenutačnog artikla…': 'Pausing after the current product…',
    'Cjenik e-računa': 'e-računi price list',
    'Datum za dohvat cjenika': 'Price list reference date',
    'Uvezi cjenik u EUR': 'Import EUR price list',
    'Spremljeni cjenik za datum': 'Saved price list for',
    'Vrijedi od': 'Valid from',
    'Vrijedi do': 'Valid until',
    'Cijena (grossPrice)': 'Price (grossPrice)',
    'Maloprodajna cijena': 'Retail price',
    'Nabavna cijena': 'Purchase price',
    'Dohvaćam cjenik iz e-računa…': 'Fetching price list from e-računi…',
    'Učitavam spremljeni cjenik…': 'Loading saved price list…',
    'Cjenik nije dohvaćen.': 'The price list could not be loaded.',
    'e-računi nemaju cjenik za odabrani datum.': 'e-računi has no price list for the selected date.',
    'Cjenik još nije spremljen.': 'No price list has been saved yet.',
    'Cjenik je spremljen.': 'The price list was saved.',
    'Uvoz iz e-računa': 'Import from e-računi',
    'Bez programa': 'Uncategorized',
    'Pristup e-računima nije postavljen.': 'e-računi access is not configured.',
    'e-računi nisu prihvatili API prijavu.': 'e-računi rejected the API credentials.',
    'e-računi nisu odobrili dohvat kataloga.': 'e-računi denied catalog access.',
    'e-računi nisu vratili artikle.': 'e-računi returned no products.',
    'Katalog iz e-računa nije dohvaćen.': 'The e-računi catalog could not be loaded.',
    'Dohvat kataloga je u tijeku. Pokušaj ponovno.': 'Catalog loading is in progress. Try again.',
    'Pregledaj artikle iz e-računa i potvrdi uvoz.': 'Review the e-računi products and confirm the import.',
    'Zamijeni i ručno uređene poslovne podatke': 'Also replace manually edited business fields',
    'Zamijeni postojeća polja kataloga': 'Overwrite existing catalog fields',
    'Primijeni grossPrice na CRM cijenu bez PDV-a': 'Apply grossPrice to the CRM price excluding VAT',
    'Provjeri da grossPrice odgovara tvojoj cijeni bez PDV-a. Primjenjuju se samo valjani iznosi u EUR. Ostala polja artikla se i dalje uvoze.': 'Check that grossPrice matches your price excluding VAT. Only valid EUR amounts are applied. Other product fields are still imported.',
    'Ogledni podaci': 'Demo data',
    'Ogledni zapisi i iznosi uključeni su u CRM izvještaje.': 'Demo records and amounts are included in CRM reports.',
    'Ukloni demo podatke': 'Remove demo data',
    'Potvrdi uklanjanje označenih oglednih zapisa. Korisnički računi i ostali zapisi ostaju u CRM-u.': 'Confirm removal of marked demo records. User accounts and other records remain in the CRM.',
    'Potvrdi uklanjanje': 'Confirm removal',
    'Uklanjanje demo podataka nije potvrđeno. Pokušaj ponovno.': 'Demo data removal could not be confirmed. Try again.',
    'Paleta boja': 'Color palette',
    'Zadana paleta instalacije': 'Installation default',
    'Šumska': 'Forest',
    'Paleta se primjenjuje odmah i pamti u ovom pregledniku.': 'The palette changes immediately and is saved in this browser.',
    'Pogrešan e-mail ili lozinka. Provjeri podatke i pokušaj ponovno.': 'Incorrect email or password. Check your details and try again.',
    'Previše pokušaja prijave. Pokušaj ponovno za 10 minuta.': 'Too many sign-in attempts. Try again in 10 minutes.',
    'Otvori prijavu na službenoj adresi CRM-a i pokušaj ponovno.': 'Open the official CRM sign-in page and try again.',
    'Podaci za prijavu su predugi.': 'Your sign-in details are too long.',
    'Prijava trenutačno nije dostupna. Pokušaj ponovno.': 'Sign-in is temporarily unavailable. Try again.',
    'Pristup privatnom CRM prostoru.': 'Access your private CRM workspace.',
    'Lozinka': 'Password',
    'Prijavi se': 'Sign in',
    'Prijavi se Google računom': 'Sign in with Google',
    'Google prijava': 'Google sign-in',
    'Upravljaj Google vezom': 'Manage Google sign-in',
    'Poveži Google račun': 'Link Google account',
    'Odspoji Google račun': 'Unlink Google account',
    'Google račun povezan': 'Google account linked',
    'Google račun nije povezan.': 'Your Google account is not linked.',
    'Google račun je povezan.': 'Your Google account is linked.',
    'Google račun odspojen': 'Google account unlinked',
    'Odspajanje Google računa': 'Unlinking your Google account',
    'Odspajanje će odjaviti postojeće sesije.': 'Unlinking signs out existing sessions.',
    'Prijavi se CRM lozinkom i provjeri Google vezu u Postavkama.': 'Sign in with your CRM password and check your Google connection in Settings.',
    'Za povezivanje potvrdi CRM lozinku i odaberi Google račun s istom e-mail adresom.': 'Confirm your CRM password and select a Google account with the same email address.',
    'CRM lozinka nije ispravna.': 'Incorrect CRM password.',
    'Trenutačna CRM lozinka': 'Current CRM password',
    'Natrag na postavke': 'Back to settings',
    'Natrag na prijavu': 'Back to sign-in',
    'Google prijava nije dovršena': 'Google sign-in could not be completed',
    'Provjeri je li Google račun povezan s aktivnim CRM računom.': 'Check that your Google account is linked to an active CRM account.',
    'Potvrdi odjavu': 'Confirm sign-out',
    'Učitavanje CRM-a…': 'Loading CRM…',
    'Za pristup CRM-u potrebna je prijava.': 'Sign in to access the CRM.',
    'Ovaj račun nema pristup CRM-u.': 'This account does not have access to the CRM.',
    'CRM se trenutačno ne može učitati.': 'The CRM cannot be loaded right now.',
    'CRM se ne može učitati. Detalji:': 'The CRM could not be loaded. Details:',
    'Pravila i postavke': 'Rules and settings',
    'Integracije i pravila prodajnog kontakta.': 'Integrations and sales follow-up rules.',
    'Novi potencijalni kupac': 'New prospect',
    'Izbornik': 'Menu',
    'CRM izbornik': 'CRM navigation',
    'Preskoči na glavni sadržaj': 'Skip to main content',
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
    'Odabir jezika pamti se u ovom pregledniku.':
      'Your language preference is saved in this browser.',
    'Pravila prioriteta': 'Priority rules',
    'Postavke za buduće povezivanje': 'Settings for future automation',
    'Redoviti kontakt s kupcem': 'Regular customer follow-up',
    'Broj dana od prethodnog kontakta': 'Days since the last contact',
    'Interval kontakta u danima': 'Customer follow-up interval in days',
    'Ponovno javljanje nakon ponude': 'Follow-up after a quote',
    'Broj radnih dana nakon slanja': 'Business days after sending the quote',
    'Interval nakon ponude': 'Quote follow-up interval in days',
    'Prvi kontakt za novi upit': 'First contact for a new enquiry',
    'Željeni rok obrade novog potencijalnog kupca': 'Target response time for a new prospect',
    'Rok za novi upit': 'New enquiry response time in days',
    'dana': 'days',
    'Spremi postavke': 'Save settings',
    'Intervali se spremaju u CRM bazu.': 'These intervals are saved in the CRM database.',
    'Intervali spremljeni za buduću automatiku': 'Intervals saved for future automation',
    'Veza još nije provjerena': 'Connection has not been checked',
    'Provjera čita jedan artikl prema šifri postavljenoj na serveru.':
      'The check looks up one product using the code configured on the server.',
    'Integracija je zaustavljena. Provjeri postavke e-računa.': 'Integration paused. Check e-računi settings.',
    'Integracija je zaustavljena': 'Integration paused',
    'Otvori Potrošnja API-ja za provjeru i nastavak.': 'Open API usage to verify and resume.',
    'Veza nije postavljena': 'The connection is not configured',
    'Za provjeru popuni navedene postavke na serveru i ponovno izradi CRM kontejner.':
      'To run the check, configure the settings below on the server and recreate the CRM container.',
    'Provjera veze je u tijeku…': 'Checking the connection…',
    'Veza je potvrđena': 'Connection verified',
    'e-računi su vratili traženi artikl.': 'e-računi returned the requested product.',
    'Provjera nije pokrenuta': 'The check did not start',
    'e-računi nisu prihvatili API prijavu': 'e-računi rejected the API credentials',
    'Provjeri API korisničko ime i API tajni ključ za isti račun u datoteci .env.':
      'In the .env file, check that the API username and secret key belong to the same account.',
    'Artikl nije pronađen u e-računima': 'Product not found in e-računi',
    'U .env prekopiraj šifru postojećeg artikla iz iste tvrtke u ERACUNI_PROBE_PRODUCT_CODE.':
      'In .env, set ERACUNI_PROBE_PRODUCT_CODE to the code of an existing product from the same company.',
    'e-računi su odbili provjeru': 'e-računi rejected the check',
    'Provjeri vjerodajnice, ovlasti za artikle i šifru artikla.':
      'Check the credentials, product permissions and product code.',
    'Veza trenutačno nije dostupna': 'The connection is temporarily unavailable',
    'Pokušaj ponovno.': 'Try again.',
    'Odgovor e-računa nije očekivan': 'Unexpected response from e-računi',
    'Provjeri šifru provjernog artikla.': 'Check the product code used for the connection test.',
    'Za provjeru je potrebna prijava': 'Sign in to check the connection',
    'Prijavi se kao super administrator.': 'Sign in as a super administrator.',
    'Provjera nije dovršena': 'The check could not be completed',
    'Provjeri vezu s e-računima': 'Check the e-računi connection',
    'Postavljanje na serveru': 'Server configuration',
    'U privatnu datoteku ': 'In the private ',
    ' unesi podatke iz e-računa i šifru artikla za provjeru.':
      ' file, enter the e-računi credentials and the product code used for the check.',
    'API korisničko ime': 'API username',
    'API tajni ključ': 'API secret key',
    'API token tvrtke': 'Company API token',
    'Šifra postojećeg artikla': 'Existing product code',
    'Kopije CRM podataka': 'CRM backups',
    'JSON kopija obuhvaća poslovne podatke cijelog radnog prostora.':
      'The JSON backup contains business data for the entire workspace.',
    'Preuzmi JSON kopiju': 'Download JSON backup',
    'Kopija iz preglednika': 'Browser backup',
    'Kopiju iz preglednika koristi za nespremljene izmjene ili kad server nije dostupan.':
      'Use a browser backup for unsaved changes or when the server is unavailable.',
    'Priprema JSON kopije…': 'Preparing the JSON backup…',
    'JSON kopija iz baze je pripremljena.': 'The database JSON backup is ready.',
    'Pripremljena je kopija iz preglednika. Taj izvoz nije evidentiran na serveru.':
      'The browser backup is ready. This export is excluded from server history.',
    'Povijest izvoza': 'Export history',
    'Posljednjih 50 evidentiranih izvoza. Broj redaka za izvještaje dolazi iz preglednika.':
      'The latest 50 recorded exports. The browser provides row counts for reports.',
    'Učitaj povijest': 'Load history',
    'Učitavanje povijesti izvoza…': 'Loading export history…',
    'Za pregled povijesti prijavi se kao super administrator.': 'Sign in as a super administrator to view export history.',
    'Još nema evidentiranih izvoza.': 'No exports have been recorded yet.',
    'Osvježi povijest': 'Refresh history',
    'Povijest se nije mogla učitati. Pokušaj ponovno.': 'Could not load export history. Try again.',
    'Vrijeme': 'Time',
    'Vrsta': 'Type',
    'Redaka': 'Rows',
    'Revizija baze': 'Database revision',
    'CRM kopija': 'CRM backup',
    'Katalog artikala': 'Product catalogue',
    'Partneri': 'Partners',
    'CRM podaci': 'CRM data',
    'Preuzmi kopiju CRM podataka': 'Download CRM backup',
    'Uvezi kopiju stare verzije': 'Import a backup from an earlier version',
    'Uvoz je dostupan samo prije prvog spremanja u novu cloud bazu.':
      'You can import a backup before saving data to a new CRM database.',
    'Kopija je prevelika.': 'The backup file is too large.',
    'Datoteka nije valjana TRACTO CRM kopija.': 'This file is not a valid TRACTO CRM backup.',
    'Cloud već sadrži novije izmjene.': 'The CRM database already has newer changes.',
    'Uvoz nije spremljen. Provjeri je li cloud baza još prazna.': 'Import failed. Check that the CRM database is still empty.',
    'Uvoz nije dovršen. Pokušaj ponovno.': 'Could not complete the import. Try again.',
    'Računi prodavatelja': 'Seller accounts',
    'Ime i prezime': 'Full name',
    'E-mail': 'Email',
    'Prodajni profil': 'Sales profile',
    'Prodajni profil (neobavezno)': 'Sales profile (optional)',
    'Bez prodajnog profila': 'No sales profile',
    'Nova lozinka (neobavezno)': 'New password (optional)',
    'Početna lozinka': 'Initial password',
    'Aktivan račun': 'Active account',
    'Aktivan': 'Active',
    'Deaktiviran': 'Deactivated',
    'Deaktivacija i promjena podataka za prijavu poništavaju postojeće sesije.':
      'Deactivating an account or changing its sign-in details ends existing sessions.',
    'Lozinka mora imati najmanje 12 znakova.': 'The password must contain at least 12 characters.',
    'Ovi računi imaju pristup poslovnim podacima i CRM funkcijama.':
      'These accounts can access business data and CRM features.',
    'Dodaj prodavatelja': 'Add seller',
    'Osvježi popis računa': 'Refresh account list',
    'Povijest korisničkih računa': 'Account activity',
    'Prijave, odjave i promjene računa. Datumi i vrijeme koriste vremensku zonu Europe/Zagreb.':
      'Sign-ins, sign-outs and account changes. Dates and times use the Europe/Zagreb time zone.',
    'Filtri povijesti računa': 'Account activity filters',
    'Događaj': 'Event',
    'Svi događaji': 'All events',
    'Od datuma': 'From date',
    'Do datuma': 'To date',
    'Učitaj povijest računa': 'Load account activity',
    'Račun': 'Account',
    'Izvršio': 'Performed by',
    'Učitaj starije događaje': 'Load older events',
    'Prijava': 'Sign-in',
    'Odjava': 'Sign-out',
    'Račun dodan': 'Account added',
    'Račun uređen': 'Account updated',
    'Račun deaktiviran': 'Account deactivated',
    'Račun ponovno aktiviran': 'Account reactivated',
    'Prodajni profil povezan': 'Sales profile linked',
    'Veza s prodajnim profilom uklonjena': 'Sales profile unlinked',
    'Prodajni profil promijenjen': 'Sales profile changed',
    'Ime': 'Name',
    'Radnja': 'Action',
    'Uredi': 'Edit',
    'Uredi račun:': 'Edit account:',
    'Uredi račun prodavatelja': 'Edit seller account',
    'Spremi račun': 'Save account',
    'Još nema računa prodavatelja.': 'There are no seller accounts yet.',
    'Učitavanje računa…': 'Loading accounts…',
    'Učitavanje povijesti računa…': 'Loading account activity…',
    'Prikazano događaja:': 'Events shown:',
    'Nema događaja za odabrane filtre.': 'No events match these filters.',
    'Primijeni filtre': 'Apply filters',
    'Račun nije promijenjen.': 'The account is unchanged.',
    'Račun prodavatelja je spremljen.': 'Seller account saved.',
    'Račun prodavatelja je dodan.': 'Seller account added.',
    'Sesija je istekla. Prijavi se ponovno.': 'Your session expired. Sign in again.',
    'Računima može upravljati samo super administrator.': 'Only a super administrator can manage accounts.',
    'Server nije mogao obraditi račun.': 'The server could not process the account request.',
    'Unesi valjani datum.': 'Enter a valid date.',
    'Poveznica za starije događaje nije valjana.': 'The link to older events is invalid.',
    'Unesi valjanu adresu e-pošte.': 'Enter a valid email address.',
    'Podaci o računu nisu valjani.': 'The account details are invalid.',
    'Ime mora imati od 1 do 100 znakova.': 'The name must contain 1 to 100 characters.',
    'Lozinka mora imati od 12 do 128 znakova.': 'The password must contain 12 to 128 characters.',
    'Neispravan status računa.': 'The account status is invalid.',
    'Odaberi postojeći prodajni profil.': 'Select an existing sales profile.',
    'Adresa e-pošte već se koristi.': 'This email address is already in use.',
    'Prodajni profil već je povezan s drugim računom.': 'This sales profile is already linked to another account.',
    'Vrsta događaja nije valjana.': 'The event type is invalid.',
    'Datum početka ne smije biti nakon završetka.': 'The start date must be on or before the end date.',
    'Račun prodavatelja nije pronađen.': 'The seller account could not be found.',
    'Zahtjev nije obrađen.': 'The request could not be processed.',
    'Narudžbe kupaca': 'Customer orders',
    'Pretraži ponude': 'Search quotes',
    'Pretraži narudžbe': 'Search orders',
    'Izradi ponudu, ispiši je ili pretvori u narudžbu kupca.': 'Create a quote, print it or convert it to a customer order.',
    'Izradi narudžbu kupca i iz nje pripremi ponudu.': 'Create a customer order and prepare a quote from it.',
    'Nova ponuda': 'New quote',
    'Nova narudžba kupca': 'New customer order',
    'Prodajni dokumenti': 'Sales documents',
    'Upiti iz webshopa': 'Webshop enquiries',
    'Kupac ili broj': 'Customer or document number',
    'Svi statusi': 'All statuses',
    'Lokalni nacrt': 'Local draft',
    'Prijenos za provjeru': 'Transfer pending verification',
    'Nacrt u e-računima': 'Draft in e-računi',
    'Ponuda poslana': 'Quote sent',
    'Ponuda odbijena': 'Quote declined',
    'Zatvorena · pretvorena u narudžbu': 'Closed · converted to an order',
    'Provjera dostupnosti prijenosa u e-račune…': 'Checking whether transfers to e-računi are available…',
    'Dostupan je prijenos narudžbi u e-račune kao nacrta.': 'Orders can be transferred to e-računi as drafts.',
    'Prijenos narudžbi u e-račune je isključen.': 'Order transfers to e-računi are disabled.',
    'Dokument': 'Document',
    'Kupac': 'Customer',
    'Datum': 'Date',
    'Ukupno bez PDV-a': 'Total excluding VAT',
    'Radnje': 'Actions',
    'Otvori': 'Open',
    'Narudžba kupca': 'Customer order',
    'Pripremi narudžbu': 'Prepare order',
    'Ponuda': 'Quote',
    'Izradi ponudu': 'Create quote',
    'Poništi filtre': 'Reset filters',
    'Nema ponuda za odabrane filtre.': 'No quotes match these filters.',
    'Nema narudžbi za odabrane filtre.': 'No orders match these filters.',
    'Još nema ponuda. Odaberi Nova ponuda za prvi nacrt.': 'There are no quotes yet. Choose New quote to start a draft.',
    'Još nema nacrta narudžbi kupaca.': 'There are no customer order drafts yet.',
    'Prethodne ogledne i webshop narudžbe': 'Previous sample and webshop orders',
    'Izvoz ponuda': 'Export quotes',
    'Izvoz narudžbi': 'Export orders',
    'Datoteka uključuje dokumente s ovog popisa prema trenutačnoj pretrazi i statusu.':
      'The file contains the documents that match the current search and status filter.',
    'Preuzmi Excel': 'Download Excel',
    'Preuzmi CSV': 'Download CSV',
    'Nema redaka za izvoz. Promijeni filtre i pokušaj ponovno.': 'There are no rows to export. Change the filters and try again.',
    'Priprema datoteke…': 'Preparing the file…',
    'Datoteka s jednim retkom je pripremljena.': 'The file with one row is ready.',
    'Evidencija izvoza na poslužitelju nije potvrđena.': 'The server could not confirm the export record.',
    'Izvoz nije uspio. Pokušaj ponovno.': 'Export failed. Try again.',
  };
  let language = 'hr';
  try {
    const saved = localStorage.getItem(key);
    if (choices.includes(saved)) language = saved;
  } catch {}

  let localizedTemplates = new WeakMap();
  const hole = '\u0000';
  const markup = /<!--[\s\S]*?(?:-->|$)|<\/?[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^"'<>])*>|[^<]+|</gi;
  const htmlAttribute = /(\s+)([\w:-]+)(\s*=\s*)(?:"([^"]*)"|'([^']*)'|[^\s>]+)/g;
  const localizableAttributes = new Set(['aria-label','aria-description','title','placeholder','alt']);

  function register(catalog) {
    for (const [label,translation] of Object.entries(catalog)) {
      if (!Object.hasOwn(english,label)) english[label] = translation;
    }
    localizedTemplates = new WeakMap();
  }

  const escapeMarkup = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

  function translateStatic(value) {
    const label = value.trim().replace(/\s+/g,' ');
    return Object.hasOwn(english,label) ? value.replace(value.trim(),escapeMarkup(english[label])) : value;
  }

  function translateTemplate(strings) {
    let literalTag = '';
    let implicitOption = false;
    return strings.join(hole).replace(markup, token => {
      const match = /^<(\/?)([a-z][\w:-]*)/i.exec(token);
      if (literalTag) {
        if (match?.[1] && match[2].toLowerCase()===literalTag) literalTag = '';
        return token;
      }
      if (!match) {
        if (token.startsWith('<') || implicitOption) return token;
        return token.split(hole).map(translateStatic).join(hole);
      }

      const [,closing,rawTag] = match;
      const tag = rawTag.toLowerCase();
      if (tag==='script' || tag==='style' || tag==='textarea') {
        if (!closing) literalTag = tag;
        return token;
      }
      if (tag==='option') implicitOption = !closing;
      return token.replace(htmlAttribute,(attribute,space,name,equals,doubleQuoted,singleQuoted)=>{
        if (tag==='option' && name.toLowerCase()==='value') implicitOption = false;
        const value = doubleQuoted ?? singleQuoted;
        if (value===undefined || value.includes(hole) || !localizableAttributes.has(name.toLowerCase())) return attribute;
        const quote = doubleQuoted===undefined ? "'" : '"';
        return space+name+equals+quote+translateStatic(value)+quote;
      });
    }).split(hole);
  }

  function html(strings,...values) {
    let parts = strings;
    if (language==='en') {
      if (!localizedTemplates.has(strings)) localizedTemplates.set(strings,translateTemplate(strings));
      parts = localizedTemplates.get(strings);
    }
    return parts.reduce((result,part,index)=>result+(index?values[index-1]:'')+part,'');
  }

  const current = () => language;
  const text = label => language === 'en' && Object.hasOwn(english,label) ? english[label] : label;
  const format = (label,values) => text(label).replace(/\{(\w+)\}/g,(token,key)=>
    Object.hasOwn(values,key) ? values[key] : token);
  const textMarker = label => `data-crm-text="${esc(label)}"`;
  const span = label => `<span ${textMarker(label)}>${esc(text(label))}</span>`;
  function setText(element,label) {
    element.dataset.crmText = label;
    element.textContent = text(label);
  }
  const attributes = { 'aria-label':'aria', title:'title', placeholder:'placeholder' };
  const attr = (name,label) => `data-crm-${attributes[name]}="${esc(label)}" ${name}="${esc(text(label))}"`;
  const region = () => `data-crm-lang lang="${language}"`;

  function apply() {
    for (const element of document.querySelectorAll('[data-crm-lang]')) element.lang = language;
    for (const element of document.querySelectorAll('[data-crm-text]')) {
      const translated = text(element.dataset.crmText);
      if (element.textContent !== translated) element.textContent = translated;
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
      <p class="note" id="crm-language-help">${span('Odabir jezika pamti se u ovom pregledniku.')}</p>
    </section>`;
  }

  document.addEventListener('change',event=>{
    const select = event.target;
    if (select.id!=='crm-language' || !choices.includes(select.value)) return;
    language = select.value;
    try { localStorage.setItem(key,language); } catch {}
    apply();
  });

  window.TractoCrmLanguage = { current,text,format,textMarker,span,setText,attr,region,apply,panel,html,register };
  const authPage = document.querySelector?.('[data-crm-auth-page]');
  if (authPage) {
    const select = authPage.querySelector('#crm-language');
    if (select) select.value = language;
    apply();
  }
})();
