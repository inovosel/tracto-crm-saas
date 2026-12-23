# Testna instanca TRACTO CRM-a

## Prva instalacija

1. U GitHub Desktopu objavi granu `feat/isolated-staging`. Otvori pull request prema `main`, provjeri CI i spoji izmjene. Spajanje ne objavljuje aplikaciju na produkciju.
2. Pripremi DNS za **crm-test.tracto.hr** prema istom VPS-u kao i produkcija. Ako biraš **test.crm.tracto.hr**, provjeri da certifikat na javnom ulazu pokriva upravo taj naziv i zamijeni naziv u nastavku. Upotrebljavaj jedan naziv jer CRM provjerava izvor prijave.
3. U postojećoj root SSH sesiji na VPS-u, dok nema drugih objava, pokreni sljedeći blok. Preuzima samo instalacijske datoteke iz maina u privremenu mapu. Produkcijski radni direktorij, .env i aktivni container ostaju na mjestu.

```bash
(
  set -euo pipefail
  cd /opt/tracto-crm
  git fetch origin refs/heads/main
  src=$(mktemp -d)
  trap 'rm -rf -- "$src"' EXIT
  git archive FETCH_HEAD compose.staging.yaml postgres-init.sql scripts/install-staging.sh scripts/deploy-staging.sh scripts/deploy-production.sh | tar -x -C "$src"
  bash "$src/scripts/install-staging.sh" crm-test.tracto.hr
)
```

Instalacija koristi prethodno postavljeni ograničeni ključ za Actions. Zamjenjuje /usr/local/sbin/tracto-release verzijom koja prepoznaje i staging. Prethodna verzija ostaje u /opt/tracto-staging/previous-release. Za povratak samo na prijašnji način objave možeš pokrenuti `install -m 700 /opt/tracto-staging/previous-release /usr/local/sbin/tracto-release`. Nemoj istodobno mijenjati taj program i pokretati objavu.

4. Otvori [Standalone CRM](https://github.com/inovosel/tracto-crm-saas/actions/workflows/standalone-ci.yaml), klikni **Run workflow**, odaberi **main** i označi samo **Objavi na staging nakon provjera**. Pričekaj da posao `staging` bude zelen. Očekivano je da se `production` preskoči. Isti ključ omogućava obje objave pa ga zadrži samo za pouzdane suradnike.
5. U Nginx Proxy Manageru dodaj novi Proxy Host za `crm-test.tracto.hr`. Odaberi **http**, Forward Hostname **tracto-staging-web**, Forward Port **8080**. Postavi važeći certifikat za testni naziv i Force SSL. Provjeri da se prosljeđuju izvorni Host i X-Forwarded-Proto. Ako koristiš Cloudflare, provjeri TLS između Cloudflarea i Nginxa. Ne mijenjaj postavke produkcijskog Proxy Hosta.
6. Provjeri [healthz](https://crm-test.tracto.hr/healthz) i oznaku **STAGING** na [prijavi](https://crm-test.tracto.hr/login). Tek tada na privatnom SSH terminalu pročitaj početne podatke naredbom `grep -E '^STAGING_(EMAIL|PASSWORD)=' /opt/tracto-staging/staging.env`. Nemoj ih slati u chat. Promijeni početnu lozinku u aplikaciji. Kolegi otvori zaseban testni račun.

## Daljnje objave

Za provjeru izmjena prije spajanja u main kreiraj granu `staging` iz ažurnog maina i spoji u nju željene promjene. U Actions odaberi tu granu i samo staging. Nakon provjere spoji provjereni kod u main, provjeri konačni diff i po želji ponovno testiraj main na stagingu. Za produkciju posebno pokreni main s označenom samo produkcijom. Slike, baze i računi ne prenose se između instanci.

## Izolacija i održavanje

- Koristi samo sintetičke podatke. Nema uvoza iz produkcije, pristupa produkcijskom instance-data direktoriju, stvarnih vjerodajnica e-računa, Google SSO-a ni SMTP-a. Korisnički preglednik može otvoriti vanjske poveznice. Objava koda i izgradnja Docker slike i dalje zahtijevaju pouzdane autore.
- Compose projekt `tracto-staging` zadržava testne podatke u vlastitom volumenu. Ponovna instalacija ne generira nove lozinke ako staging.env postoji. Aplikacija nema javni port. Na testnu proxy mrežu spaja se Nginx Proxy Manager, a PostgreSQL je samo na internoj mreži baze.
- Ako se Nginx Proxy Manager ponovno izradi, provjeri mrežu pomoću `docker network inspect tracto-staging_proxy`. Ako nedostaje, spoji ga naredbom `docker network connect tracto-staging_proxy nginx-proxy-manager`. Sljedeća staging objava također provjerava tu vezu.
- Stanje provjeri s `docker ps --filter name=tracto-staging`. Za zaustavljanje bez brisanja baze koristi `docker stop tracto-staging-stage-web-1 tracto-staging-postgres-1`. Sljedeća objava ponovno će pokrenuti oba servisa. Povratak prethodne slike nakon greške ne vraća bazu.
