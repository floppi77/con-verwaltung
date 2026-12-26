-- Meldungen zu Beiträgen auf der Pinnwand und Datenschutz-Beschwerden (Verwaltung › Pinnwand › Meldungen).
-- Der Auszug hält fest, was gemeldet wurde – auch wenn der Beitrag danach geändert oder gelöscht wird.
CREATE TABLE reports (
  id             TEXT PRIMARY KEY,
  con_id         TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL,                 -- table, chat, dm, market, marketmsg, game, other, privacy
  target_id      TEXT,
  excerpt        TEXT NOT NULL DEFAULT '',
  place          TEXT NOT NULL DEFAULT '',      -- z. B. Spiel des Tisches oder Titel des Angebots
  author_id      TEXT,                          -- Person, deren Beitrag gemeldet wurde (ohne Fremdschlüssel: die Meldung bleibt)
  author_name    TEXT NOT NULL DEFAULT '',
  reason         TEXT NOT NULL,
  text           TEXT NOT NULL DEFAULT '',
  reporter_name  TEXT NOT NULL DEFAULT '',
  reporter_email TEXT NOT NULL DEFAULT '',
  lang           TEXT NOT NULL DEFAULT 'de',
  status         TEXT NOT NULL DEFAULT 'open',  -- open, done
  decision       TEXT NOT NULL DEFAULT '',      -- removed, kept, answered
  statement      TEXT NOT NULL DEFAULT '',
  decided_by     TEXT NOT NULL DEFAULT '',
  created_ms     INTEGER NOT NULL,
  ack_ms         INTEGER,                       -- Eingangsbestätigung per Mail verschickt
  decided_ms     INTEGER
);
CREATE INDEX reports_con ON reports (con_id, status, created_ms);
