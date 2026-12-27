-- Textbausteine für Rundmails und Einladungen (für die ganze Instanz, wiederverwendbar bei der nächsten Con).
CREATE TABLE text_templates (
  id          TEXT    PRIMARY KEY,
  kind        TEXT    NOT NULL,            -- rundmail | einladung
  name        TEXT    NOT NULL,
  subject     TEXT    NOT NULL DEFAULT '',
  body        TEXT    NOT NULL,
  created_ms  INTEGER NOT NULL,
  updated_ms  INTEGER NOT NULL
);
CREATE UNIQUE INDEX text_templates_name ON text_templates (kind, name COLLATE NOCASE);

-- Einladungen mit eigenem Betreff und vollständigem Text (leer = alte Einladungen mit festem Rahmen)
ALTER TABLE invites ADD COLUMN subject TEXT NOT NULL DEFAULT '';
