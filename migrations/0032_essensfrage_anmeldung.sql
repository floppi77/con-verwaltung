-- Essensfrage bei der Anmeldung (angelegt unter Con › Essensplan):
-- meal_polls.signup = 1: wird bei der Anmeldung als Pflichtfrage gestellt, erscheint nicht auf der Pinnwand.
-- meal_polls.edit_until_ms: bis dahin dürfen Teilnehmende ihre Antwort ändern (NULL = nur die Orga).
-- registrants.meal_answers: {"<slot_id>": true|false} – Antworten je Person (fehlt = nicht gefragt).
ALTER TABLE meal_polls ADD COLUMN signup INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meal_polls ADD COLUMN edit_until_ms INTEGER;
ALTER TABLE registrants ADD COLUMN meal_answers TEXT NOT NULL DEFAULT '{}';
