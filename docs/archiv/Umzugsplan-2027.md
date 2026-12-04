# Umzugsplan Spieltisch-Pinnwand 2027

> **Archiv:** Planungsstand von Anfang Dezember 2026, nicht mehr gepflegt. Was die App heute kann, steht im [README](../../README.md) und im [CHANGELOG](../../CHANGELOG.md).

Stand: 1. Dezember 2026 · Ausgangslage: Apps-Script-Web-App v35 (VPS Con 2026), Daten im Google Sheet.

## Ziele

1. **Eigene Web-App statt Google-Rahmen.** Die App läuft als installierbare Web-App (PWA) unter eigener Adresse. Damit bleibt sie auf dem iPhone-Home-Bildschirm angemeldet: keine PIN bei jedem Start, kein Hinweis „Diese Anwendung wurde von einem Google-Apps-Script-Nutzer erstellt“.
2. **Nachrichten und Push-Benachrichtigungen.**
3. **Mehrere Cons** in einer App, jede mit eigener Adresse, eigenen Einstellungen und eigener Orga.
4. **Die drei Auffälligkeiten der Con 2026 beheben** (siehe unten).
5. **Essensabfragen für einstellbare Tage und Mahlzeiten,** schon vor Con-Beginn, mit Ernährungsform (vegetarisch, vegan), wenn die Orga sie anbietet.
6. **Alles Bisherige bleibt:** Name + PIN, Warteliste, Kneipenquiz-Gruppen, Mit-Leitung, Archiv, Statistik, Infos, Räume, Orga-Werkzeuge, Kalender, Teilen.

## Empfohlener Aufbau

| Teil | Dienst | Kosten |
| --- | --- | --- |
| App (Oberfläche) | **im selben Worker** (Static Assets); Code im öffentlichen Repo `con-verwaltung` | 0 € |
| Schnittstelle (API) | **Cloudflare Workers** | 0 € (Free-Plan) |
| Datenbank | **Cloudflare D1** (SQLite) | 0 € |
| Live-Aktualisierung | **Durable Object** je Con mit WebSocket | 0 € |
| Push | Web Push (VAPID), vom Worker gesendet | 0 € |
| Zeitgesteuerte Erinnerungen | Cron Trigger des Workers | 0 € |

**Warum nicht weiter Apps Script als Backend?** Push braucht eine ES256-Signatur und Verschlüsselung der Nachricht; das kann Apps Script nicht. Außerdem bleibt das Polling langsam und der Google-Rahmen das Hauptproblem auf dem iPhone.

**Warum nicht Supabase?** Kostenlose Supabase-Projekte werden nach einer Woche ohne Datenbankaktivität pausiert. Eine App, die einmal im Jahr vier Tage läuft, wäre fast immer pausiert und müsste vor jeder Con von Hand geweckt werden.

**Warum Live-Aktualisierung statt 30-Sekunden-Abfrage?** Die Free-Grenze liegt bei 100.000 Worker-Aufrufen pro Tag. 150 Handys, die zehn Stunden lang alle 30 Sekunden fragen, wären rund 180.000 Aufrufe. Eine WebSocket-Verbindung kostet dagegen nur einen Aufruf beim Verbinden; Nachrichten vom Server an die Handys sind kostenlos. Änderungen erscheinen dann sofort statt nach bis zu 30 Sekunden. Fällt die Verbindung aus, fragt die App ersatzweise alle 60 Sekunden.

**Reserve:** Reicht der Free-Plan doch nicht, kostet der Workers-Paid-Plan 5 US-$ pro Monat (10 Mio. Aufrufe/Monat). Er lässt sich nur für den Con-Monat buchen.

**Alternative:** App auch auf Cloudflare statt GitHub Pages (eine gemeinsame Adresse, kein CORS). Technisch etwas einfacher; GitHub Pages ist aber schon in Gebrauch (vps-assets) und genügt.

### Free-Grenzen (Cloudflare, Stand Dezember 2026)

- Workers: 100.000 Aufrufe/Tag, 10 ms CPU je Aufruf (Warten auf die Datenbank zählt nicht).
- D1: 5 Mio. gelesene und 100.000 geschriebene Zeilen pro Tag, 5 GB.
- Durable Objects: 100.000 Anfragen/Tag; eingehende WebSocket-Nachrichten zählen 20:1, ausgehende gar nicht. Mit der Hibernation-API fällt für ruhende Verbindungen keine Laufzeit an.
- Alle Tagesgrenzen gelten ab 00:00 UTC (= 01:00 Uhr in Deutschland).

## Datenmodell (D1)

- `cons`: Kürzel (z. B. `vps-2027`), Name, Untertitel, Logo, Favicon, Zeitraum, Beginn/Ende, „Tische eröffnen ab“, „Mitspielen nur während der Con“, Reset-Sperre, Status (Entwurf, aktiv, archiviert).
- `orga`: Orga-Schlüssel je Con (nur als Hash gespeichert); dazu ein Super-Admin, der Cons anlegt.
- `rooms`, `tables`, `participants`, `waitlist`, `activity`: wie bisher, jeweils mit Con-Bezug.
- `persons`: Name, Nickname, PIN-Hash, freiwillige E-Mail-Adresse, Gerätekennungen. **Je Con** (entschieden, geändert am 1.12.); jede Person kann ihre Daten löschen.
- `messages`: Orga-Mitteilungen, Nachrichten an den Tischersteller, Nachrichten an den Tisch, Tisch-Chat.
- `meal_polls` (Abfrage mit Öffnung, Ernährungsformen), `meal_slots` (Tag + Mahlzeit + Schluss), `meal_entries` (Person, Ernährungsform, Hinweis), `meal_choices` (Person × Mahlzeit).
- `push_subscriptions`: je Gerät, mit gewählten Benachrichtigungsarten.

Die Daten 2026 werden als Con `vps-2026` übernommen (Archiv und Statistik bleiben sichtbar).

### Daten je Con getrennt

- **Eine gemeinsame Datenbank je Veranstalter, jede Zeile gehört zu einer Con** (Empfehlung). Eine neue Con anlegen geht dann ohne neue Veröffentlichung.
- Die Trennung je Con gibt es trotzdem: Orga-Rechte, Ansicht, Export, Archivieren und Löschen wirken immer nur auf eine Con.
- Alternative: eine eigene D1-Datenbank je Con (Free-Plan: bis 10 Datenbanken). Nachteil: Für jede neue Con muss der Worker neu veröffentlicht werden. Die Tagesgrenzen gelten ohnehin für das ganze Konto, nicht je Datenbank.
- Befreundete Veranstalter haben ohnehin ihre eigene Instanz in ihrem eigenen Cloudflare-Konto (siehe unten); deren Daten liegen also vollständig getrennt.

### Tabelle je Con (für die Orga)

- **Export im Orga-Bereich:** je Con eine Excel-Datei (.xlsx) mit Blättern für Tische, Teilnehmende, Wartelisten, Protokoll und Essensabfragen; zusätzlich CSV.
- **Optional: Spiegel in Google Sheets.** Wie 2026 gibt es dann je Con eine Google-Tabelle, die sich während der Con laufend aktualisiert (nur zum Ansehen; geändert wird in der App). Technisch über dasselbe kleine Apps-Script wie der Mailversand.

## Personen: Name, Nickname, PIN, E-Mail

- **Name und PIN gelten je Con.** Für jede Con trägt man sich neu ein; ein Name von 2026 blockiert 2027 nichts.
- **Name:** höchstens 12 Zeichen, innerhalb der Con eindeutig (gleiche Regel wie 2026: „Jonas“ = „jonas“ = „Jo-nas“).
- **Nickname (freiwillig):** höchstens 8 Zeichen, muss nicht eindeutig sein. Angezeigt wird er in Klammern hinter dem Namen, z. B. „Chris S. (Hobbit)“. Suche und Statistik finden beides.
- **E-Mail-Adresse (freiwillig):** nur für „PIN vergessen“. Wer eine hinterlegt, bekommt auf Anfrage einen Link, der 30 Minuten gilt und eine neue PIN setzen lässt. Ohne E-Mail setzt weiterhin nur die Orga die PIN zurück. Die Adresse ist für niemanden sichtbar, auch nicht für die Orga-Liste (nur „E-Mail hinterlegt: ja/nein“).
- **Mailversand:** Ohne eigene Domain lässt sich bei Mail-Diensten kein vertrauenswürdiger Absender einrichten. Empfehlung: Die Mails verschickt ein kleines Apps-Script im vorhandenen Google-Konto (bis 100 Mails am Tag, Absender ist das Google-Konto); der Worker ruft es mit einem geheimen Schlüssel auf. Mit eigener Domain später alternativ über einen Mail-Dienst.
- **Altdaten 2026:** Namen über 12 Zeichen werden beim Import nicht gekürzt, sondern bleiben bestehen; neu gewählte Namen müssen die Grenze einhalten. Die Orga kann alte Namen umbenennen.

## Für befreundete Veranstalter: eigene Instanz ohne Hilfe

Ziel (1.12.): Andere Con-Veranstalter nutzen dieselbe Oberfläche, aber mit **eigenem Cloudflare-Konto und eigenem Google-Konto**, eingerichtet über eine geführte Einrichtung, ohne Kommandozeile und ohne Hilfe.

**Geänderter Aufbau dafür:** Oberfläche und Schnittstelle liegen gemeinsam in **einem Worker je Veranstalter** (Cloudflare „Static Assets“). Jeder Veranstalter hat damit seine eigene Adresse, seine eigene installierbare App und seine eigenen Daten. GitHub (Repo `con-verwaltung`, öffentlich) enthält den Code, die Anleitung und den Einrichtungsknopf; GitHub Pages ist dafür nicht mehr nötig (höchstens für eine Projektseite mit Anleitung).

**Einrichtung für einen Veranstalter (ca. 15 Minuten, nur Klicks):**

1. GitHub-Konto und Cloudflare-Konto anlegen (falls nicht vorhanden).
2. Auf der Projektseite **„Deploy to Cloudflare“** klicken. Cloudflare kopiert das Repo in das eigene GitHub-Konto, legt Datenbank und Live-Verbindung automatisch an, veröffentlicht den Worker und richtet automatische Updates aus dem eigenen Repo ein.
3. Die eigene Adresse öffnen → **Einrichtungsassistent:** Super-Admin-Passwort festlegen, erste Con anlegen. Schlüssel für Push (VAPID) erzeugt die App selbst und speichert sie in der Datenbank.
4. **Optional Google verbinden** (für PIN-Rücksetzung per E-Mail und den Google-Sheets-Spiegel): Im Einstellungsbereich führt ein Assistent durch drei Schritte: Apps-Script-Vorlage kopieren (ein Link), als Web-App bereitstellen und „Zulassen“ klicken, die angezeigte Adresse in der App einfügen. Ohne Google funktioniert alles außer E-Mail-Rücksetzung und Sheets-Spiegel; der Excel-Export geht immer.

**Updates:** Die App zeigt im Admin-Bereich „Neue Version verfügbar“ mit Link. Der Veranstalter klickt in seinem GitHub-Repo auf „Sync fork“; Cloudflare baut und veröffentlicht dann automatisch. Datenbank-Änderungen laufen beim Veröffentlichen mit.

**EU-Standort:** Über den Einrichtungsknopf legt Cloudflare die Datenbank ohne EU-Bindung an (nur nach Nähe platziert). Die eigene Instanz hat eine EU-gebundene Datenbank. In Phase 7b wird entschieden, ob der Assistent zusätzlich eine EU-Datenbank anlegen lässt.

**Grenzen, die bleiben:** Konten anlegen und die „Zulassen“-Klicks bei Cloudflare, GitHub und Google muss jeder selbst machen; das lässt sich aus Sicherheitsgründen nicht automatisieren. Das Repo muss öffentlich sein, damit der Einrichtungsknopf für andere funktioniert. Eine kurze Schritt-für-Schritt-Anleitung mit Bildern gehört zu Phase 8.

## Mehrere Cons

- Adresse je Con, z. B. `https://con-verwaltung.<subdomain>.workers.dev/#/vps-2027` (vorerst ohne eigene Domain; eine eigene Domain lässt sich später im Cloudflare-Konto verbinden).
- Startseite listet laufende und kommende Cons.
- Jede Con hat eigene Orga-Links, Einstellungen, Räume, Aussehen, Infos, Statistik und eigenes Archiv.
- Vorlage: neue Con aus einer alten anlegen (Räume, Aussehen, Essenszeiten übernehmen).
- PDFs (Aushang, Orga-Hinweise) werden je Con mit deren Name und QR-Code erzeugt.

## Nachrichten und Push

**Nachrichten** (entschieden; Orga-Mitteilungen wie 2026 unter „Infos“ bleiben zusätzlich)

- **Nachricht an den Tischersteller:** Jede angemeldete Person kann dem Ersteller eines Tisches privat schreiben (z. B. „Kann ich auch ohne Regelkenntnis mitspielen?“). Der Ersteller kann antworten; es entsteht ein Gespräch zu zweit.
- **Nachricht an den Tisch:** Der Ersteller schreibt an alle Eingetragenen seines Tisches (z. B. „Wir starten 10 Minuten später“).
- **Tisch-Chat:** gemeinsamer Chat für Ersteller und alle eingetragenen Mitspieler. Wer sich austrägt, verliert den Zugang; Wartelistenplätze lesen erst nach dem Nachrücken mit.
- Neue Nachrichten zeigt die App mit Zähler am Tisch und in einer Übersicht „Nachrichten“. Die Orga kann Nachrichten bei Bedarf entfernen.

**Push** (entschieden)

- **Nachrücken von der Warteliste:** „Du bist bei ‚Spirit Island‘ (Sa 14:00) nachgerückt.“
- Weitere Anlässe (neue Nachricht, Erinnerung vor der Partie, Orga-Mitteilung) sind technisch dieselbe Strecke und lassen sich später leicht ergänzen; zunächst nicht vorgesehen.

**Wichtig für das iPhone:** Push gibt es ab iOS 16.4 und nur in der App, die zum Home-Bildschirm hinzugefügt wurde, nicht im Safari-Tab. Die Erlaubnis muss nach einem Tipp auf einen Knopf erfragt werden. Lehnt jemand ab, fragt iOS nicht noch einmal; die App erklärt dann, wie man es in den Einstellungen nachholt. Aushang und Orga-PDF bekommen dafür eine kurze Anleitung.

## Essensabfragen mit Ernährungsform

Erweiterung der Mittagessen-Abfrage von 2026:

- **Die Orga stellt Tage und Mahlzeiten ein,** die abgefragt werden: zum Beispiel nur „Sonntag Mittag“ oder „Freitag Abend, Samstag Mittag + Abend, Sonntag Mittag“. Jede Abfrage ist an-/ausschaltbar und hat einen eigenen Schluss für Ein- und Austragen (Standard: 21 Uhr am Vortag der jeweiligen Mahlzeit).
- **Schon vor Con-Beginn nutzbar:** Die Orga legt fest, ab wann die Abfrage offen ist (z. B. vier Wochen vorher). Ein- und Austragen gilt unabhängig von „Mitspielen nur während der Con“. Vor der Con steht die Abfrage oben auf der Startseite der Con und unter „Infos“; während der Con zusätzlich angepinnt am jeweiligen Tag.
- Beim Eintragen hakt man die Mahlzeiten an, bei denen man mitisst (eine Eintragung pro Person, mehrere Häkchen). Später lässt sich jede Mahlzeit einzeln abwählen, solange ihr Schluss nicht vorbei ist.
- **Je Abfrage stellt die Orga ein, welche Ernährungsformen angeboten werden:** keine Auswahl, vegetarisch, vegan oder beides.
- Beim Eintragen wählt man genau eine der angebotenen Formen: „normal“, „vegetarisch“ oder „vegan“ (vegan schließt vegetarisch ein, daher eine Auswahl statt zwei Häkchen). Bietet die Orga nichts an, gibt es keine Auswahl.
- Die Karte zeigt die Summen je Mahlzeit, z. B. „Sa Mittag: 42 · davon 9 vegetarisch, 3 vegan“. Die Orga sieht dieselbe Aufteilung als Tabelle (Mahlzeit × Ernährungsform) in „Liste verwalten“ und kann sie kopieren oder als CSV laden.
- Der freie Hinweis (z. B. „Nussallergie“) bleibt zusätzlich.
- Bis zu 300 Personen je Abfrage (eigene Zeilen in der Datenbank, keine Zellgrenze mehr).

## Auffälligkeiten 2026 und Abhilfe

1. **Seite springt bei der Aktualisierung nach oben.** Ursache: Bei jeder Änderung wird die ganze Liste neu aufgebaut. Abhilfe: nur geänderte Karten austauschen; Scroll-Position und aufgeklappte Karten bleiben erhalten. Mit Live-Aktualisierung kommen Änderungen zudem einzeln.
2. **Zu wenig Platz auf kleinen iPhones (12 mini).** Abhilfe: Kopf und Filterzeile klappen beim Herunterscrollen ein und kommen beim Hochscrollen zurück; auf niedrigen Bildschirmen (unter ca. 700 px Höhe) kompaktere Abstände, kleinere Tagesreiter und eine schmalere Leiste unten. Test auf 375 × 667 und 375 × 812.
3. **Android: „Details“ öffnet alle Karten.** Ursache noch offen. Verdacht: Der Browser füllt das Suchfeld automatisch aus; bei aktiver Suche sind absichtlich alle Karten offen. Abhilfe: Suchfeld gegen Autofill sperren, Karten bei Suche nicht mehr automatisch aufklappen (Treffer stattdessen hervorheben), und auf Chrome und Samsung Internet testen.

## Ablauf

| Phase | Inhalt | Ergebnis |
| --- | --- | --- |
| 0 · Entscheidungen | erledigt am 1.12.2026 (siehe unten) | Freigabe des Plans |
| 1 · Grundgerüst | Repo `con-verwaltung`, ein Worker mit Oberfläche + API, D1-Schema mit Migrationen, Deploy per Wrangler vom PC, Testumgebung (`staging`), Einrichtungsassistent (Super-Admin) | leere App erreichbar |
| 2 · Kern übertragen | Logik aus Code.js als API, Tests aus `tests/server.test.js` übernehmen, Oberfläche aus Index.html als PWA mit Service Worker | Funktionsumfang 2026 in der neuen App |
| 3 · Daten 2026 | entfällt (Entscheidung 1.12.: Import nicht nötig) | – |
| 4 · Live + Auffälligkeiten | WebSocket je Con, Ersatz-Abfrage, die drei Korrekturen, weitere Person am selben Tisch – erledigt 1.12.2026 | flüssige Bedienung, kein Springen |
| 5 · Mehrere Cons | Super-Admin, Con anlegen/kopieren, Startseite | `vps-2027` als Entwurf |
| 6 · Personen, Nachrichten, Push | Nickname, E-Mail für PIN-Rücksetzung, Nachricht an Ersteller, an den Tisch, Tisch-Chat, Push beim Nachrücken – gebaut 1.12.2026 (Push auf Geräten noch zu testen; Mail-Relay muss der Admin in seinem Google-Konto einrichten, docs/E-Mail-Versand.md) | Push auf iPhone, iPad und PC getestet |
| 7 · Essensabfragen | Tage und Mahlzeiten wählbar, offen schon vor der Con, Ernährungsformen, Auswertung – gebaut 1.12.2026 | Orga kann Essen vorab planen |
| 7b · Selbst-Einrichtung | „Deploy to Cloudflare“-Knopf, Google-Assistent, Update-Hinweis, Test mit einem zweiten Cloudflare-Konto | befreundete Veranstalter können allein starten |
| 8 · Probelauf | Lasttest mit 200 simulierten Geräten, Testrunde mit der Orga, PDFs neu, alte Apps-Script-Adresse leitet auf die neue um | bereit für die Con 2027 |

Jede Phase endet mit Tests und einer Vorschau; veröffentlicht wird nur nach Freigabe.

**Stand 1.12.2026:** Phase 1 live. Phase 2 (2a Schnittstelle, 2b Pinnwand-Oberfläche, 2c Infos/Statistik/Kalender/Benutzer) fertig, dazu neu: **mitgebrachte Spiele** (wer bringt was mit, verleihbar ja/nein; Eintragen schon vor Con-Beginn, Liste mit Suche und Filter „Nur verleihbare“). Ebenfalls neu: **Con-Flohmarkt** – Spiele zum Verkauf anbieten (Preis, Zustand, Notiz), Interessenten schreiben dem Verkäufer in der App (nur die beiden sehen das Gespräch), Verkäufer markiert reserviert/verkauft. Bezahlt wird nicht über die App. Push für neue Flohmarkt-Nachrichten wäre ein naheliegender Zusatz in Phase 6.

## Datenschutz und Betrieb

- Gespeichert werden Namen (frei gewählt), PIN-Hashes, Gerätekennungen, Tisch-Einträge, Nachrichten und Push-Adressen. Ein kurzer Datenschutzhinweis in der App erklärt das; jede Person kann ihre Daten löschen.
- Cloudflare und GitHub sind US-Anbieter (wie Google heute). Wo möglich wird ein EU-Standort für die Datenbank gewählt; das wird in Phase 1 geprüft.
- Push-Inhalte gehen verschlüsselt über die Dienste von Apple und Google.
- Nach der Con: Con auf „archiviert“ stellen (nur lesen); Push-Adressen dieser Con löschen.
- Sicherung: tägliche Ausfuhr der Datenbank während der Con, zusätzlich zur eingebauten Wiederherstellung von D1.

## Entscheidungen (1. Dezember 2026)

1. **Cloudflare-Konto:** angelegt. Noch offen: Einrichtung laut „Schritte für den User“ unten.
2. **Repo und Adresse:** Repo `con-verwaltung`; Adresse vorerst `….workers.dev` (geändert: Oberfläche im Worker statt GitHub Pages, wegen eigener Instanzen für befreundete Veranstalter); eigene Domain vorerst nicht.
3. **Namen + PIN:** je Con (geändert am 1.12.); Name max. 12, Nickname max. 8 Zeichen; E-Mail freiwillig für PIN-Rücksetzung, sonst nur über die Orga.
6. **Befreundete Veranstalter:** eigene Instanz mit eigenem Cloudflare- und Google-Konto, Einrichtung über Knopf und Assistenten ohne Hilfe.
4. **Nachrichten:** an den Tischersteller, an den Tisch, Tisch-Chat. Push zunächst nur beim Nachrücken von der Warteliste.
5. **Testgeräte:** PC, iPad 12,9", iPhone 14 Pro Max dauerhaft; Android zeitweise. Kleine iPhones (12 mini, SE) werden im Browser mit 375 × 667 und 375 × 812 nachgestellt; Android-Tests werden gesammelt und laufen, wenn ein Gerät da ist.

## Schritte für den User (Cloudflare)

1. **E-Mail-Adresse bestätigen**, falls Cloudflare danach fragt (ohne Bestätigung lassen sich keine Worker veröffentlichen).
2. **workers.dev-Subdomain:** links **Compute › Workers & Pages**. Wird dort eine Subdomain abgefragt, einen Namen wählen (öffentlich sichtbar, z. B. dein Nutzername). Wird nichts abgefragt, legen wir sie bei der ersten Veröffentlichung an.
3. **Wrangler am PC anmelden:** im Terminal im Projektordner `npx wrangler login` ausführen, im Browser „Allow“ klicken. Danach kann Claude Worker und Datenbank von diesem PC aus anlegen und veröffentlichen (immer erst nach Freigabe).
4. Keine Zahlungsdaten nötig; der Free-Plan genügt. Kein API-Token nötig, solange von diesem PC aus veröffentlicht wird.

Später (nur für die E-Mail-Rücksetzung): ein einmaliges „Zulassen“ für das Mail-Apps-Script im Google-Konto.

## Vorgemerkt (später, noch nicht umsetzen)

- **Con-Verwaltung mit Teilnehmer-Anmeldung:** gestartet am 2.12.2026 als Phase 9 – Konzept in [Anmeldung-Plan.md](Anmeldung-Plan.md).
- ✅ **Update-Weg für befreundete Instanzen** (gebaut 2.12.2026): GitHub-Aktion „Update holen“ (`.github/workflows/update-holen.yml`, Skript `tools/update-holen.mjs`) übernimmt den neuen Stand und behält Worker-/Datenbank-Name, Datenbank-ID, account_id und eigene Dateien; Cloudflare veröffentlicht danach selbst (inkl. Migrationen über `npm run deploy`). Anleitung `docs/Update.md`. Noch zu prüfen: echter Durchlauf mit einem zweiten Cloudflare-Konto. Für neue Versionen `version` in package.json erhöhen und CHANGELOG.md ergänzen.
