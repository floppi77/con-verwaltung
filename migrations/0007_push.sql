-- Push-Benachrichtigungen: Abos je Anmeldung (person_sessions). Abmelden, PIN-Wechsel oder Orga-PIN-Reset beenden
-- die Anmeldung – damit endet auch der Push an dieses Gerät. Nur hinzufügend.
CREATE TABLE push_subs (
  endpoint     TEXT NOT NULL,
  token_hash   TEXT NOT NULL REFERENCES person_sessions(token_hash) ON DELETE CASCADE,
  person_id    TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  con_id       TEXT NOT NULL,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  created_ms   INTEGER NOT NULL,
  PRIMARY KEY (endpoint, token_hash)
);
CREATE INDEX push_subs_person ON push_subs (person_id);
