# Provedbeni plan računa prodavatelja

Prvo izdanje koristi lokalne račune, postojeće poslovne ovlasti i dvije uloge. Prodavatelj ima isti pristup poslovnim podacima kao super admin. Samo super admin upravlja računima drugih prodavatelja. Zasebna instalacija TRACTO-a zadržava postojeće zaslone i podatke.

## Sloj računa i migracija

- [x] Na kopiji starog SQLite volumena dodati nepromjenjiv ID računa, ulogu i stanje aktivnosti. Postojeći administratorski račun ostaje super admin i može se prijaviti postojećom lozinkom. Migraciju može sigurno ponoviti isti deploy.
- [x] Pri provjeri sesije čitati aktivnost i ulogu s računa. Kod deaktivacije, promjene e-maila ili lozinke poništiti sve sesije tog računa u istoj transakciji. Zadržati nepromjenjivi ID u poslovnom autorstvu i auditu.
- [x] Izložiti ovlast canManageAccounts za prikaz administracije računa. Postojeće provjere crmIsAdmin pokrivaju i poslovne radnje poput kampanja, kvalifikacije, dodjela, uvoza i proizvoda. Taj signal zbog računa ne smije ograničiti postojeće poslovne mogućnosti prodavatelja.

## Upravljanje i provjere pristupa

- [x] Dodati zatvorenu administraciju računa. Super admin prikazuje popis, dodaje prodavatelja, mijenja njegov e-mail ili lozinku te deaktivira i ponovno aktivira račun. Put za dodavanje prodavatelja uvijek postavlja ulogu seller.
- [x] Provjeriti ovlast na serveru za svaku administrativnu radnju i isti origin za svaku promjenu. Lozinke, hashovi i sesijski tokeni ostaju izvan odgovora i audita. Audit sadrži račune izvršitelja i cilja, vrstu radnje i vrijeme.
- [x] Potvrditi da anonimni zahtjev i prodavatelj dobiju odbijen pristup rutama za upravljanje računima. Potvrditi jednako poslovno stanje kroz API, opoziv aktivnih sesija i prijavu nakon ponovnog aktiviranja ili promjene lozinke.
- [x] Povezati račune s postojećim prodajnim profilima i omogućiti prečac do vlastitog prodajnog pregleda. Pokriti prijenos profila, ovlasti i migraciju postojećih računa.
- [x] Provjeriti pretragu tipkom Enter, otvaranje istog zapisa i preuzimanje JSON kopije za obje uloge.
- [x] Potvrditi da obje uloge mogu ručno dodati artikl i spremiti nacrt
  kampanje te da druga uloga vidi spremljene zapise nakon učitavanja.
- [x] Na lokalnoj HTTP adresi provjeriti da obje uloge mogu spremiti novu
  ponudu i adresu dostave te dodati pitanje u obrazac kvalifikacije.
- [x] Provjeriti dnevne i tjedne unose te izračun i preuzimanje tjednog PDF-a
  za obje uloge. Potvrditi da odbijeni unos ostaje otvoren pri sukobu revizija.
- [x] Provjeriti dodavanje potencijalnog kupca, pretvaranje u kupca i dodjelu
  vlasnika za obje uloge te odbijanje zastarjele dodjele.
- [x] Provjeriti da pozivi i sljedeći kontakti obiju uloga ostaju vidljivi
  uz uvezene termine iz Tabidooa te da odbijanje uklanja termin iz CRM poziva.
- [x] Provjeriti potvrdu prodajnih poziva i poziva iz imenika, očuvanje
  bilješke pri sukobu i spremanje samo jednog zapisa pri ponovnom pokušaju.
- [x] Provjeriti rokove preko vikenda, pragove i doseg prioriteta te
  spremanje kvalifikacijskog upitnika i nastanak nacrta ponude za obje uloge.
- [x] Provjeriti XLSX uvoz kataloga i CSV uvoz partnera, uključujući
  nadopunu, ponavljanje bez duplikata i očuvanje novije revizije baze.
- [x] Provjeriti ispis ponude, bilježenje odgovora i djelomičnu pretvorbu
  u narudžbu za obje uloge, uključujući ponavljanje nakon privremene greške.
- [ ] Zaključiti ostale poslovne tokove prema regresijskoj matrici.

## Provjera lokalne faze

Integracijski test koristi sintetičku staru SQLite shemu i provjerava da
postojeća lozinka, sesija i CRM snapshot ostaju dostupni nakon ponovnog
pokretanja. Sesije bez pripadajućeg računa ne mogu se ponovno
aktivirati kad novi račun dobije staru e-mail adresu. Preglednik je potvrdio
dodavanje, izmjenu imena, deaktivaciju, odbijenu prijavu i ponovnu aktivaciju
prodavatelja. Promjena e-maila i lozinke te opoziv sesija pokriveni su HTTP testom.

Automatski testovi provjeravaju potvrdu spremanja nacrta, dvostruko slanje
obrasca te ponovni unos nakon odbijenog spremanja. U dvije kartice potvrđeno
je da se spremljena narudžba učita iz baze, a kartica sa starijom revizijom
zadrži obrazac i upozorenje o sukobu. Provjera ovog toka u pregledniku
provedena je računom super administratora.

U odvojenim sesijama preglednika super administrator i prodavatelj
pretragom su otvorili isti ogledni zapis. Preuzete JSON kopije sadrže isti
zapis i isti skup poslovnih ključeva. Automatska provjera sprema izmjenu
prodavatelja preko API-ja i pokreće postojeći izvoz za obje uloge. Kopije
sadrže ažurirane poslovne podatke, bez prijavnih ili računskih podataka.
Prodavatelj može otvoriti poslovne postavke, dok su računi prodavatelja
vidljivi super administratoru.

## Prijelaz

Provjere se pokreću na izdvojenoj bazi, uključujući test obnove prije migracije. Aktivni CRM na 8088 koristi se kao funkcionalna referenca. Regresijska matrica i provjere upravljanja računima preduvjet su za produkcijski prijelaz.
