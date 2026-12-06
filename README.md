# Con-Verwaltung

[![Prüfen](https://github.com/floppi77/con-verwaltung/actions/workflows/pruefen.yml/badge.svg)](https://github.com/floppi77/con-verwaltung/actions/workflows/pruefen.yml)

Spieltisch-Pinnwand und Verwaltung für Brettspiel-Cons: Tische eröffnen, mitspielen, Warteliste, Infos, Essensabfragen, Nachrichten und Push. Nachfolger der Apps-Script-Pinnwand der VPS Con 2026.

Jeder Veranstalter betreibt seine **eigene Instanz im eigenen Cloudflare-Konto** (Worker + D1-Datenbank + Durable Object). Kosten im Free-Plan: 0 €.

> Funktionen: Spieltisch-Pinnwand (Tische, Mitspielen, Warteliste mit Push beim Nachrücken, Tisch-Chat), Infos, Essensabfragen, mitgebrachte Spiele mit „Will ich spielen“-Heatmap, Rundmail und Einladungen mit Textbausteinen, Con-Flohmarkt, Statistik, mehrere Cons, mehrere Admins, Orga-Links. Plan und Entscheidungen: [docs/archiv/Umzugsplan-2027.md](docs/archiv/Umzugsplan-2027.md)

## Für Veranstalter: eigene Con-Verwaltung in 30 Minuten

Ausführlich mit Bildern, Logo und Favicon: **[Anleitung für Veranstalter (PDF)](docs/Anleitung-Veranstalter.pdf)**

Für neue Admins (Bedienung von der ersten Anmeldung bis nach der Con): **[Anleitung für Admins (PDF)](docs/Anleitung-Admins.pdf)**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/floppi77/con-verwaltung)

1. Kostenlose Konten anlegen (falls noch nicht vorhanden): [GitHub](https://github.com/signup) und [Cloudflare](https://dash.cloudflare.com/sign-up).
2. Oben auf **„Deploy to Cloudflare“** klicken. Cloudflare kopiert dieses Projekt in dein GitHub-Konto, legt Datenbank und Live-Verbindung an und veröffentlicht die App. Dabei fragt es nach einem **Einrichtungscode** (`SETUP_CODE`, mind. 12 Zeichen) – sicher aufbewahren: Er dient später auch als Notfall-Zugang (siehe „Admin-Zugang“).
3. Die angezeigte Adresse (`https://con-verwaltung.<dein-name>.workers.dev`) öffnen → Einrichtungscode eingeben → Benutzername, Admin-Passwort und erste Con festlegen. Fertig.
   Zurechtfinden: Auf der Pinnwand einer Con (`…/c/<kürzel>`) ganz unten **„Admin-Anmeldung“**, dann oben **„⚙️ Einstellungen“**. Die Verwaltung hat links fünf Gruppen – **Con**, **Anmeldung einrichten**, **Teilnehmende**, **Pinnwand**, **Admin** –, ein Klick klappt eine Gruppe auf (am Handy als Liste).
4. Empfohlen: **E-Mail-Versand** einrichten (Bestätigungen, Rundmail, Einladungen, „PIN vergessen“) – über ein eigenes Postfach (SMTP: GMX, WEB.DE, T-Online, Gmail, Posteo …), Brevo, Mailjet, Mailgun oder ein Google-Konto; mit Testmail vor dem Speichern und einstellbarer Tagesgrenze. Anleitung in [docs/E-Mail-Versand.md](docs/E-Mail-Versand.md).
5. Für die Anmeldung: **Datenschutzhinweis** ausfüllen – Vorlage in [docs/Datenschutz-Vorlage.md](docs/Datenschutz-Vorlage.md).
6. **Aushang und Orga-Hinweise** drucken oder als PDF sichern: Verwaltung › Pinnwand › „Aushang & Orga-Hinweise“ (das Skript `druck/build_pdfs.py` geht weiterhin).
7. **Updates:** Zeigt die Startseite „Neue Version verfügbar“: auf GitHub in deinem Projekt **Actions › „Update holen“ › „Run workflow“**. Cloudflare veröffentlicht danach von selbst; Daten, Einstellungen und eigene Bilder bleiben. Anleitung: [docs/Update.md](docs/Update.md), Änderungen: [CHANGELOG.md](CHANGELOG.md).

Hinweise: Kosten im Free-Plan 0 €. Über den Knopf liegt die Datenbank nicht fest in der EU (Cloudflare wählt den Standort nach Nähe); wer das braucht, legt die Datenbank vorher von Hand mit `wrangler d1 create con-verwaltung --jurisdiction=eu` an.

## Aufbau

| Teil | Ort |
| --- | --- |
| Oberfläche (statisch, PWA) | `public/` – direkt von Cloudflare ausgeliefert, kostenlos |
| API | `src/` – Worker, nur für `/api/*`. Kern direkt in `src/` (Cons, Admins, Mail, Rechte, Modulsystem), je Modul ein Ordner `src/module/<modul>/` (pinnwand, chat, spiele, flohmarkt, statistik, anmeldung, konten, einladungen, rundmail, essen, selbstversorger, rezepte, protokoll) |
| Pinnwand-Skript | Quellen in `client/pinnwand/`: **Kern** (`00-kern.js`, `90-start.js` → `public/pinnwand.js`) und **Module mit fester Schnittstelle** (`modul-chat.js`, `modul-statistik.js`, `modul-essen.js`, `modul-spiele.js` → je `public/pinnwand-<modul>.js`). Ein Modul meldet sich mit `PinnwandModul.registrieren(id, ctx => ({…}))` an und sieht nur `ctx` (Werkzeuge, Schnittstelle, lesender Zustand, Aktionen); der Kern ruft es nur über die gemeldeten Funktionen auf. Der Kern lädt Module erst nach bestätigtem Zugang und nur, wenn sie an sind. `npm run build:pinnwand` baut, `npm run check:js` prüft Aktualität, Syntax und unbekannte Namen. |
| Datenbank | D1, Schema in `migrations/` |
| Live-Verbindung je Con | Durable Object `ConHub` (`src/module/pinnwand/hub.ts`, ab Phase 4) |

## Aushang und Orga-Hinweise drucken

`druck/build_pdfs.py` erzeugt zwei DIN-A4-PDFs für eine Con: den Aushang mit QR-Code zur Pinnwand und die Orga-Hinweise. Name, Untertitel, Zeitraum und Logo kommen von der Pinnwand selbst.

```bash
python3 druck/build_pdfs.py https://<instanz>/c/<kurz-adresse> --kontakt "Anna, Ben oder Chris"
```

Die Anleitung für Veranstalter (`docs/Anleitung-Veranstalter.pdf`) entsteht mit `python3 druck/anleitung_veranstalter.py` und wird eingecheckt.

Mit `--orga-link "https://<instanz>/c/<kurz-adresse>?admin=…"` kommt ein Orga-Link als QR-Code auf die Orga-Hinweise – das Blatt ist dann ein Schlüssel. Die PDFs landen in `druck/` und werden nicht eingecheckt. Benötigt Python mit `reportlab` und `Pillow` sowie die Noto-Schriften.

## Lokal entwickeln

```bash
npm install
cp .dev.vars.example .dev.vars   # SETUP_CODE eintragen (mind. 12 Zeichen)
npm run dev                      # http://localhost:8787 – lokale Datenbank
npm test                         # Tests im Workers-Laufzeitsystem
npm run check                    # TypeScript prüfen
npm run check:js                 # Syntax der Browser-Skripte (public/*.js und Skripte in den HTML-Seiten)
```

**Automatische Prüfung auf GitHub:** Der Workflow „Prüfen“ (`.github/workflows/pruefen.yml`) führt bei jedem Push auf `main` und jedem Pull Request genau diese drei Schritte aus (TypeScript, Browser-Skripte, Tests) – nur im Original-Projekt, nicht in Kopien vom Deploy-Knopf. Dependabot (`.github/dependabot.yml`) schlägt wöchentlich Updates der npm-Pakete und monatlich der GitHub Actions als Pull Request vor; „Prüfen“ testet sie, übernommen wird nur, was grün ist.

### Testdaten (vor dem Anmeldestart)

Füllt eine Con mit erfundenen Anmeldungen bis ca. 80 % der Plätze (Übernachtung laut Belegung, Tagesgäste je Tag) – mit Geschlecht und Raucherangabe bei Übernachtung, Zimmerwünschen, wenigen Allergien, ca. 10 % vegetarisch, einer Familie mit Kind, Helfern, Warteliste, einer Stornierung – sowie Pinnwand-Personen, Tischen mit Mitspielern und Warteliste, Mitbringspielen und Flohmarkt. Und löscht alles wieder restlos:

```bash
node tools/testdaten/testdaten.mjs erzeugen <con-kürzel> --remote   # oder --local <persist-ordner>
node tools/testdaten/testdaten.mjs zaehlen  <con-kürzel> --remote   # was ist da? ändert nichts
node tools/testdaten/testdaten.mjs loeschen <con-kürzel> --remote
```

Testdaten erkennt man an IDs, die mit `7e57da7e-0000-` beginnen, und an E-Mails `…@testdaten.invalid`. An `.invalid`-Adressen verschickt die App nie eine Mail (zählt auch nicht zum Tageskontingent) – Zusage, Warteliste, Zugang und Einzelmail lassen sich also gefahrlos durchspielen. Beim Löschen verschwinden auch Pinnwand-Konten, die beim Durchspielen entstanden sind, Mailaufträge an Testpersonen, Plätze echter Personen an Testtischen und Reservierungen von Testpersonen im Flohmarkt. `--remote` nutzt `wrangler.local.jsonc` (eigenes Konto).

## Veröffentlichen (eigenes Konto)

```bash
npx wrangler login
npx wrangler secret put SETUP_CODE   # eigenen Einrichtungscode festlegen
npm run deploy                       # Migrationen + Worker
```

Danach die angezeigte Adresse öffnen und mit dem Einrichtungscode Benutzername, Admin-Passwort und erste Con festlegen. Ohne `SETUP_CODE` bleibt die Einrichtung gesperrt.

## Admin-Zugang

- **Anmeldung:** Benutzername und Passwort, gültig für die ganze Instanz. Nach 5 Fehlversuchen ist die Anmeldung von dieser Internetadresse 15 Minuten gesperrt.
- **Pinnwand nur für Teilnehmende:** Sobald eine Con die Anmeldung nutzt (oder unter Pinnwand › Personen & PINs „nur Angemeldete“ eingestellt ist), liefert der Server die Inhalte der Pinnwand nur noch an angemeldete Teilnehmende, von der Orga eingetragene Personen, Orga und Admins. Alle anderen sehen eine Zugangsseite mit „Einloggen“ und – bei offener Anmeldung – „Teilnehmen“, sonst „Anmeldung noch nicht geöffnet“ mit Datum. Ohne Modul „Teilnehmer-Konten“ bleibt die Pinnwand offen (Name + PIN).
- **Module je Con** (Verwaltung › Con › Module): 14 Module in fünf Bereichen – Pinnwand (Pinnwand, Tisch-Chat, Mitgebrachte Spiele, Flohmarkt, Statistik), Anmeldung (Anmeldung, Übernachtung & Zimmer, Teilnehmer-Konten), Kommunikation (Einladungen, Rundmail), Essen (Essen, Kochen & Einkaufen, Rezeptsammlung), Verwaltung (Protokoll) – jedes mit kurzer Beschreibung und Schalter; „Schnell wählen“: Alles, Nur Pinnwand, Nur Anmeldung. Standard: alles an. Ausgeschaltete Module verschwinden aus Verwaltung, Pinnwand und Anmeldung, ihre Adressen antworten mit 404, ihre Zeitsteuerung ruht; die Daten bleiben erhalten. Abhängigkeiten wirken automatisch (Anmeldung aus → Zimmer, Konten, Einladungen, Rundmail mit aus, ohne deren Schalter zu ändern). Ohne Pinnwand leitet `/c/<kürzel>` zur Anmeldung, ohne Anmeldung `/c/<kürzel>/anmeldung` zur Pinnwand; mindestens eins bleibt an. Umschalten dürfen nur Admins. Gespeichert in `cons.settings.modules` (nur ausgeschaltete); Katalog und Adress-Zuordnung in `src/modulkatalog.ts`.
- **Protokoll** (Verwaltung › Admin › Protokoll, nur Admins): wer wann was geändert hat – Admins mit Benutzernamen, Orga-Links mit ihrem Namen, „System“ für zeitgesteuerte Mails und das automatische Archivieren. Bei Einstellungen steht die Änderung im Einzelnen („Anmeldeschluss: leer → 25.12.2026, 18:00 Uhr“, „Preis Tagesgast: 15,00 € → 18,00 €“). Passwörter, Codes und Zugangsdaten stehen nie drin, fehlgeschlagene Versuche und Aktionen der Teilnehmenden auch nicht. Filter nach Con, Bereich und Person, Suche; Aufbewahrung 3/6/12/24 Monate (Standard 12). Erstes Modul über die neue Modul-Schnittstelle (`src/module.ts`, `src/modules.ts`, `src/module/protokoll/protokoll.ts`, `public/verwaltung-protokoll.js`).
- **Teilnehmer-Konten:** Sobald eine Anmeldung bezahlt ist (oder kostenlos), kommt per Mail ein Benutzername mit Link zum Passwort-Festlegen – nie ein Passwort. Auf der Pinnwand heißt die Person „Vorname + 2 Buchstaben des Nachnamens“ (bei Gleichstand mehr). Das Konto gilt für alle Cons, bis die Person es löscht; Zwei-Faktor für Teilnehmende stellt der Admin auf aus/freiwillig/Pflicht (Verwaltung › Admin › Teilnehmer-Konten). Den **Benutzernamen** können Teilnehmende schon im Anmeldeformular wählen (optional, mit Prüfung „noch frei?“ beim Tippen); vergeben wird er beim Anlegen des Kontos, ist er bis dahin weg, gibt es den Vorschlag vorname.nachname. Ändern geht beim Passwort-Festlegen und später im eigenen Konto (mit Passwort). Er dient nur zum Einloggen – auf der Pinnwand steht weiter der Name nach der Namensregel, der Nickname in Klammern. Dort lassen sich mehrere Konten anhaken und zusammen zurücksetzen oder löschen. **Zugang zurücksetzen** löscht Passwort und Zwei-Faktor und meldet alle Geräte ab; Benutzername, Anmeldungen und Pinnwand-Einträge bleiben, die Person bekommt einen neuen Link zum Passwort-Festlegen. **Löschen** entfernt das Konto; Anmeldungen und Zahlungen bleiben, Name und Einträge auf den Pinnwänden auch – anmelden kann sich darüber niemand mehr, bis ein neuer Zugang verschickt wird.
- **Pinnwand nur für Angemeldete:** je Con einstellbar (Verwaltung › Pinnwand › Personen & PINs) – automatisch, sobald die Con eine Anmeldung nutzt. Dann melden sich Teilnehmende mit ihrem Konto an, Mitspieler werden aus der Liste gewählt, Helfer legt die Orga mit PIN an.
- **Namen auf der Pinnwand:** Alle geben Vor- und Nachnamen ein, angezeigt wird „Anna Al.“ (bei Gleichstand „Anna Alb.“), der Nickname freiwillig in Klammern. Je Con umstellbar auf **nur Nicknamen** (Verwaltung › Pinnwand › Personen & PINs) – dann werden Vor- und Nachname auf der Pinnwand nicht abgefragt und in der Anmeldung ist der Nickname Pflicht.
- **Plätze und Zimmer:** Jede Zimmerart hat eine **Belegung** (so viele Personen kommen normal hinein – das sind die Übernachtungsplätze) und **Betten** (so viele gehen höchstens, z. B. 5-Bett-Zimmer mit Belegung 2). Von Hand kann die Orga im Zimmerplan bis zur Bettenzahl mehr eintragen (mit Hinweis); einzelne Zimmer können eine andere Bettenzahl haben. Eine Gesamt-Höchstzahl gibt es nicht. Alle Preise stehen unter „Verpflegung & Preise“; die Übernachtung wahlweise **je Zimmerart oder ein Preis für alle**. Die Preisfelder richten sich nach der Verpflegung: „immer dabei“ = ein Preis inkl. Verpflegung, „wählbar“ = ein Preis ohne und einer mit Verpflegung, „keine“ = ein Preis ohne Verpflegung (für Übernachtung und Tagesgäste getrennt einstellbar, gleiche Reihenfolge). Tagesgäste haben ein eigenes Limit pro Tag. Bei automatischer Platzvergabe danach Warteliste bis zur eingestellten Zahl (0 = keine), dann „ausgebucht“. Bei Übernachtung geben alle ihr **Geschlecht** an (weiblich/männlich, „divers“ schaltet ein Admin frei) und freiwillig, ob sie **rauchen**; „Automatisch zuordnen“ legt ohne Zimmerwunsch nie verschiedene Geschlechter zusammen und bringt möglichst Nichtraucher zu Nichtrauchern (Geschlecht vor Rauchen; gemeinsame Anmeldungen und Wünsche gehen vor; passt nichts, bleibt die Person offen statt gemischt). Wahlweise ohne Zimmerwahl bei der Anmeldung (nur „Übernachtung“ + Wunsch-Zimmerpartner, Preis pro Nacht). Im Zimmerplan **„Automatisch zuordnen“**: Vorschlag mit gemeinsamen Anmeldungen und Wunschpartnern zusammen – ansehen, ändern, übernehmen.
- **Schnellauswahl beim Tisch eröffnen** (Verwaltung › Pinnwand › Schnellauswahl, auch für die Orga): Kneipenquiz, Blood on the Clocktower und Fillergames (1 Std., 6 Plätze) einzeln an/aus, dazu eigene Spiele der Con mit Symbol, Dauer, Plätzen, Beschreibung und „Ersteller spielt mit“. Ein Tipp füllt alles vor. Auf den Knöpfen stehen Kurznamen (Quiz, BotC, Filler); eingetragen wird der volle Spielname. Eigene Spiele der Schnellauswahl dürfen bis zu 100 Plätze haben (normale Tische 30).
- **Essensfrage bei der Anmeldung** (Con › Essensplan): z. B. „Mittagessen am letzten Tag“ – Pflichtfrage ja/nein für alle, die an dem Tag da sind; „änderbar bis“ freiwillig (sonst ändert nach der Anmeldung nur die Orga). Antworten zählen in der Küche, stehen in der Anmeldeliste (dort von der Orga änderbar) und im CSV. Erscheint nicht auf der Pinnwand.
- **Selbstversorger-Con** (Con › Essensplan › Schalter „Selbstversorger-Con“): je Mahlzeit die Art – **Wir kochen gemeinsam**, **Wird bestellt** oder **Jeder für sich** – plus Hinweis (z. B. „Pizza – bestellen bis 18 Uhr“). Bei „kochen“ bieten die Essensabfrage der Pinnwand und die Essensfrage bei der Anmeldung **„🧑‍🍳 Ich koche mit“** mit Gericht an, bei „bestellen“ **„📦 Ich bestelle mit – was?“**. Unter Teilnehmende › **Kochen & Einkaufen** sieht die Orga je Mahlzeit, wer kocht (alle sehen das auch auf der Pinnwand unter Infos) und die **Bestellliste** mit Namen (auf der Pinnwand nur die Anzahl); sie kann **Kochteams** einteilen (Teilnehmende mit bestätigter Anmeldung aus einer durchsuchbaren Liste anhaken, dazu freiwillig Teamname oder weitere Namen als Freitext) und Bestellungen von Hand eintragen. Angaben aus der Anmeldung zählen ab der Zusage.
  - **Rezepte und Einkaufsliste:** je Mahlzeit Rezepte mit Mengen für **1, 2, 3 oder 4 Personen** und für wen (alle, normal, vegetarisch, vegan, vegetarisch + vegan). Die App rechnet auf die Mitessenden laut Küche hoch (sinnvoll gerundet, z. B. 500 g statt 487 g, ganze Packungen). Dazu eine **allgemeine Liste** mit festen Mengen (Öl, Salz, Kaffee …). „🖨️ Einkaufsliste drucken“: alles zusammengezählt, die allgemeine Liste und je Mahlzeit, zum Abhaken; außerdem ein druckbarer Kochplan mit Mengen, Allergenen und Zubereitung. Zutaten aus dem **Vorrat** (Salz, Öl, Gewürze) stehen auf der Einkaufsliste getrennt unter „vorher prüfen“.
  - **Rezeptsammlung** (Teilnehmende › Rezeptsammlung, gilt für alle Cons der Instanz): 20 Vorlagen (7 mit Fleisch, 6 vegetarisch, 7 vegan) mit Zutaten, Zubereitung und Allergenen, dazu eigene Rezepte. Suchen, nach Ernährung filtern, „ohne Allergen …“ ausblenden; je Rezept Mengen für beliebig viele Personen ansehen und drucken. Vorlagen lassen sich ändern (das Original bleibt wiederherstellbar), ausblenden, kopieren; eigene Rezepte anlegen, ändern, löschen. In Kochen & Einkaufen übernimmt **„📖 Aus der Rezeptsammlung“** ein Rezept in eine Mahlzeit – dort noch anpassbar, die Einkaufsliste rechnet es hoch. Außerdem eine kleine **Kochanleitung** (Richtwerte pro Person, Nudeln, Reis, Garpunkte, große Gruppen) und eine **Allergen-Übersicht** der 14 EU-Hauptallergene.
  - **Allergene:** je Zutat „enthält“ oder „kann enthalten“ (Fertigprodukte). Beim Eintippen einer Zutat schlägt eine Allergen-Tabelle sie vor (z. B. Sahne → Milch, Brühe → vielleicht Sellerie); von Hand änderbar. Die Pinnwand zeigt unter Infos bei jeder Kochmahlzeit das Gericht mit seinen Allergenen. Die Angaben sind eine Hilfe, keine Garantie – bei Fertigprodukten die Packung prüfen.
- **Einladungen prüfen vor dem Versand:** „… prüfen und verschicken“ zeigt erst eine Übersicht – Warnungen (Anmeldung nicht offen, Datenschutz- oder Zahlungstext fehlt, Tagesgrenze), was die Anmeldung abfragt und was nicht (je mit „ändern“), die Einladung als Beispiel – und erst dort „Jetzt verschicken“.
- **Admin:** vergebene Orga-Links lassen sich unter Admin › Orga-Links mit „Link anzeigen“ wieder abrufen (seit 0.29.0 angelegte; sie liegen verschlüsselt mit dem Einrichtungscode). Offensichtlich falsche Allergie-Angaben (z. B. Spaßeinträge) löscht ein Admin in der Anmeldeliste oder in der Küche.
- **Anmeldung in drei Schritten:** Wer sich anmeldet, bekommt nur eine Eingangsbestätigung (ohne Link, ohne Zahlungsinfos). Unter Teilnehmende › Anmeldungen hakt ein **Admin** an, wer kommen kann (über einen Orga-Link geht das nicht – Helfer pflegen bezahlt, Helfer, Bemerkungen und können stornieren) – **Zusage mit Zahlungsaufforderung** – und wer auf die **Warteliste** kommt (mit Entschuldigung); beide Texte sind vorausgefüllt und als Textbausteine speicherbar. Wird eine Zahlung als bezahlt markiert, kommt die **Zahlungsbestätigung mit dem Pinnwand-Zugang**. Abschaltbar unter Anmeldung einrichten › „Plätze vergibt die Orga“ (dann automatisch: sofort angemeldet, solange Plätze frei sind, danach Warteliste). Jede Anmeldung hat außerdem „✉️ Mail schreiben“.
- **Einladungscon:** Unter Anmeldung einrichten › Anmeldung › **„Wer darf sich anmelden?“** – *Alle* (wer die Adresse kennt), *Nur mit Einladung* oder *Erst Einladung, dann alle* (ab „Für alle offen ab“ öffnet sich die Anmeldung von selbst, um restliche Plätze aufzufüllen). Ohne persönlichen Einladungslink zeigt die Anmeldeseite dann nur einen Hinweis und **„Einladung verloren?“**: Wer eingeladen ist, bekommt den Link neu – nur an die eingeladene Adresse. Eine Einladung gilt für eine Anmeldung (mit Begleitpersonen; nach einer Stornierung wieder frei). Die Orga kann immer selbst eintragen. In den Anmeldungen steht „mit Einladung“, dazu die Filter „Mit Einladung“ und „Ohne Einladung“. Bei *Erst Einladung, dann alle* gibt es **Erinnerungen** (eine oder mehrere: 1 Woche, 3 Tage, 2 Tage, 1 Tag vorher; Standard 2 Tage): Eingeladene ohne Anmeldung bekommen eine Mail, dass die Anmeldung bald für alle öffnet – mit eigenem Link, je Zeitpunkt jede Person nur einmal, über die Tagesgrenze verteilt.
- **Stornoregel:** Unter Anmeldung einrichten › Anmeldung **„Kostenlos stornieren bis“** (Datum, Uhrzeit) und **„Danach gilt“** (vorausgefüllt: „Danach ist eine Rückzahlung nicht garantiert.“). Der Satz steht auf der Anmeldeseite über „Verbindlich anmelden“, bei „Meine Anmeldung“, in Zusage, Zahlungsbestätigung und der Bestätigung des Stornierens; Platzhalter `{Storno-Frist}` für eigene Texte. Beim Stornieren sagt die Rückfrage, was mit dem Geld passiert. Ob kostenlos storniert wurde, wird beim Stornieren festgehalten (gilt auch, wenn die Orga storniert). In den Anmeldungen: „Rückzahlung fällig“ / „nach der Frist“ / „klären“, Schalter **„Zurückgezahlt“** mit Betrag (auch Teilbetrag), Filter „Rückzahlung offen“. Überweisen muss die Orga selbst.
- **Helfer ohne Kosten:** In der Anmeldung „Helfer, ohne Kosten“ anhaken (statt Betrag 0) – oder gleich als Helfer einladen (Einladungen › Von Hand): Die Mail sagt, dass sie nichts zahlen, und die Anmeldung über den Link ist schon kostenlos.
- **Ankunft und Küche:** Teilnehmende › Ankunft listet alle alphabetisch mit Zimmer zum Abhaken. Die Küche zeigt Allergien, vegan und vegetarisch mit Namen (auch im Ausdruck); in der Anmeldeliste steht „🌾 Allergie!“.
- **Vergangene Cons:** Nach dem Ende bleibt eine Con eine Woche für alle sichtbar, dann wird sie automatisch archiviert – archivierte Cons sieht nur noch der Admin, alle anderen nur den Hinweis, dass sie vorbei ist. Auf Wunsch (Startseite › „Archivierte Cons automatisch löschen“) wird jede archivierte Con **3 Monate nach dem Archivieren** mit allen Daten gelöscht; der Termin steht bei der Con, „Wieder aktiv“ hält ihn an. Wer Einladungen zu künftigen Cons zugestimmt hat, bleibt dabei (wie beim Löschen von Hand) mit Name und E-Mail in der **Einladungsliste** – Quelle „Einladungsliste (aus gelöschten Cons)“ unter Teilnehmende › Einladungen; Abmelden löscht auch dort.
- **Mehrere Admins:** Wer die Instanz eingerichtet hat, ist Haupt-Admin und lädt unter Verwaltung › Admin › **Admins** weitere ein. Jede Person bekommt einen Einladungslink (7 Tage, einmal gültig) und legt ihr eigenes Passwort fest. Der Haupt-Admin kann Zugänge zurücksetzen (neuer Link) und Admins entfernen.
- **Zwei-Faktor-Anmeldung (empfohlen):** Verwaltung › Admin › **Admin-Zugang** › „Zwei-Faktor-Anmeldung einrichten“. Mit einer Authenticator-App (Google Authenticator, Microsoft Authenticator, 2FAS, Aegis, Passwort-Manager …) den QR-Code scannen und den ersten Code eingeben. Danach fragt jede Admin-Anmeldung zusätzlich nach dem 6-stelligen Code. Beim Einschalten gibt es einmal einen **Wiederherstellungscode** zum Ausdrucken – er ersetzt einmalig den Code, falls das Handy weg ist.
- **Passwort vergessen oder Handy verloren:** Startseite › Admin › **„Passwort vergessen?“** – mit dem Einrichtungscode ein neues Passwort für den Haupt-Admin setzen. Seine Zwei-Faktor-Anmeldung wird dabei ausgeschaltet, alle Admin-Geräte werden abgemeldet. Weitere Admins bekommen vom Haupt-Admin einen neuen Einladungslink.
- **Der Einrichtungscode ist damit ein Generalschlüssel** (er umgeht auch die Zwei-Faktor-Anmeldung). Er liegt nur als Secret in deinem Cloudflare-Konto. Ändern: im Cloudflare-Dashboard beim Worker unter Einstellungen › Variablen und Secrets, oder `npx wrangler secret put SETUP_CODE`. Ohne Secret gibt es keinen Notfall-Zugang.

## Lizenz

[PolyForm Noncommercial 1.0.0](LICENSE.md): Der Code ist offen einsehbar. Jeder darf ihn nutzen, ändern und weitergeben, auch für eine eigene Con – aber nicht kommerziell. Privat, im Verein, für Hobby-Cons und für gemeinnützige Organisationen ist alles erlaubt; wer damit Geld verdienen will (z. B. als bezahlter Dienst), braucht eine eigene Erlaubnis.

© 2026 Joachim Pfaffl. Der Hinweis mit Lizenz und Link hierher steht unauffällig auf der Startseite (unten) und auf der Pinnwand unter Infos (ganz unten).

Kurz: Kein „Open Source“ im strengen Sinn (die Definition verbietet Einschränkungen der Nutzung), sondern „Source-available“.
