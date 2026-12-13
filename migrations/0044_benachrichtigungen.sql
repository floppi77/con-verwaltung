-- Benachrichtigungen je Person (0.53): Favoriten (neuer Tisch, Platz frei) und Erinnerung vor eigenen Partien.
-- Standard: alles aus (Nachrücken, Mitteilungen und Essensabfragen bleiben wie bisher). Nur hinzufügend.
CREATE TABLE notify_prefs (
  person_id   TEXT    PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  con_id      TEXT    NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  fav_new     INTEGER NOT NULL DEFAULT 0,
  fav_free    INTEGER NOT NULL DEFAULT 0,
  remind_min  INTEGER NOT NULL DEFAULT 0 CHECK (remind_min IN (0, 30, 60)),
  updated_ms  INTEGER NOT NULL
);
CREATE INDEX notify_prefs_con ON notify_prefs (con_id);
