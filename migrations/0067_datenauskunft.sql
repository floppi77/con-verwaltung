-- Von Teilnehmenden angeforderte Datenauskünfte (Art. 15 DSGVO). Nur Kennungen, keine Namen oder Adressen. Siehe src/module/anmeldung/selbstauskunft.ts.
CREATE TABLE data_requests (
  ref       TEXT PRIMARY KEY,             -- reg:<Anmeldung> oder acct:<Konto>: je Person höchstens eine offene Anfrage
  con_id    TEXT NOT NULL,                -- Con, deren Datenschutzhinweis mitgeschickt wird
  asked_ms  INTEGER NOT NULL,
  done_ms   INTEGER,
  how       TEXT NOT NULL DEFAULT ''      -- auto | admin | erledigt
);
