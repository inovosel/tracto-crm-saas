# Regresijska matrica TRACTO CRM-a

29. studenoga 2026. · Izdvojena Docker kopija samostalne verzije · Sintetički kupac, lead, ponuda i kampanja

Aktivni CRM na portu 8088 referenca je za funkcionalnost. Ova provjera pokriva pojedine korisničke radnje. Ostale radnje iz matrice ostaju otvorene prije produkcijskog prijelaza.

| Područje | Provjerena radnja i očekivanje | Rezultat |
| --- | --- | --- |
| Prijava i HTTP API | Prijava i odjava, zaštita resursa, kontrola ulaza i revizija, odbijeni upisi, očekivani statusi isključenih integracija | Prošlo 25 HTTP provjera |
| Potencijalni kupci | Kreiraj sintetički lead s obveznim poljima. Potvrdi spremanje i dostupnost u odabiru ciljane tvrtke. | Prošlo. Jedan lead u SQLiteu. |
| Izrada ponude | Kreiraj ponudu s dvije stavke, adresom dostave i napomenom. Popuni obvezne neto cijene, spremi, ponovno učitaj i otvori. | Prošlo. Ponuda s obje stavke i ukupno 26,75 € ostaje dostupna. |
| Pregled ispisa nacrta | Otvori Ispis / PDF. Provjeri kupca, obje stavke, iznose, dostavu i napomenu. | Prošao pregled ispisa. Izvoz stvarne PDF datoteke ostaje za zasebnu provjeru. |
| Poslana ponuda | Označi ponudu kao poslanu. Ista adresa dostave mora ostati u pregledu i ispisu. | **Nije prošlo.** Adresa nestaje s poslane ponude. |
| Djelomično prihvaćanje | Isključi drugu stavku i pretvori ponudu u narudžbu. Ponovno učitaj popis narudžbi i otvori zapis. | Prošlo. Jedna narudžba, jedna prihvaćena stavka, 17,50 € i očuvana adresa. |
| Povijesna ponuda | Nakon pretvorbe ponovno otvori ponudu. Obje izvorne stavke ostaju, a ponovna pretvorba više se ne nudi. | Prošle stavke i ograničenje ponovne pretvorbe. Adresa i dalje nedostaje u povijesnom pregledu i ispisu. |
| Kampanje | Provjeri blokadu praznog odabira primatelja. Spremi nacrt nakon odabira sintetičkog leada i ponovno učitaj popis. | Prošlo. Nacrt je ostao spremljen. Aktivacija i stvarno slanje nisu bili dio provjere. |
| Ostali postojeći CRM tokovi | Uređivanje kupaca, imenik, poslovnice, zadaci, kalendar, kvalifikacija, postavke, regionalne karte, proizvodi, izvještaji, JSON/CSV/XLSX i ostali dokumentni tokovi. | Otvoreno je end-to-end provjeravanje radnji. Prethodno otvaranje zaslona nije potvrda cijelog toka. |
| Vanjske integracije i prikazi | Stvarna veza e-racuni.com, mobilni i tablet prikazi, pristupačnost, stvarni izvoz u PDF i obnova kopije. | Otvoreno za zasebnu provjeru. |

## Kvar adrese dostave u poslanoj ponudi

Spremljeni nacrt, poslani dokument i nastala narudžba imaju isti referentni tok. Kod označavanja ponude kao poslane module [crm-sales-documents.js](../public/crm-sales-documents.js) sprema zamrznuti sadržaj ponude bez polja deliverySnapshot. Pregled i ispis zatim čitaju taj zamrznuti sadržaj. Izvorna adresa ostaje u narudžbi. Potvrđeno u pregledniku i u SQLite snapshotu testne kopije.

Pri popravku pokriti novoposlane ponude i starije zapise koji još imaju očuvanu izvornu adresu na dokumentu. Izričito prazna adresa mora ostati prazna. Pregled i ispis trebaju jednoznačno prikazati isti povijesni sadržaj, uz zadržavanje izvornih stavaka i iznosa nakon djelomične pretvorbe.

## Uvjet za produkcijski prijelaz

Za svaku postojeću korisničku radnju zabilježiti korake, očekivani rezultat i potvrdu trajnog zapisa gdje je primjenjivo. Svaka otvorena ili neuspjela provjera ostaje vidljiva do razrješenja. Aktivni CRM na portu 8088 tijekom ovog testa nije mijenjan.

## Ponovljena provjera nakon popravka

Na izdvojenoj Docker kopiji nova poslana ponuda zadržala je adresu u pregledu i ispisu. Nakon djelomične pretvorbe u narudžbu povijesna ponuda prikazuje obje izvorne stavke i izvornu adresu. Naknadna promjena adrese na narudžbi ostala je u narudžbi nakon ponovnog učitavanja i nije promijenila raniju ponudu. Šest regresijskih scenarija dodano je u automatske testove.

Pri dodatnoj provjeri spremanja nacrta narudžbe izazvan je konflikt revizije paralelnim upisom. Aplikacija je prikazala konflikt, ali i poruku „Nacrt narudžbe je spremljen.”. Odbačena adresa nije pronađena nakon ponovnog otvaranja, a sljedeći pokušaj sa svježom revizijom prošao je. Potvrda spremanja nacrta pri konfliktu ostaje otvorena provjera.
