-- Zwei-Faktor-Anmeldung für den Admin (TOTP, Authenticator-App). Rein additiv.
-- totp_secret: aktiver Schlüssel (leer = aus); totp_pending: Schlüssel während der Einrichtung;
-- totp_last: zuletzt benutzter Zeitschritt (jeder Code gilt nur einmal).
ALTER TABLE admin ADD COLUMN totp_secret TEXT NOT NULL DEFAULT '';
ALTER TABLE admin ADD COLUMN totp_pending TEXT NOT NULL DEFAULT '';
ALTER TABLE admin ADD COLUMN totp_last INTEGER NOT NULL DEFAULT 0;
