-- PIN vergessen: einmalige Links (nur als Hash, 30 Minuten gültig). Nur hinzufügend.
CREATE TABLE pin_resets (
  token_hash  TEXT PRIMARY KEY,
  person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  expires_ms  INTEGER NOT NULL,
  used_ms     INTEGER
);
CREATE INDEX pin_resets_person ON pin_resets (person_id);
