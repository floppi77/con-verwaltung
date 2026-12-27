-- Abgleich mit dem Kontoauszug: welche Zeile eines Auszugs schon als Zahlung verbucht ist – damit derselbe Auszug, zweimal eingelesen, nichts doppelt bucht.
-- Vom Auszug selbst wird nichts gespeichert: key ist ein SHA-256 der Zeile (im Browser gebildet), dazu Betrag und Tag.
CREATE TABLE bank_bookings (
  key             TEXT PRIMARY KEY,
  con_id          TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  amount          INTEGER NOT NULL CHECK (amount > 0),
  day             TEXT NOT NULL,
  created_ms      INTEGER NOT NULL
);
CREATE INDEX bank_bookings_reg ON bank_bookings(registration_id);
