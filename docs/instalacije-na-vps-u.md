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

SQLite je zadana baza. Za novu PostgreSQL instalaciju postavi i dvije
različite lozinke, `POSTGRES_PASSWORD` i `POSTGRES_ADMIN_PASSWORD`, pa dodaj
`--postgres` prije Compose naredbe. Pri svakoj naredbi koristi iste opcije
kao pri prvom pokretanju. PostgreSQL ima vlastiti volumen i privatnu mrežu
projekta. Za prijenos SQLite podataka slijedi pripremljeni postupak
[migracije](../README.md#probni-prijenos-na-postgresql).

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

Za lokalno testiranje dviju instanci na istom hostu u istom pregledniku
koristi odvojene profile ili odvojene nazive hostova. Kolačići se dijele po
hostu i putanji, pa sami različiti portovi mogu uzrokovati da prijava u
jednu instancu zamijeni kolačić druge. [RFC 6265, odjeljak 8.5](https://www.rfc-editor.org/rfc/rfc6265#section-8.5)

## Kopije i provjere

- Pokreći `ps`, `logs`, `exec` i `cp` preko iste skripte s pripadajućim
  imenom i direktorijem. Primijeni postupak za [SQLite kopije](../README.md)
  ili [PostgreSQL kopije](../README.md#postgresql-sigurnosna-kopija-i-obnova).
- Čuvaj kopije u zasebnim, privatnim lokacijama za svakog klijenta. Odredi
  rokove čuvanja kopija i redovno provjeri obnovu na izdvojenoj instanci.
- `python3 tests/compose-isolation.py` provjerava izolaciju dviju testnih
  instanci. Opcija `--postgres-beta` pokreće drugu instancu na PostgreSQL-u.
  Provjera koristi sintetičke račune i referentne datoteke.
