-- Pinnwand-Personen mit Vor- und Nachnamen: der angezeigte Name wird daraus gebildet („Anna Al.“).
-- Ältere Personen behalten ihren Namen; Personen aus einer Anmeldung bekommen Vor- und Nachnamen von dort.
ALTER TABLE people ADD COLUMN first_name TEXT NOT NULL DEFAULT '';
ALTER TABLE people ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
UPDATE people SET
  first_name = COALESCE((SELECT r.first_name FROM registrants r WHERE r.person_id = people.id LIMIT 1), ''),
  last_name = COALESCE((SELECT r.last_name FROM registrants r WHERE r.person_id = people.id LIMIT 1), '')
WHERE EXISTS (SELECT 1 FROM registrants r WHERE r.person_id = people.id);
