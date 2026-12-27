import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

await applyD1Migrations((env as any).DB, (env as any).TEST_MIGRATIONS);
// Ältere Tests legen Pinnwand-Personen mit frei gewähltem Namen an („Anna“): neue Cons bekommen dafür die frühere
// Namensregel. Tests für Vor- + Nachname bzw. „nur Nicknamen“ entfernen diesen Trigger (siehe namen.test.ts).
await (env as any).DB.prepare(`CREATE TRIGGER IF NOT EXISTS test_freie_namen AFTER INSERT ON cons
  WHEN json_extract(COALESCE(NULLIF(NEW.settings, ''), '{}'), '$.nameMode') IS NULL
  BEGIN UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.nameMode', 'frei') WHERE id = NEW.id; END`).run();
// Ältere Tests erwarten, dass eine Anmeldung gleich bestätigt ist (bzw. auf der Warteliste landet, wenn voll):
// neue Cons bekommen dafür „Plätze automatisch vergeben“. Tests für den Ablauf mit Zusage durch die Orga setzen admission: 'orga'.
await (env as any).DB.prepare(`CREATE TRIGGER IF NOT EXISTS test_plaetze_auto AFTER INSERT ON cons
  BEGIN INSERT OR IGNORE INTO reg_settings (con_id, data, updated_ms) VALUES (NEW.id, '{"admission":"auto"}', 0); END`).run();
