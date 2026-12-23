-- Einnahmenüberschussrechnung und Export für die Buchhaltung.
-- expenses.tax: im Betrag enthaltene Umsatzsteuer (Cent), die als Vorsteuer gilt. 0 = nicht angegeben, dann zählt der ganze Betrag als Ausgabe.
ALTER TABLE expenses ADD COLUMN tax INTEGER NOT NULL DEFAULT 0 CHECK (tax >= 0 AND tax < amount);
-- con_kennzahlen.tax: Steuersätze der Con ({"mode":"none"} oder {"mode":"rate","rate":19,"night":7,"day":19}) – damit sie nach dem Löschen der Con bekannt bleiben.
ALTER TABLE con_kennzahlen ADD COLUMN tax TEXT;
