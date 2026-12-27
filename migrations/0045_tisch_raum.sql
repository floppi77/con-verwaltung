-- Raum je Tisch (0.54, Raumübersicht): leer = in jedem Raum (auch, wenn das Feld „Raum“ ausgeschaltet ist). Nur hinzufügend.
ALTER TABLE table_spots ADD COLUMN room TEXT NOT NULL DEFAULT '';
-- Bestehende Tische, an denen bisher nur in einem einzigen Raum gespielt wurde, diesem Raum zuordnen
UPDATE table_spots SET room = (
  SELECT MIN(g.room) FROM game_tables g WHERE g.con_id = table_spots.con_id AND g.spot = table_spots.name AND g.room != '' AND g.status != 'deleted'
) WHERE (
  SELECT COUNT(DISTINCT g.room) FROM game_tables g WHERE g.con_id = table_spots.con_id AND g.spot = table_spots.name AND g.room != '' AND g.status != 'deleted'
) = 1;
