-- Phase 2a: Räume, Personen (je Con), Tische, Plätze/Warteliste, Protokoll, Orga-Zugänge.
-- Nur hinzufügend (die Live-Datenbank enthält echte Daten). Längenbegrenzungen nur bei der Eingabe prüfen,
-- nicht hier – sonst scheitert später der Import alter Namen.

-- Änderungszähler je Con: Abfragen lesen nur diese Zeile, solange sich nichts geändert hat.
ALTER TABLE cons ADD COLUMN rev INTEGER NOT NULL DEFAULT 0;

CREATE TABLE rooms (
  id        TEXT PRIMARY KEY,
  con_id    TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  name_key  TEXT NOT NULL,
  hint      TEXT NOT NULL DEFAULT '',
  sort      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (con_id, name_key)
);

-- Personen gelten je Con. Ohne PIN = von Gastgeber/Orga „ohne Handy“ eingetragen.
CREATE TABLE people (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  name_key    TEXT NOT NULL,
  nickname    TEXT NOT NULL DEFAULT '',
  pin_hash    TEXT,
  pin_salt    TEXT,
  email       TEXT,
  created_ms  INTEGER NOT NULL,
  UNIQUE (con_id, name_key)
);

-- Ein Gerät kann mehrere Personen derselben Con halten (Familien) – je Person ein Token.
CREATE TABLE person_sessions (
  token_hash  TEXT PRIMARY KEY,
  person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  con_id      TEXT NOT NULL,
  created_ms  INTEGER NOT NULL,
  last_ms     INTEGER NOT NULL
);
CREATE INDEX person_sessions_person ON person_sessions (person_id);

CREATE TABLE game_tables (
  id            TEXT PRIMARY KEY,
  con_id        TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,              -- JJJJ-MM-TT (Con-Tag; 24:00 gehört zum Vortag)
  clock         TEXT NOT NULL,              -- HH:MM wie eingegeben (auch 24:00)
  start_ms      INTEGER NOT NULL,
  duration_min  INTEGER NOT NULL,
  game          TEXT NOT NULL,
  room          TEXT NOT NULL,
  max_players   INTEGER NOT NULL,
  host_id       TEXT NOT NULL REFERENCES people(id),
  co_lead       TEXT NOT NULL DEFAULT '',
  description   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'deleted')),
  groups_json   TEXT,
  created_ms    INTEGER NOT NULL
);
CREATE INDEX game_tables_con ON game_tables (con_id, start_ms);

-- Plätze und Warteliste (kind). Reihenfolge der Warteliste = created_ms.
CREATE TABLE seats (
  id          TEXT PRIMARY KEY,
  table_id    TEXT NOT NULL REFERENCES game_tables(id) ON DELETE CASCADE,
  person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('player', 'wait')),
  comment     TEXT NOT NULL DEFAULT '',
  via         TEXT NOT NULL DEFAULT 'self' CHECK (via IN ('self', 'host')),
  created_ms  INTEGER NOT NULL,
  UNIQUE (table_id, person_id)
);
CREATE INDEX seats_table ON seats (table_id, kind, created_ms);
CREATE INDEX seats_person ON seats (person_id);

-- Vollständiges Protokoll (Namen als Text, damit es Umbenennen/Löschen übersteht)
CREATE TABLE activity (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  con_id    TEXT NOT NULL,
  table_id  TEXT,
  action    TEXT NOT NULL,
  person    TEXT NOT NULL DEFAULT '',
  actor     TEXT NOT NULL DEFAULT '',
  details   TEXT NOT NULL DEFAULT '',
  game      TEXT NOT NULL DEFAULT '',
  at_ms     INTEGER NOT NULL
);
CREATE INDEX activity_table ON activity (table_id, id);
CREATE INDEX activity_con ON activity (con_id, id);

-- Orga-Zugänge je Con (Link mit Schlüssel; gespeichert nur als Hash)
CREATE TABLE orga_keys (
  key_hash    TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  label       TEXT NOT NULL DEFAULT '',
  created_ms  INTEGER NOT NULL
);
