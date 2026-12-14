# TRACTO CRM — samostalna testna verzija

Izvorni statički CRM iz dostavljenog ZIP-a, Node.js 22 server i vlastita baza. Zadano se koristi SQLite, uz opcionalni PostgreSQL. Super administrator upravlja lokalnim računima prodavatelja. Dostupna je pripremna provjera veze s e-računima. Google prijava opcionalno se povezuje s postojećim CRM računima. Gmail ostaje otvorena stavka plana.

## Pokretanje
1. Instaliraj Docker s Compose dodatkom ili Node.js 22.13+.
2. Kopiraj `.env.example` u `.env`. Postavi svoj e-mail i jedinstvenu jaku lozinku (najmanje 12 znakova). APP_URL ostavi za lokalni test.
3. U mapi projekta pokreni `docker compose up -d --build` ili bez Dockera `node --env-file=.env server.mjs` za SQLite.
4. Otvori http://localhost:8080 i prijavi se. Lozinka se pohranjuje kao scrypt hash; varijable služe za stvaranje prvog računa, ne mijenjaju postojeću lozinku.

## Bočni izbornik

Na vrhu su TRACTO dashboard, Zadaci i pozivi, Kalendar, Potencijalni kupci,
Kupci i Ponude kupcima. Povezani prodajni profil dodaje prečac **Moj prodajni dan**.

- **Prodaja** okuplja dashboard prodaje, kvalifikaciju, upite za ponudu, prodaju i narudžbe, proizvode i marketing.
- **Baze i kontakti** sadrže imenik, opću bazu, potencijalne distributere i uvoz podataka. Uz Tabidoo se pojavljuju i poslovnice i aktivnosti.
- **Karte** otvaraju kartu kontakata i kartu tržišta.

Odjeljak s trenutačnom stranicom otvara se automatski. Postavke i Admin
ostaju ispod odjeljaka, ovisno o ovlastima.

## Kartica kupca

Otvori **Kupci** i klikni naziv kupca. Ime prodavatelja otvara podatke i dodjelu odgovorne osobe.
Sastanci i zadaci sa statusom Planirano pojavljuju se u kalendaru i na stranici Zadaci i pozivi.
Ugovori, reklamacije i uzorci evidentiraju se kao zapisi sa statusom. E-mail otvara Gmail.

### Izvori prodaje i financije

Za kupca povezanog uvozom partnera CRM na otvaranju kartice čita izdane račune preko
[SalesInvoiceList](https://e-racuni.hr/rhr/ApiDocumentation) po identifikatoru partnera.
Pristup imaju prijavljeni prodavatelji i administrator. Potrebna je ovlast čitanja izlaznih računa
za API korisnika. Poslužitelj šalje pregledniku samo podatke potrebne za karticu. Dohvat ne
mijenja ERP. Podaci s računa ostaju u memoriji kartice, a uneseni troškovi u CRM-u.

- Pregled i Kupnje koriste CRM narudžbe ili izdane račune. Ako nema narudžbi, polazište su dostupni računi. Iznosi se ne zbrajaju između izvora.
- Procjena koristi prosjek razmaka različitih datuma, zasebno po kupcu i artiklu. Za sezonske kupce datum se ne procjenjuje. Cijena na računu temelji se na iznosu stavke bez PDV-a nakon popusta po jedinici.
- Preostali potencijal je zbroj potencijala iz godišnjih planova programa umanjen za prodaju te godine, najmanje nula. Bez tih iznosa koristi se godišnji plan kupca.
- Financije prikazuju otvorene iznose izdanih računa u EUR, bez zasebnih odobrenja i drugih knjiženja glavne knjige. Kašnjenje je prosjek dana nakon dospijeća za potpuno plaćene račune s poznatim datumom naplate. Ranije plaćanje računa se kao nula dana.
- Bruto dobit računa se iz godišnjeg prihoda bez PDV-a i ručno evidentirane nabavne vrijednosti. Profitabilnost dodatno uključuje izravne troškove. Prazan iznos predstavlja nepoznat trošak. Izračun se prikazuje samo uz potpune podatke.
- Pri 500 rezultata upit se dijeli po datumima. Ako se cjeloviti podaci ne mogu dohvatiti ili postoji druga valuta, zbirni se iznosi ne prikazuju.

## Računi prodavatelja

Prvi račun je super administrator. Nakon prijave otvori **Admin → Tim → Računi
prodavatelja**. Ondje možeš dodati račun, urediti ime, e-mail ili lozinku te
deaktivirati ili ponovno aktivirati prodavatelja. Prodavatelji imaju pristup
istim poslovnim podacima. Obrazac za račune vidljiv je super administratoru.

U **Admin → Tim → Moj prodajni profil** super administrator može odabrati
slobodan aktivni profil ili **Novi prodajni profil** i kliknuti **Spremi profil**.
Zadržava administratorske ovlasti i dobiva prečac **Moj prodajni dan**.
Odabir **Bez prodajnog profila** oslobađa profil i čuva njegove dodjele i rezultate.

Deaktivacija, promjena e-maila i postavljanje nove lozinke poništavaju
aktivne sesije tog prodavatelja. Novi račun zadano dobiva **Novi prodajni profil**.
Možeš povezati i slobodan profil ili odabrati **Bez prodajnog profila**.
Opcijom **Dodaj profil bez računa** proširuješ tim bez otvaranja pristupa CRM-u.
Za slobodne profile koristi **Ukloni iz tima** i **Vrati u tim**.
Za povezani profil otvori **Uredi** i promijeni **Aktivan račun**.
Deaktivirani profil zadržava dodjele i rezultate te se izostavlja iz novih dodjela.
Povezani prodavatelj u
korisničkom računu ima prečac **Moj prodajni dan**. Deaktivacija zadržava
vezu s profilom. Za prijenos najprije odaberi **Bez prodajnog profila** na
prethodnom računu, a zatim poveži novi račun. Pristup poslovnim podacima,
dodjele i povijest zapisa ostaju isti.

Prije nadogradnje napravi konzistentnu kopiju SQLite baze. Instalacije sa
starom shemom zadržavaju postojeće vjerodajnice. Ako stara shema sadrži više
računa, `ADMIN_EMAIL` mora identificirati postojeći račun koji postaje super
administrator.

## Globalna pretraga

Otvori **Pretraži CRM** u zaglavlju ili pritisni **Ctrl+K** / **⌘K**.
Traži po nazivu kupca ili kontakta, šifri artikla odnosno broju narudžbe
ili ponude. Strelicama prelazi između rezultata, Enter ih otvara, a Escape
zatvara prozor. Prikazuje se najviše pet rezultata po skupini.
Za postojeće filtriranje popisa odaberi **Otvori popis potencijalnih kupaca**.

## Izvoz kataloga u Excel i CSV

U **Proizvodi → Izvoz artikala** odaberi **Preuzmi Excel** ili
**Preuzmi CSV**. Datoteka uključuje sve proizvode koji odgovaraju
trenutačnoj pretrazi i filtrima. Svaka varijanta ima svoj redak.
Excel čuva šifre kao tekst i cijene kao brojeve. CSV koristi UTF-8 i
točku sa zarezom kao razdjelnik. Pri ponovnom uvozu pregledaj predložene
promjene u odjeljku **Upravljanje katalogom**.
U **Admin → Povijest → Povijest izvoza** super administrator vidi potvrđene izvoze
kataloga s formatom i brojem izvezenih redaka varijanti.

## Izvoz partnera u Excel i CSV

Na popisima **Potencijalni kupci** i **Kupci** te u popisu **Tvrtke i
partneri** iz Tabidoo imenika odaberi **Izvoz partnera**. Datoteka obuhvaća
sve rezultate trenutačnih filtara, uključujući ostale stranice popisa.
Sadrži poslovne i kontaktne podatke, uključujući OIB i telefon kao tekst.
Sažetak izvoza vidljiv je super administratoru u **Povijesti izvoza**.

## Izvoz narudžbi i ponuda u Excel i CSV

U **Prodaja i narudžbe → Izvoz narudžbi** ili **Ponude kupcima → Izvoz ponuda**
preuzmi filtrirani popis. Stupci sadrže broj dokumenta, naziv kupca, datum,
neto iznos, status i dostupnu referencu u e-računima. Stari ogledni i
webshop dokumenti dostupni su u zasebnom povijesnom odjeljku. Datoteke se
pripremaju u pregledniku. **Povijest izvoza** super administratoru prikazuje
račun, vrijeme, vrstu, format i broj redaka koji prijavljuje preglednik.
Ako poslužitelj ne potvrdi evidenciju, CRM to prikazuje uz preuzimanje.

## Oznaka instalirane izrade

U **Korisničkom računu** prikazana je skraćena oznaka izrade. Izračunava se
iz aplikacijskih datoteka u Docker slici. Skripta za odvojene instance
dodaje i Git reviziju kad se gradi iz čiste radne kopije. Pokretanje
Node.js poslužitelja iz izvornog direktorija prikazuje oznaku radne kopije.

Cijeli identifikator za imenovanu instancu dostupan je iz kontejnera.

```sh
scripts/compose-instance.sh tracto /srv/tracto/tracto exec -T crm cat /app/build-info.json
```

## Vlastiti server

Za više instalacija na istom VPS-u koristi [upute za odvojene Compose instance](docs/instalacije-na-vps-u.md).

Docker sluša samo na loopback adresi. Postavi HTTPS reverse proxy prema 127.0.0.1:8080 i APP_URL na točan javni HTTPS origin. Ponovno pokreni kontejner. Ne izlaži HTTP port internetu. Ograniči pristup serveru i .env datoteci.

## Google prijava

1. U projektu otvori **Google Auth Platform**. Uredi **Branding** i
   **Audience**. Google Workspace organizacija može koristiti **Internal**.
   Za lokalnu probu s postavkom **External** dodaj svoj račun među testne
   korisnike. Pogledaj [Googleove upute](https://support.google.com/cloud/answer/15544987?hl=en).
2. U **Clients** izradi klijent vrste **Web application**. U
   **Authorized redirect URIs** dodaj `APP_URL` s putanjom
   `/auth/google/callback`. Primjeri su
   `http://localhost:18095/auth/google/callback` i
   `https://crm.example.com/auth/google/callback`. Na serveru koristi HTTPS.
3. U privatni `.env` upiši `GOOGLE_OAUTH_CLIENT_ID` i
   `GOOGLE_OAUTH_CLIENT_SECRET` pa ponovno pokreni CRM s istim volumenom.
4. Prijavi se postojećim CRM podacima, otvori **Postavke → Moj račun → Google prijava**,
   potvrdi CRM lozinku i odaberi Google račun s istom e-mail adresom.
   Nakon povezivanja možeš koristiti tipku za Google prijavu.

CRM koristi samo opsege `openid email`. U bazi čuva sažetak Googleova
identifikatora radi prepoznavanja računa. Događaji povezivanja i
odspajanja vidljivi su u povijesti korisničkih računa. Deaktivacija ili
administratorska promjena e-maila ili lozinke prodavatelja odspaja
Google račun i opoziva sesije. Prijava CRM lozinkom ostaje dostupna.
Google klijent i odobrenja uređuju se odvojeno za svaku instalaciju.
U obavijesti o privatnosti opiši Google prijavu i obradu identifikatora.
Pristupni zapisi reverznog proxyja za callback trebaju izostaviti query string.

## Provjera veze s e-računima

U privatnu `.env` datoteku servera unesi `ERACUNI_API_USERNAME`,
`ERACUNI_API_SECRET_KEY`, organizacijski `ERACUNI_API_TOKEN` i
`ERACUNI_PROBE_PRODUCT_CODE`. Za provjeru koristi API račun s pravom
čitanja artikala i šifru postojećeg artikla na odobrenom testnom
računu. Vrijednosti ostaju na poslužitelju.

Nakon ponovnog stvaranja CRM kontejnera kao super administrator otvori
**Postavke → e-računi → Provjeri vezu s e-računima**. Ista je provjera
dostupna u Adminu. Provjera poziva
`ProductGetByCode` i u sučelje vraća samo ishod. Prijenos narudžbi u
e-račune zasad ostaje isključen. [Službena referenca Product API-ja](https://e-racuni.com/Croatian/WikiPage?page=WS+API+Product&lang=Croatian&action=print)

U **Prodaja i narudžbe** otvori spremljeni nacrt i odaberi **Provjeri
podatke za e-račune**. CRM provjerava podatke kupca, šifre stavki,
količine i neto cijene u spremljenom nacrtu. Ova provjera ostaje unutar
CRM-a i ne potvrđuje postojanje artikala u e-računima.

Uz pojedinu stavku odaberi **Provjeri šifru** za provjeru u katalogu
e-računa. CRM čita šifru iz spremljenog nacrta i šalje je na
`ProductGetByCode`. Rezultat pokazuje postoji li artikl i je li označen
kao neaktivan. Podaci kupca, količine i cijene ostaju u CRM-u.

Odaberi **Provjeri sve šifre** za uzastopnu provjeru stavki spremljenog
nacrta. Rezultat se prikazuje uz svaku stavku. **Zaustavi provjeru**
prekida daljnje provjere i ostavlja već prikazane rezultate. Zadnji
rezultat i vrijeme provjere dostupni su i pri ponovnom otvaranju nacrta
dok je stranica učitana. **Provjeri preostale šifre** obuhvaća sporne i
neprovjerene stavke.

## Uvoz partnera iz e-računa

Superadministrator u **Baze i kontakti → Uvoz podataka → Dohvati sve partnere iz e-računa**
učitava popis preko metode `PartnerList`. Za dohvat se koriste već
konfigurirane API pristupnice. Novi zapisi zadano idu u kontakte, a cilj
uvoza može se promijeniti prije potvrde. CRM prikazuje nove, ažurirane i
preskočene retke te po zadanom popunjava samo prazna polja postojećih
zapisa. Potvrđeni uvoz bilježi se u povijesti uvoza.

## Prikaz proizvoda

Na stranici **Proizvodi** odaberi **Kartice** ili **Tablica**. U oba prikaza
možeš prikazati 10, 20, 50 ili 100 proizvoda po stranici. Pretraga, filtri
i sortiranje vrijede za sve stranice. Izvoz i dalje uključuje sve filtrirane
artikle i njihove varijante, neovisno o vidljivim stupcima.

U tablici klikni naziv stupca za sortiranje, filtriranje ili skrivanje.
Tekst možeš filtrirati po dijelu naziva, početku ili točnoj vrijednosti.
Brojčani stupci podržavaju i raspon. Oznaka „—” kod zalihe znači da
količina nije poznata. Aktivni filtri ostaju vidljivi iznad rezultata i kad
sakriješ stupac. Pojedini filtar ili sortiranje ukloni klikom na njegovu oznaku.

Povuci zaglavlje na drugo mjesto ili u izborniku stupca odaberi **Ulijevo**
ili **Udesno**. Gumb **Stupci** omogućuje vraćanje skrivenih stupaca i
zadanog rasporeda. Preglednik pamti prikaz, raspored, vidljivost stupaca,
sortiranje i broj redaka. Tekst pretrage i vrijednosti filtara ne spremaju se.

## Uvoz kataloga iz e-računa

Uz postavljene API vjerodajnice superadministrator može otvoriti
**Proizvodi → Upravljanje katalogom → Dohvati iz e-računa**.
CRM poziva `ProductList` bez filtera i prikazuje pregled prije potvrde.
Osvježavanje se pokreće ručno. Podatke sprema tek **Potvrdi uvoz valjanih
redaka** i to za sve stranice pregleda, uključujući retke izvan filtra.

- CRM traži postojeću vezu prema `documentID`, zatim šifru s očuvanim
  vodećim nulama i na kraju jednoznačan EAN s valjanom kontrolnom znamenkom.
  Dvosmislene retke preskače. Pod **Uredi vezu** možeš povezati slobodnu
  varijantu drugačije šifre ili preskočiti redak. Stara šifra ostaje dostupna
  za pretraživanje i povezivanje povijesnih računa s proizvodom.
- e-računi daju šifru, naziv, brend, jedinicu mjere i ostala dostupna ERP
  polja, uključujući nabavnu cijenu. Ručne izmjene poslovnih podataka
  zaštićene su prema zadanim postavkama. Lokalni ID, slike, opisi i
  kategorije ostaju sačuvani. Ako ERP artikl već postoji zasebno, **Uredi vezu**
  omogućuje kopiranje sadržaja sa slobodnog artikla uz očuvanje izvornika.
- Novi artikli bez veze ulaze u skupinu **Bez programa**. Stari artikli
  ostaju dostupni. Filtar izvora razdvaja povezane i nepovezane varijante.
- `WarehouseGetArticleStockQuantity` dohvaća zajedničku zalihu svih skladišta.
  Ako dohvat ne uspije, ostaje prethodno stanje. Ako u primljenom popisu
  nema šifre, količina je nepoznata. Vrijeme uz zalihu označava kad je
  prikazana vrijednost spremljena. Semafor kupca i dalje procjenjuje ciklus
  kupnje na temelju njegove povijesti.

Polje `grossPrice` ostaje u ERP podacima. Nakon što potvrdiš da odgovara
tvojoj cijeni bez PDV-a, u pregledu možeš odabrati njegovu primjenu na CRM
cijenu. Pregled prikazuje nove iznose uz prethodne cijene. Odabir primjenjuje
samo valjane iznose s valutom EUR i do pet decimala. Ostala polja artikla
uvoze se i kada iznos ne ispunjava te uvjete. Pregled uvoza ima ograničenje
od 10.000 artikala i odbija prevelike odgovore.

### Potrošnja API-ja i zaustavljanje integracije

U **Postavke → e-računi → Potrošnja API-ja** super administrator može
pregledati zadnja 24 sata, zadnjih 30 poziva i ručno zaustaviti slanje.
Otvaranje i osvježavanje pregleda čita samo CRM bazu. Evidencija sadrži
metodu, vrijeme, trajanje, HTTP status i ishod odgovora servisa. Lokalna
validacija poslovnih podataka može odbiti i odgovor koji je servis označio
uspješnim. Ne spremaju se parametri, tijela poruka ni vjerodajnice.
Starije zapise CRM čisti nakon sedam dana, pri pozivima i jednom na sat.
Broj zahtjeva u redu i pogodaka predmemorije odnosi se na trenutni proces.

Prije prve nadogradnje postavi `ERACUNI_START_PAUSED=true` u privatni
`.env` ako želiš pokrenuti CRM bez slanja zahtjeva. Postavka se koristi
samo za prvi zapis u tablici `erp_gate`. Nakon toga stanje određuje baza.
Kod odbijene prijave, HTTP 401 ili 403 CRM obustavlja nove pozive,
uključujući pozadinski dohvat slika. Tek nakon što je API račun ponovno
dostupan odaberi **Provjeri vezu i nastavi**. Potvrda šalje jedan
`ProductGetByCode` s postavljenom probnom šifrom. Samo uspješna provjera
omogućuje daljnje pozive. Obična provjera veze ne uklanja blokadu.

API zahtjevi iz jedne CRM baze čekaju završetak prethodnog odgovora i
još 1,5 sekundi. HTTP 429 produljuje stanku na najmanje jednu minutu.
Pravila vrijede i za zasebne stranice pri dohvatu računa. Različite CRM
baze i druge aplikacije nemaju zajednički red. Ne dijeli API korisnika
između razvoja i produkcije. Ako više aplikacija koristi isti izlazni IP,
potrebno je uskladiti i njihovu ukupnu učestalost.
[Pravila servisa](https://eurofaktura.com/rhr/ApiDocumentation)

CRM do pet minuta ponovno koristi uspješno dohvaćene račune istog ERP
partnera iz memorije procesa. Podaci se ne spremaju u evidenciju poziva.
Gumb **Osvježi iz e-računa** pokreće novi dohvat uz ista ograničenja.
Zaustavljanje novih poziva ne uklanja postojeću predmemoriju.

### Automatski dohvat fotografija

Uz postavljene API vjerodajnice CRM na poslužitelju provjerava artikle
bez fotografije nakon pokretanja, potvrde uvoza kataloga i periodički.
Prilikom dohvata računa kupca u red ulaze i šifre stavki koje još nisu
u katalogu. Za ovaj postupak CRM bilježi šifru artikla bez podataka o
kupcu i računu. Za artikl bez ERP veze koristi se lokalna šifra.
Zatvaranje preglednika ne prekida obradu. Za isključivanje postavi
`ERACUNI_AUTO_IMAGES=false` i ponovno kreiraj CRM kontejner.

CRM provjerava jednu šifru odjednom. Prednost imaju spremljena slika
artikla i naslijeđena slika varijante. Iz odgovora `ProductImageList`
sprema se prva podržana slika. Ako slike nema, nova provjera slijedi
nakon sedam dana, a kod greške nakon najmanje sat vremena. Tri uzastopne
greške uvode stanku od 15 minuta. Ručni dohvat ima prednost. Napredak se
vidi u **Proizvodi → Upravljanje katalogom**. Otvoreni katalog i kartica
kupca osvježavaju slike bez ponovnog učitavanja stranice.

### Ručni uvoz fotografija i privitaka

U detaljima uvezenog artikla superadministrator može odabrati **Uvezi slike
i privitke iz e-računa**. CRM preuzima PNG, JPEG, WebP i PDF datoteke
do 5 MiB po datoteci. Postojeća fotografija u CRM-u ima prednost u prikazu.
Ponovni uvoz iste datoteke ne stvara duplikat. Uvezene datoteke dostupne su
prijavljenim korisnicima i uključene su u kopiju baze i prijenos na
PostgreSQL.

Za cijeli prethodno uvezeni katalog otvori **Proizvodi → Upravljanje
katalogom → Skupni uvoz slika i privitaka**. Uvoz obrađuje jedan artikl
odjednom dok je kartica otvorena. Gumb **Pauziraj uvoz** zaustavlja uvoz
nakon trenutačnog artikla. Pri ponovnom pokretanju CRM nastavlja s
preostalim i neuspjelim artiklima. Nova verzija privitka za već provjeren
artikl može se dohvatiti iz detalja tog artikla.

U detaljima ERP artikla otvori **Cjenik e-računa**. Superadministrator
odabire datum i uvozi cjenik u EUR. Prijavljeni korisnici vide zadnji
uspješno spremljeni cjenik i datum za koji je preuzet. Ako za novi datum
nema cjenika ili dohvat ne uspije, postojeći cjenik ostaje dostupan.
Iznosi iz cjenika spremaju se zasebno od CRM prodajne cijene koja se koristi
u ponudama i narudžbama.
[Službena referenca za katalog](https://e-racuni.com/Croatian/WikiPage?action=print&lang=Croatian&page=WS+API+Product)

## Pokretanje s PostgreSQL-om

Za novu Docker instancu koristi zaseban Compose projekt. U njegovoj `.env`
datoteci postavi `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `APP_URL`, `PORT`
te dvije različite jake lozinke `POSTGRES_PASSWORD` i
`POSTGRES_ADMIN_PASSWORD`. Prva pripada PostgreSQL ulozi `tracto_app`
koju koristi CRM. Druga pripada PostgreSQL administratoru. Baza je na
privatnoj Compose mreži, a podatke čuva u zasebnom volumenu.

```sh
docker compose -p tracto-pg -f compose.yaml -f compose.postgres.yaml up -d --build --wait
```

Pokretanje s praznom bazom izradit će prvi CRM račun iz `ADMIN_EMAIL` i
`ADMIN_PASSWORD`. U postojećoj PostgreSQL bazi nastavljaju vrijediti
postojeći računi. Za vanjsku bazu koristi `DB_BACKEND=postgres` i
postavke `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` i `PGPASSWORD`.
Za PostgreSQL bez Dockera najprije instaliraj zaključane ovisnosti s
`npm ci --omit=dev --ignore-scripts`. PostgreSQL uloga mora imati ovlast
stvaranja sheme u praznoj bazi ili biti vlasnik sheme `tracto` iz probnog
prijenosa. Za bazu izvan privatne mreže konfiguriraj provjereni TLS.

SQLite i PostgreSQL koriste zasebne baze. Za postojeće podatke najprije
izradi i provjeri kopiju te primijeni postupak probnog prijenosa ispod.
Ista PostgreSQL uloga treba izvršiti prijenos i pokretati CRM nad
prenesenom shemom.

## Podaci
SQLite datoteka `data/crm.sqlite` (Docker volume crm_data) ostaje nakon restarta. Stvarni podaci stare cloud baze nisu uključeni u originalni ZIP. U starom CRM-u preuzmi kopiju JSON kroz Podaci i račun, zatim uvezi u novu praznu bazu prije prvog spremanja. Postojeći CRM koristi snapshot s kontrolom revizije, ne normalizirane SQL tablice. Dio starih postavki može ostati u lokalnom browser storageu.

U **Postavke → CRM podaci → Kopije CRM podataka** preuzmi redovnu JSON kopiju iz baze
ili kopiju iz preglednika radi oporavka nespremljenih izmjena. Redovni
izvoz u evidenciji čuva ID računa, vrijeme i reviziju baze. Super
administrator vidi do 50 posljednjih evidentiranih izvoza u **Povijesti
izvoza**. Kopija iz preglednika radi i bez veze te se tada ne
evidentira na serveru.

## Povijest uvoza

U **Admin → Povijest → Povijest uvoza** super administrator vidi do 50 posljednjih
potvrđenih uvoza artikala i partnera. Uz račun i vrijeme prikazuju se vrsta
uvoza, broj dodanih i ažuriranih redaka iz potvrđenog pregleda te nova
revizija baze. Evidencija sadrži metapodatke bez naziva datoteke i sadržaja
redaka. Sprema se zajedno s uvezenim podacima i uključena je u kopiju baze
i prijenos na PostgreSQL.

## SQLite sigurnosna kopija i obnova

Za kopije izrađene rasporedom koristi [postupak obnove po instanci](docs/instalacije-na-vps-u.md#probna-obnova-automatske-kopije).

Kopija se može izraditi dok CRM radi. Sadrži poslovne podatke, račune,
hashove lozinki i audit, bez aktivnih sesija. Za svaku naredbu na izvoru
koristi isti Compose projekt i datoteke kojima je instalacija pokrenuta.
Primjer u nastavku koristi zadani projekt, a za imenovani dodaj `-p IME`.

```sh
(
  set -eu
  umask 077
  mkdir -p backups
  backup_dir=$(mktemp -d "./backups/tracto-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
  container_dir=$(docker compose exec -T crm mktemp -d /tmp/tracto-sqlite.XXXXXX)
  trap 'docker compose exec -T crm rm -f -- "$container_dir/crm.sqlite"; docker compose exec -T crm rmdir -- "$container_dir"' EXIT
  docker compose exec -T crm node db-backup.mjs create "$container_dir/crm.sqlite"
  docker compose cp "crm:$container_dir/crm.sqlite" "$backup_dir/crm.sqlite"
  chmod 600 "$backup_dir/crm.sqlite"
  printf '%s\n' "$backup_dir/crm.sqlite"
)
```

Za probnu obnovu koristi novi Compose projekt i prazan volumen. Primjer
koristi port `18097`, koji mora biti slobodan. Prije pokretanja obnovljene
instance izdvoji instalaciju tako da njezin `APP_URL` odgovara tom portu.
Za test je dovoljna lokalna datoteka `compose.restore.yaml`.

```yaml
services:
  crm:
    environment:
      PORT: "18097"
      APP_URL: http://localhost:18097
```

```sh
export PORT=18097
docker compose -p tracto-restore -f compose.yaml -f compose.restore.yaml build crm
docker compose -p tracto-restore -f compose.yaml -f compose.restore.yaml run --rm --no-deps -T crm sh -c '
  set -eu
  umask 077
  file=$(mktemp)
  trap "rm -f -- \"\$file\"" EXIT
  cat > "$file"
  node db-backup.mjs restore "$file"
' < ./backups/ODABRANA_KOPIJA/crm.sqlite
docker compose -p tracto-restore -f compose.yaml -f compose.restore.yaml up -d
```

Alat odbija obnovu ako u odredišnom volumenu već postoji SQLite baza ili
njezine pomoćne datoteke. Nakon obnove prijavi se postojećim računom i
provjeri reprezentativne zapise. `.env` i `instance-data/` čuvaj zasebno
u šifriranoj pohrani s ograničenim pristupom, kao i kopiju baze. Za
instalacije bez Dockera koristi `node db-backup.mjs create PUTANJA` ili
`DATA_DIR=./obnova node db-backup.mjs restore PUTANJA`. Na obnovljenu bazu
aplikaciju usmjeri vrijednošću `DATA_DIR`.

## PostgreSQL sigurnosna kopija i obnova

U Docker instalaciji alat koristi PostgreSQL klijent iz kontejnera.
Kopija se izrađuje dok je CRM dostupan. Obuhvaća poslovno stanje, račune,
hashove lozinki, prodajne profile i audit. Tablica aktivnih sesija u kopiji
ostaje prazna. `pg_dump` čita konzistentan prikaz baze tijekom rada CRM-a.
[PostgreSQL 17 dokumentacija za pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html)

Za izvor koristi identifikator i direktorij postojeće PostgreSQL instance.
Pripremi privatni direktorij za kopije i odaberi novo ime arhive.

```sh
umask 077
mkdir -p backups
backup_file="./backups/tracto-$(date -u +%Y%m%dT%H%M%SZ).dump"
scripts/postgres-backup.sh create tracto /srv/tracto/tracto "$backup_file"
```

Za obnovu pripremi novi direktorij instance s vlastitom `.env` datotekom,
portom i adresom. Podigni samo PostgreSQL kako bi odredište ostalo prazno
do obnove. Upotrijebi pouzdanu arhivu izrađenu ovim alatom.

```sh
scripts/compose-instance.sh tracto-proba /srv/tracto/tracto-proba --postgres up -d --wait postgres
scripts/postgres-backup.sh restore tracto-proba /srv/tracto/tracto-proba "$backup_file"
scripts/compose-instance.sh tracto-proba /srv/tracto/tracto-proba --postgres up -d --build --wait
```

Obnova u jednoj transakciji odbija odredište koje već ima CRM shemu.
Nakon obnove prijavi se izvornim CRM računom i provjeri poslovne podatke,
prodajne profile i audit. Postavke `.env`, PostgreSQL lozinke i
`instance-data/` čuvaju se odvojeno. Arhiva uključuje osobne podatke i
hashove lozinki. Čuvaj je u šifriranoj pohrani s ograničenim pristupom.
[PostgreSQL 17 dokumentacija za pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)

## Probni prijenos na PostgreSQL

Alat za migraciju prenosi kopiju trenutačne
SQLite sheme u zasebnu, praznu PostgreSQL bazu i stvara shemu `tracto`.
Prenosi poslovno stanje i reviziju, račune s postojećim hashovima
lozinki, prodajne profile i audit. Tablica sesija ostaje prazna. Poslovno
stanje u PostgreSQL-u zadržava postojeći JSON format.

1. Ako kopija potječe iz starije verzije CRM-a, prvo je obnovi i pokreni
   trenutačnu verziju nad tom kopijom. Zatim izradi novu SQLite kopiju
   postupkom opisanom iznad.
2. Pripremi praznu probnu PostgreSQL bazu i korisnika s ovlasti za stvaranje
   sheme u toj bazi. Na računalu koje pokreće prijenos trebaju Node.js 22.13+
   i PostgreSQL klijent `psql`. Ako baza traži lozinku, koristi lokalnu
   `.pgpass` datoteku s dozvolama `0600`.
3. Nakon prijenosa pokreni provjeru nad istom kopijom i istom PostgreSQL
   bazom. Učini to prije pokretanja CRM-a i prijave korisnika.

```sh
export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=tracto_rehearsal PGUSER=tracto_migration
node migrate-postgres.mjs ./backups/ODABRANA_KOPIJA/crm.sqlite
node migrate-postgres.mjs --verify ./backups/ODABRANA_KOPIJA/crm.sqlite
```

`--verify` uspoređuje sadržaj poslovnog stanja, računa i audit tablica te
potvrđuje da je tablica sesija prazna. Provjera samo čita baze, ne ispisuje
pojedinačne zapise i vraća nenulti izlazni kod ako postoji razlika.

Uvoz je jedna transakcija. Popunjena odredišna baza ili nevaljana kopija
zaustavljaju prijenos. PostgreSQL probnu bazu zaštiti kao i SQLite kopiju.
Prije produkcijskog prijelaza ponovi postupak na odobrenoj kopiji stvarnih
podataka i potvrdi CRM radnje. Za PostgreSQL kopije koristi [postupak iznad](#postgresql-sigurnosna-kopija-i-obnova).

## Izvorni repozitorij i podaci instalacije

Ovaj repozitorij polazi od samostalne verzije na portu 8088. Uključuje prazne
razvojne podatke za Tabidoo i referentne baze. Oni omogućuju pokretanje za
razvoj i CI. Za potpunu provjeru postojeće funkcionalnosti koristi izvorne
datoteke montirane na iste URL-ove.

1. Napravi privatni direktorij `instance-data` (dozvole direktorija `0700`).
2. Iz autorizirane kopije izvornog `public/` prenesi `tabidoo-data.js`,
   `crm-distributors-europe.json` te svih osam `crm-prospect-*.json`.
   Datoteke moraju biti čitljive korisniku kontejnera. Za prenosivu
   konfiguraciju pojedinačnih bind mountova koristi `0644` unutar
   direktorija `0700` čiji pristup kontrolira vlasnik instalacije.
3. Kopiraj `.env.example` u `.env`, postavi vlastite vrijednosti i uskladi
   `PORT=8088` s `APP_URL=http://localhost:8088` za lokalno pokretanje.
4. Pokreni `docker compose -p tracto-saas-dev -f compose.yaml -f compose.instance.yaml up -d --build`
   na portu koji pripada toj instalaciji. Datoteke iz `instance-data`
   montiraju se samo za čitanje i moraju postojati prije pokretanja.
   Za paralelan rad s postojećom instancom koristi drugi port i odgovarajući origin.

`.env`, SQLite baza i `instance-data/` isključeni su iz Gita i Docker
build konteksta. Za prijenos postojeće baze koristi konzistentnu kopiju
aktivnog SQLite volumena. Radna kopija i staging imaju vlastite volumene.

## Provjere u pregledniku

Za pokretanje provjera koristi Node.js 24.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npx --no-install playwright install --only-shell chromium
npm run test:browser
```

Na Linuxu dodaj `--with-deps` pri instalaciji preglednika ako nedostaju
sistemske biblioteke. Test pokreće vlastiti CRM s privremenom SQLite bazom i
oglednim Tabidoo zapisima. Aktivna instanca i njezine postavke nisu potrebne.
