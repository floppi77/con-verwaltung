-- Bettenzahl je Zimmer: leer = Standard der Zimmerart (z. B. 2), sonst abweichend (z. B. Mehrbettzimmer mit 4 Betten).
ALTER TABLE lodgings ADD COLUMN beds INTEGER;
