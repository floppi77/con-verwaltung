-- Rückfragen zum Essen auf der Pinnwand: was eine Antwort für die Küche bedeutet. Nur hinzufügend.
-- meal_polls.kind: '' = noch nicht festgelegt (zählt wie vor dem Update), 'mit' = Wer isst mit?, 'statt' = etwas anderes stattdessen, 'extra' = zusätzlich.
ALTER TABLE meal_polls ADD COLUMN kind TEXT NOT NULL DEFAULT '' CHECK (kind IN ('', 'mit', 'statt', 'extra'));
-- registrants.meal_answers_at: {"<slot_id>": Zeitpunkt} – wann jemand die Essensfrage der Anmeldung beantwortet hat (fehlt = vor dem Update).
ALTER TABLE registrants ADD COLUMN meal_answers_at TEXT NOT NULL DEFAULT '{}';
-- Ausdrückliche Absagen je Mahlzeit (Gegenstück zu meal_choices). Keine Zeile in beiden = keine Antwort.
CREATE TABLE meal_refusals (
  slot_id     TEXT NOT NULL REFERENCES meal_slots(id) ON DELETE CASCADE,
  person_id   TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  created_ms  INTEGER NOT NULL,
  PRIMARY KEY (slot_id, person_id)
);
CREATE INDEX meal_refusals_person ON meal_refusals (person_id);
-- Bisherige Antworten: Wer vor dem Schluss geantwortet und eine Mahlzeit nicht gewählt hat, hat sie abgesagt.
INSERT INTO meal_refusals (slot_id, person_id, created_ms)
  SELECT s.id, e.person_id, e.updated_ms FROM meal_entries e JOIN meal_polls m ON m.id = e.poll_id AND m.signup = 0 JOIN meal_slots s ON s.poll_id = e.poll_id
  WHERE e.updated_ms < s.deadline_ms AND NOT EXISTS (SELECT 1 FROM meal_choices c WHERE c.slot_id = s.id AND c.person_id = e.person_id);
