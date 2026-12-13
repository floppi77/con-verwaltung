-- Raumplan (0.56, Plan 7 Stufe 2): Bild je Raum und Position je Tisch (Anteil 0–1 von Breite/Höhe; NULL = nicht platziert).
-- Ohne Fremdschlüssel auf rooms: die Raumliste wird beim Speichern neu geschrieben (gleiche ids); verwaiste Bilder löscht die App.
ALTER TABLE table_spots ADD COLUMN x REAL;
ALTER TABLE table_spots ADD COLUMN y REAL;
CREATE TABLE room_plans (
  con_id  TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL,
  image   BLOB NOT NULL,
  type    TEXT NOT NULL,
  w       INTEGER NOT NULL,
  h       INTEGER NOT NULL,
  rev     INTEGER NOT NULL,
  PRIMARY KEY (con_id, room_id)
);
