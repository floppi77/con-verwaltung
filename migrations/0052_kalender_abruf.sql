-- Wann der Kalender einer Person ihr Abo zuletzt abgerufen hat. Ruft er regelmäßig ab, blendet die Pinnwand
-- die Knöpfe „In den Kalender“ aus (das Abo hält die Termine selbst aktuell).
ALTER TABLE calendar_keys ADD COLUMN fetched_ms INTEGER;
