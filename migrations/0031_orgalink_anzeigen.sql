-- Orga-Links für Admins wieder anzeigbar: der Schlüssel zusätzlich verschlüsselt (AES-GCM, Schlüssel aus SETUP_CODE).
-- Ältere Links haben nur den Prüfwert und bleiben unsichtbar (bei Bedarf neu erstellen).
ALTER TABLE orga_keys ADD COLUMN key_enc TEXT;
