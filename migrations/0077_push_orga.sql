-- Push an Orga und Admins (neue Meldungen): Geräte je Anmeldung an der Verwaltung. Abmelden, Passwortwechsel, entfernter Admin
-- oder gesperrter Orga-Link löschen die Sitzung – damit endet auch der Push an dieses Gerät. Nur hinzufügend.
CREATE TABLE staff_push (
  endpoint     TEXT NOT NULL,
  token_hash   TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  created_ms   INTEGER NOT NULL,
  PRIMARY KEY (endpoint, token_hash)
);
CREATE INDEX staff_push_token ON staff_push (token_hash);
