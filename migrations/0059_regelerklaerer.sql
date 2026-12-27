-- Tischfeld „Regelerklärer benötigt“: Wunsch am Tisch und wer sich zum Erklären eingetragen hat (muss nicht mitspielen). Nur hinzufügend.
ALTER TABLE game_tables ADD COLUMN explain_need INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_tables ADD COLUMN explainer_id TEXT REFERENCES people(id) ON DELETE SET NULL;
