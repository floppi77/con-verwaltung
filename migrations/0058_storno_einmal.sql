-- Je Rechnung höchstens eine Stornorechnung, auch bei gleichzeitigen Aufrufen. Bewusst als Trigger statt als eindeutiger Index:
-- Gäbe es in einer Instanz schon doppelte Stornos, ließe sich der Index nicht anlegen (Rechnungen sind unveränderlich).
CREATE INDEX invoices_cancels ON invoices (cancels_id);
CREATE TRIGGER invoice_cancel_once BEFORE INSERT ON invoices WHEN NEW.cancels_id IS NOT NULL
 AND EXISTS (SELECT 1 FROM invoices WHERE cancels_id = NEW.cancels_id)
BEGIN
 SELECT RAISE(ABORT,'already cancelled');
END;
