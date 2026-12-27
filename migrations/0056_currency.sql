ALTER TABLE registrations ADD COLUMN paid_currency TEXT NOT NULL DEFAULT 'EUR';
ALTER TABLE payment_records ADD COLUMN currency TEXT NOT NULL DEFAULT 'EUR';
-- Sperre ohne personenbezogene Daten, auch nach Storno und Fristablauf.
INSERT OR IGNORE INTO settings(key,value) SELECT 'currency_locked','true'
WHERE EXISTS(SELECT 1 FROM registrations WHERE paid_ms IS NOT NULL OR paid_amount > 0)
 OR EXISTS(SELECT 1 FROM payment_records) OR EXISTS(SELECT 1 FROM invoices);
CREATE TRIGGER currency_paid AFTER UPDATE OF paid_ms,paid_amount ON registrations
WHEN NEW.paid_ms IS NOT NULL OR NEW.paid_amount > 0
BEGIN
 UPDATE registrations SET paid_currency=COALESCE((SELECT json_extract(value,'$') FROM settings WHERE key='currency'),'EUR') WHERE id=NEW.id;
 INSERT INTO settings(key,value) VALUES('currency_locked','true') ON CONFLICT(key) DO NOTHING;
END;
CREATE TRIGGER currency_paid_insert AFTER INSERT ON registrations
WHEN NEW.paid_ms IS NOT NULL OR NEW.paid_amount > 0
BEGIN
 UPDATE registrations SET paid_currency=COALESCE((SELECT json_extract(value,'$') FROM settings WHERE key='currency'),'EUR') WHERE id=NEW.id;
 INSERT INTO settings(key,value) VALUES('currency_locked','true') ON CONFLICT(key) DO NOTHING;
END;
CREATE TRIGGER currency_record AFTER INSERT ON payment_records
BEGIN
 INSERT INTO settings(key,value) VALUES('currency_locked','true') ON CONFLICT(key) DO NOTHING;
END;
CREATE TRIGGER currency_invoice AFTER INSERT ON invoices
BEGIN
 INSERT INTO settings(key,value) VALUES('currency_locked','true') ON CONFLICT(key) DO NOTHING;
END;
