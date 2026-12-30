-- Abgetrennte Rückzahlungen (Überzahlung zurück, erneute Zusage nach einer Rückzahlung) gehören zu einer Anmeldung, die es meist noch gibt.
-- registration_id: diese Anmeldung. Leer bei Unterlagen gelöschter Anmeldungen, dort ist id selbst die Kennung der Anmeldung.
ALTER TABLE payment_records ADD COLUMN registration_id TEXT;
-- Bestand: über den Verwendungszweck im Zahlungsverlauf zuordnen, nur wenn er eindeutig ist
UPDATE payment_records SET registration_id = (SELECT MIN(e.registration_id) FROM payment_events e WHERE e.con_id = payment_records.con_id AND e.ref = payment_records.ref HAVING COUNT(DISTINCT e.registration_id) = 1)
 WHERE refund_ms IS NOT NULL AND refund_amount = amount AND NOT EXISTS (SELECT 1 FROM registrations g WHERE g.id = payment_records.id)
 AND NOT EXISTS (SELECT 1 FROM payment_events e WHERE e.registration_id = payment_records.id);
