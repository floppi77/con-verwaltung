-- Selbstversorger-Cons (Schalter in den Con-Einstellungen: selfCater, Art je Mahlzeit: mealModes, Hinweise: mealNotes).
-- Wer kocht oder bestellt mit – aus der Pinnwand-Essensabfrage (who = 'p:<people.id>'), der Essensfrage bei der Anmeldung
-- ('r:<registrants.id>') oder von der Orga eingeteilt (Kochteam, 'o:<uuid>', team = 1).
CREATE TABLE cook_entries (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  day         TEXT NOT NULL,
  meal        TEXT NOT NULL CHECK (meal IN ('fruehstueck', 'mittag', 'abend')),
  kind        TEXT NOT NULL CHECK (kind IN ('kochen', 'bestellen')),
  who         TEXT NOT NULL,
  name        TEXT NOT NULL,
  text        TEXT NOT NULL DEFAULT '',   -- Gericht bzw. Bestellwunsch
  team        INTEGER NOT NULL DEFAULT 0, -- 1 = Kochteam, von der Orga eingeteilt
  created_ms  INTEGER NOT NULL,
  UNIQUE (con_id, day, meal, kind, who)
);
CREATE INDEX cook_entries_con ON cook_entries (con_id, day, meal);
-- Rezepte je Mahlzeit (Grundmenge für base Personen, hochgerechnet auf die Mitessenden) und die allgemeine Einkaufsliste (day = '').
CREATE TABLE cook_recipes (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  day         TEXT NOT NULL DEFAULT '',
  meal        TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL,
  base        INTEGER NOT NULL DEFAULT 4,           -- Rezept für 1–4 Personen; 0 = feste Menge (allgemeine Liste)
  target      TEXT NOT NULL DEFAULT 'alle',         -- alle | normal | veg | vegan | vegveg (vegetarisch + vegan)
  items       TEXT NOT NULL DEFAULT '[]',           -- [{"name":"Nudeln","amount":125,"unit":"g"}]
  sort        INTEGER NOT NULL DEFAULT 0,
  created_ms  INTEGER NOT NULL
);
CREATE INDEX cook_recipes_con ON cook_recipes (con_id, day, meal);
