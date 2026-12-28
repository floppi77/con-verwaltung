-- Margenbesteuerung für Reiseleistungen (§ 25 UStG, in Österreich § 23 UStG). Nur hinzufügend.
-- expenses.travel: Teil des Betrags (Cent), der für Übernachtungsgäste eingekauft wurde (Reisevorleistung). Daraus gibt es keine Vorsteuer.
ALTER TABLE expenses ADD COLUMN travel INTEGER NOT NULL DEFAULT 0 CHECK (travel >= 0 AND travel <= amount);
-- margin_records: Preis und Einkaufskosten je Person einer gelöschten Anmeldung, ohne Namen – die Abrechnung der Marge bleibt so nachvollziehbar.
CREATE TABLE margin_records (
  id      TEXT PRIMARY KEY NOT NULL,
  con_id  TEXT NOT NULL,
  data    TEXT NOT NULL
);
CREATE INDEX margin_records_con ON margin_records (con_id);
