-- Mehrere Admins: Benutzername + Passwort, je eigene Zwei-Faktor-Anmeldung.
-- Der erste Admin (owner = 1) lädt weitere ein (Einladungslink, nur Prüfwert gespeichert) und entfernt sie.
-- Die alte Tabelle „admin“ (genau eine Zeile) bleibt unverändert stehen, wird aber nicht mehr benutzt.
CREATE TABLE admins (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  username        TEXT    NOT NULL COLLATE NOCASE UNIQUE,
  owner           INTEGER NOT NULL DEFAULT 0,
  pw_hash         TEXT    NOT NULL DEFAULT '',
  pw_salt         TEXT    NOT NULL DEFAULT '',
  iterations      INTEGER NOT NULL DEFAULT 0,
  totp_secret     TEXT    NOT NULL DEFAULT '',
  totp_pending    TEXT    NOT NULL DEFAULT '',
  totp_last       INTEGER NOT NULL DEFAULT 0,
  totp_recovery   TEXT    NOT NULL DEFAULT '',
  invite_hash     TEXT    NOT NULL DEFAULT '',
  invite_expires  INTEGER NOT NULL DEFAULT 0,
  created_ms      INTEGER NOT NULL,
  created_by      INTEGER,
  last_login_ms   INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX admins_one_owner ON admins (owner) WHERE owner = 1;

-- bisherigen Admin übernehmen (Benutzername „admin“, später änderbar)
INSERT INTO admins (id, username, owner, pw_hash, pw_salt, iterations, totp_secret, totp_pending, totp_last, totp_recovery, created_ms)
  SELECT 1, 'admin', 1, pw_hash, pw_salt, iterations, totp_secret, totp_pending, totp_last, totp_recovery, created_ms FROM admin WHERE id = 1;

-- Anmeldungen gehören zu einem Admin
ALTER TABLE sessions ADD COLUMN admin_id INTEGER;
UPDATE sessions SET admin_id = 1 WHERE kind = 'admin';
