-- Bezahlt-Haken speicherte bisher keinen Betrag: für schon abgehakte Anmeldungen den jetzigen Betrag festhalten,
-- damit spätere Änderungen als Nachzahlung bzw. Überzahlung auffallen.
UPDATE registrations SET paid_amount = COALESCE(amount_override, amount) WHERE paid_ms IS NOT NULL AND paid_amount IS NULL;
-- Reihenfolge gleichzeitiger Anmeldungen: Jede Anmeldung belegt die nächste Nummer ihrer Con. Zwei, die vom selben Stand
-- ausgehen, stoßen am Schlüssel zusammen – die zweite rechnet die freien Plätze neu.
CREATE TABLE reg_guard (con_id TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (con_id, seq));
-- Zahlungsunterlagen, die das Löschen von Anmeldedaten bzw. einer ganzen Con überstehen (ohne Verweis auf die Con).
CREATE TABLE payment_records (id TEXT PRIMARY KEY, con_id TEXT NOT NULL, con_name TEXT NOT NULL, ref TEXT NOT NULL, name TEXT NOT NULL,
  amount INTEGER NOT NULL, paid_ms INTEGER NOT NULL, refund_ms INTEGER, refund_amount INTEGER, created_ms INTEGER NOT NULL);
