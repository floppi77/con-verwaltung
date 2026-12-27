-- Rundmail der Orga an angemeldete Teilnehmende. Rein additiv.
-- Versand über eine Warteschlange (Mail-Relay ca. 100 Mails am Tag), Platzhalter werden erst beim Versand gefüllt.
CREATE TABLE mailings (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  subject     TEXT NOT NULL,
  body        TEXT NOT NULL,
  audience    TEXT NOT NULL,              -- confirmed | waitlist | all | unpaid
  origin      TEXT NOT NULL DEFAULT '',
  created_ms  INTEGER NOT NULL
);
CREATE TABLE mailing_recipients (
  id               TEXT PRIMARY KEY,
  mailing_id       TEXT NOT NULL REFERENCES mailings(id) ON DELETE CASCADE,
  con_id           TEXT NOT NULL,
  registration_id  TEXT,
  email            TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'queued',   -- queued | sending | sent | failed | skipped
  claim_id         TEXT,
  claim_ms         INTEGER,
  tries            INTEGER NOT NULL DEFAULT 0,
  created_ms       INTEGER NOT NULL,
  sent_ms          INTEGER,
  UNIQUE (mailing_id, email)
);
CREATE INDEX mailing_recipients_queue ON mailing_recipients (status, created_ms);
CREATE INDEX mailings_con ON mailings (con_id, created_ms);
