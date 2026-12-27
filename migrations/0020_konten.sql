-- Teilnehmer-Konten: Benutzername + Passwort (optional Zwei-Faktor), über alle Cons hinweg.
-- Entstehen, sobald eine Anmeldung bestätigt und bezahlt ist (Zugangs-Mail mit „Passwort festlegen“-Link).
CREATE TABLE accounts (
  id             TEXT    PRIMARY KEY,
  username       TEXT    NOT NULL COLLATE NOCASE UNIQUE,
  first_name     TEXT    NOT NULL,
  last_name      TEXT    NOT NULL DEFAULT '',
  nickname       TEXT    NOT NULL DEFAULT '',
  email          TEXT    NOT NULL,
  match_key      TEXT    NOT NULL,              -- E-Mail|Vorname|Nachname (normalisiert): dieselbe Person bei der nächsten Con
  pw_hash        TEXT    NOT NULL DEFAULT '',
  pw_salt        TEXT    NOT NULL DEFAULT '',
  iterations     INTEGER NOT NULL DEFAULT 0,
  totp_secret    TEXT    NOT NULL DEFAULT '',
  totp_pending   TEXT    NOT NULL DEFAULT '',
  totp_last      INTEGER NOT NULL DEFAULT 0,
  totp_recovery  TEXT    NOT NULL DEFAULT '',
  setup_hash     TEXT    NOT NULL DEFAULT '',   -- „Passwort festlegen“-Link (nur Prüfwert), einmal gültig
  setup_expires  INTEGER NOT NULL DEFAULT 0,
  created_ms     INTEGER NOT NULL,
  last_login_ms  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX accounts_match ON accounts (match_key);
CREATE INDEX accounts_setup ON accounts (setup_hash);

-- Anmeldung eines Geräts (für alle Cons); pending = 1: Passwort stimmt, Zwei-Faktor muss noch eingerichtet werden
CREATE TABLE account_sessions (
  token_hash  TEXT    PRIMARY KEY,
  account_id  TEXT    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  pending     INTEGER NOT NULL DEFAULT 0,
  created_ms  INTEGER NOT NULL,
  last_ms     INTEGER NOT NULL
);
CREATE INDEX account_sessions_account ON account_sessions (account_id);

-- Pinnwand-Person einer Con gehört zu einem Konto; angemeldete Person ebenso
ALTER TABLE people ADD COLUMN account_id TEXT;
CREATE INDEX people_account ON people (account_id);
ALTER TABLE registrants ADD COLUMN account_id TEXT;

-- Zugangs-Mail verschickt (NULL = noch fällig, sobald bestätigt + bezahlt). Bestand, der heute schon bestätigt + bezahlt ist:
-- 1 = nicht automatisch nachschicken (die Orga löst es bewusst aus: „Zugang an alle Bezahlten schicken“).
ALTER TABLE registrations ADD COLUMN access_sent_ms INTEGER;
UPDATE registrations SET access_sent_ms = 1 WHERE status = 'confirmed' AND (paid_ms IS NOT NULL OR COALESCE(amount_override, amount) = 0);
