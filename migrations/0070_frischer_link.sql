-- Nur hinzufügend.
-- Frischer Anmelde-Link kurz vor der Con, je Person einmal: 0 = noch nicht, > 0 = verschickt am, < 0 = letzter Versuch (negativer Zeitstempel).
ALTER TABLE access_mails ADD COLUMN fresh_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE access_mails ADD COLUMN fresh_tries INTEGER NOT NULL DEFAULT 0;
