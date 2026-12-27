-- Einwilligungen „zu künftigen Cons einladen“ überleben das Löschen einer Con:
-- Vor dem Löschen kommen Hauptanmeldende mit Einwilligung (Name, E-Mail) hierher; Abmelden entfernt sie wieder.
CREATE TABLE invite_contacts (
  email       TEXT PRIMARY KEY,
  first_name  TEXT NOT NULL DEFAULT '',
  last_name   TEXT NOT NULL DEFAULT '',
  nickname    TEXT NOT NULL DEFAULT '',
  source_con  TEXT NOT NULL DEFAULT '',   -- Name der Con, bei der zuletzt eingewilligt wurde
  consent_ms  INTEGER NOT NULL,
  updated_ms  INTEGER NOT NULL
);
