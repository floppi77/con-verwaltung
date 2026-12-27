-- Spielpartner finden (0.54): „Ich suche eine Runde“ je Person, Einladungen der Tisch-Eröffnenden,
-- zwei optionale Standardfelder am Tisch (Schwierigkeit, „Ich erkläre die Regeln“). Nur hinzufügend.
CREATE TABLE runde_gesucht (
  id         TEXT PRIMARY KEY,
  con_id     TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  person_id  TEXT NOT NULL UNIQUE REFERENCES people(id) ON DELETE CASCADE,
  from_ms    INTEGER NOT NULL,
  until_ms   INTEGER NOT NULL,
  dur_min    INTEGER NOT NULL DEFAULT 0,             -- gewünschte Dauer, 0 = egal
  kinds      TEXT NOT NULL DEFAULT '[]',             -- Spielarten (feste Liste), JSON
  level      TEXT NOT NULL DEFAULT '' CHECK (level IN ('', 'leicht', 'mittel', 'schwer')),
  explain    INTEGER NOT NULL DEFAULT 0,             -- Regelerklärung gewünscht
  extra      INTEGER NOT NULL DEFAULT 0 CHECK (extra BETWEEN 0 AND 5), -- so viele kommen noch mit
  created_ms INTEGER NOT NULL
);
CREATE INDEX runde_gesucht_con ON runde_gesucht(con_id, until_ms);
-- Einladung je Tisch und suchender Person höchstens einmal
CREATE TABLE runde_einladung (
  table_id   TEXT NOT NULL REFERENCES game_tables(id) ON DELETE CASCADE,
  person_id  TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  con_id     TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  at_ms      INTEGER NOT NULL,
  PRIMARY KEY (table_id, person_id)
);
CREATE INDEX runde_einladung_con ON runde_einladung(con_id);
ALTER TABLE game_tables ADD COLUMN level TEXT NOT NULL DEFAULT '';
ALTER TABLE game_tables ADD COLUMN explains INTEGER NOT NULL DEFAULT 0;
