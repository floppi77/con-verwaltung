-- Einladungscon: Anmeldung über welche Einladung (eine Einladung = eine Anmeldung; rein additiv)
ALTER TABLE registrations ADD COLUMN invite_id TEXT;
CREATE INDEX registrations_invite ON registrations(invite_id);

-- Erinnerung vor „für alle offen“: eigener Link (der aus der Einladung gilt weiter) und wann sie rausging
ALTER TABLE invites ADD COLUMN remind_hash TEXT;
ALTER TABLE invites ADD COLUMN reminded_ms INTEGER;
CREATE INDEX invites_remind ON invites(remind_hash);

-- Stornoregel: Rückzahlung nach einer Stornierung (wann, wie viel – die Überweisung macht die Orga selbst)
ALTER TABLE registrations ADD COLUMN refund_ms INTEGER;
ALTER TABLE registrations ADD COLUMN refund_amount INTEGER;
-- beim Stornieren festgehalten: 1 = innerhalb der kostenlosen Frist, 0 = danach, NULL = keine Stornoregel
ALTER TABLE registrations ADD COLUMN cancel_free INTEGER;
