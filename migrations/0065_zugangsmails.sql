-- Nur hinzufügend.
-- Zugangs-Mail je Person: sent_ms = verschickt, sonst Zahl der Fehlversuche und frühester nächster Versuch. Ohne Zeile: noch nicht versucht.
-- registrations.access_sent_ms bleibt der Vermerk je Anmeldung (NULL = es ist noch etwas zu verschicken).
CREATE TABLE access_mails (
  registrant_id    TEXT PRIMARY KEY,
  registration_id  TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  sent_ms          INTEGER,
  tries            INTEGER NOT NULL DEFAULT 0,
  next_ms          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX access_mails_reg ON access_mails (registration_id);
-- Bestand: Wessen Anmeldung ihre Zugangs-Mail schon hat, bekommt sie nicht noch einmal (1 = von vor den Konten, 2 = gelöscht)
INSERT INTO access_mails (registrant_id, registration_id, sent_ms)
  SELECT r.id, g.id, g.access_sent_ms FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE g.access_sent_ms > 2;
