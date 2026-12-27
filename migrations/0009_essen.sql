-- Essensabfragen: Orga wählt Tage + Mahlzeiten, Ernährungsformen, Öffnung und Schluss je Mahlzeit. Nur hinzufügend.
CREATE TABLE meal_polls (
  id            TEXT PRIMARY KEY,
  con_id        TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  open_from_ms  INTEGER NOT NULL DEFAULT 0,   -- 0 = sofort offen
  diets         TEXT NOT NULL DEFAULT '',     -- '', 'veg', 'vegan' oder 'veg,vegan'
  note          TEXT NOT NULL DEFAULT '',
  created_ms    INTEGER NOT NULL
);
CREATE TABLE meal_slots (
  id           TEXT PRIMARY KEY,
  poll_id      TEXT NOT NULL REFERENCES meal_polls(id) ON DELETE CASCADE,
  day          TEXT NOT NULL,
  meal         TEXT NOT NULL CHECK (meal IN ('ganztag', 'fruehstueck', 'mittag', 'abend')),  -- ganztag = ganzer Tag (oft wird der Tag bezahlt)
  deadline_ms  INTEGER NOT NULL,
  UNIQUE (poll_id, day, meal)
);
CREATE TABLE meal_entries (
  poll_id     TEXT NOT NULL REFERENCES meal_polls(id) ON DELETE CASCADE,
  person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  diet        TEXT NOT NULL DEFAULT 'normal' CHECK (diet IN ('normal', 'veg', 'vegan')),
  note        TEXT NOT NULL DEFAULT '',
  updated_ms  INTEGER NOT NULL,
  PRIMARY KEY (poll_id, person_id)
);
CREATE TABLE meal_choices (
  slot_id     TEXT NOT NULL REFERENCES meal_slots(id) ON DELETE CASCADE,
  person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  created_ms  INTEGER NOT NULL,
  PRIMARY KEY (slot_id, person_id)
);
CREATE INDEX meal_choices_person ON meal_choices (person_id);
