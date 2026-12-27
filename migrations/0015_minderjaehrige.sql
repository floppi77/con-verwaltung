-- Minderjährige bei der Anmeldung: „unter 18“ nur mit volljähriger Aufsichtsperson vor Ort. Rein additiv.
ALTER TABLE registrants ADD COLUMN minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE registrants ADD COLUMN guardian TEXT NOT NULL DEFAULT '';
