import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n/i18n';

// Namen und Texte, die Menschen eingeben, dürfen die englische Oberfläche nicht verändern – auch dann nicht, wenn sie zufällig
// wie ein Eintrag des Wörterbuchs lauten („Krebstiere“ ist ein Allergen, „Küche“ ein Raum). Das Muster „{~}“ im Wörterbuch schützt sie.
describe('Übersetzung: Eingaben bleiben, wie sie sind', () => {
  const bleibt = (muster: (n: string) => string) => {
    for (const name of ['Krebstiere', 'Küche', 'Familie', 'Sesam', 'Fisch']) {
      const out = t(muster(name), 'en');
      expect(out, name).toContain(name);
    }
  };
  it('Beschriftungen mit Spiel- oder Raumname', () => {
    bleibt(n => 'Als Favorit merken: ' + n);
    bleibt(n => 'Will ich spielen: ' + n);
    bleibt(n => 'Will ich auch: ' + n);
    bleibt(n => 'Interesse zurücknehmen: ' + n);
    bleibt(n => n + ': frei');
    bleibt(n => n + ' · Dienstag, 20:00 Uhr');
  });
  it('Namen in Anführungszeichen', () => {
    bleibt(n => '„' + n + '“ löschen?');
    bleibt(n => 'Rezept „' + n + '“ löschen?');
    bleibt(n => 'Tarif „' + n + '“');
  });
  it('Zimmerart in Preis- und Platztexten', () => {
    bleibt(n => n + ' mit Verpflegung');
    bleibt(n => n + ' ohne Verpflegung, 2 Nächte');
    bleibt(n => n + ' · 3 von 4 Plätzen belegt');
  });
  it('Text der App daneben wird weiter übersetzt', () => {
    expect(t('Tagesgast mit Verpflegung, alle 3 Tage', 'en')).toBe('Day guest with meals, all 3 days');
    expect(t('Übernachtung ohne Verpflegung', 'en')).toBe('Overnight stay without meals');
    expect(t('Als Favorit merken: Hallo', 'en')).toBe('Mark as favourite: Hallo');
  });
});
