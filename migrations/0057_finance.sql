ALTER TABLE invoices ADD COLUMN advance_for TEXT;
CREATE UNIQUE INDEX invoices_advance ON invoices(advance_for) WHERE kind='invoice' AND cancelled_by IS NULL;
CREATE TABLE invoice_files (
 invoice_id TEXT PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
 pdf BLOB NOT NULL, sha256 TEXT NOT NULL, code TEXT NOT NULL, archived_ms INTEGER NOT NULL
);
CREATE TRIGGER invoice_files_fixed BEFORE UPDATE ON invoice_files
BEGIN
 SELECT RAISE(ABORT,'immutable invoice');
END;
CREATE TABLE finance_holds (con_id TEXT PRIMARY KEY, created_ms INTEGER NOT NULL);
-- Übergabe der Buchungsdetails an die Trigger innerhalb desselben D1-Batches.
ALTER TABLE registrations ADD COLUMN booking_details TEXT;
CREATE TABLE payment_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, con_id TEXT NOT NULL, registration_id TEXT NOT NULL,
 recorded_ms INTEGER NOT NULL, paid INTEGER NOT NULL, refunded INTEGER NOT NULL,
 currency TEXT NOT NULL, source TEXT NOT NULL, details TEXT, con_name TEXT, tz TEXT, ref TEXT, paid_ms INTEGER, refund_ms INTEGER
);
CREATE INDEX payment_events_registration ON payment_events(registration_id,seq);
CREATE INDEX payment_events_con ON payment_events(con_id,seq);
-- Bestandswerte als Eröffnung, nicht als rekonstruierte Einzelbuchungen.
INSERT INTO payment_events(con_id,registration_id,recorded_ms,paid,refunded,currency,source,paid_ms,refund_ms)
 SELECT con_id,id,unixepoch()*1000,COALESCE(paid_amount,amount_override,amount),CASE WHEN refund_ms IS NULL THEN 0 ELSE COALESCE(refund_amount,paid_amount,amount_override,amount) END,paid_currency,'opening',paid_ms,refund_ms FROM registrations WHERE paid_ms IS NOT NULL;
INSERT INTO payment_events(con_id,registration_id,recorded_ms,paid,refunded,currency,source,paid_ms,refund_ms)
 SELECT con_id,id,unixepoch()*1000,amount,CASE WHEN refund_ms IS NULL THEN 0 ELSE COALESCE(refund_amount,amount) END,currency,'opening',paid_ms,refund_ms FROM payment_records WHERE NOT EXISTS(SELECT 1 FROM registrations WHERE registrations.id=payment_records.id);
UPDATE payment_events SET con_name=COALESCE((SELECT name FROM cons WHERE id=payment_events.con_id),(SELECT con_name FROM payment_records WHERE id=payment_events.registration_id)),
 tz=(SELECT time_zone FROM cons WHERE id=payment_events.con_id),
 ref=COALESCE((SELECT ref FROM payment_records WHERE id=payment_events.registration_id),(SELECT printf('%04d',ref_no) FROM registrations WHERE id=payment_events.registration_id));
CREATE TRIGGER payment_history_INSERT AFTER INSERT ON registrations WHEN NEW.paid_ms IS NOT NULL OR NEW.refund_ms IS NOT NULL
BEGIN
 INSERT INTO payment_events(con_id,registration_id,recorded_ms,paid,refunded,currency,source,paid_ms,refund_ms,details,con_name,tz,ref)
 VALUES(NEW.con_id,NEW.id,CAST((julianday('now')-2440587.5)*86400000 AS INTEGER),
 CASE WHEN NEW.paid_ms IS NULL THEN 0 ELSE COALESCE(NEW.paid_amount,NEW.amount_override,NEW.amount) END,
 CASE WHEN NEW.refund_ms IS NULL THEN 0 ELSE COALESCE(NEW.refund_amount,NEW.paid_amount,NEW.amount_override,NEW.amount) END,
 COALESCE((SELECT json_extract(value,'$') FROM settings WHERE key='currency'),'EUR'),'change',NEW.paid_ms,NEW.refund_ms,NEW.booking_details,
 (SELECT name FROM cons WHERE id=NEW.con_id),(SELECT time_zone FROM cons WHERE id=NEW.con_id),
 COALESCE(NULLIF((SELECT json_extract(data,'$.refPrefix') FROM reg_settings WHERE con_id=NEW.con_id),'') || '-','') || printf('%04d',NEW.ref_no));
END;
CREATE TRIGGER payment_history_UPDATE AFTER UPDATE ON registrations WHEN OLD.paid_ms IS NOT NEW.paid_ms OR OLD.paid_amount IS NOT NEW.paid_amount OR OLD.refund_ms IS NOT NEW.refund_ms OR OLD.refund_amount IS NOT NEW.refund_amount
BEGIN
 INSERT INTO payment_events(con_id,registration_id,recorded_ms,paid,refunded,currency,source,paid_ms,refund_ms,details,con_name,tz,ref)
 VALUES(NEW.con_id,NEW.id,CAST((julianday('now')-2440587.5)*86400000 AS INTEGER),
 CASE WHEN NEW.paid_ms IS NULL THEN 0 ELSE COALESCE(NEW.paid_amount,NEW.amount_override,NEW.amount) END,
 CASE WHEN NEW.refund_ms IS NULL THEN 0 ELSE COALESCE(NEW.refund_amount,NEW.paid_amount,NEW.amount_override,NEW.amount) END,
 COALESCE((SELECT json_extract(value,'$') FROM settings WHERE key='currency'),'EUR'),'change',NEW.paid_ms,NEW.refund_ms,NEW.booking_details,
 (SELECT name FROM cons WHERE id=NEW.con_id),(SELECT time_zone FROM cons WHERE id=NEW.con_id),
 COALESCE(NULLIF((SELECT json_extract(data,'$.refPrefix') FROM reg_settings WHERE con_id=NEW.con_id),'') || '-','') || printf('%04d',NEW.ref_no));
END;
CREATE TRIGGER advance_guard BEFORE INSERT ON invoices WHEN NEW.kind='invoice' AND (
 (NEW.advance_for IS NOT NULL AND EXISTS (SELECT 1 FROM invoices WHERE registration_id=NEW.advance_for AND kind='invoice' AND cancelled_by IS NULL))
 OR (NEW.registration_id IS NOT NULL AND json_extract(NEW.data,'$.advanceNumber') IS NOT
 (SELECT number FROM invoices WHERE advance_for=NEW.registration_id AND kind='invoice' AND cancelled_by IS NULL)))
BEGIN
 SELECT RAISE(ABORT,'advance conflict');
END;
CREATE TRIGGER advance_cancel_guard BEFORE UPDATE OF cancelled_by ON invoices WHEN OLD.advance_for IS NOT NULL AND EXISTS
 (SELECT 1 FROM invoices WHERE registration_id=OLD.advance_for AND kind='invoice' AND cancelled_by IS NULL)
BEGIN
 SELECT RAISE(ABORT,'advance conflict');
END;
CREATE TRIGGER invoice_snapshot_fixed BEFORE UPDATE OF data,number,total,con_id ON invoices
BEGIN
 SELECT RAISE(ABORT,'immutable snapshot');
END;
CREATE TRIGGER payment_events_fixed BEFORE UPDATE ON payment_events
BEGIN
 SELECT RAISE(ABORT,'immutable event');
END;
