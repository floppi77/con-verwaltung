-- Modul „Protokoll“: wer hat wann was geändert (Admins, Orga-Links, System). Rein additiv.
CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ms          INTEGER NOT NULL,
  actor_kind  TEXT    NOT NULL,              -- admin | orga | system
  actor       TEXT    NOT NULL,              -- Benutzername, Name des Orga-Links oder „System“
  con_id      TEXT,                          -- ohne Fremdschlüssel: Einträge überleben das Löschen der Con
  con_name    TEXT    NOT NULL DEFAULT '',
  area        TEXT    NOT NULL,              -- Bereich, z. B. „Anmeldung“
  action      TEXT    NOT NULL,              -- was, z. B. „Einstellungen gespeichert“
  detail      TEXT    NOT NULL DEFAULT ''    -- Änderungen im Einzelnen (nie Passwörter, Codes, Zugangsdaten)
);
CREATE INDEX audit_log_ms ON audit_log(ms);
CREATE INDEX audit_log_con ON audit_log(con_id, ms);

-- Orga-Sitzung merkt sich den Namen ihres Orga-Links (für „wer“ im Protokoll)
ALTER TABLE sessions ADD COLUMN label TEXT;
