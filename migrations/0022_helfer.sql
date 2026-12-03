-- Helfer ohne Kosten: je Anmeldung ein Haken statt Betrag 0 (setzt zugleich amount_override = 0),
-- und schon beim Einladen, damit die Person vorher weiß, dass sie nichts zahlt.
ALTER TABLE registrations ADD COLUMN helper INTEGER NOT NULL DEFAULT 0;
ALTER TABLE invites ADD COLUMN helper INTEGER NOT NULL DEFAULT 0;
-- Bisher wurde „0“ als Betrag eingetragen: das waren Helfer
UPDATE registrations SET helper = 1 WHERE amount_override = 0 AND amount > 0;
