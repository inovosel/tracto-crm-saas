# Zasebne TRACTO CRM instance na VPS-u

Jedna kopija repozitorija može pokretati više CRM instanci. Svaka instanca
ima svoje ime Compose projekta, direktorij konfiguracije, adresu, port i
volumene. Zadrži ista imena i direktorije kad nadograđuješ ili obnavljaš
pojedinu instancu. Compose imenom projekta odvaja resurse pojedine
instalacije. [Docker Compose dokumentacija o imenima projekata](https://docs.docker.com/compose/how-tos/project-name/)

## Priprema TRACTO instance

Na VPS-u s Docker Engineom i Compose dodatkom pripremi direktorij s pravima
pristupa vlasnika instalacije. Primjeri koriste Bash i izvode se iz
repozitorija. Prilagodi direktorij, port i adresu svojoj instalaciji.

```sh
tracto_config_dir=/srv/tracto/tracto
install -d -m 700 "$tracto_config_dir"
install -m 600 .env.example "$tracto_config_dir/.env"
```

Otvori privatni `.env` i unesi `ADMIN_EMAIL`, jedinstvenu jaku
`ADMIN_PASSWORD`, `PORT=8088` te `APP_URL` s točnom javnom HTTPS adresom.
Primjer koristi 8088 za TRACTO na VPS-u. Za paralelni test uz lokalni CRM
koji već koristi 8088 odaberi drugi port.

```sh
scripts/compose-instance.sh tracto "$tracto_config_dir" up -d --build --wait
scripts/compose-instance.sh tracto "$tracto_config_dir" ps
```

Za korištenje postojećih referentnih datoteka dodaj `--source-data` prije
Compose naredbe. Sve potrebne datoteke postavi u `instance-data/` unutar
direktorija te instance. Popis datoteka je u odjeljku o podacima instalacije
u [README-u](../README.md#izvorni-repozitorij-i-podaci-instalacije).

SQLite je zadana baza. Docker čuva bazu u volumenu montiranom na
`/app/data`. Ako je `DATA_DIR` postavljen, mora upućivati na tu putanju
ili njezin poddirektorij. Ako postojeća instalacija koristi SQLite izvan
volumena, napravi i provjeri kopiju dok stari kontejner još radi. Obnovi je
u izdvojenoj instanci prije zamjene starog kontejnera.

Za novu PostgreSQL instalaciju postavi i dvije
različite lozinke, `POSTGRES_PASSWORD` i `POSTGRES_ADMIN_PASSWORD`, pa dodaj
`--postgres` prije Compose naredbe. Pri svakoj naredbi koristi iste opcije
kao pri prvom pokretanju. PostgreSQL ima vlastiti volumen i privatnu mrežu
projekta. Za prijenos SQLite podataka slijedi pripremljeni postupak
[migracije](../README.md#probni-prijenos-na-postgresql).

## Početni poslovni podaci

U privatnom `.env` postavi `CRM_DEMO_MODE=empty` za novu radnu
instancu bez oglednih kupaca, prodajnih dokumenata i rezultata. Osnovni
TRACTO katalog se može zadržati. Za prazan katalog postavi
`CRM_CATALOG_BASE=empty`, a zatim uvezi artikle iz e-računa.
Za ogledne kupce i kompletan ogledni prodajni proces odaberi
`CRM_DEMO_MODE=demo` i `CRM_CATALOG_BASE=bundled`.
Starije konfiguracije bez ove postavke zadržavaju ogledni način.

Superadministrator može odabrati **Ukloni demo podatke** i potvrditi
uklanjanje. CRM uklanja označene ogledne zapise i izvorne ogledne rezultate
te zadržava korisničke račune, poslovne zapise i ručno promijenjene
rezultate. Stariji zapisi kojima nedostaje oznaka oglednog zapisa ostaju
za ručnu provjeru. CRM nakon potvrde ne učitava demo podatke ponovno.

## Paleta sučelja

U **Postavke → Paleta boja** korisnik može pregledati i odmah odabrati
TRACTO, šumsku ili indigo paletu za svoj preglednik. Odabir vrijedi i na
ekranu za prijavu. Opcija **Zadana paleta instalacije** ponovno primjenjuje
paletu koju je administrator postavio za instancu.

U privatnoj `.env` datoteci instance opcionalno postavi `CRM_THEME`.
`tracto` je zadana plava paleta, `forest` koristi tamnozelene naglaske,
a `indigo` indigo naglaske. Paleta se primjenjuje na prijavu, glavne
gumbe i navigaciju CRM-a. Boje statusa i serija na grafovima ostaju
vezane uz njihovo značenje.

Nakon izmjene postavke ponovno pokreni Compose s istim ID-jem i direktorijem
instance te s istim opcijama koje koristi ta instalacija.

```sh
scripts/compose-instance.sh tracto "$tracto_config_dir" up -d --wait
```

## HTTPS i dodatna instanca

Za sljedećeg klijenta stvori zaseban direktorij i upotrijebi novo ime
projekta, drugi port, zasebnu domenu i zasebne vjerodajnice. Port CRM-a je
vezan uz `127.0.0.1`. Na istom hostu usmjeri svaku domenu preko HTTPS reverse
proxyja na odgovarajući port. Primjer Caddy konfiguracije pretpostavlja da
DNS obje domene već pokazuje na VPS i da Caddy radi na hostu.
[Docker dokumentacija o portovima](https://docs.docker.com/engine/network/port-publishing/) · [Caddy dokumentacija o HTTPS-u](https://caddyserver.com/docs/automatic-https)

```caddyfile
crm.tracto.example {
    reverse_proxy 127.0.0.1:8088
}

crm.klijent.example {
    reverse_proxy 127.0.0.1:8090
}
```

Ako koristiš Nginx, u HTTPS `server` blok za CRM dodaj
`client_max_body_size 8m;` ili uskladi postojeću postavku. Zadani Nginx
limit od 1 MiB odbija spremanje većeg kataloga s HTTP 413. Probni uvoz
TRACTO kataloga poslao je 3.484.178 bajtova na `PUT /api/crm/state`.
CRM na toj ruti dopušta najviše 7.500.000 bajtova.
[Nginx dokumentacija za client_max_body_size](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_max_body_size)

Za lokalno testiranje dviju instanci na istom hostu u istom pregledniku
koristi odvojene profile ili odvojene nazive hostova. Kolačići se dijele po
hostu i putanji, pa sami različiti portovi mogu uzrokovati da prijava u
jednu instancu zamijeni kolačić druge. [RFC 6265, odjeljak 8.5](https://www.rfc-editor.org/rfc/rfc6265#section-8.5)

## Kopije i provjere

Docker provjerava `/healthz` nakon pokretanja i tijekom rada. HTTP 200
potvrđuje da aplikacija može dohvatiti zapis CRM stanja iz baze. HTTP 503
označava da provjera spremnosti nije uspjela. Ruta je dostupna bez prijave
i vraća samo stanje spremnosti. Za vanjski nadzor koristi `/healthz`.

- Pokreći `ps`, `logs`, `exec` i `cp` preko iste skripte s pripadajućim
  imenom i direktorijem. Primijeni postupak za [SQLite kopije](../README.md)
  ili [PostgreSQL kopije](../README.md#postgresql-sigurnosna-kopija-i-obnova).
- Čuvaj kopije u zasebnim, privatnim lokacijama za svakog klijenta. Odredi
  rokove čuvanja kopija i redovno provjeri obnovu na izdvojenoj instanci.
- `python3 tests/compose-isolation.py` provjerava izolaciju dviju testnih
  instanci. Opcija `--postgres-beta` pokreće drugu instancu na PostgreSQL-u.
  Provjera koristi sintetičke račune i referentne datoteke.

### Povijest korisničkih računa

U **Admin → Povijest korisničkih računa** super administrator vidi
uspješne prijave, odjave i promjene računa. Odaberi vrstu događaja i
raspon datuma u vremenskoj zoni Europe/Zagreb, pa učitaj do 50 zapisa
po koraku. Za događaj pristupa baza čuva ID računa, vrstu događaja i vrijeme. Prikaz koristi
trenutačna imena računa. Lozinke, tokeni sjednica i IP adrese ne ulaze
u evidenciju pristupa.

Evidencija je dio SQLite i PostgreSQL kopija te se prenosi pri migraciji
na PostgreSQL. Za radnu instalaciju
odredi rok čuvanja evidencije i kopija prema svrsi obrade.
[GDPR, članak 5. stavak 1. točka (e)](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/)

### Automatske kopije baze

Prvo pokreni ručnu kopiju s korisničkog računa koji ima pristup Dockeru,
konfiguraciji instance i odredištu. Primjer pretpostavlja da je repozitorij
u `/opt/tracto-crm` i da taj korisnik ima vlasništvo nad direktorijem kopija.

```sh
install -d -m 700 /srv/backups/tracto
/opt/tracto-crm/scripts/backup-instance.sh tracto /srv/tracto/tracto /srv/backups/tracto
```

Na PostgreSQL instanci dodaj `--postgres` na kraj naredbe. Skripta ispisuje
putanju dovršene kopije. U toj mapi pokreni `sha256sum -c SHA256SUMS` prije
obnove datoteke `crm.sqlite` ili `crm.dump`. Kopija baze sadrži poslovne
podatke i sažetke lozinki. Aktivne sesije su izuzete. Za oporavak cijele
instalacije zasebno čuvaj konfiguraciju i referentne datoteke instance.
Odredi rok čuvanja i osiguraj šifriranu kopiju na drugoj lokaciji. Istekle
kopije uklanjaju se prema pravilima instalacije.

Na Linux VPS-u sa systemdom spremi dvije jedinice istog naziva u
`/etc/systemd/system/`. Za namjenski račun koji upravlja instalacijom dodaj
`User=` u odjeljak usluge i provjeri da taj račun može pokrenuti istu ručnu
naredbu. Bez te postavke sistemska usluga koristi račun root. Za PostgreSQL
dodaj `--postgres` na kraj retka `ExecStart`.
[Dokumentacija za systemd timer](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html)

`tracto-backup.service`

```ini
[Unit]
Description=Sigurnosna kopija baze TRACTO CRM-a

[Service]
Type=oneshot
UMask=0077
ExecStart=/opt/tracto-crm/scripts/backup-instance.sh tracto /srv/tracto/tracto /srv/backups/tracto
```

`tracto-backup.timer`

```ini
[Unit]
Description=Dnevna sigurnosna kopija TRACTO CRM-a

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true
RandomizedDelaySec=15m

[Install]
WantedBy=timers.target
```

Raspored koristi lokalnu vremensku zonu VPS-a. Nakon postavljanja pokreni
uslugu ručno, provjeri izlaz i kontrolni zbroj, pa uključi raspored.

```sh
sudo systemctl daemon-reload
sudo systemctl start tracto-backup.service
sudo journalctl -u tracto-backup.service -n 30
sudo systemctl enable --now tracto-backup.timer
systemctl list-timers tracto-backup.timer
```

Za nadzor rasporeda pokreni provjeru najnovije dovršene kopije. Primjer za
dnevni raspored dopušta najviše 36 sati, prema vremenu izmjene arhive.

```sh
/opt/tracto-crm/scripts/check-backup.sh tracto /srv/backups/tracto 2160
```

Za PostgreSQL dodaj `--postgres`. Provjera ispisuje putanju kopije kad
su arhiva i njezin SHA-256 zbroj valjani. Izlazni kod različit od nule
označava da kopija nedostaje, provjera nije uspjela ili je arhiva prestara.
Pokreni provjeru pod računom s pristupom privatnom direktoriju kopija.
O uspješnoj obnovi izvijesti nakon zasebne probe.

### Probna obnova automatske kopije

Pripremi zasebnu instancu `tracto-proba` prema gornjim uputama s vlastitim
direktorijem konfiguracije, slobodnim portom i zasebnim volumenom. Za probu
koristi lokalnu adresu i ostavi vjerodajnice vanjskih integracija praznima.
Postavi putanju do dovršene kopije koju je ispisala naredba za izradu.

```sh
kopija=/srv/backups/tracto/ODABRANA_KOPIJA
proba=/srv/tracto/tracto-proba
```

Za SQLite najprije izgradi sliku CRM-a, zatim obnovi bazu i pokreni
aplikaciju.

```sh
scripts/compose-instance.sh tracto-proba "$proba" build crm
scripts/restore-instance.sh tracto-proba "$proba" "$kopija"
scripts/compose-instance.sh tracto-proba "$proba" up -d --wait
```

Za PostgreSQL pokreni samo servis baze prije obnove. CRM pokreni nakon
uspješne obnove.

```sh
scripts/compose-instance.sh tracto-proba "$proba" --postgres up -d --wait postgres
scripts/restore-instance.sh tracto-proba "$proba" "$kopija" --postgres
scripts/compose-instance.sh tracto-proba "$proba" --postgres up -d --build --wait
```

Skripta provjerava SHA-256 zbroj prije učitavanja arhive. Obnova zahtijeva
prazan SQLite volumen ili praznu PostgreSQL CRM shemu. Nakon pokretanja
prijavi se računom iz kopije i provjeri poslovne zapise i povijest
izvoza. Ako instalacija koristi zasebne referentne datoteke, pripremi
`instance-data/` iz zasebne kopije i dodaj `--source-data` pri pokretanju
CRM-a.
