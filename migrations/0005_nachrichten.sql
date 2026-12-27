-- Direktnachrichten zwischen Personen einer Con (z. B. an den Mitbringer eines Spiels). Nur hinzufügend.
CREATE TABLE direct_messages (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  from_id     TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  to_id       TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  topic       TEXT NOT NULL DEFAULT '',   -- Anlass, z. B. „Spiel: Azul“
  text        TEXT NOT NULL,
  created_ms  INTEGER NOT NULL,
  read_ms     INTEGER
);
CREATE INDEX dm_to ON direct_messages (to_id, created_ms);
CREATE INDEX dm_from ON direct_messages (from_id, created_ms);
CREATE INDEX dm_con ON direct_messages (con_id, created_ms);
