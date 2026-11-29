# Provedbeni plan računa prodavatelja

Prvo izdanje koristi lokalne račune, postojeće poslovne ovlasti i dvije uloge. Prodavatelj ima isti pristup poslovnim podacima kao super admin. Samo super admin upravlja računima drugih prodavatelja. Zasebna instalacija TRACTO-a zadržava postojeće zaslone i podatke.

## Sloj računa i migracija

- [ ] Na kopiji starog SQLite volumena dodati nepromjenjiv ID računa, ulogu i stanje aktivnosti. Postojeći administratorski račun ostaje super admin i može se prijaviti postojećom lozinkom. Migraciju može sigurno ponoviti isti deploy.
- [ ] Pri provjeri sesije čitati aktivnost i ulogu s računa. Kod deaktivacije, promjene e-maila ili lozinke poništiti sve sesije tog računa u istoj transakciji. Zadržati nepromjenjivi ID u poslovnom autorstvu i auditu.
- [ ] Izložiti ovlast canManageAccounts za prikaz administracije računa. Postojeće provjere crmIsAdmin pokrivaju i poslovne radnje poput kampanja, kvalifikacije, dodjela, uvoza i proizvoda. Taj signal zbog računa ne smije ograničiti postojeće poslovne mogućnosti prodavatelja.

## Upravljanje i provjere pristupa

- [ ] Dodati zatvorenu administraciju računa. Super admin prikazuje popis, dodaje prodavatelja, mijenja njegov e-mail ili lozinku te deaktivira i ponovno aktivira račun. Put za dodavanje prodavatelja uvijek postavlja ulogu seller.
- [ ] Provjeriti ovlast na serveru za svaku administrativnu radnju i isti origin za svaku promjenu. Lozinke, hashovi i sesijski tokeni ostaju izvan odgovora i audita. Audit sadrži račune izvršitelja i cilja, vrstu radnje i vrijeme.
- [ ] Potvrditi da anonimni zahtjev i prodavatelj dobiju odbijen pristup svim rutama za upravljanje računima. Admin i prodavatelj vide isti sintetički poslovni zapis u popisu, pretrazi i izvozu. Deaktivirana i resetirana sesija prestaje raditi odmah. Reset i ponovna aktivacija moraju se provjeriti kroz normalni tok prijave.

## Prijelaz

Provjere se pokreću na izdvojenoj bazi, uključujući test obnove prije migracije. Aktivni CRM na 8088 koristi se kao funkcionalna referenca. Regresijska matrica i provjere upravljanja računima preduvjet su za produkcijski prijelaz.
