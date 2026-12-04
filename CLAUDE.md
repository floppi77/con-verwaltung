# Con-Verwaltung – Hinweise für Claude

- Plan und Entscheidungen: `docs/archiv/Umzugsplan-2027.md` (historisch) (Entscheidungen vom 1.12.2026: Name + PIN je Con, Name ≤ 12 / Nickname ≤ 8 Zeichen, E-Mail freiwillig für PIN-Rücksetzung, Nachrichten an Ersteller / an den Tisch / Tisch-Chat, Push nur beim Nachrücken, eigene Instanz je Veranstalter per „Deploy to Cloudflare“).
- Vorgänger: Apps-Script-Projekt in `../google-apps-script` (Code.js, Index.html, tests/server.test.js) – Logik und Texte von dort übernehmen.
- Oberfläche und Texte auf Deutsch; Code-Bezeichner Englisch.
- **Veröffentlichen nur nach ausdrücklichem OK des Users** (wrangler deploy, d1 create --remote, secret put, GitHub-Repo anlegen/pushen). Keine Testdaten in einer veröffentlichten Instanz.
- Keine kontogebundenen IDs (database_id, account_id) in `wrangler.jsonc` committen – das Repo muss für andere per Deploy-Knopf nutzbar bleiben.
- Eigene Instanz des Users: Datenbank wurde mit `--jurisdiction=eu` angelegt, ihre ID steht nur in der gitignorierten `wrangler.local.jsonc`. Dort **immer `npm run deploy:own`**, nie das einfache `npm run deploy` (das legte eine zweite Datenbank ohne EU-Bindung an und schriebe die ID in `wrangler.jsonc`).
- **Die Live-Datenbank enthält echte Daten** (eingerichtet am 1.12.2026). Migrationen nur hinzufügend. Vor jedem `migrations apply --remote`: Live-DB exportieren (`wrangler d1 export DB --remote -c wrangler.local.jsonc --output …`), lokal einspielen und die neuen Migrationen dort zuerst anwenden. Danach in `import/` nur die drei neuesten `backup-vor-*.sql` behalten (enthalten echte Anmeldedaten), ältere löschen.
- Live-Adresse: https://con-verwaltung.boardgamecon.workers.dev (Subdomain seit 1.12. „boardgamecon“).
- Free-Plan: 10 ms CPU je Aufruf. Passwort-Hash daher PBKDF2 mit 20.000 Runden; PINs nur gesalzen gehasht (Schutz über Sperren).
- Secrets nur in gitignorierten Dateien (`.dev.vars`, `EINRICHTUNGSCODE.txt`).
- Testgeräte: PC, iPad 12,9", iPhone 14 Pro Max; kleine iPhones im Browser mit 375 × 667 nachstellen; Android nur zeitweise.
- Oberfläche der Pinnwand: `public/con.html` (übernommen aus der Apps-Script-Version 2026) spricht über die Brücke `public/con-api.js` mit `/api/c/<kürzel>/…`; die Brücke bildet die alten Funktionsnamen (getBoard, writeAndList, orga…) auf die neue Schnittstelle ab. `/c/<kürzel>` liefert der Worker als con.html aus. Startseite/Admin: `public/index.html` + `public/app.js`.
- Phase 4 (1.12.): Live-Verbindung über Durable Object `ConHub` (`/api/c/<kürzel>/live`, Signal nach jedem ändernden POST außer QUIET-Liste in conapi.ts); App fragt nur ohne Verbindung jede Minute, sonst alle 5 Min. Neuzeichnen hält Scroll-Position (render → renderNow mit Anker). Filterzeile klappt auf schmalen Handys beim Herunterscrollen weg. Mehrere eigene Personen am selben Tisch: „Weitere Person“ + Abmelden je Person.
- Befehle: `npm test`, `npm run check`, `npm run dev` (Port 8787).
