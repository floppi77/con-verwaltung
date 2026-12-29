# Entwicklung und Betrieb

Alle Befehle im Projektverzeichnis ausführen.

## Aufbau

| Teil | Ort |
| --- | --- |
| Oberfläche (statisch, PWA) | `public/`, direkt von Cloudflare ausgeliefert, kostenlos |
| API | `src/`: Worker für `/api/*` und die Con-Seiten unter `/c/…`. Kern direkt in `src/` (Cons, Admins, Mail, Rechte, Modulsystem), je Modul ein Ordner `src/module/<modul>/` (pinnwand, chat, spiele, spielpartner, flohmarkt, statistik, anmeldung, konten, einladungen, rundmail, rechnung, ausgaben, essen, selbstversorger, rezepte, protokoll); Demo-Modus in `src/demo/` |
| Pinnwand-Skript | Quellen in `client/pinnwand/`: **Kern** (`00-kern.js`, `50-plan.js`, `60-raeume.js`, `90-start.js` → `public/pinnwand.js`) und **Module mit fester Schnittstelle** (`modul-chat.js`, `modul-statistik.js`, `modul-essen.js`, `modul-spiele.js`, `modul-spielpartner.js` → je `public/pinnwand-<modul>.js`). Ein Modul meldet sich mit `PinnwandModul.registrieren(id, ctx => ({…}))` an und sieht nur `ctx` (Werkzeuge, Schnittstelle, lesender Zustand, Aktionen); der Kern ruft es nur über die gemeldeten Funktionen auf. Der Kern lädt Module erst nach bestätigtem Zugang und nur, wenn sie an sind. `npm run build:pinnwand` baut, `npm run check:js` prüft Aktualität, Syntax und unbekannte Namen. |
| Datenbank | D1, Schema in `migrations/` |
| Live-Verbindung je Con | Durable Object `ConHub` (`src/module/pinnwand/hub.ts`). Merkt sich außerdem die fertig zusammengestellte Pinnwand je Stand (`cons.rev`) im Arbeitsspeicher; jede Änderung daran zählt `rev` mit `bump` oder `runBump` hoch |

## Anleitungen erzeugen

Die vier Anleitungen in `docs/` (Veranstalter und Admins, je Deutsch und Englisch) entstehen mit **einem Befehl**, bei jeder neuen Version:

```bash
npm run anleitungen
```

Er startet die Demo-Con auf Port 8799, nimmt alle Bilder neu auf (rund eine Minute, nur erfundene Personen) und erzeugt daraus die PDFs. Nicht gleichzeitig mit `npm run test:browser` starten, beide nutzen denselben Port. Ist Chromium schon installiert: `PW_CHROMIUM=/usr/bin/chromium` davorsetzen. Die PDFs werden eingecheckt, die Bilder (`druck/bilder/`) nicht.

- `druck/bilder.pw.mjs`: Liste der Bilder. Einzelne neu aufnehmen: `NUR=zahlung,h-neu`, nur eine Sprache: `SPRACHEN=de`.
- `druck/anleitung_teile.py`: gemeinsame Abschnitte (Pinnwand, Updates) und die Bild-Hilfe.
- `druck/rechte.py`: Übersicht „Wer darf was“ in allen vier Anleitungen. Neue Funktion oder geändertes Recht: hier eine Zeile ergänzen.
- `druck/build_pdfs.py`: gemeinsame Gestaltung (Farben, Schriften, Kopf- und Fußzeile).

Benötigt Python mit `reportlab` und `Pillow` sowie die Noto-Schriften.

## Lokal entwickeln

```bash
npm install
cp .dev.vars.example .dev.vars   # SETUP_CODE eintragen (mind. 12 Zeichen)
npm run dev                      # http://localhost:8787, lokale Datenbank
npm test                         # Tests im Workers-Laufzeitsystem
npm run check                    # TypeScript prüfen
npm run check:js                 # Syntax der Browser-Skripte (public/*.js und Skripte in den HTML-Seiten)
npm run test:browser             # alle Seiten und die wichtigsten Abläufe im Browser (browsertests/), auch in WebKit
```

Fehler melden, Ideen vorschlagen und Code beitragen: siehe [CONTRIBUTING.md](../CONTRIBUTING.md).

**Automatische Prüfung auf GitHub:** Der Workflow „Prüfen“ (`.github/workflows/pruefen.yml`) führt bei jedem Push auf `main` und jedem Pull Request diese Schritte aus (TypeScript, Browser-Skripte, Tests, dazu die Browser-Tests in Chrome und in WebKit, der Technik hinter Safari). Er läuft nur im Original-Projekt, nicht in Kopien vom Deploy-Knopf. Dependabot (`.github/dependabot.yml`) schlägt wöchentlich Updates der npm-Pakete und monatlich der GitHub Actions als Pull Request vor; „Prüfen“ testet sie, übernommen wird nur, was grün ist.

## Regeln für Änderungen

- Zwei Sprachen: Neue Texte stehen auf Deutsch im Code und auf Englisch in `src/i18n/en.json`. `npm run check:js` meldet fehlende. Änderungen kommen als je ein kurzer Satz in `CHANGELOG.md` und `CHANGELOG.en.md`; zwischen zwei Versionen steht eine Zeile `<br>` als Abstand.
- Pinnwand: Quellen nur in `client/pinnwand/` ändern, danach `npm run build:pinnwand`. Module sehen den Kern nur über `ctx`, der Kern ruft Module nur mit `modCall`.
- Stand der Pinnwand (`cons.rev`): Alles, was auf der Pinnwand erscheint, wird je Stand nur einmal zusammengestellt (`buildPart` in `src/module/pinnwand/board.ts`). Wer etwas daran ändert, zählt `rev` hoch: `bump` im selben `batch` oder `runBump`. Sonst bleibt die Anzeige bis zu 10 Minuten alt. `rev` wird nie kleiner. Was von der Uhrzeit abhängt, gehört nach `boardText`.
- Datenbank: Migrationen fügen nur hinzu. Vorhandene Dateien in `migrations/` nie umbenennen oder inhaltlich ändern. Vor dem Anwenden auf echte Daten sichern und an einer lokalen Kopie ausprobieren.
- Kostenloser Tarif: 10 ms Rechenzeit je Aufruf, 5 Millionen gelesene Zeilen am Tag. Abfragen je Person oder je Tisch vermeiden.
- Kleine Bildschirme: 375 × 667 und 320 Pixel Breite prüfen, Eingabefelder mit mindestens 16 Pixel Schrift.
- Öffentlich: Keine IDs aus einem Cloudflare-Konto in `wrangler.jsonc`, keine Schlüssel, keine echten Namen, Adressen oder Sicherungen. Eigenes gehört in Dateien, die `.gitignore` ausschließt, etwa `wrangler.local.jsonc` und `.dev.vars`.

## Veröffentlichen (neue Instanz)

Für eine neue Standardinstallation. Soll die Datenbank fest in der EU liegen, vorher `npx wrangler d1 create con-verwaltung --jurisdiction=eu` ausführen und die ID in `wrangler.jsonc` eintragen (nachträglich geht das nicht, siehe [EU-Datenbank](EU-Datenbank.md)). `tools/veroeffentlichen.mjs` sieht bei jedem Veröffentlichen nach und gibt der App `DB_JURISDICTION` mit. Bei bestehender `wrangler.local.jsonc` stattdessen `npm run deploy:own` verwenden. Vor Remote-Migrationen die Datenbank sichern und die Migrationen lokal an der Sicherung testen.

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
PW_PORT=8811 npm run test:browser -- --shard=1/2   # eigener Port und eigene Datenbank, damit zwei Läufe nebeneinander gehen (den zweiten etwas später starten)
```
