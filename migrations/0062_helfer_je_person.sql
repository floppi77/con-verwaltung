-- „Helfer, ohne Kosten“ gilt je Person statt nur für die ganze Anmeldung.
-- registrants.helper: diese Person zahlt nichts. registrations.helper bleibt und heißt jetzt: alle Personen der Anmeldung sind Helfer.
-- registrations.waived: was die Helfer sonst gezahlt hätten (Vergleichswert in der Finanzübersicht); amount ist nur noch der Betrag der übrigen Personen.
ALTER TABLE registrants ADD COLUMN helper INTEGER NOT NULL DEFAULT 0;
ALTER TABLE registrations ADD COLUMN waived INTEGER NOT NULL DEFAULT 0;
UPDATE registrants SET helper = 1 WHERE registration_id IN (SELECT id FROM registrations WHERE helper = 1);
-- bisher: regulärer Betrag in amount, dazu amount_override = 0
UPDATE registrations SET waived = amount, amount = 0, amount_override = NULL WHERE helper = 1 AND COALESCE(amount_override, 0) = 0;
