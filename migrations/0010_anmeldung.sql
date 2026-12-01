-- Phase 9: Con-Anmeldung (rein additiv)

-- Einstellungen der Anmeldung je Con (JSON: offen von/bis, Höchstzahl, Texte, Tagesgäste/Übernachtung, Verpflegung, Preise)
CREATE TABLE reg_settings (
  con_id      TEXT PRIMARY KEY REFERENCES cons(id) ON DELETE CASCADE,
  data        TEXT NOT NULL,
  updated_ms  INTEGER NOT NULL
);

-- Zimmerarten (z. B. „Doppelzimmer“, 2 Betten, 12 Stück) mit Preisen pro Person und Nacht in Cent
CREATE TABLE lodging_types (
  id                 TEXT PRIMARY KEY,
  con_id             TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  short              TEXT NOT NULL,          -- Kürzel für die Zimmernamen, z. B. „DZ“
  beds               INTEGER NOT NULL,
  price_night        INTEGER NOT NULL DEFAULT 0,
  price_night_meals  INTEGER NOT NULL DEFAULT 0,
  sort               INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX lodging_types_con ON lodging_types(con_id, sort);

-- Einzelne Zimmer einer Zimmerart (Anzahl = Zahl der Zeilen); Name frei änderbar, z. B. „Haus B 104“
CREATE TABLE lodgings (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  type_id     TEXT NOT NULL REFERENCES lodging_types(id) ON DELETE CASCADE,
  label       TEXT NOT NULL,
  label_key   TEXT NOT NULL,
  sort        INTEGER NOT NULL DEFAULT 0,
  UNIQUE (con_id, label_key)
);
CREATE INDEX lodgings_type ON lodgings(type_id, sort);

-- Eine Anmeldung (ggf. mit Begleitpersonen). Status, Zahlung und Orga-Bemerkung gelten für die ganze Anmeldung.
CREATE TABLE registrations (
  id              TEXT PRIMARY KEY,
  con_id          TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  ref_no          INTEGER NOT NULL,              -- laufende Nummer je Con (Verwendungszweck)
  email           TEXT NOT NULL,
  token_hash      TEXT NOT NULL,                 -- „Meine Anmeldung“-Link
  status          TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | waitlist | ghost | cancelled
  note            TEXT NOT NULL DEFAULT '',      -- Bemerkung der Teilnehmenden an die Orga
  orga_note       TEXT NOT NULL DEFAULT '',      -- nur für die Orga
  amount          INTEGER NOT NULL DEFAULT 0,    -- berechneter Betrag in Cent
  amount_override INTEGER,                       -- von der Orga festgesetzter Betrag in Cent
  paid_ms         INTEGER,
  paid_amount     INTEGER,
  invite_ok       INTEGER NOT NULL DEFAULT 0,    -- Einwilligung: zu künftigen Cons einladen
  consent_ms      INTEGER NOT NULL,
  created_ms      INTEGER NOT NULL,
  updated_ms      INTEGER NOT NULL,
  status_ms       INTEGER NOT NULL,              -- seit wann im aktuellen Status (z. B. nachgerückt)
  UNIQUE (con_id, ref_no)
);
CREATE INDEX registrations_con ON registrations(con_id, status, created_ms);
CREATE INDEX registrations_email ON registrations(con_id, email);

-- Personen einer Anmeldung
CREATE TABLE registrants (
  id               TEXT PRIMARY KEY,
  registration_id  TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  con_id           TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  sort             INTEGER NOT NULL DEFAULT 0,
  first_name       TEXT NOT NULL,
  last_name        TEXT NOT NULL,
  nickname         TEXT NOT NULL DEFAULT '',
  email            TEXT,
  stay             TEXT NOT NULL,                -- day | night
  days             TEXT NOT NULL DEFAULT '[]',   -- Tagesgast: Tage; Übernachtung: Nächte (Datum des Abends)
  lodging_type_id  TEXT REFERENCES lodging_types(id) ON DELETE SET NULL,
  lodging_id       TEXT REFERENCES lodgings(id) ON DELETE SET NULL,
  meals            INTEGER NOT NULL DEFAULT 0,
  diet             TEXT NOT NULL DEFAULT 'normal', -- normal | veg | vegan
  allergies        TEXT NOT NULL DEFAULT '',
  roommate_wish    TEXT NOT NULL DEFAULT '',
  person_id        TEXT REFERENCES people(id) ON DELETE SET NULL,
  checked_in_ms    INTEGER
);
CREATE INDEX registrants_reg ON registrants(registration_id, sort);
CREATE INDEX registrants_con ON registrants(con_id);
CREATE INDEX registrants_lodging ON registrants(lodging_id);
