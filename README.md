# Con-Verwaltung

Spieltisch-Pinnwand und Verwaltung für Brettspiel-Cons: Tische eröffnen, mitspielen, Warteliste, Infos, Essensabfragen, Nachrichten und Push. Nachfolger der Apps-Script-Pinnwand der VPS Con 2026.

Jeder Veranstalter betreibt seine **eigene Instanz im eigenen Cloudflare-Konto** (Worker + D1-Datenbank + Durable Object). Kosten im Free-Plan: 0 €.

> Stand: Phase 1 (Grundgerüst: Einrichtung, Admin-Anmeldung, Cons anlegen). Die Pinnwand folgt in Phase 2. Plan: [docs/Umzugsplan-2027.md](docs/Umzugsplan-2027.md)

## Aufbau

| Teil | Ort |
| --- | --- |
| Oberfläche (statisch, PWA) | `public/` – direkt von Cloudflare ausgeliefert, kostenlos |
| API | `src/` – Worker, nur für `/api/*` |
| Datenbank | D1, Schema in `migrations/` |
| Live-Verbindung je Con | Durable Object `ConHub` (`src/hub.ts`, ab Phase 4) |

## Lokal entwickeln

```bash
npm install
cp .dev.vars.example .dev.vars   # SETUP_CODE eintragen (mind. 12 Zeichen)
npm run dev                      # http://localhost:8787 – lokale Datenbank
npm test                         # Tests im Workers-Laufzeitsystem
npm run check                    # TypeScript prüfen
```

## Veröffentlichen (eigenes Konto)

```bash
npx wrangler login
npx wrangler secret put SETUP_CODE   # eigenen Einrichtungscode festlegen
npm run deploy                       # Migrationen + Worker
```

Danach die angezeigte Adresse öffnen und mit dem Einrichtungscode Admin-Passwort und erste Con festlegen. Ohne `SETUP_CODE` bleibt die Einrichtung gesperrt.
