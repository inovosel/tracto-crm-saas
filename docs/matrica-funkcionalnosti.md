# Matrica provjere postojećeg TRACTO CRM-a

Referenca je dostavljena samostalna verzija na portu 8088. Usporedbom
izvornog koda pronađeni su svi njezini JavaScript moduli i sve CRM putanje
u SaaS radnoj kopiji. Tablica bilježi funkcionalne provjere po toku.
Dovršenje pojedinog retka znači prolazak cijelog toka na odobrenoj kopiji
podataka uz superadministratorski i prodavateljski račun gdje su obje uloge
relevantne.

| Tok | Dosadašnja provjera | Provjera prije prijelaza |
| --- | --- | --- |
| Prijava, odjava, sjednice i uloge | HTTP i automatizirani testovi računa, deaktivacije, opoziva sjednice i povezivanja prodajnog profila | Prijaviti se preuzetim računima. Potvrditi pristup poslovnim podacima i ovlasti superadministratora. |
| TRACTO dashboard, prodajni dashboard, ciljevi i rezultati | Mobilni i desktop prikaz, promjena tjedna i otvaranje prodajnog profila. Obje uloge na sintetičkim podacima spremaju dnevne i tjedne rezultate, vide iste iznose i preuzimaju isti tjedni PDF. Provjeren je i odbijeni unos iz zastarjele sesije. | Usporediti promet novih i postojećih kupaca s odobrenim izvorom i potvrditi iznose u PDF-u. |
| Potencijalni kupci, kupci i kartica partnera | Obje uloge u Chromeu spremaju adresu dostave, dodaju potencijalnog kupca, mijenjaju vlasnika i pretvaraju isti zapis u kupca. Provjeren je i sukob pri dodjeli vlasnika. | Na odobrenoj kopiji provjeriti uređivanje podataka partnera, cjenike, adrese i prikazane dokumente. |
| Imenik, kontakt osobe, poslovnice, aktivnosti i pregled Tabidoo uvoza | Poveznice su provjerene sa sintetičkim Tabidoo izvorom | Montirati odobrene referentne datoteke. Usporediti broj zapisa, veze i prikaz nepovezanih zapisa. |
| Opća baza, distributeri, karta tržišta i teritoriji | U pregledniku s oglednim podacima provjereni su pretraga bez dijakritičkih znakova, sortiranje, filtri po državi te ponovni pokušaj uvoza provjere i spremanja potencijalnog kupca nakon pogreške poslužitelja. Nakon ponovnog učitavanja drugi račun vidi oznaku obrade i za firmu s važećom provjerom iz registra. Karta tržišta provjerena je na desktopu i mobitelu, uključujući usporedbu datuma, odabir regije tipkovnicom i filtre autopraonica. | Na odobrenoj kopiji usporediti stvarne zapise i zbrojeve po teritorijima. |
| Karta kontakata i karta prometa | Prikaz na uskim zaslonima, odabir područja, odabir države i filtar prometa | Usporediti zbrojeve i uzorke područja na odobrenim podacima. |
| Zadaci, pozivi, kalendar i kvalifikacija | Obje uloge u Chromeu dodaju kvalifikacijsko pitanje, bilježe ishod poziva i vide sljedeći kontakt uz sintetičke termine iz Tabidooa. Odbijanje uklanja CRM termin uz očuvanje uvezenog zapisa. Pri sukobu verzija obrazac zadržava unos, a ponavljanje prodajnog poziva ili poziva iz imenika nakon privremene greške sprema jedan zapis. Provjereni su radni dani, pragovi i doseg prioriteta te put od pravila upitnika do nacrta ponude s predloženom šifrom. | Na odobrenoj kopiji usporediti stvarne pozive, prioritete i artikle. |
| Narudžbe i ponude | Automatizirane provjere spremanja nacrta, zaključavanja adrese pri slanju i djelomičnog prihvata. U Chromeu su obje uloge spremile nacrt, zabilježile odgovor, ispisale PDF i pretvorile odabrane stavke uz očuvane cijene, količine i dostavu. Provjeren je i ponovni pokušaj pretvorbe nakon odbijenog spremanja. Prošli su pretraga, filtriranje te Excel i CSV izvoz. | Usporediti prikazane stavke, cijene i adrese na odobrenoj kopiji. |
| Artikli, brendovi i novosti | U Chromeu su provjereni ručni unos, pretraga, XLSX i CSV uvoz te Excel i CSV izvoz. XLSX čuva tekstualne šifre s vodećim nulama, preskače duplikate i nadopunjuje postojeći artikl. Broj redaka iz preuzetih datoteka provjeren je prema povijesti izvoza. | Na odobrenoj kopiji usporediti artikle i varijante te provjeriti prikaz novosti nakon uvoza. |
| Webshop upiti, kampanje i mail tokovi | U pregledniku je provjeren ponovni pokušaj spremanja nacrta i ishoda nakon privremene greške, vidljivost nakon spremanja na drugom računu te BCC primatelji u probnoj kampanji. HTTP provjera pokriva stanje nepovezane Gmail integracije, a preglednik prikazuje isto stanje i prečac do upita. | Provjeriti radni tijek upita, kampanje i Gmail prečace s postojećim poslovnim postavkama. |
| Globalna pretraga | Provjereni rezultati kupaca, kontakata, artikala, narudžbi i ponuda te otvaranje tipkovnicom | Provjeriti hitove po internim i vanjskim šiframa na odobrenoj kopiji kataloga i imenika. |
| Kopije, uvoz i povijest izvoza | Provjereni su preuzimanje CRM kopije za obje uloge, Excel i CSV izvoz filtriranih partnera, administratorska povijest i oporavak iz preglednika. Povijest uvoza sprema potvrdni zapis u istoj transakciji i prikazuje ga samo super administratoru. CSV uvoz partnera nadopunjuje zapis prema OIB-u, a uvozi zadržavaju pregled pri grešci ili sukobu revizija. | Ponoviti uvoz u praznu instancu i obnovu kopije koja pripada konkretnom klijentu. |
| Zasebne instance, baze i migracija | Provjerene odvojene Compose instance, obnova SQLite i PostgreSQL kopija te migracija sintetičkih podataka u PostgreSQL | Ponoviti obnovu i usporedbu ključnih podataka na odobrenoj kopiji aktivnog volumena. |
| e-računi | Čitanje konfigurirane šifre, lokalna provjera nacrta i provjera šifre stavke | Na odobrenom testnom računu utvrditi status prenesene narudžbe, ponašanje nakon prekida i preslikavanje cijena i adresa. |

Pri pojedinoj provjeri zabilježi ulogu, korištenu kopiju, očekivani ishod,
stvarni ishod i datum. Za regresije zabilježi način ponavljanja bez zapisa
kupaca, vjerodajnica i drugih osjetljivih vrijednosti.
