-- Spielpartner (0.54.1): mehrere „Ich suche eine Runde“ je Person (verschiedene Zeiten). Tabelle ohne UNIQUE(person_id) neu anlegen.
CREATE TABLE runde_gesucht_neu (
  id         TEXT PRIMARY KEY,
  con_id     TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  person_id  TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  from_ms    INTEGER NOT NULL,
  until_ms   INTEGER NOT NULL,
  dur_min    INTEGER NOT NULL DEFAULT 0,             -- gewünschte Dauer, 0 = egal
  kinds      TEXT NOT NULL DEFAULT '[]',             -- Spielarten (feste Liste), JSON
  level      TEXT NOT NULL DEFAULT '' CHECK (level IN ('', 'leicht', 'mittel', 'schwer')),
  explain    INTEGER NOT NULL DEFAULT 0,             -- Regelerklärung gewünscht
  extra      INTEGER NOT NULL DEFAULT 0 CHECK (extra BETWEEN 0 AND 5), -- so viele kommen noch mit
  created_ms INTEGER NOT NULL
);
INSERT INTO runde_gesucht_neu SELECT id, con_id, person_id, from_ms, until_ms, dur_min, kinds, level, explain, extra, created_ms FROM runde_gesucht;
DROP TABLE runde_gesucht;
ALTER TABLE runde_gesucht_neu RENAME TO runde_gesucht;
CREATE INDEX runde_gesucht_con ON runde_gesucht(con_id, until_ms);
CREATE INDEX runde_gesucht_person ON runde_gesucht(person_id, from_ms);
