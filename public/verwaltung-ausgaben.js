// Admin › Ausgaben: Kennzahlen, Gewinn- und Verlustrechnung nach Zahlungen, Liste. Zahlungen und Belegkorrekturen bleiben nachvollziehbar.
import { T, tf } from './verwaltung-i18n.js';
import { landOf } from './laender.js';
import { ico } from './symbole.js';
import { mehr } from './verwaltung-mehr.js';
import { centsIn } from './betrag.js';
import { categories as names, guvNote, guvOf, guvPrintData, guvView, guvWord, printButton } from './guv.js';

export function ausgabenSection({ el, api, apiBase, token, toast, render, foldCard, printGuv }) {
  const categories = names();
  const grid = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px;align-items:end';
  const path = 'orga/ausgaben';
  const moreOpen = new Set();
  let data, error = '', busy = false, loading = false, adding = false, filter = '', cats = false, draft = {}, file;
  const money = n => (n/100).toLocaleString(window.CV?.moneyLocale || 'de-DE', {style:'currency',currency:data.currency});
  const day = iso => new Date(iso + 'T12:00:00').toLocaleDateString(window.CV?.locale || 'de-DE');
  const hint = text => el('p',{class:'help',text});
  const button = (text,onclick,primary=false) => el('button',{type:'button',class:primary?'btn btn-primary':'btn btn-soft btn-sm',disabled:busy,onclick,text});
  const card = (...children) => el('div',{class:'card',style:'display:grid;gap:12px;min-width:0;overflow-wrap:anywhere'},...children);
  const field = (label,input) => el('label',{style:'display:grid;gap:5px;min-width:0'},el('span',{text:label}),input);
  async function load() {
    if (loading) return;
    loading=true;
    try { data=await api(path); error=''; } catch(e) { data=null; error=e.message; }
    finally { loading=false; render(); }
  }
  function clearDraft() { adding=false; draft={}; file=null; }
  async function save(suffix,body) {
    if (busy) return;
    busy=true;
    try {
      await api(path+suffix,body);
      if (!suffix) clearDraft();
      filter=''; toast(T('Gespeichert.'));
      await load();
    } catch (e) { toast(e.message,6000); }
    finally { busy=false; render(); }
  }
  async function download(e) {
    try {
      const r=await fetch(apiBase+path+'/beleg?id='+encodeURIComponent(e.id),{headers:{authorization:'Bearer '+token() /* i18n-ok: HTTP */}});
      if (!r.ok) throw new Error(T('Beleg nicht gefunden.'));
      const a=el('a',{href:URL.createObjectURL(await r.blob()),download:'Beleg-'+e.id+'.'+e.receipt});
      document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    } catch (err) { toast(err.message); }
  }
  function entry() {
    const input=(key,opts={})=>el('input',{type:'text',name:key,required:true,value:draft[key]||'',oninput:e=>{e.target.setCustomValidity('');draft[key]=e.target.value;},...opts});
    const paid=input('paidDate',{type:'date',max:data.today,required:false});
    const pick=el('input',{type:'file',accept:'.pdf,.png,.jpg,.jpeg',onchange:e=>{file=e.target.files[0];}});
    const submit=el('button',{type:'submit',class:'btn btn-primary',text:T('Ausgabe speichern')});
    const form=el('form',{style:'display:grid;gap:12px',onsubmit:async ev=>{
      ev.preventDefault(); if(busy||submit.disabled)return;
      const value=String(draft.amount||'').trim();
      const cents=t=>centsIn(t,{digits:7,lang:window.CV?.lang,symbol:window.CV?.currencySymbol}), wrong=(key,text)=>{const i=form.elements[key];i.setCustomValidity(text);i.reportValidity();};
      const amount=value?cents(value):null;
      if(amount===null)return wrong('amount',T('Bitte einen Betrag eingeben, zum Beispiel 12,50 (höchstens 9.999.999,99).'));
      if(!amount)return wrong('amount',T('Der Betrag muss größer als 0 sein.'));
      const taxText=draft.category==='vat'?'':String(draft.tax||'').trim();
      const tax=cents(taxText);
      if(tax===null)return wrong('tax',T('Bitte einen Betrag eingeben, zum Beispiel 12,50 (höchstens 9.999.999,99).'));
      if(tax>=amount)return wrong('tax',T('Die enthaltene Umsatzsteuer muss kleiner als der Gesamtbetrag sein.'));
      if(file?.size>1048576||file?.size===0)return toast(T('Beleg: PDF, JPEG oder PNG bis 1 MiB.'));
      submit.disabled=true;
      try {
        const body={...draft,amount,tax};
        if(file) body.base64=await new Promise((resolve,reject)=>{
          const reader=new FileReader(); reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.onerror=()=>reject(new Error(T('Beleg konnte nicht gelesen werden.'))); reader.readAsDataURL(file);
        });
        await save('',body);
      } catch (e) {toast(e.message);} finally {submit.disabled=false;}
    }},el('div',{style:grid},
      field(T('Kategorie'),el('select',{onchange:e=>{const was=draft.category;draft.category=e.target.value;if((was==='vat')!==(draft.category==='vat'))render();}},Object.entries(categories).map(([v,text])=>el('option',{value:v,selected:draft.category===v,text})))),
      field(tf('Gesamtbetrag ({*})',data.currency),input('amount',{inputmode:'decimal',maxlength:14})),
      draft.category==='vat'||(landOf(window.CV_LAND).tax.addOn&&!draft.tax)?null:field(T('davon Umsatzsteuer (nur bei Vorsteuerabzug)'),input('tax',{inputmode:'decimal',maxlength:14,required:false})),
      field(T('Zahlungsempfänger'),input('payee',{maxlength:120})),field(T('Belegnummer oder eigene Referenz'),input('number',{maxlength:80})),
      field(T('Belegdatum'),input('date',{type:'date',max:data.today})),field(T('Bezahlt am (leer = offen)'),paid)),
      field(T('Notiz (optional)'),input('note',{maxlength:500,required:false})),
      data.demo?hint(T('In der Demo sind Beleg-Uploads gesperrt.')):field(T('Belegkopie (optional)'),pick),
      file?el('div',{},file.name,' ',button(T('Entfernen'),()=>{file=null;render();})):null,
      hint(T('Beleg: PDF, JPEG oder PNG bis 1 MiB.')),
      hint(T('Nur notwendige Daten erfassen. Originale selbst aufbewahren. Belege bleiben auch nach dem Löschen der Con im Finanzexport. Die erste Ausgabe legt die Währung fest.')),
      el('div',{class:'actions'},submit,button(T('Abbrechen'),()=>{clearDraft();render();})));
    return card(el('h3',{text:T('Neue Ausgabe')}),form);
  }
  const short = iso => new Date(iso + 'T12:00:00').toLocaleDateString(window.CV?.locale || 'de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  /** Eine Zeile je Ausgabe; Zahlung, Beleg und Storno stecken hinter „Mehr“. */
  function row(e) {
    const when = el('input', { type: 'date', value: data.today, max: data.today, required: true }), reason = el('input', { maxlength: 300, required: true });
    const badge = e.cancelledMs ? el('span', { class: 'badge cancelled', text: T('storniert') }) : e.paidDate ? el('span', { class: 'badge active', text: T('bezahlt') }) : el('span', { class: 'badge draft', text: T('offen') });
    const m = mehr(el, moreOpen, 'aus-' + e.id, tf('Mehr zu {*}', e.payee),
      el('div', { class: 'zl-info' }, el('span', { text: T('Belegdatum') + ': ' + day(e.date) }), e.paidDate ? el('span', { text: T('Bezahlt am') + ': ' + day(e.paidDate) }) : null, e.tax ? el('span', { text: T('davon Umsatzsteuer') + ': ' + money(e.tax) }) : null,
        e.note ? el('span', { translate: 'no', text: e.note }) : null, e.cancelledMs ? el('span', null, T('Stornogrund') + ': ', el('span', { translate: 'no', text: e.cancelReason })) : null),
      !e.cancelledMs && !e.paidDate ? el('div', { class: 'aus-do' }, field(T('Bezahlt am'), when), button(T('Als bezahlt markieren'), () => { if (when.reportValidity()) save('/bezahlen', { id: e.id, paidDate: when.value }); }, true)) : null,
      e.receipt ? el('div', null, button(T('Beleg herunterladen'), () => download(e))) : null,
      e.cancelledMs ? null : el('details', { class: 'aus-storno' }, el('summary', { text: T('Fehlbuchung stornieren') }),
        hint(T('Nur zur Korrektur: Der Betrag entfällt aus allen Summen. Der Eintrag bleibt erhalten. Das ist keine Rückzahlung.')),
        el('div', { class: 'aus-do' }, field(T('Stornogrund'), reason), button(T('Stornieren'), () => {
          if (reason.reportValidity() && confirm(tf('Ausgabe über {*} stornieren?', money(e.amount)))) save('/stornieren', { id: e.id, reason: reason.value });
        }))));
    return el('li', { class: 'aus' /* i18n-ok: CSS */ + (e.cancelledMs ? ' off' : '') },
      el('span', { class: 'aus-d', text: short(e.date) }),
      el('span', { class: 'aus-t' }, el('b', { translate: 'no', text: e.payee }), el('small', null, el('span', { class: 'aus-dm', text: short(e.date) + ' · ' }), categories[e.category] + ' · ', el('span', { translate: 'no', text: e.number }), e.receipt ? ' · ' + T('Beleg') : null)),
      badge, el('b', { class: 'aus-m', text: money(e.amount) }), m.b, m.box);
  }
  /** Gewinn- und Verlustrechnung dieser Con: nur geflossenes Geld, offene Posten erst im Ausblick. */
  function guvCard() {
    const g = guvOf(data.sum);
    return foldCard('aus-guv', el('h3', { text: T('Gewinn- und Verlustrechnung') }), guvWord(g.result) + (g.result ? ' ' + money(Math.abs(g.result)) : ''), { open: false },
      guvView(el, g, money), hint(guvNote()),
      el('div', { class: 'actions' }, printButton(el, () => printGuv({ ...guvPrintData(g, money), demo: data.demo, date: day(data.today) }))));
  }
  function view() {
    if(!data){ if(error)return card(hint(error),button(T('Noch einmal versuchen'),load)); if(!loading)load();return card(hint(T('Lädt …'))); }
    const s = data.sum, all = data.expenses, live = all.filter(e => !e.cancelledMs);
    const kpi = (label, n, sub, cls) => el('div', { class: 'kpi' + (cls || '') }, el('span', { class: 'kpi-l', text: label }), el('b', { class: 'kpi-v', text: money(n) }), sub ? el('span', { class: 'kpi-d', text: sub }) : null);
    const used = Object.keys(categories).filter(c => live.some(e => e.category === c));
    if (cats && !categories[filter]) filter = ''; // Kategorien offen, aber noch keine gewählt
    const rows = all.filter(e => !filter || (filter === 'open' ? !e.cancelledMs && !e.paidDate : filter === 'cancel' ? e.cancelledMs : !e.cancelledMs && e.category === filter));
    const chip = (key, label, n) => el('button', { type: 'button', class: 'fchip' + (filter === key && !(cats && !key) ? ' on' : ''), 'aria-pressed': String(filter === key), onclick: () => { filter = key; if (!categories[key]) cats = false; render(); } }, label, el('span', { class: 'n', text: String(n) }));
    const open = live.filter(e => !e.paidDate).length, off = all.length - live.length;
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec aus-top' },
        el('div', { class: 'kpis k4' }, kpi(T('Eingegangen'), s.balance, T('nach Rückzahlungen')), kpi(T('Ausgegeben'), s.spent, T('schon bezahlt')), kpi(T('Noch zu zahlen'), s.outstanding, T('offene Ausgaben')), kpi(T('Übrig'), s.cashBalance, T('eingegangen minus ausgegeben'), s.cashBalance < 0 ? ' neg' : ' pos')),
        el('details', { class: 'mini' }, el('summary', { text: T('Was zählt dazu?') }),
          el('ul', null, [T('Nur erfasste Anmeldezahlungen abzüglich Rückzahlungen und bezahlter Ausgaben. Offene Posten zählen nicht zum Saldo.'),
            s.helpers ? tf('Kostenlose Helfer: {*}. Regulärer Beitrag: {*} (nur zum Vergleich, keine Ausgabe).', s.helpers, money(s.waived)) : null,
            T('Helferkosten nur einmal erfassen. Bereits in Unterkunft oder Verpflegung enthaltene Kosten nicht erneut eintragen.'),
            T('PDF, Tabellen und Belege: Startseite › Einstellungen › Daten fürs Finanzamt. Keine Buchführung oder Steuerberatung.')].filter(Boolean).map(text => el('li', { text }))))),
      adding ? entry() : null,
      guvCard(),
      el('div', { class: 'card vw-sec' }, el('div', { class: 'card-h' }, el('h3', { text: tf('Ausgaben ({*})', live.length) }),
        adding ? null : el('button', { class: 'btn btn-primary', type: 'button', id: 'aus-neu', disabled: busy, onclick: () => { draft = { date: data.today, category: 'venue', paidDate: '' }; adding = true; render(); } }, ico('plus'), ' ', T('Neue Ausgabe'))),
        all.length ? el('div', { class: 'fchips', role: 'group', 'aria-label': T('Ausgaben filtern') }, chip('', T('Alle'), all.length), open || filter === 'open' ? chip('open', T('Offen'), open) : null,
          used.length > 1 ? el('button', { type: 'button', class: 'fchip fmore' + (cats ? ' on' : ''), 'aria-expanded': String(cats), onclick: () => { cats = !cats; filter = ''; render(); } }, T('Nach Kategorie')) : null,
          off || filter === 'cancel' ? chip('cancel', T('Storniert'), off) : null) : null,
        cats ? el('div', { class: 'fchips', role: 'group', 'aria-label': T('Kategorie') }, used.map(c => chip(c, categories[c], live.filter(e => e.category === c).length))) : null,
        rows.length ? el('ul', { class: 'zl' }, rows.map(row)) : hint(all.length ? T('Keine passenden Ausgaben.') : T('Noch keine Ausgabe erfasst.'))));
  }
  return {id:'ausgaben',group:'admin',ic:'💶',title:T('Ausgaben'),sub:T('Kosten, Belege, Gewinn und Verlust'),render:view};
}
