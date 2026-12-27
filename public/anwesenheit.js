// Wer wird heute erwartet? Gemeinsam für den Überblick (Server) und die Ankunftsliste (Verwaltung).
// days: bei Übernachtung die Nächte (Abreise am Tag nach der letzten Nacht), bei Tagesgästen die Tage.
const nextDay = d => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
/** 'later' = kommt erst an einem späteren Tag, 'past' = Aufenthalt schon vorbei, sonst 'due' (today: Datum in der Zeitzone der Con). */
export function arrivalState(p, today) {
  const days = [...(p.days || [])].sort();
  if (!days.length) return 'due';
  if (days[0] > today) return 'later';
  const last = days[days.length - 1];
  return (p.stay === 'night' ? nextDay(last) : last) < today ? 'past' : 'due';
}
