-- Bisherige Zahlungen ohne Rechnung behalten ihre Steuer, wenn sich die Rechnungs-Einstellungen der Con ändern und der Admin das so wählt.
-- id wie registrations.id bzw. payment_records.id. layers: [{ until, groups, inv? }], gilt für Zahlungen bis zum Zeitpunkt until (ms).
CREATE TABLE payment_tax_fixed (id TEXT PRIMARY KEY, con_id TEXT NOT NULL, layers TEXT NOT NULL);
