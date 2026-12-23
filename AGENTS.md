# TRACTO CRM

- Nastavi razvoj postojeće aplikacije. Sačuvaj podatke, funkcionalnosti, dizajn i podršku za hrvatski i engleski. Prije promjena provjeri postojeće ponašanje.
- Pokreni `npm ci --ignore-scripts` na Nodeu 24 i `node --test tests/*.test.mjs`. Za sučelje instaliraj Chromium s `npx --no-install playwright install --only-shell chromium` i pokreni `npm run test:browser`. PostgreSQL i Compose provjerava i GitHub Actions.
- Radi na zasebnoj grani iz ažurnog maina. Dodaj regresijske testove i zabilježi korisničke promjene u CHANGELOG.md. Pregledaj diff prije slanja.
- U razvoju koristi izoliranu bazu i sintetičke podatke. Ne prenosi .env, instance-data, kopije baze, ključeve ili stvarne podatke kupaca u Git, chat ili testne izvještaje.
- Zadrži SQLite i PostgreSQL. Produkcijske migracije moraju biti kompatibilne s prethodnom slikom aplikacije. Ažuriraj Dockerfile i build-info.mjs za nove poslužiteljske module.
- Za testove simuliraj e-račune. Stvarne pozive vodi kroz eracuni-gateway.mjs, zadrži pauzu od najmanje 1,5 s između poziva i prekid nakon greške autentikacije.
- Objava je zasebna, izričito zatražena radnja. Za produkciju slijedi docs/objava-produkcije.md. Ne mijenjaj ovlasti i poslužiteljske tajne bez odobrenja.
