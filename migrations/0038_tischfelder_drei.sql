-- Drei eigene Felder beim Tisch eröffnen (bisher eins: extra). Rein additiv, bestehende Tische bekommen leere Werte.
ALTER TABLE game_tables ADD COLUMN extra2 TEXT NOT NULL DEFAULT '';
ALTER TABLE game_tables ADD COLUMN extra3 TEXT NOT NULL DEFAULT '';
