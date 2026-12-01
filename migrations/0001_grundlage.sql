-- Phase 1: Einrichtung, Super-Admin, Sitzungen, Sperren, Cons.
-- Weitere Tabellen (Räume, Tische, Personen, Nachrichten, Essen, Push) folgen mit eigenen Migrationen.

-- Einstellungen der Instanz (Schlüssel/Wert, Werte als JSON-Text)
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Genau ein Super-Admin je Instanz (legt Cons an). Passwort als PBKDF2-SHA256.
CREATE TABLE admin (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  pw_hash     TEXT    NOT NULL,
  pw_salt     TEXT    NOT NULL,
  iterations  INTEGER NOT NULL,
  created_ms  INTEGER NOT NULL
);

-- Anmeldungen. Gespeichert wird nur der SHA-256 des Tokens.
CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  kind        TEXT    NOT NULL,           -- 'admin' (später auch 'orga')
  con_id      TEXT,
  expires_ms  INTEGER NOT NULL,
  created_ms  INTEGER NOT NULL
);
CREATE INDEX sessions_expires ON sessions (expires_ms);

-- Fehlversuche und Sperren (Einrichtungscode, Admin-Passwort, später PINs)
CREATE TABLE lockouts (
  key           TEXT PRIMARY KEY,
  fails         INTEGER NOT NULL,
  locked_until  INTEGER NOT NULL DEFAULT 0,
  last_ms       INTEGER NOT NULL
);

-- Cons. Zeiten als lokale Uhrzeit der Con (time_zone), Tage als JJJJ-MM-TT.
CREATE TABLE cons (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,         -- Adresse, z. B. vps-2027
  name        TEXT NOT NULL,
  subtitle    TEXT NOT NULL DEFAULT '',
  first_day   TEXT NOT NULL,
  last_day    TEXT NOT NULL,
  start_time  TEXT NOT NULL,                -- Beginn am ersten Tag, HH:MM
  end_time    TEXT NOT NULL,                -- Ende am letzten Tag, HH:MM
  time_zone   TEXT NOT NULL DEFAULT 'Europe/Berlin',
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  settings    TEXT NOT NULL DEFAULT '{}',   -- weitere Con-Einstellungen als JSON
  created_ms  INTEGER NOT NULL
);
