-- Tisch-Chat: Ersteller und eingetragene Mitspieler eines Tisches. Nur hinzufügend.
CREATE TABLE table_messages (
  id          TEXT PRIMARY KEY,
  table_id    TEXT NOT NULL REFERENCES game_tables(id) ON DELETE CASCADE,
  person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  created_ms  INTEGER NOT NULL
);
CREATE INDEX table_messages_table ON table_messages (table_id, created_ms);

-- Bis wann eine Person den Chat eines Tisches gelesen hat
CREATE TABLE table_reads (
  table_id  TEXT NOT NULL REFERENCES game_tables(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  read_ms   INTEGER NOT NULL,
  PRIMARY KEY (table_id, person_id)
);
