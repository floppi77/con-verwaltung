-- Nur hinzufügend.
-- registrations.wait_sort: von Hand gewählter Platz auf der Warteliste (Sortierwert wie created_ms). NULL = nach dem Zeitpunkt der Anmeldung.
ALTER TABLE registrations ADD COLUMN wait_sort REAL;
