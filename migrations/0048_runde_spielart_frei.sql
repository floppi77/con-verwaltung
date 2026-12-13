-- Spielpartner (0.55): eigene Spielart bzw. Wunsch als freier Text neben den festen Spielarten. Nur hinzufügend.
ALTER TABLE runde_gesucht ADD COLUMN kind_text TEXT NOT NULL DEFAULT '';
