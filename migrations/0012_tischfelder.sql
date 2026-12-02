-- Phase 9f: eigenes Feld beim Tisch eröffnen (z. B. „Tisch-Nr.“) – rein additiv
ALTER TABLE game_tables ADD COLUMN extra TEXT NOT NULL DEFAULT '';
