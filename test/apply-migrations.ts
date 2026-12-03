import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

await applyD1Migrations((env as any).DB, (env as any).TEST_MIGRATIONS);
// Ältere Tests legen Pinnwand-Personen mit frei gewähltem Namen an („Anna“): neue Cons bekommen dafür die frühere
// Namensregel. Tests für Vor- + Nachname bzw. „nur Nicknamen“ entfernen diesen Trigger (siehe namen.test.ts).
await (env as any).DB.prepare(`CREATE TRIGGER IF NOT EXISTS test_freie_namen AFTER INSERT ON cons
  WHEN json_extract(COALESCE(NULLIF(NEW.settings, ''), '{}'), '$.nameMode') IS NULL
  BEGIN UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.nameMode', 'frei') WHERE id = NEW.id; END`).run();
