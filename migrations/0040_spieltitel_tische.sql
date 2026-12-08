-- Spieletitel vergleichen: Umlaute ausgeschrieben = ohne Punkte („Löwe“ = „Loewe“), ß = ss = s (gameKey in src/rules.ts).
-- Die gespeicherten Schlüssel bekommen dieselben Ersetzungen; fallen dabei zwei zusammen, bleibt einer (Stimmen/Wünsche doppelt = einmal).
UPDATE OR IGNORE brought_games SET title_key = replace(replace(replace(replace(replace(title_key, 'ae', 'a'), 'oe', 'o'), 'ue', 'u'), 'ß', 'ss'), 'ss', 's');
UPDATE OR IGNORE game_interest SET title_key = replace(replace(replace(replace(replace(title_key, 'ae', 'a'), 'oe', 'o'), 'ue', 'u'), 'ß', 'ss'), 'ss', 's');
DELETE FROM game_interest WHERE title_key != replace(replace(replace(replace(replace(title_key, 'ae', 'a'), 'oe', 'o'), 'ue', 'u'), 'ß', 'ss'), 'ss', 's');
UPDATE OR IGNORE game_wishes SET title_key = replace(replace(replace(replace(replace(title_key, 'ae', 'a'), 'oe', 'o'), 'ue', 'u'), 'ß', 'ss'), 'ss', 's');
DELETE FROM game_wishes WHERE title_key != replace(replace(replace(replace(replace(title_key, 'ae', 'a'), 'oe', 'o'), 'ue', 'u'), 'ß', 'ss'), 'ss', 's');

-- Tischliste (wie die Raumliste): Feld „Tisch“ beim Tisch eröffnen, je Con an- und abschaltbar (tableFields.spot).
CREATE TABLE table_spots (
  id        TEXT PRIMARY KEY,
  con_id    TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  name_key  TEXT NOT NULL,
  hint      TEXT NOT NULL DEFAULT '',
  sort      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (con_id, name_key)
);
ALTER TABLE game_tables ADD COLUMN spot TEXT NOT NULL DEFAULT '';
