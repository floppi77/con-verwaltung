-- Nur hinzufügend.
-- Tägliche Sicherung in der Datenbank selbst (die letzten 7 Tage), siehe src/sicherung.ts. data = JSON-Liste von Zeilen, je Zeile eine Liste in der Reihenfolge von cols.
CREATE TABLE backups (
  id          TEXT PRIMARY KEY,
  created_ms  INTEGER NOT NULL,
  kind        TEXT NOT NULL,              -- auto | hand | vorher (vor dem Zurückspielen) | datei (hochgeladen)
  version     TEXT NOT NULL DEFAULT '',
  bytes       INTEGER NOT NULL DEFAULT 0,
  row_count   INTEGER NOT NULL DEFAULT 0,
  ready       INTEGER NOT NULL DEFAULT 1  -- 0 = wird gerade hochgeladen
);
CREATE TABLE backup_parts (
  backup_id  TEXT NOT NULL REFERENCES backups(id) ON DELETE CASCADE,
  tbl        TEXT NOT NULL,
  n          INTEGER NOT NULL,
  cols       TEXT NOT NULL,               -- JSON: Spaltennamen
  data       TEXT NOT NULL,
  PRIMARY KEY (backup_id, tbl, n)
);
-- Papierkorb: von der Orga gelöschte Anmeldungen, 30 Tage. Wer sich selbst löscht, landet hier nicht.
CREATE TABLE trash (
  id          TEXT PRIMARY KEY,           -- ID der Anmeldung
  con_id      TEXT NOT NULL,
  label       TEXT NOT NULL,              -- Nummer und Name für die Liste
  data        TEXT NOT NULL,              -- JSON: Zeilen je Tabelle
  deleted_ms  INTEGER NOT NULL,
  deleted_by  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX trash_con ON trash (con_id, deleted_ms);
-- Auf Wunsch gelöschte Daten (nur die ID): Das Zurückspielen einer Sicherung holt sie nicht wieder hervor.
CREATE TABLE erased (id TEXT PRIMARY KEY, at_ms INTEGER NOT NULL);
-- Störungen: Fehler im Browser und in automatischen Aufgaben, ohne personenbezogene Angaben. Siehe src/stoerungen.ts.
CREATE TABLE incidents (
  id        TEXT PRIMARY KEY,             -- Prüfsumme aus Art, Ort und Meldung: gleiche Fehler zählen hoch
  kind      TEXT NOT NULL,                -- browser | aufgabe
  place     TEXT NOT NULL,
  message   TEXT NOT NULL,
  version   TEXT NOT NULL DEFAULT '',
  device    TEXT NOT NULL DEFAULT '',     -- z. B. „Safari, Handy“
  n         INTEGER NOT NULL DEFAULT 1,
  first_ms  INTEGER NOT NULL,
  last_ms   INTEGER NOT NULL,
  done_ms   INTEGER                       -- als erledigt abgehakt; tritt der Fehler wieder auf, ist er wieder offen
);
