-- Wünsche aus GitHub (#7, #8, #9)
-- #8 Dauerspiele: Tisch läuft über mehrere Tage (Ende = start_ms + duration_min, wie bei allen Tischen)
ALTER TABLE game_tables ADD COLUMN multi_day INTEGER NOT NULL DEFAULT 0;
