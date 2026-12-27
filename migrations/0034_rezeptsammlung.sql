-- Rezeptsammlung für alle Cons der Instanz: eigene Rezepte und geänderte bzw. ausgeblendete Vorlagen.
-- Die mitgelieferten Vorlagen stehen im Code (src/data/rezepte.json); eine Zeile mit builtin = 1 überschreibt die Vorlage gleicher id
-- (hidden = 1: ausgeblendet). Zutaten: [{"name","amount","unit","allergens":[…],"maybe":[…],"pantry":bool}], Schritte: ["…"].
CREATE TABLE recipe_library (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT '',
  diet        TEXT NOT NULL CHECK (diet IN ('fleisch', 'vegetarisch', 'vegan')),
  minutes     INTEGER NOT NULL DEFAULT 0,
  base        INTEGER NOT NULL DEFAULT 4,
  items       TEXT NOT NULL DEFAULT '[]',
  steps       TEXT NOT NULL DEFAULT '[]',
  note        TEXT NOT NULL DEFAULT '',
  builtin     INTEGER NOT NULL DEFAULT 0,
  hidden      INTEGER NOT NULL DEFAULT 0,
  created_ms  INTEGER NOT NULL,
  updated_ms  INTEGER NOT NULL
);
-- Rezepte einer Con: Zubereitung, Hinweis und Herkunft (id aus der Rezeptsammlung) – Allergene stehen je Zutat in items.
ALTER TABLE cook_recipes ADD COLUMN steps TEXT NOT NULL DEFAULT '[]';
ALTER TABLE cook_recipes ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE cook_recipes ADD COLUMN source TEXT NOT NULL DEFAULT '';
