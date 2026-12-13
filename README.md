# Con-Verwaltung

🇬🇧 **English version: [see below](#english)**

[![Prüfen](https://github.com/floppi77/con-verwaltung/actions/workflows/pruefen.yml/badge.svg)](https://github.com/floppi77/con-verwaltung/actions/workflows/pruefen.yml)

Spieltisch-Pinnwand und Verwaltung für Brettspiel-Cons: Tische eröffnen, mitspielen, Warteliste, Infos, Essensabfragen, Nachrichten und Push. Nachfolger der Apps-Script-Pinnwand der VPS Con 2026.

Jeder Veranstalter betreibt seine **eigene Instanz im eigenen Cloudflare-Konto** (Worker + D1-Datenbank + Durable Object). Kosten im Free-Plan: 0 €.

> Funktionen: Spieltisch-Pinnwand (Tische, Mitspielen, Warteliste mit Push beim Nachrücken, Tisch-Chat), Infos, Essensabfragen, mitgebrachte Spiele mit „Will ich spielen“-Heatmap, Wunschspiele, Dauerspiele über mehrere Tage, Tarife/Ermäßigungen bei der Anmeldung, Rundmail und Einladungen mit Textbausteinen, Con-Flohmarkt, Statistik, mehrere Cons, mehrere Admins, Orga-Links. Plan und Entscheidungen: [docs/archiv/Umzugsplan-2027.md](docs/archiv/Umzugsplan-2027.md)

## Für Veranstalter: eigene Con-Verwaltung in 30 Minuten

Ausführlich mit Bildern, Logo und Favicon: **[Anleitung für Veranstalter (PDF)](docs/Anleitung-Veranstalter.pdf)**

Für neue Admins (Bedienung von der ersten Anmeldung bis nach der Con): **[Anleitung für Admins (PDF)](docs/Anleitung-Admins.pdf)**

Sprache: Die Oberfläche gibt es auf Deutsch und Englisch. Der Admin stellt unter Startseite › ⚙️ Einstellungen › Sprache die Sprache für alle ein; jede Person kann oben mit dem Sprachknopf für sich umschalten. Mails gehen in der Sprache für alle raus, selbst ausgelöste Bestätigungen in der gewählten Sprache; eigene Texte der Orga bleiben, wie sie geschrieben sind. Englische Anleitungen: [Guide for organisers (PDF)](docs/Guide-Organisers.pdf), [Guide for admins (PDF)](docs/Guide-Admins.pdf).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/floppi77/con-verwaltung)

1. Kostenlose Konten anlegen (falls noch nicht vorhanden): [GitHub](https://github.com/signup) und [Cloudflare](https://dash.cloudflare.com/sign-up).
2. Oben auf **„Deploy to Cloudflare“** klicken. Cloudflare kopiert dieses Projekt in dein GitHub-Konto, legt Datenbank und Live-Verbindung an und veröffentlicht die App. Dabei fragt es nach einem **Einrichtungscode** (`SETUP_CODE`, mind. 12 Zeichen) – sicher aufbewahren: Er dient später auch als Notfall-Zugang (siehe „Admin-Zugang“).
3. Die angezeigte Adresse (`https://con-verwaltung.<dein-name>.workers.dev`) öffnen → Einrichtungscode eingeben → Benutzername, Admin-Passwort und erste Con festlegen. Fertig.
   Zurechtfinden: Auf der Pinnwand einer Con (`…/c/<kürzel>`) ganz unten **„Admin-Anmeldung“**, dann oben **„⚙️ Verwaltung“**. Die Verwaltung hat links sechs Gruppen – **Con**, **Anmeldung einrichten**, **Teilnehmende**, **Essen**, **Pinnwand**, **Admin** –, ein Klick klappt eine Gruppe auf (am Handy als Liste). Was für alle Cons gilt – E-Mail-Versand, Name und Farbschema, Archiv, eigener Admin-Zugang, Admins, Teilnehmer-Konten, Protokoll –, steht auf der Startseite unter **„⚙️ Einstellungen“**.
4. Empfohlen: **E-Mail-Versand** einrichten (Startseite › ⚙️ Einstellungen › E-Mail-Versand; Bestätigungen, Rundmail, Einladungen, „PIN vergessen“) – über ein eigenes Postfach (SMTP: GMX, WEB.DE, T-Online, Gmail, Posteo …), Brevo, Mailjet, Mailgun oder ein Google-Konto; mit Testmail vor dem Speichern und einstellbarer Tagesgrenze. Anleitung in [docs/E-Mail-Versand.md](docs/E-Mail-Versand.md).
5. Für die Anmeldung: **Datenschutzhinweis** ausfüllen – Vorlage in [docs/Datenschutz-Vorlage.md](docs/Datenschutz-Vorlage.md) (englisch: [docs/Privacy-Template.md](docs/Privacy-Template.md)).
6. **Aushang und Orga-Hinweise** drucken oder als PDF sichern: Verwaltung › Pinnwand › „Aushang & Orga-Hinweise“ (das Skript `druck/build_pdfs.py` geht weiterhin).
7. **Updates:** Zeigt die Startseite „Neue Version verfügbar“: auf GitHub in deinem Projekt **Actions › „Update holen“ › „Run workflow“**. Cloudflare veröffentlicht danach von selbst; Daten, Einstellungen und eigene Bilder bleiben. Anleitung: [docs/Update.md](docs/Update.md), Änderungen: [CHANGELOG.md](CHANGELOG.md).

Zum Herzeigen: Eine eigene Instanz mit **Demo-Modus** lässt Besucher ohne Passwort als Admin ausprobieren – ohne dass etwas kaputtgeht. Dazu gibt es Demo-Daten, die jede Nacht frisch angelegt werden. Anleitung: [docs/Demo.md](docs/Demo.md).

Hinweise: Kosten im Free-Plan 0 €. Über den Knopf liegt die Datenbank nicht fest in der EU (Cloudflare wählt den Standort nach Nähe); wer das braucht, legt die Datenbank vorher von Hand mit `wrangler d1 create con-verwaltung --jurisdiction=eu` an.

## Aufbau

| Teil | Ort |
| --- | --- |
| Oberfläche (statisch, PWA) | `public/` – direkt von Cloudflare ausgeliefert, kostenlos |
| API | `src/` – Worker, nur für `/api/*`. Kern direkt in `src/` (Cons, Admins, Mail, Rechte, Modulsystem), je Modul ein Ordner `src/module/<modul>/` (pinnwand, chat, spiele, flohmarkt, statistik, anmeldung, konten, einladungen, rundmail, essen, selbstversorger, rezepte, protokoll); Demo-Modus in `src/demo/` |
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

Fehler melden, Ideen vorschlagen und Code beitragen: siehe [CONTRIBUTING.md](CONTRIBUTING.md).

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
- **Module je Con** (Verwaltung › Con › Module): 15 Module in fünf Bereichen – Pinnwand (Pinnwand, Tisch-Chat, Mitgebrachte Spiele, Wunschspiele, Flohmarkt, Statistik), Anmeldung (Anmeldung, Übernachtung & Zimmer, Teilnehmer-Konten), Kommunikation (Einladungen, Rundmail), Essen (Essen, Kochen & Einkaufen, Rezeptsammlung), Verwaltung (Protokoll) – jedes mit kurzer Beschreibung und Schalter; „Schnell wählen“: Alles, Nur Pinnwand, Nur Anmeldung. Standard: alles an. Ausgeschaltete Module verschwinden aus Verwaltung, Pinnwand und Anmeldung, ihre Adressen antworten mit 404, ihre Zeitsteuerung ruht; die Daten bleiben erhalten. Abhängigkeiten wirken automatisch (Anmeldung aus → Zimmer, Konten, Einladungen, Rundmail mit aus, ohne deren Schalter zu ändern). Ohne Pinnwand leitet `/c/<kürzel>` zur Anmeldung, ohne Anmeldung `/c/<kürzel>/anmeldung` zur Pinnwand; mindestens eins bleibt an. Umschalten dürfen nur Admins. Gespeichert in `cons.settings.modules` (nur ausgeschaltete); Katalog und Adress-Zuordnung in `src/modulkatalog.ts`.
- **Protokoll** (Verwaltung › Admin › Protokoll für eine Con, Startseite › ⚙️ Einstellungen › Protokoll für alles; nur Admins): wer wann was geändert hat – Admins mit Benutzernamen, Orga-Links mit ihrem Namen, „System“ für zeitgesteuerte Mails und das automatische Archivieren. Bei Einstellungen steht die Änderung im Einzelnen („Anmeldeschluss: leer → 25.12.2026, 18:00 Uhr“, „Preis Tagesgast: 15,00 € → 18,00 €“). Passwörter, Codes und Zugangsdaten stehen nie drin, fehlgeschlagene Versuche und Aktionen der Teilnehmenden auch nicht. Filter nach Con, Bereich und Person, Suche; Aufbewahrung 3/6/12/24 Monate (Standard 12). Erstes Modul über die neue Modul-Schnittstelle (`src/module.ts`, `src/modules.ts`, `src/module/protokoll/protokoll.ts`, `public/verwaltung-protokoll.js`).
- **Teilnehmer-Konten:** Sobald eine Anmeldung bezahlt ist (oder kostenlos), kommt per Mail ein Benutzername mit Link zum Passwort-Festlegen – nie ein Passwort. Auf der Pinnwand heißt die Person „Vorname + 2 Buchstaben des Nachnamens“ (bei Gleichstand mehr). Das Konto gilt für alle Cons, bis die Person es löscht; Zwei-Faktor für Teilnehmende stellt der Admin auf aus/freiwillig/Pflicht (Startseite › ⚙️ Einstellungen › Teilnehmer-Konten). Den **Benutzernamen** können Teilnehmende schon im Anmeldeformular wählen (optional, mit Prüfung „noch frei?“ beim Tippen); vergeben wird er beim Anlegen des Kontos, ist er bis dahin weg, gibt es den Vorschlag vorname.nachname. Ändern geht beim Passwort-Festlegen und später im eigenen Konto (mit Passwort). Er dient nur zum Einloggen – auf der Pinnwand steht weiter der Name nach der Namensregel, der Nickname in Klammern. Dort lassen sich mehrere Konten anhaken und zusammen zurücksetzen oder löschen. **Zugang zurücksetzen** löscht Passwort und Zwei-Faktor und meldet alle Geräte ab; Benutzername, Anmeldungen und Pinnwand-Einträge bleiben, die Person bekommt einen neuen Link zum Passwort-Festlegen. **Löschen** entfernt das Konto; Anmeldungen und Zahlungen bleiben, Name und Einträge auf den Pinnwänden auch – anmelden kann sich darüber niemand mehr, bis ein neuer Zugang verschickt wird.
- **Pinnwand nur für Angemeldete:** je Con einstellbar (Verwaltung › Pinnwand › Personen & PINs) – automatisch, sobald die Con eine Anmeldung nutzt. Dann melden sich Teilnehmende mit ihrem Konto an, Mitspieler werden aus der Liste gewählt, Helfer legt die Orga mit PIN an.
- **Namen auf der Pinnwand:** Alle geben Vor- und Nachnamen ein, angezeigt wird „Anna Al.“ (bei Gleichstand „Anna Alb.“), der Nickname freiwillig in Klammern. Je Con umstellbar auf **nur Nicknamen** (Verwaltung › Pinnwand › Personen & PINs) – dann werden Vor- und Nachname auf der Pinnwand nicht abgefragt und in der Anmeldung ist der Nickname Pflicht.
- **Plätze und Zimmer:** Jede Zimmerart hat eine **Belegung** (so viele Personen kommen normal hinein – das sind die Übernachtungsplätze) und **Betten** (so viele gehen höchstens, z. B. 5-Bett-Zimmer mit Belegung 2). Von Hand kann die Orga im Zimmerplan bis zur Bettenzahl mehr eintragen (mit Hinweis); einzelne Zimmer können eine andere Bettenzahl haben. Eine Gesamt-Höchstzahl gibt es nicht. Alle Preise stehen unter „Verpflegung & Preise“; die Übernachtung wahlweise **je Zimmerart oder ein Preis für alle**. Die Preisfelder richten sich nach der Verpflegung: „immer dabei“ = ein Preis inkl. Verpflegung, „wählbar“ = ein Preis ohne und einer mit Verpflegung, „keine“ = ein Preis ohne Verpflegung (für Übernachtung und Tagesgäste getrennt einstellbar, gleiche Reihenfolge). Tagesgäste haben ein eigenes Limit pro Tag. Bei automatischer Platzvergabe danach Warteliste bis zur eingestellten Zahl (0 = keine), dann „ausgebucht“. Bei Übernachtung geben alle ihr **Geschlecht** an (weiblich/männlich, „divers“ schaltet ein Admin frei) und freiwillig, ob sie **rauchen** (es geht um den Schutz von Nichtrauchern – auch die Kleidung riecht im Zimmer); beide Fragen kann ein Admin abschalten (Datensparsamkeit, z. B. wenn nie Fremde zusammen in ein Zimmer kommen), dann fehlen die Felder und es wird nichts gespeichert; „Automatisch zuordnen“ legt ohne Zimmerwunsch nie verschiedene Geschlechter zusammen und bringt möglichst Nichtraucher zu Nichtrauchern (Geschlecht vor Rauchen; gemeinsame Anmeldungen und Wünsche gehen vor; passt nichts, bleibt die Person offen statt gemischt). Wahlweise ohne Zimmerwahl bei der Anmeldung (nur „Übernachtung“ + Wunsch-Zimmerpartner, Preis pro Nacht). Im Zimmerplan **„Automatisch zuordnen“**: Vorschlag mit gemeinsamen Anmeldungen und Wunschpartnern zusammen – ansehen, ändern, übernehmen.
- **Tarife und Ermäßigungen** (Anmeldung einrichten › Verpflegung & Preise): frei benannt, bis zu 20 – je Tarif eine Ermäßigung in Prozent vom Preis der Person oder als fester Betrag pro Nacht/Tag bzw. einmal, mit optionalem Hinweis (z. B. „Mitgliedsausweis beim Check-in zeigen“). Beispiele: „Vereinsmitglied“ 5 € weniger pro Nacht, „Kind 6–13 Jahre“ 50 %. Jede Person wählt bei der Anmeldung „Normalpreis“ oder einen Tarif; die Ermäßigung steht als eigene Zeile in den Kosten und geht nie unter 0 €. Die Orga ändert den Tarif einer Person in der Anmeldungsliste (der Betrag wird neu berechnet, außer er ist von Hand festgelegt); Tarif steht in CSV, Datenauskunft und Protokoll. Wer keine braucht, lässt die Liste leer. **Halb-/Vollpension** zur Wahl: je Verpflegung eine eigene Zimmerart mit eigenem Preis, z. B. „Haus 1 · DZ · HP“ und „Haus 1 · DZ · VP“.
- **Dauerspiele** (Tisch eröffnen › „Dauerspiel über mehrere Tage“): z. B. Kennenlern-Bingo oder eine Kampagne – von einem Tag/Uhrzeit bis zu einem anderen; der Tisch steht an jedem seiner Tage oben unter „Über mehrere Tage“ und zählt nicht als Überschneidung. Eröffnen darf die Orga oder – mit Schalter „Dauerspiele für alle“ in der Verwaltung › Pinnwand – jede Person.
- **Wunschspiele** (Modul, Pinnwand › Spiele › Wünsche): Teilnehmende wünschen sich Spiele, andere stimmen mit „will ich auch“ zu. Bringt jemand das Spiel mit, wandern die Stimmen in dessen Heatmap, der Wunsch verschwindet und die Wünschenden bekommen eine Push-Nachricht. Beim Wünschen schlägt das Feld vorhandene Wünsche und mitgebrachte Spiele vor und sagt, wenn es das Spiel schon gibt. Spieletitel zählen gleich, egal ob mit Umlaut, ausgeschrieben oder ohne Punkte („Löwe“ = „Loewe“ = „Lowe“) und mit ß oder ss (`gameKey` in `src/rules.ts`).
- **Tischliste** (Verwaltung › Pinnwand › Spielräume & Tische): Schalter „Tisch“ unter „Raum“. An: Beim Tisch eröffnen wählt man einen Tisch aus der Liste (oder lässt ihn offen); belegte Tische sind markiert, ein Tisch trägt zur selben Zeit nur eine Partie (Dauerspiele zählen nicht). Liste wie die Spielräume (Reihenfolge, Umbenennen zieht mit, Löschen mit Umzug), dazu „Tisch 1 bis N“ auf einmal anlegen. Ohne Liste tippt man den Tisch frei ein. Tabelle `table_spots`, Spalte `game_tables.spot`.
- **Hinweise zur Partie** (Tisch und Schnellauswahl) bis 1500 Zeichen; auf der Karte werden lange Texte nach fünf Zeilen gekürzt („Ganzen Text zeigen“), das Eingabefeld wächst mit.
- **Schnellauswahl beim Tisch eröffnen** (Verwaltung › Pinnwand › Schnellauswahl, auch für die Orga): Kneipenquiz, Blood on the Clocktower und Fillergames (1 Std., 6 Plätze) einzeln an/aus, dazu eigene Spiele der Con mit Symbol, Dauer, Plätzen, Beschreibung und „Ersteller spielt mit“. Ein Tipp füllt alles vor. Auf den Knöpfen stehen Kurznamen (Quiz, BotC, Filler); eingetragen wird der volle Spielname. Eigene Spiele der Schnellauswahl dürfen bis zu 100 Plätze haben (normale Tische 30).
- **Essensfrage bei der Anmeldung** (Essen › Essensplan): z. B. „Mittagessen am letzten Tag“ – Pflichtfrage ja/nein für alle, die an dem Tag da sind; „änderbar bis“ freiwillig (sonst ändert nach der Anmeldung nur die Orga). Antworten zählen in der Küche, stehen in der Anmeldeliste (dort von der Orga änderbar) und im CSV. Erscheint nicht auf der Pinnwand.
- **Selbstversorger-Con** (Essen › Essensplan › Schalter „Selbstversorger-Con“): je Mahlzeit die Art – **Wir kochen gemeinsam**, **Wird bestellt** oder **Jeder für sich** – plus Hinweis (z. B. „Pizza – bestellen bis 18 Uhr“). Bei „kochen“ bieten die Essensabfrage der Pinnwand und die Essensfrage bei der Anmeldung **„🧑‍🍳 Ich koche mit“** mit Gericht an, bei „bestellen“ **„📦 Ich bestelle mit – was?“**. Unter Teilnehmende › **Kochen & Einkaufen** sieht die Orga je Mahlzeit, wer kocht (alle sehen das auch auf der Pinnwand unter Infos) und die **Bestellliste** mit Namen (auf der Pinnwand nur die Anzahl); sie kann **Kochteams** einteilen (Teilnehmende mit bestätigter Anmeldung aus einer durchsuchbaren Liste anhaken, dazu freiwillig Teamname oder weitere Namen als Freitext) und Bestellungen von Hand eintragen. Angaben aus der Anmeldung zählen ab der Zusage.
  - **Rezepte und Einkaufsliste:** je Mahlzeit Rezepte mit Mengen für **1, 2, 3 oder 4 Personen** und für wen (alle, normal, vegetarisch, vegan, vegetarisch + vegan). Die App rechnet auf die Mitessenden laut Küche hoch (sinnvoll gerundet, z. B. 500 g statt 487 g, ganze Packungen). Dazu eine **allgemeine Liste** mit festen Mengen (Öl, Salz, Kaffee …). „🖨️ Einkaufsliste drucken“: alles zusammengezählt, die allgemeine Liste und je Mahlzeit, zum Abhaken; außerdem ein druckbarer Kochplan mit Mengen, Allergenen und Zubereitung. Zutaten aus dem **Vorrat** (Salz, Öl, Gewürze) stehen auf der Einkaufsliste getrennt unter „vorher prüfen“.
  - **Rezeptsammlung** (Essen › Rezeptsammlung, gilt für alle Cons der Instanz): 20 Vorlagen (7 mit Fleisch, 6 vegetarisch, 7 vegan) mit Zutaten, Zubereitung und Allergenen, dazu eigene Rezepte. Suchen, nach Ernährung filtern, „ohne Allergen …“ ausblenden; je Rezept Mengen für beliebig viele Personen ansehen und drucken. Vorlagen lassen sich ändern (das Original bleibt wiederherstellbar), ausblenden, kopieren; eigene Rezepte anlegen, ändern, löschen. In Kochen & Einkaufen übernimmt **„📖 Aus der Rezeptsammlung“** ein Rezept in eine Mahlzeit – dort noch anpassbar, die Einkaufsliste rechnet es hoch. Außerdem eine kleine **Kochanleitung** (Richtwerte pro Person, Nudeln, Reis, Garpunkte, große Gruppen) und eine **Allergen-Übersicht** der 14 EU-Hauptallergene.
  - **Allergene:** je Zutat „enthält“ oder „kann enthalten“ (Fertigprodukte). Beim Eintippen einer Zutat schlägt eine Allergen-Tabelle sie vor (z. B. Sahne → Milch, Brühe → vielleicht Sellerie); von Hand änderbar. Die Pinnwand zeigt unter Infos bei jeder Kochmahlzeit das Gericht mit seinen Allergenen. Die Angaben sind eine Hilfe, keine Garantie – bei Fertigprodukten die Packung prüfen.
- **Platzhalter in den Anmeldetexten** (Anmeldung einrichten › Texte): Infotext, Datenschutz und Zahlungsinfo dürfen {Con}, {Con-Datum}, {Startdatum}, {Enddatum}, {Beginn}, {Ende}, {Jahr}, {Untertitel}, {Anmeldestart}, {Anmeldeschluss}, {Ändern-bis}, {Für-alle-ab}, {Storno-Frist}, {Preise}, {Anmeldelink}, {Pinnwand} sowie die Löschfristen {Löschung sensible Daten}, {Löschung Nachrichten}, {Löschung Anmeldedaten} und {Löschung Pinnwand} enthalten (Termin aus Admin › Daten nach der Con › automatisch löschen, z. B. „3 Tage nach der Con (am 1. Dezember 2027)“). Teilnehmende sehen die Texte befüllt, und nach „Neue Con aus Vorlage“ passen sie von selbst. Die Knöpfe setzen Platzhalter ein, und die Vorschau zeigt die fertigen Texte. Die [Datenschutz-Vorlage](docs/Datenschutz-Vorlage.md) nutzt sie schon.
- **Datenschutz-Vorlage einfügen** (Anmeldung einrichten › Texte): setzt die Vorlage ins Feld; offene Stellen in [eckigen Klammern] sind farbig hinterlegt.
- **Vorabprüfung** vor „Veröffentlichen“ (Startseite) und beim Öffnen der Anmeldung, jederzeit mit „Vorab prüfen“ (Anmeldung einrichten › Anmeldung): zeigt, was fehlt oder nicht zusammenpasst – z. B. E-Mail-Versand, Datenschutz- oder Zahlungstext, leere Platzhalter, Zimmer, Fristen, Essensplan, automatisches Löschen – mit Link zur Einstellung. Kritische Punkte muss man ankreuzen.
- **Überblick** oben in der Verwaltung: Kacheln mit den wichtigsten Zahlen – Anmeldungen (zu entscheiden, zugesagt, Warteliste), noch nicht bezahlt mit Summe, ohne Zimmer und freie Betten, aktive Essensabfragen, während der Con Tische heute und wer noch nicht angekommen ist. Antippen führt zum Bereich (Anmeldungen gleich gefiltert). Darunter **„Zu erledigen“**: die Punkte der Vorabprüfung, dazu ausstehende Zugangsmails, nicht zugestellte Rundmails und – nach der Con, für Admins – offene Löschschritte.
- **Neue Con aus Vorlage** (Startseite › „+ Neue Con“ › „Einstellungen übernehmen von“): eine frühere Con oder eine **gesicherte Vorlage**. Mit kommen Aussehen, Module, Räume und Tische, die Anmeldung mit Texten, Preisen, Tarifen und Zimmern, Essensplan und Essensabfragen, die Ansprechpersonen für den Aushang und das automatische Löschen. **Termine rücken** um den Abstand der ersten Tage; eine Vorschau zeigt jeden verschobenen Termin vor dem Anlegen. Personen, Anmeldungen, PINs, Mails und Nachrichten kommen nie mit. **„Als Vorlage sichern“** (Verwaltung › Con › Zeitraum, nur Admins) hebt die Einstellungen auf, auch wenn die Con gelöscht wird.
- **Kennzahlen** für die Nachbetrachtung: Bevor Anmelde- oder Pinnwand-Daten gelöscht werden (von Hand, per Zeitplan oder mit der ganzen Con), sichert die App nur Zahlen – Teilnehmende gesamt und je Tag, Übernachtung und Tagesgäste, Zimmerauslastung, Anmeldungen je Woche, Tische (mit Mitspielenden, voll), Plätze je Stunde, Räume in Stunden, gefragteste Spiele, Wartelisten. Keine Namen; 1 und 2 stehen als „< 3“. Ansehen und einzeln löschen unter Startseite › Einstellungen › Kennzahlen.
- **Programm und „Mein Plan“:** Die Orga trägt Programmpunkte ein (Begrüßung, Turnier, Quiz – mit Tag, Zeit und Raum); sie stehen in den Infos. Unter „Mein Plan“ sieht jede Person ihre Partien, Wartelistenplätze, Mahlzeiten und das Programm als Zeitleiste mit „Als Nächstes“, dazu eigene Termine, die nur auf dem Gerät bleiben. Der ganze Plan lässt sich als **Kalender abonnieren** und aktualisiert sich im Handy-Kalender selbst.
- **Favoriten und Erinnerungen:** Ein Stern am Spielnamen merkt das Spiel („Will ich spielen“ bzw. Wunschspiel). Auf Wunsch kommt eine Push-Nachricht bei einem neuen Tisch oder freien Platz mit einem Favoriten und eine Erinnerung 30 oder 60 Minuten vor den eigenen Partien.
- **Offline:** Ohne Netz zeigt die Pinnwand den eigenen Plan und die Infos mit dem letzten Stand.
- **Raumübersicht und Tischaufsteller:** Unter „Räume“ zeigt die Pinnwand je Raum die Tische als Kacheln (frei, Plätze frei, voll) und blättert per Zeitregler durch den Tag. Jeder Tisch hat eine eigene Ansicht (`?tisch=…`) mit „Tisch hier eröffnen“; dazu gibt es Tischaufsteller mit QR-Code zum Drucken (A6, zwei je A4). Tische lassen sich einem Raum zuordnen.
- **Spielpartner finden** (Modul): „Ich suche eine Runde“ mit Zeit, Spielarten, Schwierigkeit und Regelerklärung; die Pinnwand schlägt passende Tische vor, wer einen Tisch eröffnet hat, lädt Suchende ein.
- **Überschneidungen auf der Pinnwand:** Beim Mitspielen und Tisch eröffnen warnt die Pinnwand, wenn man zur selben Zeit schon spielt (Knopf „Trotzdem mitspielen“), auf einer Warteliste steht oder Essenszeit ist (abschaltbar im Gerät). Gerechnet wird mit Beginn und Dauer der Tische.
- **Platzhalter mit Vorschau:** Antippen zeigt Wert, Zielfeld und Stelle im Text, erst dann übernehmen (oder „direkt einfügen“).
- **Datenauskunft (Art. 15 DSGVO)** an jeder Anmeldung (nur Admins): alle gespeicherten Daten der Person als Mail – erst Vorschau, dann verschicken.
- **Name der Con-Verwaltung** lässt sich unter Startseite › ⚙️ Einstellungen › Name & Farbschema ändern (nur Admins).
- **Mailvorschau** bei Rundmail und Einladungen: Betreff und Text so, wie sie ankommen (Rundmail mit Beispielperson), ohne etwas zu verschicken.
- **Namensschilder** in möglichst einer Schriftgröße; nur besonders lange Namen werden kleiner.
- **Wen einladen?** Unter Teilnehmende › Einladungen › „Teilnehmende früherer Cons“: die **letzte Con** (die zuletzt vor dieser begonnen hat), **alle früheren Cons** (alle Cons, die vor dieser begonnen haben, plus die Einladungsliste aus gelöschten Cons; jede Adresse nur einmal, mit dem Namen aus der neuesten Anmeldung) oder eine **bestimmte Con** aus der Liste. Von Hand geht auch: Adressen eintippen oder aus einer .xlsx-/.csv-Datei übernehmen; „Mailvorschau ansehen“ zeigt die Mail mit Platzhaltern statt der persönlichen Links.
- **Einladungen prüfen vor dem Versand:** „… prüfen und verschicken“ zeigt erst eine Übersicht – Warnungen (Anmeldung nicht offen, Datenschutz- oder Zahlungstext fehlt, Tagesgrenze), was die Anmeldung abfragt und was nicht (je mit „ändern“), die Einladung als Beispiel – und erst dort „Jetzt verschicken“.
- **Admin:** vergebene Orga-Links lassen sich unter Admin › Orga-Links mit „Link anzeigen“ wieder abrufen (seit 0.29.0 angelegte; sie liegen verschlüsselt mit dem Einrichtungscode). Offensichtlich falsche Allergie-Angaben (z. B. Spaßeinträge) löscht ein Admin in der Anmeldeliste oder in der Küche.
- **Anmeldung in drei Schritten:** Wer sich anmeldet, bekommt nur eine Eingangsbestätigung (ohne Link, ohne Zahlungsinfos). Unter Teilnehmende › Anmeldungen hakt ein **Admin** an, wer kommen kann (über einen Orga-Link geht das nicht – Helfer pflegen bezahlt, Helfer, Bemerkungen und können stornieren) – **Zusage mit Zahlungsaufforderung** – und wer auf die **Warteliste** kommt (mit Entschuldigung); beide Texte sind vorausgefüllt und als Textbausteine speicherbar. Wird eine Zahlung als bezahlt markiert, kommt die **Zahlungsbestätigung mit dem Pinnwand-Zugang**. Abschaltbar unter Anmeldung einrichten › „Plätze vergibt die Orga“ (dann automatisch: sofort angemeldet, solange Plätze frei sind, danach Warteliste). Jede Anmeldung hat außerdem „✉️ Mail schreiben“.
- **Einladungscon:** Unter Anmeldung einrichten › Anmeldung › **„Wer darf sich anmelden?“** – *Alle* (wer die Adresse kennt), *Nur mit Einladung* oder *Erst Einladung, dann alle* (ab „Für alle offen ab“ öffnet sich die Anmeldung von selbst, um restliche Plätze aufzufüllen). Ohne persönlichen Einladungslink zeigt die Anmeldeseite dann nur einen Hinweis und **„Einladung verloren?“**: Wer eingeladen ist, bekommt den Link neu – nur an die eingeladene Adresse. Eine Einladung gilt für eine Anmeldung (mit Begleitpersonen; nach einer Stornierung wieder frei). Die Orga kann immer selbst eintragen. In den Anmeldungen steht „mit Einladung“, dazu die Filter „Mit Einladung“ und „Ohne Einladung“. Bei *Erst Einladung, dann alle* gibt es **Erinnerungen** (eine oder mehrere: 1 Woche, 3 Tage, 2 Tage, 1 Tag vorher; Standard 2 Tage): Eingeladene ohne Anmeldung bekommen eine Mail, dass die Anmeldung bald für alle öffnet – mit eigenem Link, je Zeitpunkt jede Person nur einmal, über die Tagesgrenze verteilt.
- **Stornoregel:** Unter Anmeldung einrichten › Anmeldung **„Kostenlos stornieren bis“** (Datum, Uhrzeit) und **„Danach gilt“** (vorausgefüllt: „Danach ist eine Rückzahlung nicht garantiert.“). Der Satz steht auf der Anmeldeseite über „Verbindlich anmelden“, bei „Meine Anmeldung“, in Zusage, Zahlungsbestätigung und der Bestätigung des Stornierens; Platzhalter `{Storno-Frist}` für eigene Texte. Beim Stornieren sagt die Rückfrage, was mit dem Geld passiert. Ob kostenlos storniert wurde, wird beim Stornieren festgehalten (gilt auch, wenn die Orga storniert). In den Anmeldungen: „Rückzahlung fällig“ / „nach der Frist“ / „klären“, Schalter **„Zurückgezahlt“** mit Betrag (auch Teilbetrag), Filter „Rückzahlung offen“. Überweisen muss die Orga selbst.
- **Helfer ohne Kosten:** In der Anmeldung „Helfer, ohne Kosten“ anhaken (statt Betrag 0) – oder gleich als Helfer einladen (Einladungen › Von Hand): Die Mail sagt, dass sie nichts zahlen, und die Anmeldung über den Link ist schon kostenlos.
- **Ankunft und Küche:** Teilnehmende › Ankunft listet alle alphabetisch mit Zimmer zum Abhaken. Die Küche zeigt Allergien, vegan und vegetarisch mit Namen (auch im Ausdruck); in der Anmeldeliste steht „🌾 Allergie!“.
- **Vergangene Cons:** Nach dem Ende bleibt eine Con eine Woche für alle sichtbar, dann wird sie automatisch archiviert – archivierte Cons sieht nur noch der Admin, alle anderen nur den Hinweis, dass sie vorbei ist. Auf Wunsch (Startseite › ⚙️ Einstellungen › Archiv) wird jede archivierte Con **3 Monate nach dem Archivieren** mit allen Daten gelöscht; der Termin steht bei der Con, „Wieder aktiv“ hält ihn an. Wer Einladungen zu künftigen Cons zugestimmt hat, bleibt dabei (wie beim Löschen von Hand) mit Name und E-Mail in der **Einladungsliste** – Quelle „Einladungsliste (aus gelöschten Cons)“ unter Teilnehmende › Einladungen; Abmelden löscht auch dort.
- **Daten nach der Con** (Verwaltung › Admin, nur Admins): ein Fahrplan in vier Schritten, jeder mit Zahlen, „was wird gelöscht / was bleibt“ und eigener Bestätigung (LÖSCHEN): **1. Sensible Daten** direkt nach der Con – Gesundheitsdaten nach Art. 9 DSGVO (Allergien und Unverträglichkeiten, Ernährungsform, Rauchen, Hinweise aus Essensabfragen), Bemerkungen der Teilnehmenden, Geschlecht, „unter 18“ mit Aufsichtsperson, Zimmerwunsch, gewählter Tarif; **2. Private Nachrichten** (Tisch-Chats, Direkt- und Flohmarkt-Nachrichten, Push-Abos); **3. Anmeldedaten** nach der Abrechnung (Name und E-Mail bleiben bei Einladungs-Einwilligung); **4. Pinnwand-Daten**, wenn die Statistik nicht mehr gebraucht wird. Jeder Schritt läuft auf Wunsch auch **automatisch** 1 bis 365 Tage nach dem Ende der Con (Auswahl im Fahrplan; Einschalten mit zwei Bestätigungen: Dialog und LÖSCHEN eintippen; der Zeitplan prüft alle 20 Minuten). Jeder Schritt steht im Protokoll.
- **Mehrere Admins:** Wer die Instanz eingerichtet hat, ist Haupt-Admin und lädt unter Verwaltung › Admin › **Admins** weitere ein. Jede Person bekommt einen Einladungslink (7 Tage, einmal gültig) und legt ihr eigenes Passwort fest. Der Haupt-Admin kann Zugänge zurücksetzen (neuer Link) und Admins entfernen.
- **Zwei-Faktor-Anmeldung (empfohlen):** Verwaltung › Admin › **Admin-Zugang** › „Zwei-Faktor-Anmeldung einrichten“. Mit einer Authenticator-App (Google Authenticator, Microsoft Authenticator, 2FAS, Aegis, Passwort-Manager …) den QR-Code scannen und den ersten Code eingeben. Danach fragt jede Admin-Anmeldung zusätzlich nach dem 6-stelligen Code. Beim Einschalten gibt es einmal einen **Wiederherstellungscode** zum Ausdrucken – er ersetzt einmalig den Code, falls das Handy weg ist.
- **Passwort vergessen oder Handy verloren:** Startseite › Admin › **„Passwort vergessen?“** – mit dem Einrichtungscode ein neues Passwort für den Haupt-Admin setzen. Seine Zwei-Faktor-Anmeldung wird dabei ausgeschaltet, alle Admin-Geräte werden abgemeldet. Weitere Admins bekommen vom Haupt-Admin einen neuen Einladungslink.
- **Der Einrichtungscode ist damit ein Generalschlüssel** (er umgeht auch die Zwei-Faktor-Anmeldung). Er liegt nur als Secret in deinem Cloudflare-Konto. Ändern: im Cloudflare-Dashboard beim Worker unter Einstellungen › Variablen und Secrets, oder `npx wrangler secret put SETUP_CODE`. Ohne Secret gibt es keinen Notfall-Zugang.

## Lizenz

[PolyForm Noncommercial 1.0.0](LICENSE.md): Der Code ist offen einsehbar. Jeder darf ihn nutzen, ändern und weitergeben, auch für eine eigene Con – aber nicht kommerziell. Privat, im Verein, für Hobby-Cons und für gemeinnützige Organisationen ist alles erlaubt; wer damit Geld verdienen will (z. B. als bezahlter Dienst), braucht eine eigene Erlaubnis.

© 2026 Joachim Pfaffl. Der Hinweis mit Lizenz und Link hierher steht unauffällig auf der Startseite (unten) und auf der Pinnwand unter Infos (ganz unten).

Kurz: Kein „Open Source“ im strengen Sinn (die Definition verbietet Einschränkungen der Nutzung), sondern „Source-available“.

---

## English

Game table board and management for board game cons: open tables, join in, waiting list, infos, meal polls, messages and push notifications – plus registration with rooms, meals, costs and waiting list.

Every organiser runs their **own instance in their own Cloudflare account** (Worker + D1 database + Durable Object). Cost on the free plan: €0.

> Features: game table board (tables, joining, waiting list with push when moving up, table chat), infos, meal polls, brought games with a “want to play” heatmap, wish games, multi-day games, rates/discounts at registration, group emails and invitations with text snippets, con flea market, statistics, several cons, several admins, organiser links, self-catering with cooking teams, shopping lists and a recipe collection, step-by-step data deletion after the con.

### Language

The interface is available in **German and English**. The admin sets the language for everyone under start page › ⚙️ Settings › Language; participants get that language by default and can switch for themselves with the language button at the top of every page (the button is understandable without knowing the other language). Emails go out in the language set for everyone; confirmations that people trigger themselves (registration, link resend, cancellation, forgotten PIN/password) come in the language they chose. Texts you write yourself (info, privacy notice, payment info, group emails, invitations) are sent exactly as written. Not translated: content entered by the organisers, the recipe templates. The privacy template exists in both languages: [docs/Privacy-Template.md](docs/Privacy-Template.md) is an English translation of [docs/Datenschutz-Vorlage.md](docs/Datenschutz-Vorlage.md) – if they differ, the German version applies. “Insert privacy template” uses the language of the interface.

### For organisers: your own Con-Verwaltung in 30 minutes

Detailed, with images, logo and favicon: **[Guide for organisers (PDF)](docs/Guide-Organisers.pdf)**

For new admins (from the first sign-in to after the con): **[Guide for admins (PDF)](docs/Guide-Admins.pdf)**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/floppi77/con-verwaltung)

1. Create free accounts (if you don't have them yet): [GitHub](https://github.com/signup) and [Cloudflare](https://dash.cloudflare.com/sign-up).
2. Click **“Deploy to Cloudflare”** above. Cloudflare copies this project into your GitHub account, creates the database and live connection and publishes the app. It asks for a **setup code** (`SETUP_CODE`, at least 12 characters) – keep it safe: it is also your emergency access later.
3. Open the address shown (`https://con-verwaltung.<your-name>.workers.dev`) → switch to English with the language button if you like → enter the setup code → choose a username, admin password and first con. Done.
   Finding your way: on the board of a con (`…/c/<short-name>`) at the very bottom **“Admin sign-in”**, then at the top **“⚙️ Management”**. Management has six groups on the left – **Con**, **Set up registration**, **Participants**, **Food**, **Board**, **Admin**. What applies to all cons – email sending, name and colour scheme, language, archive, your admin access, admins, participant accounts, log – is on the start page under **“⚙️ Settings”**.
4. Recommended: set up **email sending** (start page › ⚙️ Settings › Email sending; confirmations, group emails, invitations, “forgot PIN”) – via your own mailbox (SMTP), Brevo, Mailjet, Mailgun or a Google account; with a test email before saving and an adjustable daily limit. Instructions (German): [docs/E-Mail-Versand.md](docs/E-Mail-Versand.md).
5. For registration: fill in the **privacy notice** – template in [docs/Privacy-Template.md](docs/Privacy-Template.md) (translation of the German [docs/Datenschutz-Vorlage.md](docs/Datenschutz-Vorlage.md), which applies if they differ).
6. Print the **notice and organiser notes** or save them as PDF: Management › Board › “Notice & organiser notes”.
7. **Updates:** if the start page shows “New version available”: in your project on GitHub **Actions › “Update holen” › “Run workflow”**. Cloudflare then publishes by itself; data, settings and your own images remain. Changes: [CHANGELOG.md](CHANGELOG.md) (German).

For demonstrations: an instance in **demo mode** lets visitors try everything as an admin without a password – without breaking anything, with demo data recreated every night. Instructions (German): [docs/Demo.md](docs/Demo.md).

Notes: via the button the database is not pinned to the EU (Cloudflare picks the location by proximity); if you need that, create the database by hand beforehand with `wrangler d1 create con-verwaltung --jurisdiction=eu`.

### Admin access in short

- Sign-in with username and password for the whole instance; two-factor sign-in with an authenticator app is strongly recommended (with a printable recovery code).
- The main admin invites further admins (invitation link, valid for 7 days, once only). Organisers/helpers get organiser links without a password for one con.
- Forgot the password: start page › Admin › “Forgot password?” with the setup code. The setup code is therefore a master key – it only exists as a secret in your Cloudflare account.

### Handy for every con

- **Overview** at the top of Management: figures at a glance (registrations, unpaid with total, without room and free beds, active meal polls; during the con tables today and who has not arrived yet) and **“To do”** – tap to go to the right place.
- **New con from a template**: copy an earlier con or a **saved template** (“Save as template”, admins only). Dates move by the gap between the first days, with a preview before creating; people, registrations, PINs, emails and messages never come along.
- **Figures** for looking back: before registration or board data is deleted, the app saves numbers only (participants per day, rooms, registrations per week, tables, peak times, popular games, waiting lists) – start page › Settings › Figures.
- **Programme and “My plan”:** organisers add programme items (welcome, tournament, quiz); everyone sees their games, waiting list places, meals and the programme as a timeline, adds own appointments (kept on the device only) and can subscribe to it all in their phone calendar.
- **Favourites and reminders:** a star next to a game marks it (“I want to play” or a wished-for game). Optional push messages for a new table or a free place with a favourite, and a reminder 30 or 60 minutes before your own games.
- **Offline:** without a connection the board still shows your plan and the information as last loaded.
- **Room overview and table tents:** under “Rooms” the board shows each room's tables as tiles (free, places free, full) with a time slider. Every table has its own view (`?tisch=…`) with “Open a table here”, plus printable table tents with a QR code (A6, two per A4). Tables can be assigned to a room.
- **Find players** (module): “I'm looking for a game” with time, kinds of game, difficulty and rules explanation; the board suggests matching tables, and table hosts invite people who are looking.

### Licence

[PolyForm Noncommercial 1.0.0](LICENSE.md): the code is openly visible. Anyone may use, change and pass it on, also for their own con – but not commercially. Private use, clubs, hobby cons and non-profit organisations are all fine; anyone who wants to make money with it (e.g. as a paid service) needs separate permission. Strictly speaking this is “source-available”, not “open source”.

© 2026 Joachim Pfaffl.
