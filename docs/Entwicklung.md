# Entwicklung und Betrieb

Alle Befehle im Projektverzeichnis ausführen.

## Aufbau

| Teil | Ort |
| --- | --- |
| Oberfläche (statisch, PWA) | `public/` – direkt von Cloudflare ausgeliefert, kostenlos |
| API | `src/` – Worker für `/api/*` und die Con-Seiten unter `/c/…`. Kern direkt in `src/` (Cons, Admins, Mail, Rechte, Modulsystem), je Modul ein Ordner `src/module/<modul>/` (pinnwand, chat, spiele, spielpartner, flohmarkt, statistik, anmeldung, konten, einladungen, rundmail, rechnung, ausgaben, essen, selbstversorger, rezepte, protokoll); Demo-Modus in `src/demo/` |
| Pinnwand-Skript | Quellen in `client/pinnwand/`: **Kern** (`00-kern.js`, `50-plan.js`, `60-raeume.js`, `90-start.js` → `public/pinnwand.js`) und **Module mit fester Schnittstelle** (`modul-chat.js`, `modul-statistik.js`, `modul-essen.js`, `modul-spiele.js`, `modul-spielpartner.js` → je `public/pinnwand-<modul>.js`). Ein Modul meldet sich mit `PinnwandModul.registrieren(id, ctx => ({…}))` an und sieht nur `ctx` (Werkzeuge, Schnittstelle, lesender Zustand, Aktionen); der Kern ruft es nur über die gemeldeten Funktionen auf. Der Kern lädt Module erst nach bestätigtem Zugang und nur, wenn sie an sind. `npm run build:pinnwand` baut, `npm run check:js` prüft Aktualität, Syntax und unbekannte Namen. |
| Datenbank | D1, Schema in `migrations/` |
| Live-Verbindung je Con | Durable Object `ConHub` (`src/module/pinnwand/hub.ts`, ab Phase 4) |

## Aushang und Orga-Hinweise drucken

`druck/build_pdfs.py` erzeugt zwei DIN-A4-PDFs für eine Con: den Aushang mit QR-Code zur Pinnwand und die Orga-Hinweise. Name, Untertitel, Zeitraum und Logo kommen von der Pinnwand selbst.

```bash
python3 druck/build_pdfs.py https://<instanz>/c/<kurz-adresse> --kontakt "Anna, Ben oder Chris"
```

Die vier Anleitungen in `docs/` entstehen mit `druck/anleitung_veranstalter.py`, `druck/anleitung_admins.py`, `druck/guide_organisers_en.py` und `druck/guide_admins_en.py` und werden eingecheckt.

Mit `--orga-link "https://<instanz>/c/<kurz-adresse>?admin=…"` kommt ein Orga-Link als QR-Code auf die Orga-Hinweise – das Blatt ist dann ein Schlüssel. Die PDFs landen in `druck/` und werden nicht eingecheckt. Benötigt Python mit `reportlab` und `Pillow` sowie die Noto-Schriften.

## Lokal entwickeln

```bash
npm install
cp .dev.vars.example .dev.vars   # SETUP_CODE eintragen (mind. 12 Zeichen)
npm run dev                      # http://localhost:8787 – lokale Datenbank
npm test                         # Tests im Workers-Laufzeitsystem
npm run check                    # TypeScript prüfen
npm run check:js                 # Syntax der Browser-Skripte (public/*.js und Skripte in den HTML-Seiten)
npm run test:browser             # alle Seiten und die wichtigsten Abläufe im Browser (browsertests/), auch in WebKit
```

Fehler melden, Ideen vorschlagen und Code beitragen: siehe [CONTRIBUTING.md](../CONTRIBUTING.md).

**Automatische Prüfung auf GitHub:** Der Workflow „Prüfen“ (`.github/workflows/pruefen.yml`) führt bei jedem Push auf `main` und jedem Pull Request diese Schritte aus (TypeScript, Browser-Skripte, Tests, dazu die Browser-Tests in Chrome und in WebKit, der Technik hinter Safari) – nur im Original-Projekt, nicht in Kopien vom Deploy-Knopf. Dependabot (`.github/dependabot.yml`) schlägt wöchentlich Updates der npm-Pakete und monatlich der GitHub Actions als Pull Request vor; „Prüfen“ testet sie, übernommen wird nur, was grün ist.

### Testdaten (vor dem Anmeldestart)

Füllt eine Con mit erfundenen Anmeldungen bis ca. 80 % der Plätze (Übernachtung laut Belegung, Tagesgäste je Tag) – mit Geschlecht und Raucherangabe bei Übernachtung, Zimmerwünschen, wenigen Allergien, ca. 10 % vegetarisch, einer Familie mit Kind, Helfern, Warteliste, einer Stornierung – sowie Pinnwand-Personen, Tischen mit Mitspielern und Warteliste, Mitbringspielen und Flohmarkt. Und löscht alles wieder restlos:

Nur in einer isolierten Testinstanz verwenden, nie mit echten Anmeldungen.

```bash
node tools/testdaten/testdaten.mjs erzeugen <con-kürzel> --remote   # oder --local <persist-ordner>
node tools/testdaten/testdaten.mjs zaehlen  <con-kürzel> --remote   # was ist da? ändert nichts
node tools/testdaten/testdaten.mjs loeschen <con-kürzel> --remote
```

Testdaten erkennt man an IDs, die mit `7e57da7e-0000-` beginnen, und an E-Mails `…@testdaten.invalid`. An `.invalid`-Adressen verschickt die App nie eine Mail (zählt auch nicht zum Tageskontingent) – Zusage, Warteliste, Zugang und Einzelmail lassen sich also gefahrlos durchspielen. Beim Löschen verschwinden auch Pinnwand-Konten, die beim Durchspielen entstanden sind, Mailaufträge an Testpersonen, Plätze echter Personen an Testtischen und Reservierungen von Testpersonen im Flohmarkt. `--remote` nutzt `wrangler.local.jsonc` (eigenes Konto).

## Veröffentlichen (neue Instanz)

Für eine neue Standardinstallation ohne EU-Bindung. Bei bestehender `wrangler.local.jsonc` stattdessen `npm run deploy:own` verwenden. Vor Remote-Migrationen die Datenbank sichern und die Migrationen lokal an der Sicherung testen.

```bash
npx wrangler login
npx wrangler secret put SETUP_CODE   # eigenen Einrichtungscode festlegen
npm run deploy                       # Migrationen + Worker
```

Danach die angezeigte Adresse öffnen und mit dem Einrichtungscode Benutzername und Admin-Passwort festlegen; der Einrichtungsassistent hilft beim Rest. Ohne `SETUP_CODE` bleibt die Einrichtung gesperrt.

### Browser-Tests

`browsertests/` startet eine eigene, leere Instanz im Demo-Modus (Port 8799) und geht jede Seite auf Deutsch und Englisch durch: keine Skriptfehler, kein „null“ im Text, nichts ragt am Handy über den Rand, Eingabefelder groß genug für das iPhone. Dazu kommen die wichtigsten Abläufe: anmelden, mitspielen, Einstellungen speichern, Papierkorb, Anmelde-Link, Kontoauszug, Einnahmenüberschuss.

```bash
npx playwright install chromium webkit          # einmalig, lädt die Browser herunter
npm run test:browser                            # PC, iPhone hoch und quer
PW_CHROMIUM=/usr/bin/chromium npm run test:browser -- --project=chrome-pc --project=chrome-handy   # mit vorhandenem Chromium
```
