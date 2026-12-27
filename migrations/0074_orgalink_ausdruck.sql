-- Orga-Links für den QR-Code auf den gedruckten Orga-Hinweisen: Die Liste erklärt, wozu sie da sind und was beim Sperren passiert.
ALTER TABLE orga_keys ADD COLUMN printed INTEGER NOT NULL DEFAULT 0;
UPDATE orga_keys SET printed = 1 WHERE label = 'Ausdruck Orga-Hinweise';
