-- Wer aus einer Anmeldung mit wem in ein Zimmer möchte: 0 = egal, 1 bis 6 = Zimmer A bis F innerhalb derselben Anmeldung
-- (gleiche Zahl = zusammen, verschiedene Zahlen = getrennt). Berücksichtigt die automatische Zimmervergabe.
ALTER TABLE registrants ADD COLUMN room_group INTEGER NOT NULL DEFAULT 0;
