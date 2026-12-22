-- Admins: „zuletzt aktiv“ (letzter Besuch mit angemeldetem Gerät), Startwert = letzte Anmeldung. Nur hinzufügend.
ALTER TABLE admins ADD COLUMN last_active_ms INTEGER NOT NULL DEFAULT 0;
UPDATE admins SET last_active_ms = last_login_ms;
