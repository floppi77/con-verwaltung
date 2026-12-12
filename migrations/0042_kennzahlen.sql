-- Kennzahlen einer Con (Plan 12a): nur Zahlen, keine Personen. Ohne Fremdschlüssel – sie bleiben, auch wenn die Con gelöscht wird,
-- bis ein Admin sie löscht. Zwei Teile, jeder gesichert, solange seine Quelle noch da ist (vor dem Löschen der Anmelde- bzw. Pinnwand-Daten).
CREATE TABLE con_kennzahlen (
  con_id      TEXT    PRIMARY KEY,
  con_name    TEXT    NOT NULL,
  slug        TEXT    NOT NULL,
  first_day   TEXT    NOT NULL,
  last_day    TEXT    NOT NULL,
  time_zone   TEXT    NOT NULL DEFAULT 'Europe/Berlin',
  regs        TEXT,              -- JSON (v: 1): Anmelde-Kennzahlen
  regs_ms     INTEGER,
  board       TEXT,              -- JSON (v: 1): Tische, Plätze, Spiele, Wartelisten, Räume
  board_ms    INTEGER,
  updated_ms  INTEGER NOT NULL
);
