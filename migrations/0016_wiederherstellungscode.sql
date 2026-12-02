-- Wiederherstellungscode für die Zwei-Faktor-Anmeldung (nur der SHA-256-Prüfwert). Rein additiv.
ALTER TABLE admin ADD COLUMN totp_recovery TEXT NOT NULL DEFAULT '';
