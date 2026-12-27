-- Interesse an mitgebrachten Spielen („würde ich gern spielen“), je Spieltitel und Person.
-- Für die Heatmap in der Spieleliste. Darf: bestätigt angemeldet und bezahlt (ohne Anmeldung: alle auf der Pinnwand).
CREATE TABLE game_interest (
  con_id      TEXT    NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  title_key   TEXT    NOT NULL,
  person_id   TEXT    NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  created_ms  INTEGER NOT NULL,
  PRIMARY KEY (con_id, title_key, person_id)
);
CREATE INDEX game_interest_person ON game_interest (person_id);
