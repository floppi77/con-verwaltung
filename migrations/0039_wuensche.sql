-- Wünsche aus GitHub (#7, #8, #9)
-- #8 Dauerspiele: Tisch läuft über mehrere Tage (Ende = start_ms + duration_min, wie bei allen Tischen)
ALTER TABLE game_tables ADD COLUMN multi_day INTEGER NOT NULL DEFAULT 0;

-- #9 Wunschspiele: wer wünscht sich welches Spiel? Stimmen („will ich auch“) stehen wie beim Mitgebrachten in game_interest
-- (gleicher title_key) – bringt jemand das Spiel mit, wandern sie in dessen Heatmap, der Wunsch verschwindet.
CREATE TABLE game_wishes (
  con_id      TEXT    NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  title_key   TEXT    NOT NULL,
  title       TEXT    NOT NULL,
  person_id   TEXT    NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  created_ms  INTEGER NOT NULL,
  PRIMARY KEY (con_id, title_key)
);
CREATE INDEX game_wishes_person ON game_wishes (person_id);

-- #7 Tarife/Ermäßigungen: welche(n) Tarif hat die Person gewählt? (id aus den Anmelde-Einstellungen, leer = Normalpreis)
ALTER TABLE registrants ADD COLUMN tariff_id TEXT NOT NULL DEFAULT '';
