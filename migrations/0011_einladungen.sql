-- Phase 9d: Einladungen an Teilnehmende früherer Cons (rein additiv)

-- Eine Einladung je Con und E-Mail. Versand über eine Warteschlange (Tagesgrenze des Mail-Relays).
CREATE TABLE invites (
  id           TEXT PRIMARY KEY,
  con_id       TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  from_con_id  TEXT,                        -- Quelle (ohne Fremdschlüssel: die alte Con darf gelöscht werden)
  email        TEXT NOT NULL,
  persons      TEXT NOT NULL DEFAULT '[]',  -- Vorbelegung: [{firstName, lastName, nickname}] der Hauptperson
  message      TEXT NOT NULL DEFAULT '',
  origin       TEXT NOT NULL,               -- Adresse der Instanz für den Link (Versand läuft auch zeitgesteuert)
  status       TEXT NOT NULL DEFAULT 'queued', -- queued | sending | sent | failed | skipped
  token_hash   TEXT,                        -- erst beim Versand erzeugt
  claim_id     TEXT,
  claim_ms     INTEGER,
  tries        INTEGER NOT NULL DEFAULT 0,
  created_ms   INTEGER NOT NULL,
  sent_ms      INTEGER,
  UNIQUE (con_id, email)
);
CREATE INDEX invites_queue ON invites(status, created_ms);
CREATE INDEX invites_token ON invites(token_hash);

-- Wer keine Einladungen mehr möchte (gilt für alle Cons der Instanz)
CREATE TABLE invite_optout (
  email       TEXT PRIMARY KEY,
  created_ms  INTEGER NOT NULL
);
