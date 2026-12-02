# Početak implementacije TRACTO SaaS

Cilj je uspostaviti izvorni repozitorij i provjerljiv početak razvoja iz
postojeće samostalne verzije. Aktivni CRM na 8088 određuje funkcije, dizajn i
očekivano ponašanje. V2 služi kao izvor ideja.

- [x] Ponoviti osnovne HTTP provjere izvorne verzije na izdvojenoj testnoj bazi.
- [x] Odvojiti stvarne kontakte, referentne skupove, tajne i bazu od Git povijesti.
- [x] Potvrditi regresiju spremanja adrese i primijeniti popravak.
- [x] Postaviti privatni GitHub repozitorij i konfiguraciju za automatsku provjeru.
- [x] Pripremiti [matricu funkcionalnosti](../../matrica-funkcionalnosti.md)
  prema izvornoj samostalnoj verziji.
- [ ] Zaključiti provjere iz matrice prije produkcijskog prijelaza.
- [x] Dodati lokalne račune za prodavatelje. Svi imaju pristup poslovnim
  podacima. Super admin jedini upravlja računima drugih prodavatelja.
- [x] Uvesti globalnu pretragu poslovnih zapisa s prečacem i odabirom
  rezultata tipkovnicom.
- [x] Dodati Excel i CSV izvoz filtriranog kataloga s varijantama.
- [x] Dodati Excel i CSV izvoz filtriranih narudžbi i ponuda.
- [x] Evidentirati metapodatke izvoza narudžbi i ponuda u SQLite i PostgreSQL.
- [x] Prikazati oznaku pokrenute Docker izrade i dostupnu Git reviziju.
- [x] Izraditi konzistentnu SQLite kopiju uz aktivan CRM i probno obnoviti
  zasebnu instalaciju uz očuvanje računa, poslovnih podataka i audita.
- [x] Provjeriti PostgreSQL kopiju aktivne instance i obnovu u praznu
  instancu sa sintetičkim podacima i praznom tablicom sesija.
- [x] Pripremiti i provjeriti prijenos sintetičke SQLite kopije u PostgreSQL.
- [x] Povezati CRM poslužitelj s PostgreSQL-om kroz opcionalnu Compose
  konfiguraciju i provjeriti HTTP tokove na novoj i probno migriranoj instanci.
- [x] Automatizirati usporedbu sadržaja SQLite kopije i PostgreSQL baze
  poslije probnog prijenosa, prije pokretanja CRM-a.
- [ ] Ponoviti prijenos na odobrenoj kopiji aktivnog volumena i potvrditi
  ostale poslovne radnje prije produkcijskog prijelaza.
- [x] Dodati administratorsku provjeru veze s e-racuni.com čitanjem artikla.
- [x] Potvrditi vezu čitanjem artikla kroz konfigurirani TRACTO API račun.
- [x] Dodati lokalnu provjeru podataka spremljene narudžbe.
- [x] Uvesti katalog e-računa kroz pregled, uz spremanje polja iz ProductList.
- [x] Provjeriti stvarni TRACTO katalog u praznoj Docker instanci. Svih 1.073
  artikala i polja iz `ProductList` spremljeno je nakon potvrde. Provjereni
  su povijest uvoza i dostupnost kataloga nakon ponovne prijave.
- [x] Usporediti polja cijene na stvarnom TRACTO katalogu i prikazati
  predložene CRM iznose prije potvrde. Primjena `grossPrice` ostaje opcionalna.
- [ ] Potvrditi TRACTO pravilo za odabir cijene bez PDV-a, uključujući artikle
  sa zasebnim cjenikom, prije zadavanja automatskog mapiranja.
- [x] Dodati uvoz slika i PDF privitaka iz detalja uvezenog artikla preko
  `ProductImageList` te ih spremiti u bazu.
- [x] Dodati skupni uvoz slika i privitaka kataloga, s pauziranjem i
  nastavkom nakon prekida.
- [x] Dodati uvoz zasebnog EUR cjenika po datumu i artiklu. Cjenik se
  sprema zasebno od cijene koja se koristi u ponudama i narudžbama.
- [ ] Potvrditi pozitivan dohvat na TRACTO artiklu s postojećim cjenikom.
  `ProductPriceListGet` za četiri uzorkovana aktivna TRACTO artikla s
  oznakom `useOfPriceList` javio je da cjenik nije dostupan za upitani datum.
- [x] Omogućiti početak bez poslovnih DEMO zapisa ili s oglednim podacima
  te potvrđeno uklanjanje označenih zapisa.
- [x] Dodati provjeru šifre pojedine stavke u katalogu e-računa bez slanja
  poslovnih podataka narudžbe.
- [ ] Potvrditi prijenos u odobrenom e-računi testnom računu. Provjeriti
  nastaje li narudžba u stanju nacrta, kako se provjerava referenca narudžbe
  nakon prekinutog odgovora i kako se prenose cijene i adrese dostave.
- [x] Pripremiti i provjeriti [zasebne Compose instalacije](../../instalacije-na-vps-u.md)
  za TRACTO i buduće klijente sa sintetičkim podacima.

- [x] Pripremiti raspoređene kopije SQLite i PostgreSQL baza po instanci,
  provjeriti integritet i dokumentirati aktivaciju na VPS-u.
- [x] Provjeriti obnovu raspoređenih SQLite i PostgreSQL kopija u izdvojenoj
  instalaciji i odbiti oštećenu kopiju i zauzeto odredište.
- [x] Dodati provjeru starosti i SHA-256 zbroja najnovije dovršene kopije
  po instanci.
- [ ] Aktivirati raspored kopija na VPS-u i provjeriti obnovu prve VPS kopije.
- [x] Dodati odabir osnovne palete prijave i CRM sučelja po instanci.
- [x] Prikazati palete u Postavkama s trenutnom primjenom i povratom na
  zadanu paletu instalacije.
- [x] Dodati opcionalnu Google prijavu uz potvrđeno povezivanje s postojećim računom.
- [x] Potvrditi prijavu kroz konfigurirani TRACTO Google OAuth klijent.
  Korisnik je 1. prosinca 2026. potvrdio uspješnu prijavu nakon ponovnog
  povezivanja na lokalnoj verziji `b6c2d93`.
- [x] Dodati lokalni odabir jezika i engleski prijevod navigacije,
  zaglavlja i globalne pretrage.
- [x] Prevesti pravila prioriteta, postavke e-računa i poruke provjere veze.
- [x] Prevesti kopije CRM podataka, uvoz stare kopije i povijest izvoza.
- [x] Prevesti račune prodavatelja i povijest korisničkih računa u Adminu.
- [x] Prevesti popise narudžbi i ponuda te kontrole njihova izvoza.
- [x] Proširiti englesko sučelje na prijavu, prodajne dokumente, nadzorne
  ploče, karte, imenik, kartice partnera, kvalifikaciju, katalog, kampanje
  i uvoze. Provjeriti obje jezične postavke na glavnim CRM putanjama.
- [x] Dodati prečac na sadržaj i provjeriti fokus CRM dijaloga tipkovnicom.
- [x] Ujednačiti fokus kod promjene CRM stranice i povratka kroz povijest.
- [x] Provjeriti osnovne CRM putanje na 320, 360 i 768 px u oba jezika
  te popraviti vodoravno prelijevanje sadržaja.
- [x] Omogućiti fokus i vodoravno pomicanje širokih tablica tipkovnicom.
- [x] Uključiti lokalne provjere prikaza i tipkovnice u GitHub Actions.

## Provjere privatnosti prije produkcije

- Evidentirati svrhe i pravne osnove za uvezene kontakte, uključujući kontakte
  iz javnih izvora. Odrediti kategorije podataka kojima prodavatelji trebaju
  pristup i zabilježiti obrazloženje zajedničkog pristupa.
- Definirati rokove čuvanja i postupke ispravka, izvoza i brisanja podataka.
  Rokovi obuhvaćaju audit zapise, ručne izvoze i sigurnosne kopije.
- JSON kopija uključuje poslovne podatke cijelog radnog prostora. Redovni
  izvoz iz baze bilježi ID računa, vrijeme i reviziju. Za oporavak lokalnih
  izmjena dostupan je izvoz iz preglednika bez servernog zapisa.
- Ograničiti osobne podatke u logovima i slati e-racuni.com samo podatke
  potrebne za odabranu radnju. Koristiti sintetičke podatke u CI i stagingu.
- Provjeriti ugovorne uloge i uvjete za VPS i računovodstvenu integraciju.
