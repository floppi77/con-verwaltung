-- Nur hinzufügend.
-- Datenauskunft „Sofort automatisch“: War der Mailversand gestört, holt der Zeitplan sie nach (höchstens vier Versuche), in der Sprache der Anfrage.
ALTER TABLE data_requests ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE data_requests ADD COLUMN lang TEXT NOT NULL DEFAULT '';
