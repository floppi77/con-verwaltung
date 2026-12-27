-- Anmeldung in drei Schritten: eingegangen (pending) → Zusage mit Zahlungsaufforderung oder Warteliste → bezahlt mit Pinnwand-Zugang.
-- Zweiter Link je Anmeldung für die Mails der Orga (Zusage/Warteliste): der Link auf dem Gerät der Anmeldung bleibt gültig.
ALTER TABLE registrations ADD COLUMN mail_token_hash TEXT;
CREATE INDEX registrations_mail_token ON registrations (mail_token_hash);
