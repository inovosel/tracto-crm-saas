# Samostalna objava TRACTO CRM-a

## Svakodnevni rad za Igora i veky2111

1. Prihvati pozivnicu za privatni repozitorij. U Codexu poveži svoj GitHub račun i odaberi `inovosel/tracto-crm-saas`. Ako privatni projekt nije vidljiv, vlasnik treba omogućiti pristup GitHub aplikaciji za taj repozitorij. Alternativno kloniraj projekt u GitHub Desktopu i otvori lokalnu mapu u Codexu.
2. Zatraži rad u zasebnoj grani s testovima. Otvori pull request, pregledaj promjene i spoji ih u main kada testovi prođu.
3. Otvori [Actions → Standalone CRM](https://github.com/inovosel/tracto-crm-saas/actions/workflows/standalone-ci.yaml), odaberi **Run workflow**, granu **main** i označi **Objavi na crm.tracto.hr nakon provjera**. Pokreni workflow. Nema dodatnog odobravanja. Običan push pokreće samo testove.
4. Provjeri zeleni posao production, zatim prijavu i izmijenjeni ekran na [CRM-u](https://crm.tracto.hr). Docker provjerava interni /healthz. Vanjski DNS, TLS i Nginx zahtijevaju zasebnu provjeru.

## Jednokratno postavljanje za vlasnika

1. U [Collaborators](https://github.com/inovosel/tracto-crm-saas/settings/access) dodaj `veky2111` kao suradnika s pristupom za pisanje. Provjeri postojeća pravila maina ako GitHub zahtijeva odobrenje druge osobe. Svaki korisnik koji može objaviti proizvoljan kod može kroz aplikaciju pristupiti produkcijskim podacima i tajnama. Ovlast dodijeli samo pouzdanoj osobi. U GitHub Actions ne spremaj .env, root ključ ili lozinku baze.
2. Objavi lokalne commitove na main kroz GitHub Desktop. Ako GitHub odbije izmjenu workflowa, provjeri prava GitHub prijave za workflows. Pričekaj prolazak CI-ja.
3. Na Macu generiraj zaseban ključ za ovaj workflow. Ako ova datoteka već postoji, odaberi drugo ime. Sačuvaj privatni ključ u sigurnom spremištu.

```bash
ssh-keygen -t ed25519 -N '' -f ~/.ssh/tracto_actions -C tracto-actions
scp ~/.ssh/tracto_actions.pub root@88.222.221.143:/root/tracto_actions.pub
ssh root@88.222.221.143
```

4. U SSH terminalu provjeri da nema lokalnih promjena praćenih datoteka. Lokalni compose.npm.yaml mora ostati na VPS-u. Instalacija pretpostavlja postojeći Ubuntu/Debian VPS, korisnika root koji može čitati origin bez upita za lozinku, SSH port 22, sudo i postojeći projekt tracto-crm. Ako Git prijavi konflikt, stani i provjeri izmjene.

```bash
cd /opt/tracto-crm && git status -sb
git switch main && git pull --ff-only origin main && bash scripts/install-deploy-access.sh < /root/tracto_actions.pub
```

Skripta stvara korisnika tracto-deploy s ograničenim SSH ključem i pravom pokretanja samo instalirane skripte. Ne pokreće objavu. Provjeri da SSH politika dopušta prijavu tom korisniku javnim ključem. Zadrži postojeću administratorsku SSH sesiju do provjere.

5. U [Actions secrets](https://github.com/inovosel/tracto-crm-saas/settings/secrets/actions) dodaj dvije repository secrets. Za `TRACTO_KNOWN_HOSTS` kopiraj cijeli redak koji je instalacija ispisala nakon naziva, od IP adrese do kraja ključa. Za `TRACTO_DEPLOY_KEY` u novom lokalnom terminalu na Macu pokreni `pbcopy < ~/.ssh/tracto_actions` i zalijepi izravno u GitHub. Isprazni međuspremnik s `pbcopy < /dev/null`.
6. U [Actions variables](https://github.com/inovosel/tracto-crm-saas/settings/variables/actions) dodaj repository variable `TRACTO_DEPLOY_HOST` s vrijednošću `88.222.221.143`. Prvi workflow pokreni ručno kad je prikladan kratki prekid rada CRM-a.

## Rad na VPS-u i oporavak

VPS provjerava SHA prema origin/main, gradi sliku iz git archive, sprema PostgreSQL shemu tracto bez aktivnih sesija u /var/backups/tracto-crm i provjerava čitljivost arhive. Zadržava .env, instance-data, PostgreSQL, mreže i sva četiri postojeća Compose sloja. Ne ažurira radni direktorij nakon svake objave. Izravni docker compose up mogao bi pokrenuti stariju verziju. Za uobičajenu objavu koristi Actions. Za promjene Compose konfiguracije i same instalirane skripte administrator mora na VPS-u pregledati i ažurirati datoteke. Za osvježavanje već instalirane skripte nakon provjere koristi `install -o root -g root -m 700 scripts/deploy-production.sh /usr/local/sbin/tracto-release`.

Ako provjera spremnosti ne uspije, skripta pokušava vratiti sliku tracto-crm-release:previous. Baza se ne vraća automatski jer bi se mogli izgubiti novi zapisi. Za nekompatibilne migracije dogovori zaseban postupak i termin. Prekid SSH-a ili timeout zahtijeva provjeru stanja na VPS-u. Nakon uspješne objave s funkcionalnom greškom koristi git revert, testove i ponovnu objavu.

Kopije sadrže osobne podatke. Ograniči pristup, prati slobodni prostor te uskladi rok čuvanja i šifriranu kopiju izvan VPS-a s internim pravilima. Skripta ne briše stare kopije i slike. Za prekid pristupa ukloni GitHub suradnika, provjeri promjene workflowa i rotiraj ključ ako postoji sumnja na izlaganje. Ukidanjem /home/tracto-deploy/.ssh/authorized_keys zaustavlja se pristup tog ključa.
