-- Anmeldenummern werden nie neu vergeben: höchste je gelöschte Nummer merken (sonst träfe eine späte Zahlung die falsche Person).
ALTER TABLE cons ADD COLUMN last_ref INTEGER NOT NULL DEFAULT 0;
UPDATE cons SET last_ref = COALESCE((SELECT MAX(json_extract(t.data, '$.registrations[0].ref_no')) FROM trash t WHERE t.con_id = cons.id), 0);
CREATE TRIGGER registrations_last_ref AFTER DELETE ON registrations BEGIN
  UPDATE cons SET last_ref = MAX(last_ref, OLD.ref_no) WHERE id = OLD.con_id;
END;
-- Wer einen Platz an einem Tisch hat (auch über Folgetisch, Orga oder Nachrücken), sucht für diese Zeit keine Runde mehr.
CREATE TRIGGER seats_found_insert AFTER INSERT ON seats WHEN NEW.kind = 'player' BEGIN
  DELETE FROM runde_gesucht WHERE person_id = NEW.person_id AND EXISTS (SELECT 1 FROM game_tables t WHERE t.id = NEW.table_id AND from_ms <= t.start_ms AND until_ms > t.start_ms);
END;
CREATE TRIGGER seats_found_update AFTER UPDATE OF kind ON seats WHEN NEW.kind = 'player' AND OLD.kind != 'player' BEGIN
  DELETE FROM runde_gesucht WHERE person_id = NEW.person_id AND EXISTS (SELECT 1 FROM game_tables t WHERE t.id = NEW.table_id AND from_ms <= t.start_ms AND until_ms > t.start_ms);
END;
-- Aufteilung einer Zahlung auf zwei Steuersätze (Übernachtung/Tagesgast): vor dem Löschen der Anmeldedaten festgehalten, danach nicht mehr zu berechnen.
CREATE TABLE payment_tax (id TEXT PRIMARY KEY, con_id TEXT NOT NULL, groups TEXT NOT NULL);
-- Küchen-Link: nur zum Lesen der Essensseite einer Con, bis zu deren Ende. names = 1: mit Namen; 0: der Server liefert keine Namen.
CREATE TABLE kitchen_keys (
  key_hash    TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  label       TEXT NOT NULL DEFAULT '',
  names       INTEGER NOT NULL DEFAULT 0,
  created_ms  INTEGER NOT NULL,
  last_ms     INTEGER,
  key_enc     TEXT
);
CREATE INDEX kitchen_keys_con ON kitchen_keys(con_id);
