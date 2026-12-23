# Evidencija izmjena

## U pripremi

- Dodan je zaseban staging s PostgreSQL-om i demo podacima, oznakom STAGING pri prijavi i u CRM-u te ručnom objavom iz grane main ili staging. Vodič je u docs/staging.md.

- Dodana ručna objava testiranog maina kroz GitHub Actions uz provjeru PostgreSQL kopije, spremnosti CRM-a i pokušaj povratka prethodne slike. Upute za tim nalaze se u AGENTS.md i docs/objava-produkcije.md.

- Potencijalni kupci dobili su karticu s pregledom faze, sljedećeg kontakta, ponuda i planiranih aktivnosti te karticama i brzim radnjama kao kod kupaca. Računi se dohvaćaju na zahtjev.
- Prodaja prikazuje današnje aktivnosti uz svakog prodavatelja i na njegovoj stranici. Brojači se vode od uvođenja po povezanom profilu prijavljenog korisnika i zagrebačkom datumu. Početno učitavanje baze i evidentirani uvozi ne ulaze u rezultate. Ručni rezultati ostaju odvojeni.

- Kartica kupca — tijekom dohvata računa pregled, kupnje, financije i popis računa prikazuju obrise sadržaja. Kod neuspjelog dohvata bez lokalnih narudžbi izostavljamo iznose koje nije moguće izračunati.

- Kartica kupca — ručna promjena u potencijalnog kupca ili kontakt uz potvrdu i evidenciju. Stare narudžbe ne poništavaju izbor pri učitavanju. Nova narudžba u CRM-u vraća status kupca.

- Dashboard prodaje — karta grupira kontakte po regijama u jednom prolazu. Za vrijeme prikaza nadzorne ploče podsjetnici za kupce koriste zajednički popis narudžbi po kupcu.

- Kartica kupca — graf prodaje prikazuje iznose po mjesecima, zbroj do današnjeg datuma, izvor i objašnjenje skale na hrvatskom i engleskom. Budući mjeseci razlikuju se od nulte prodaje.

- Partneri 1.3 — imenik e-računa prikazuje potvrđene parove jednom i otvara postojeću CRM karticu. Nepovezani zapisi i svi izvornici ostaju dostupni. Pregled uvoza uspoređuje i izvorni Tabidoo porezni broj te za novu vezu traži podudaranje države i naziva. Nema migracije baze ni automatskog dohvata.

- Partneri 1.2 — popis objašnjava zašto nedostaje provjera računa i uključuje izvorni porezni broj iz Tabidooa. Administrator može ponovno provjeriti jednoznačno povezane zapise. Pretraga svih redaka pregleda uvoza prikazuje ERP ID, cilj i razlog preskakanja bez novog dohvata.

- Partneri 1.1 — administratorska pozadinska provjera izdanih računa za 10, 100 ili sve preostale kandidate. Pokreće se ručno, koristi zajedničko ograničenje API-ja i čeka najmanje pet sekundi između partnera. Napredak i pauze čuvaju se u bazi. Prekinuti zahtjev, pogreška ili ograničenje zaustavljaju seriju do ručnog nastavka. Rezultat je sažetak za prijedlog kupca, bez automatske promjene statusa.

- Partneri 1.0 — Baze i kontakti → Svi partneri. Pregled izvora, statusa, kupnji, vlasnika i regije, pretraga i usporedba mogućih duplikata. Administrator može provjeriti račune za jedan zapis kroz postojeće ograničenje učestalosti i potvrditi prijedlog kupca. Popis sam ne zove e-račune. Evidencija sadrži sažetke za posljednjih 30 dana, a starije čisti sljedeći upis. Potvrda čuva dodjele i povijest te se bilježi u aktivnostima.

- Ponude i narudžbe 1.1 (15.12.2026.) — kompaktniji podaci kupca, dostava ispod stavki i sklopivi prijedlozi prema prethodnim kupnjama iz CRM-a i već učitanih računa. Bez dodatnih API poziva.

- Sučelje 1.0 (15.12.2026.) — zajednička skala teksta u rem jedinicama, veći kontrast, vidljiv fokus tipkovnice i prilagodljivi razmaci za prijavu, navigaciju, obrasce, tablice i prozore. Kartice proizvoda i prodajni lijevak prelamaju duge oznake. Dimenzije ispisa ponuda ostaju zasebne.

- Košarica 1.0.2 — poravnata polja količine, jedinične cijene i rabata u nacrtu. Na uskim ekranima cijena i rabat dijele isti red. Na desktopu su prošireni paneli košarice i nacrta ponude.

- Košarica 1.0.1 — povećana ikona s dva kružna kotača i više prostora uz brojač.

- Košarica kataloga 1.0.0 — na karticama se nakon dodavanja uređuje količina. U zaglavlju se prikazuje broj različitih artikala. Pregled košarice omogućuje izmjene, uklanjanje i izradu nacrta ponude s cijenama i rabatima kupca. Sadržaj je odvojen po korisničkom računu u pregledniku.

- e-računi 1.1.0 (15. 12. 2026.) — zajednički red svih API poziva po CRM bazi, razmak 1,5 sekundi, trajno zaustavljanje nakon odbijene prijave, ručni nastavak uz probni artikl, petominutna predmemorija računa i administratorska evidencija potrošnje. Dodane su tablice `erp_gate` i `erp_calls` za SQLite i PostgreSQL.

- e-računi 1.0.1 — na kartici kupca i kontakta posebno je označen onemogućen API pristup, bez prikaza korisničkog imena i sadržaja odgovora servisa.

- Tabidoo i e-računi 1.0.0 — provjera jedinstvenog OIB-a, pregled i poništavanje serije veza u PostgreSQL-u, zaštita od nesklada OIB-a i prikaz izdanih računa na povezanim kontaktima. Ponovni uvoz ažurira izvorni ERP zapis.

- U pregledu proizvoda dodan je tablični prikaz s filtrima i sortiranjem u zaglavljima, izborom vidljivih stupaca te premještanjem povlačenjem ili tipkama. Kartice i tablica dijele izbor broja proizvoda po stranici.

- Na uskim mobilnim ekranima povećan je bočni razmak uz postavke i omogućeno prelamanje naziva unutar gumba.

- Postavke su podijeljene na Moj račun, Pravila kontakta, e-račune i CRM podatke. Promjena cjeline čuva unesene rokove. Administrator ima prečace za uvoz partnera i upravljanje katalogom. Na manjim zaslonima izbornik je iznad sadržaja.

- Zvono prikazuje broj novih aktivnosti od zadnjeg pregleda. Otvaranje zvona ili poveznice „Vidi sve” na Dashboardu prodaje označava aktivnosti pročitanima za prijavljeni račun. Starije aktivnosti ostaju dostupne u pregledu.

- Poslužitelj automatski dohvaća fotografije koje nedostaju u katalogu i na stavkama računa kupaca. Zadržava postojeće slike, nastavlja nakon restarta i prikazuje napredak u upravljanju katalogom. Dodana je pohrana u SQLite i PostgreSQL te prijenos slika i statusa provjera.

- Katalog koristi e-račune kao primarni izvor poslovnih podataka i ukupne zalihe. Pregled prije potvrde omogućuje pretraživanje, ručno povezivanje varijanti i zaštitu ručnih izmjena. Zadržani su lokalne fotografije, opisi, kategorije i veze s ranijim šiframa.

- Semafor uz broj dana u stupcu Prosječni ciklus označava procjenu zaliha po artiklu, skoru narudžbu ili kašnjenje. Sezonske kupnje i artikli bez dovoljno povijesti imaju neutralnu oznaku.

- U odjeljku Ponavljanje kupnje uz naziv artikla prikazuje se fotografija iz kataloga ili ikona ako slika nedostaje.

- Kartica kupca okuplja prodajni pregled, uređivanje i dodjelu, povijest kupnji i procjene, dokumente, zadatke i sastanke, uzorke, reklamacije, konkurenciju i plan razvoja.
- Za povezane kupce dodan je dohvat izdanih računa iz e-računa, pregled potraživanja i kašnjenja te izračun marže i profitabilnosti nakon dopune troškova.

- Bočni izbornik ima šest izravnih prečaca, dodatni prečac za povezani prodajni profil te sklopive grupe Prodaja, Baze i kontakti i Karte. Adrese stranica ostaju iste.

- Super administrator može povezati svoj račun s prodajnim profilom, promijeniti ga ili odspojiti. SQLite i PostgreSQL automatski nadograđuju ograničenje profila uz očuvanje postojećih veza.

- Administracija je podijeljena na Tim, Plan i rezultate, Prodajna pravila, Upitnike, Novosti o proizvodima, e-račune i Povijest. Na manjim ekranima odjeljak se bira iz padajućeg izbornika.
- Tim odvaja korisničke račune od profila bez računa. Obrazac za dodavanje prodavatelja otvara se na zahtjev, a promjena kartice čuva započeti unos.

- Neuspješna prijava u pregledniku prikazuje poruku na obrascu i kod pogrešne lozinke zadržava e-mail.

- Superadministrator može proširiti i smanjiti prodajni tim, uključujući
  profile bez računa. Dashboard, izvještaji, dodjele i uvoz koriste
  promjenjiv popis prodavatelja. SQLite i PostgreSQL pri pokretanju
  nadograđuju dosadašnje ograničenje od četiri profila.

- Superadministrator može dohvatiti sve partnere iz e-računa iz **Uvoza
  podataka**, pregledati podudaranja i potvrditi spremanje u CRM.
- Aktivna stavka bočnog izbornika koristi pomičnu oznaku bez sjene.
- Pozadinska slika izbornika ostaje pri dnu vidljivog panela dok se stavke pomiču.
- Logo, stilovi i gumb za ispis učitavaju se i kada PDF prozor otvori
  statičke datoteke bez sesijskog kolačića.
- Poveznica **Uvoz podataka** vidljiva je u izborniku i bez Tabidoo imenika.
- Skupni uvoz prepoznaje odgovor e-računa za artikle bez privitaka.
  Manifest i ikone CRM-a dostupni su pregledniku i bez aktivne sesije.

- Nove instance mogu krenuti bez demo podataka ili s oglednim prodajnim tokom.
  Superadministrator može ukloniti označene ogledne zapise.
- Katalog iz e-računa dostupan je u pregledu uvoza i sprema se po šifri artikla.
- U praznoj Docker instanci potvrđen je uvoz svih 1.073 TRACTO artikala iz
  `ProductList`. Upute za VPS uključuju ograničenje veličine zahtjeva za proxy.
- Pregled opcionalnog uvoza ERP cijena prikazuje iznose prije spremanja.
  Podržani su EUR iznosi s pet decimala. Artikl se uvozi i kad cijena nije valjana.
- Superadministrator može uvesti slike i PDF privitke s e-računa iz detalja
  pojedinog artikla. Datoteke se spremaju u bazu uz podatak o uvozu.
- Skupni uvoz slika i privitaka prikazuje napredak i podržava pauziranje.
  Sljedeći pokušaj nastavlja s preostalim i neuspjelim artiklima.
- Detalji artikla prikazuju zadnji spremljeni e-računi cjenik u EUR.
  Superadministrator može odabrati datum za dohvat cjenika.

- Odspajanje Google računa ima zasebnu potvrdu. Ponovljeno slanje
  obrasca za povezivanje čuva postojeću vezu i sesije.

- Postavke prikazuju status Google veze za trenutačni račun i nude
  povezivanje ili upravljanje postojećom vezom.

- Ispravljeno je odbijanje obrasca za povezivanje Google računa u
  pregledniku. Provjera izvora zahtjeva ostaje uključena.

- Dodana je opcionalna Google prijava za postojeće CRM račune. Povezivanje
  traži potvrdu CRM lozinke, a deaktivacija opoziva povezivanje i sesije.

- U Postavkama je dostupan pregled i odabir palete po pregledniku.
  Odabir se primjenjuje odmah i nakon odjave, uz povrat na zadanu paletu instalacije.

- CI provjerava spremanje i ispis cijele ponude te ponovni pokušaj
  pretvorbe prihvaćenih stavki u nacrt narudžbe. Akcije za preuzimanje
  koda i postavljanje okruženja izvršavaju se na Nodeu 24.

- Provjera u pregledniku pokriva dodavanje prodavatelja, vidljivost
  poslovnih podataka za obje uloge i opoziv sesija nakon promjene
  lozinke ili deaktivacije računa.

- GitHub Actions ima provjere sučelja u Chromiumu za uske zaslone,
  navigaciju i fokus tipkovnicom te pomicanje širokih tablica.

- Široke CRM tablice mogu se fokusirati tipkom Tab i pomicati
  strelicama. Fokus je vidljiv, a naziv područja prati jezik sučelja.

- Na uskim zaslonima oznake prodajnog lijevka, filtri Opće baze,
  zaglavlja i tablica pregleda uvoza stanu u širinu stranice.

- Pri prelasku na drugu CRM stranicu fokus prelazi na glavni naslov.
  Pravilo vrijedi za izbornike, globalnu pretragu i povijest preglednika.

- Tipkovnicom se može preskočiti navigacija i prijeći na sadržaj. CRM
  dijalozi zadržavaju fokus i vraćaju ga na kontrolu koja ih je otvorila.

- Englesko sučelje prošireno je na prijavu i odjavu, nadzorne ploče,
  karte i izvještaje, imenik i kartice partnera, kvalifikaciju, prodajne
  obrasce i ponude za ispis, katalog, kampanje i uvoze.

- Engleski prijevod obuhvaća popise narudžbi i ponuda, pretragu, filtre,
  statuse i kontrole izvoza u Excel i CSV.

- Engleski prijevod Admina obuhvaća račune prodavatelja i povijest
  korisničkih računa, uključujući filtre i poruke provjere unosa.

- Engleski prijevod obuhvaća kopije CRM podataka, uvoz stare kopije
  i povijest izvoza. Prikazane vrste izvoza i poruke prate odabrani jezik.

- Engleski prijevod obuhvaća pravila prioriteta i postavke e-računa.
  Status provjere veze prati odabrani jezik i tijekom provjere.

- Postavke pamte odabir hrvatskog ili engleskog u pregledniku. Engleski
  je dostupan u navigaciji, zaglavlju i globalnoj pretrazi.

- Svaka instalacija može odabrati zadanu TRACTO, zelenu ili indigo
  paletu prijave i osnovnih CRM kontrola putem postavke `CRM_THEME`.

- TRACTO Dashboard i prodajni pregled prikazuju imena povezanih računa
  uz prodajne profile, ciljeve i rezultate za obje uloge.

- Admin prikazuje ime povezanog računa uz prodajne profile, ciljeve i
  dnevne rezultate. Za nepovezane profile koristi se naziv profila.

- Nakon migracije na PostgreSQL može se provjeriti podudarnost poslovnog
  stanja, računa i audita s izvornom SQLite kopijom te izostanak sesija.

- Provjera najnovije sigurnosne kopije po instanci potvrđuje SHA-256
  zbroj i prijavljuje ako kopija nedostaje ili je prestara.

- Pri ponovnom otvaranju spremljenog nacrta prikazuju se zadnji
  rezultati i vrijeme provjere šifri. Ponovna provjera može obuhvatiti
  samo stavke bez potvrđene aktivne šifre.

- Spremljeni nacrt narudžbe omogućuje provjeru svih šifri u
  katalogu e-računa, uz rezultat po stavci i zaustavljanje provjere.

- Povijest korisničkih računa može se filtrirati po događaju i
  datumima u vremenskoj zoni Europe/Zagreb. Stariji zapisi učitavaju
  se u skupinama do 50 prema primijenjenim filtrima.

- Super administrator može pregledati posljednjih 50 prijava, odjava
  i promjena korisničkih računa. Događaji pristupa čuvaju se i pri
  obnovi SQLite i PostgreSQL kopija te pri migraciji između baza.

- Docker provjerava spremnost CRM-a putem `/healthz`, uključujući
  dostupnost baze. Nakon prekida veze provjera vraća HTTP 503, a nakon
  oporavka ponovno HTTP 200.

- Docker pokretanje, izrada kopije i obnova provjeravaju da je
  SQLite putanja unutar trajnog volumena. Izravno pokretanje Nodeja
  i dalje može koristiti vlastiti direktorij baze.

- Mjesečni pregled prodaje razlikuje nedostajući unos od unesene
  nule za svaki pokazatelj i zbraja novčane iznose u centima. Graf
  prekida liniju ponuda u mjesecima bez unosa. Promjena godine
  zadržava otvorenu tablicu, fokus i poziciju pomicanja.

- Karta prometa provjerava datume i zbraja valjane stavke u centima.
  Ručni datumi ostaju odabrani pri prelasku na vlastito razdoblje,
  a odabir regije tipkovnicom zadržava fokus.

- Promjene prodajnog programa, skupine kupca i teritorija čekaju
  potvrdu spremanja. Ponovni pokušaj promjene skupine ostavlja jedan
  zapis u povijesti. Poništavanje ručnog odabira teritorija vraća
  automatsku dodjelu prema izvornom mjestu.

- Dodavanje kontakta u Imenik i pretvorba u potencijalnog kupca
  ili kupca čekaju potvrdu spremanja. Ponovni pokušaj zadržava
  isti zapis i njegovu povijest.
- Pregled Tabidoo uvoza izračunava broj otvorenih i nepovezanih
  otvorenih aktivnosti iz uvezenih zapisa.

- Kartica partnera prikazuje potvrdu spremanja cijene i rabata,
  mjesečnog plana, ritma kupnje, prodajnih prilika i godišnjeg plana
  nakon odgovora poslužitelja. Privremena greška zadržava unos.
  Dodavanje i uklanjanje proizvoda koje kupac koristi zadržava
  odabir za ponudu i čeka potvrdu spremanja.

- Ručni unos artikla i uklanjanje objave iz odjeljka Novo u ponudi
  čekaju potvrdu poslužitelja. Ponovni pokušaj nakon privremene greške
  sprema isti artikl, a uklanjanjem objave artikl ostaje u katalogu.

- Nacrti kampanja i ishodi po kupcu čekaju potvrdu spremanja. Privremena
  pogreška zadržava otvoreni obrazac i dopušta ponovni pokušaj.
- Panel upita prikazuje kad izravni prikaz Gmail poruka nije povezan
  te zadržava prečac do upita u Gmailu.

- Vraćanje potencijalnog kupca u Opću bazu čeka potvrdu spremanja.
  Nakon privremene greške ponovni pokušaj zadržava oznaku obrade,
  bilješku i datum ponovnog kontakta. Oznake se prikazuju u kartici
  Obrađeni i za firme s važećom provjerom iz registra.

- Uvoz provjere i dodavanje potencijalnog kupca iz Opće baze čekaju
  potvrdu poslužitelja. Nakon pogreške moguće je ponoviti spremanje
  iste datoteke ili istog unosa.

- Dodan je Excel i CSV izvoz filtriranih popisa potencijalnih kupaca,
  kupaca i partnera iz imenika uz evidenciju izvoza.

- Povijest izvoza uključuje Excel i CSV izvoz kataloga s brojem redaka
  varijanti prema aktivnoj pretrazi i filtrima.

- Kartice potencijalnih kupaca na prodajnoj ploči zadržavaju poziciju
  stranice i fokus pri promjeni prikaza.

- Pretvorba ponude čeka potvrdu spremanja i zadržava odabir pri pogrešci.
  Nova narudžba preuzima spremljenu adresu iz poslane ponude. Ispis ponude
  ponovno učitava logotip i stil ispisa.

- Dodana je administratorska povijest potvrđenih uvoza artikala i partnera.
  Evidencija se sprema u istoj transakciji kao podaci i prenosi na PostgreSQL.

- Uvoz kataloga i partnera zadržava pregled do potvrde poslužitelja.
  Ponovni pokušaj sprema istu skupinu zapisa, a pregled bez izmjena
  ne mijenja reviziju baze. Za podudaranje OIB-a i VAT ID-a razmaci
  i crtice više ne uzrokuju odbijanje nadopune.

- Rokovi prodajnog procesa, pragovi prioriteta i kvalifikacijski upitnici
  čekaju potvrdu poslužitelja. Prijedlog artikala prikazuje se nakon
  potvrđenog spremanja odgovora.

- Prodajni pozivi i pozivi iz imenika čekaju potvrdu poslužitelja. Kod
  privremene greške ponovni pokušaj sprema isti unos bez duplikata.

- Kalendar prikazuje termine iz CRM poziva i kada je učitan Tabidoo.
  Uvezeni termini ostaju dostupni u zasebnom dijelu istog kalendara.

- Kartica partnera potvrđuje dodjelu vlasnika nakon uspješnog spremanja.
  Odbijena dodjela ostaje u obrascu uz obavijest.

- Prodajni pregled potvrđuje unos rezultata nakon uspješnog spremanja. Kod
  odbijene izmjene obrazac ostaje otvoren s upisanim vrijednostima.

- Nacrti kampanja i prodajnih dokumenata, adrese dostave i kvalifikacijska
  pitanja dobivaju UUID i pri lokalnom pristupu preko običnog HTTP-a.

- Dodana je obnova raspoređenih kopija za obje baze uz SHA-256 provjeru
  prije obnove i zaštitu od prepisivanja odredišne baze.

- Dodana je naredba za raspoređene SQLite i PostgreSQL kopije po instanci.
  Dovršene kopije sprema u privatne mape uz SHA-256 i upute za systemd na VPS-u.

- Korisnički račun prikazuje oznaku Docker izrade i dostupnu Git reviziju.

- Povijest izvoza bilježi i Excel/CSV izvještaje narudžbi i ponuda. Evidencija
  čuva vrstu, format i broj redaka bez sadržaja datoteke.

- Popisi ponuda i narudžbi izvoze se u Excel ili CSV prema trenutačnoj
  pretrazi i statusu. Izvještaj uključuje ukupne iznose i naziv kupca.

- Katalog izvozi sve filtrirane artikle i njihove varijante u Excel ili CSV.

- Globalna pretraga iz zaglavlja pronalazi kupce, kontakte, artikle,
  narudžbe i ponude. Otvara se i prečacem Ctrl+K ili ⌘K.

- Dodana je izrada PostgreSQL kopije dok CRM radi i obnova u zasebnu
  praznu instancu. Kopija uključuje poslovne podatke, račune i audit.
  Aktivne sesije ostaju izvan kopije.

- Zasebne Compose instance sada koriste vlastite konfiguracije i volumene
  iz zajedničkog repozitorija. Dodane su upute za VPS i automatska provjera
  odvajanja računa, sesija, izvora i spremljenih podataka.

- Padajući izbornici u CRM-u imaju ujednačen razmak između strelice i ruba.

- Karta kontakata na mobitelu koristi cijelu širinu zaslona.

- TRACTO dashboard na mobitelu prikazuje tjedni pregled prije novosti.
  Grafikon i svi dnevni iznosi prilagođavaju se širini zaslona, kao i
  kartice prodavatelja, godišnji pregled i filtri karte prometa.

- Zaglavlje više ne prikazuje potvrdu nakon svakog spremanja. Sporo i
  neuspjelo spremanje prikazuju se u zajedničkom prikazu obavijesti.
  Kopija, uvoz i odjava dostupni su u korisničkom računu i na mobitelu.

- Mobilni izbornik oslobađa širinu sadržaja i prikazuje pune nazive
  modula. Aktivna stranica je označena, a izbornik se može otvoriti
  i zatvoriti tipkovnicom.

- Narudžbe i ponude mogu se pretražiti po kupcu ili broju dokumenta te
  filtrirati po statusu. Rezultati se osvježavaju tijekom tipkanja uz
  odgodu od 250 ms. Mobilni prikaz zadržava sva polja i radnje bez
  bočnog pomicanja. Lokalna provjera nacrta nalazi se iznad stavki.

- Katalog proizvoda najprije prikazuje pretragu i filtre. Pretraga i filtri
  zadržavaju fokus tipkovnice, a broj rezultata dostupan je čitaču zaslona.
  Pretraga se osvježava 250 ms nakon zadnjeg unosa.
  Ručni unos i uvoz nalaze se u odjeljku Upravljanje katalogom.

- Postavke imaju odjeljak za JSON kopije i oporavak nespremljenih izmjena.
  Redovni izvoz iz baze evidentira račun, vrijeme i reviziju. Povijest
  je dostupna super administratoru.

- Uz stavke spremljenog nacrta dodana provjera šifre u katalogu e-računa,
  bez slanja narudžbe, podataka kupca, količina i cijena.

- Dodana lokalna provjera spremljenog nacrta narudžbe, s popisom podataka
  kupca i stavki koje treba ispraviti prije prijenosa u e-račune.

- Provjera veze s e-računima prikazuje posebnu poruku kad probna šifra
  artikla nije pronađena.

- Provjera veze s e-računima prepoznaje odbijenu API prijavu čak i kad
  je poruka vraćena kao XML uz HTTP 500.

- Dodan vidljiv odjeljak e-računi pri vrhu Postavki, s provjerom veze
  i popisom potrebnih postavki servera.

- Stanje veze s e-računima vidljivo je prije klika. Rezultat provjere
  ostaje prikazan i kad se Admin ponovno iscrta.

- Super administrator može provjeriti vezu s e-računima čitanjem jednog
  artikla. CRM prikazuje ishod provjere bez vjerodajnica ili podataka o artiklu.

- CRM se može pokrenuti s PostgreSQL-om preko zasebne Compose konfiguracije.
  SQLite ostaje zadana baza. Obje baze koriste iste poslovne i računske
  funkcije, uključujući opoziv sesija i kontrolu revizije spremanja.

- Dodan probni prijenos SQLite kopije u praznu PostgreSQL bazu, uz test
  očuvanja podataka, računa i audita te poništavanja neuspjelog uvoza.

- Dodana online sigurnosna kopija SQLite baze i obnova u prazan Docker
  volumen. Obnova čuva poslovne podatke, račune i audit bez starih sesija.

- Dodana regresijska provjera koja uspoređuje poslovne podatke u JSON
  izvozu super administratora i prodavatelja nakon prodavateljeve izmjene.

- Nacrti ponuda i narudžbi prikazuju uspjeh nakon potvrde poslužitelja.
  Kod nepotvrđenog spremanja obrazac ostaje otvoren s unesenim podacima.

- Računi prodavatelja mogu se povezati s postojećim prodajnim profilima.
  Povezani računi imaju prečac **Moj prodajni dan**, a promjene veze
  evidentiraju se u auditu računa.

- Dodani su lokalni računi prodavatelja i zasebna ovlast super administratora
  za upravljanje računima. Deaktivacija i promjene podataka za prijavu
  poništavaju sesije, uz očuvanje poslovnih podataka i audita promjena računa.

- Uspostavljena početna Git verzija samostalnog TRACTO CRM-a. Podaci
  instalacije montiraju se zasebno putem Docker Composea.
- Spremanje adresa dostave čeka potvrdu poslužitelja prije poruke o uspjehu.
  Kod odbijenog upisa obrazac zadržava unesene vrijednosti.
- Dodana je automatska provjera sintakse, spremanja adresa i osnovnih HTTP tokova.
