-- Rechnungen (Modul „Rechnungen“): jede ausgestellte Rechnung ist ein unveränderlicher Schnappschuss (Aussteller, Empfänger,
-- Positionen, Steuer, Summen, Texte). Korrektur nur durch Stornorechnung (kind = 'cancellation') und neue Rechnung.
-- Bewusst ohne Fremdschlüssel auf cons/registrations: Rechnungen bleiben beim Löschen von Anmeldungen, „Daten nach der Con“
-- und beim Löschen einer Con erhalten (Aufbewahrungspflicht); nur ein Admin löscht sie danach (wie payment_records).
CREATE TABLE invoices (
  id            TEXT PRIMARY KEY,
  con_id        TEXT NOT NULL,
  con_name      TEXT NOT NULL,
  registration_id TEXT,
  number        TEXT NOT NULL,                 -- z. B. RE-2026-0001 (Vorsilbe laut Einstellung + laufende Nummer je Jahr)
  year          INTEGER NOT NULL,
  seq           INTEGER NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'invoice' CHECK (kind IN ('invoice', 'cancellation')),
  cancels_id    TEXT,                          -- Stornorechnung: die stornierte Rechnung
  cancelled_by  TEXT,                          -- Rechnung: ihre Stornorechnung (dann nicht mehr gültig)
  variant       TEXT NOT NULL DEFAULT 'de' CHECK (variant IN ('de', 'en-GB', 'en-US')),
  issued_ms     INTEGER NOT NULL,
  total         INTEGER NOT NULL,              -- Cent, brutto (Stornorechnung: negativ)
  recipient     TEXT NOT NULL DEFAULT '',      -- Name für Listen
  data          TEXT NOT NULL,                 -- JSON-Schnappschuss
  sent_ms       INTEGER,
  sent_to       TEXT,
  created_ms    INTEGER NOT NULL
);
CREATE UNIQUE INDEX invoices_number ON invoices (number);
CREATE INDEX invoices_con ON invoices (con_id, issued_ms);
CREATE INDEX invoices_registration ON invoices (registration_id);
-- höchstens eine gültige (nicht stornierte) Rechnung je Anmeldung – auch bei gleichzeitigen Aufrufen und der späteren Automatik
CREATE UNIQUE INDEX invoices_active ON invoices (registration_id) WHERE kind = 'invoice' AND cancelled_by IS NULL AND registration_id IS NOT NULL;
-- Laufende Nummer je Jahr (fortlaufend, ohne Lücken: wird in derselben Abfolge wie die Rechnung angelegt)
CREATE TABLE invoice_counters (
  year  INTEGER PRIMARY KEY,
  last  INTEGER NOT NULL
);
-- Rechnungsadresse der Anmeldung (freiwillig; JSON: name, company, address, vatId, reference). Wird mit den übrigen Angaben
-- der Anmeldung gelöscht („Daten nach der Con“); die ausgestellte Rechnung selbst bleibt (Aufbewahrungspflicht).
ALTER TABLE registrations ADD COLUMN billing TEXT NOT NULL DEFAULT '';
