-- Programmpunkte der Orga (Pinnwand › Programm): erscheinen in „Infos“, in „Mein Plan“ und im Kalender-Abo.
-- Keine Personendaten. Vorlagen übernehmen sie (verschoben wie die Termine).
CREATE TABLE programme (
  id          TEXT PRIMARY KEY,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  day         TEXT NOT NULL,              -- Con-Tag (YYYY-MM-DD), an dem der Punkt beginnt
  start_ms    INTEGER NOT NULL,
  end_ms      INTEGER NOT NULL,           -- nach start_ms; über Mitternacht erlaubt
  room        TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  created_ms  INTEGER NOT NULL
);
CREATE INDEX programme_con ON programme (con_id, start_ms);

-- Kalender-Abo je Pinnwand-Person: nur der Hash des geheimen Schlüssels (die Adresse kennt nur das Gerät).
-- „Neuen Link erzeugen“ ersetzt die Zeile; gelöscht mit „Pinnwand-Daten löschen“, der Person oder der Con.
CREATE TABLE calendar_keys (
  person_id   TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  con_id      TEXT NOT NULL REFERENCES cons(id) ON DELETE CASCADE,
  key_hash    TEXT NOT NULL UNIQUE,
  created_ms  INTEGER NOT NULL
);
