# Prijelaz na imenik e-računa

## Što radi verzija 1.3 pregleda partnera

Kad postoje ERP veze, početni prikaz u odjeljku Svi partneri uključuje zapise s ERP ID-jem. Broj prikazuje retke nakon grupiranja. Dva retka mogu imati isti ERP ID ako još zahtijevaju pregled. Kupci i izvještaji zadržavaju postojeću klasifikaciju.

Za potvrđenu vezu iz skripte link-tabidoo moguće je pretražiti oba naziva. Otvara se kartica s dosadašnjim CRM ID-jem. Usporedi prikazuje izvornike. Ako izvor ima vlastite narudžbe, prodavatelja ili druge prepoznate poslovne podatke, zapisi ostaju odvojeni. Za pregled svih zapisa odaberi Svi partneri i očisti filtre. Promjena prikaza ne piše u bazu.

## Prije bilo kakvog skupnog spremanja na VPS-u

1. Dogovori kratko razdoblje bez izmjena i zaustavi automatski dohvat. Zabilježi verziju aplikacije. Provjeri da PostgreSQL spremnik pripada projektu tracto-crm. Na toj instalaciji pokreni sljedeći blok kao root.

```bash
(
  set -eu
  cd /opt/tracto-crm
  umask 077
  install -d -m 700 /root/tracto-backups
  backup=$(bash scripts/backup-instance.sh crm /opt/tracto-crm /root/tracto-backups --postgres)
  git rev-parse HEAD > "$backup/revision"
  tar -czf "$backup/instance-data.tar.gz" instance-data
  cd "$backup"
  sha256sum revision instance-data.tar.gz > sources.sha256
  sha256sum -c SHA256SUMS
  sha256sum -c sources.sha256
  docker exec -i tracto-crm-postgres-1 pg_restore --list < crm.dump > /dev/null
  printf '%s\n' "$backup"
)
```

2. Kopija obuhvaća CRM shemu bez sadržaja sesija i zasebnu arhivu instance-data. Postavke i tajne čuvaj odvojeno. Zaštiti kopiju izvan VPS-a i provjeri obnovu u praznoj izoliranoj instanci s isključenim vanjskim pozivima. Sama provjera kontrolnog zbroja i čitljivosti arhive ne potvrđuje obnovu.
3. U pregledu uvoza pretraži preskočene retke prema ERP ID-ju, poreznom broju i nazivu. Provjeri državu prema izvornim podacima. Kod novih Tabidoo veza bez potvrđene države ostavi zapis za provjeru. Ne zaključuj državu prema duljini broja. Za postojeće odvojene kartice pregled uvoza prvenstveno osvježava izvor prema ERP ID-ju.
4. Odaberi jednog poznatog kupca s potvrđenim ERP ID-jem i poznatim računom. Usporedi rezultat s izvornim računom prije šire provjere. Ako rezultat izostane, provjeri razdoblje, ID i API ovlasti. Prazan odgovor nije dovoljan za uklanjanje statusa kupca.
5. Usporedi broj i pripadnost narudžbi, ponuda, aktivnosti i prodavatelja prije i nakon svake potvrđene serije. Zadrži nepovezane kontakte u zasebnom prikazu dok ih netko ne pregleda. Za trajno spajanje pripremi zaseban plan prijenosa referenci i povrata.
