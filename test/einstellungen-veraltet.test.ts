import { expect, it } from 'vitest';
import { C, call, con } from './hilfen-anmeldung';

/* Zwei bearbeiten die Anmelde-Einstellungen: wer mit veralteter Seite speichert, darf die Änderung des anderen nicht still zurücksetzen. */
it('veraltete Seite überschreibt den neuen Preis', async () => {
  const admin = await con();
  const alt = { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 2500 } };
  const stamp = (await call(C + 'orga/anmeldung', undefined, { token: admin })).data.stamp; // so merkt sich die Seite ihren Stand
  // Person A hat die Seite geöffnet (Stand: 25 €). Person B erhöht den Preis auf 40 € und schließt die Anmeldung.
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...alt, stamp, enabled: false, prices: { dayGuest: 4000 } }, { token: admin })).status).toBe(200);
  // Person A ändert nur den Infotext und speichert ihren alten Stand.
  const r = await call(C + 'orga/anmeldung/einstellungen', { ...alt, stamp, infoText: 'Neuer Text' }, { token: admin });
  const f = (await call(C + 'anmeldung')).data;
  expect({ antwort: r.status, preis: f.prices.dayGuest, offen: f.state }, 'Preis und Zustand von B bleiben (oder A bekommt einen Hinweis)').toEqual({ antwort: 409, preis: 4000, offen: 'disabled' });
});
