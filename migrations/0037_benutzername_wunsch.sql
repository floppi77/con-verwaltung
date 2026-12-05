-- Wunsch-Benutzername aus dem Anmeldeformular (nur zum Einloggen; angezeigt wird weiter der Name nach der Namensregel). Rein additiv.
ALTER TABLE registrants ADD COLUMN username_wish TEXT NOT NULL DEFAULT '';
