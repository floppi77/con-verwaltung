-- Gewählter Zahlungsweg (nur wichtig, wenn es für einen Weg Rabatt gibt): steht wie der Tarif bei jeder Person, damit Rechnung,
-- Steuersätze und Auswertungen denselben Betrag rechnen. Leer = keiner gewählt, normaler Preis. Nur hinzufügend.
ALTER TABLE registrants ADD COLUMN pay_way TEXT NOT NULL DEFAULT '';
