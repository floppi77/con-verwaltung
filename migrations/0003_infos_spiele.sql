-- Phase 2c: Orga-Mitteilungen, „gelesen bis“ je Gerät, mitgebrachte Spiele. Nur hinzufügend.

CREATE TABLE messages (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  created_ms  INTEGER NOT NULL
);
CREATE INDEX messages_con ON messages (con_id, created_ms);

-- Bis wann ein Gerät die Mitteilungen gesehen hat (Gerätekennung nur als Hash)
CREATE TABLE seen (
  con_id      TEXT NOT NULL,
  device_hash TEXT NOT NULL,
  seen_ms     INTEGER NOT NULL,
  PRIMARY KEY (con_id, device_hash)
);

-- Mitgebrachte Spiele: wer bringt was mit, und darf es auch ohne die Person gespielt werden?
CREATE TABLE brought_games (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  title_key   TEXT NOT NULL,
  lendable    INTEGER NOT NULL DEFAULT 0,  -- 1 = darf auch ohne mich gespielt werden
  note        TEXT NOT NULL DEFAULT '',
  created_ms  INTEGER NOT NULL,
  UNIQUE (con_id, person_id, title_key)
);
CREATE INDEX brought_games_con ON brought_games (con_id, title_key);
