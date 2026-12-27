-- Zimmerart: „Belegung“ (beds, Standard: so viele Personen plant die Anmeldung und die automatische Zuordnung ein)
-- und „Betten“ (max_beds, höchstens; leer = wie die Belegung). Von Hand darf die Orga bis zur Bettenzahl belegen,
-- z. B. 5-Bett-Zimmer, die normalerweise nur mit 2 belegt werden. lodgings.beds bleibt die Bettenzahl eines einzelnen Zimmers (abweichend).
ALTER TABLE lodging_types ADD COLUMN max_beds INTEGER;
