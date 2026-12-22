// Admin › Ausgaben. Zahlungen und Belegkorrekturen bleiben nachvollziehbar.
import { T, tf } from './verwaltung-i18n.js';

export function ausgabenSection({ el, api, apiBase, token, toast, render }) {
  const categories = { venue:T('Unterkunft und Miete'), food:T('Verpflegung'), helpers:T('Helferkosten'), travel:T('Fahrtkosten'), materials:T('Material'), insurance:T('Versicherung'), other:T('Sonstiges') };
  const grid = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px';
  const path = 'orga/ausgaben';
  let data, error = '', busy = false, loading = false, adding = false, filter = '', draft = {}, file;
  const money = n => (n/100).toLocaleString(window.CV?.locale || 'de-DE', {style:'currency',currency:data.currency});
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
    const input=(key,opts={})=>el('input',{type:'text',required:true,value:draft[key]||'',oninput:e=>{draft[key]=e.target.value;},...opts});
    const paid=input('paidDate',{type:'date',max:data.today,required:false});
    const pick=el('input',{type:'file',accept:'.pdf,.png,.jpg,.jpeg',onchange:e=>{file=e.target.files[0];}});
    const submit=el('button',{type:'submit',class:'btn btn-primary',text:T('Ausgabe speichern')});
    const form=el('form',{style:'display:grid;gap:12px',onsubmit:async ev=>{
      ev.preventDefault(); if(busy||submit.disabled)return;
      const value=String(draft.amount||'').trim();
      if(!/^\d{1,7}([.,]\d{1,2})?$/.test(value))return toast(T('Bitte einen Betrag mit höchstens zwei Nachkommastellen eingeben.'));
      const amount=Math.round(Number(value.replace(',','.'))*100);
      if(!amount)return toast(T('Bitte Kategorie und positiven Betrag prüfen.'));
      if(file?.size>1048576||file?.size===0)return toast(T('Beleg: PDF, JPEG oder PNG bis 1 MiB.'));
      submit.disabled=true;
      try {
        const body={...draft,amount};
        if(file) body.base64=await new Promise((resolve,reject)=>{
          const reader=new FileReader(); reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.onerror=()=>reject(new Error(T('Beleg konnte nicht gelesen werden.'))); reader.readAsDataURL(file);
        });
        await save('',body);
      } catch (e) {toast(e.message);} finally {submit.disabled=false;}
    }},el('div',{style:grid},
      field(T('Kategorie'),el('select',{onchange:e=>{draft.category=e.target.value;}},Object.entries(categories).map(([v,text])=>el('option',{value:v,selected:draft.category===v,text})))),
      field(tf('Gesamtbetrag ({*})',data.currency),input('amount',{inputmode:'decimal',maxlength:10})),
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
  function row(e) {
    const when=el('input',{type:'date',value:data.today,max:data.today,required:true});
    const reason=el('input',{maxlength:300,required:true});
    const cancel=el('details',{},el('summary',{text:T('Fehlbuchung stornieren')}),
      hint(T('Nur zur Korrektur: Der Betrag entfällt aus allen Summen. Der Eintrag bleibt erhalten. Das ist keine Rückzahlung.')),
      field(T('Stornogrund'),reason),button(T('Stornieren'),()=>{
        if(reason.reportValidity()&&confirm(tf('Ausgabe über {*} stornieren?',money(e.amount))))save('/stornieren',{id:e.id,reason:reason.value});
      }));
    return el('div',{style:'display:grid;gap:8px;padding:12px 0;border-top:1px solid var(--border)'},
      el('div',{style:'display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap'},el('strong',{text:e.payee}),el(e.cancelledMs?'s':'strong',{text:money(e.amount)})),
      el('div',{text:[day(e.date),categories[e.category],e.number].join(' · ')}),e.note?hint(e.note):null,
      el('div',{style:'display:flex;gap:10px;align-items:center;flex-wrap:wrap'},
        e.cancelledMs?hint(T('Storniert')+' · '+e.cancelReason):e.paidDate?hint(T('Bezahlt am')+' '+day(e.paidDate)):
          el('details',{},el('summary',{text:T('Offen – Zahlung erfassen')}),field(T('Bezahlt am'),when),button(T('Als bezahlt markieren'),()=>{
            if(when.reportValidity())save('/bezahlen',{id:e.id,paidDate:when.value});
          })),e.receipt?button(T('Beleg herunterladen'),()=>download(e)):null),e.cancelledMs?null:cancel);
  }
  function view() {
    if(!data){ if(error)return card(hint(error),button(T('Noch einmal versuchen'),load)); if(!loading)load();return card(hint(T('Lädt …'))); }
    const s=data.sum;
    const metric=(text,value)=>el('div',{style:'background:var(--surface-2);border-radius:12px;padding:12px'},el('div',{class:'help',text}),el('strong',{style:'font-size:1.25rem',text:money(value)}));
    const rows=data.expenses.filter(e=>!filter|| (filter==='open'?!e.cancelledMs&&!e.paidDate:filter==='cancel'?e.cancelledMs:e.category===filter));
    return el('div',{class:'vw-sec'},card(el('h3',{text:T('Kostenübersicht')}),
      el('div',{style:grid},metric(T('Eingänge nach Rückzahlungen'),s.balance),metric(T('Bezahlte Ausgaben'),s.spent),metric(T('Offene Ausgaben'),s.outstanding),metric(T('Saldo der Zahlungen'),s.cashBalance)),
      hint(T('Nur erfasste Anmeldezahlungen abzüglich Rückzahlungen und bezahlter Ausgaben. Offene Posten zählen nicht zum Saldo.')),
      Object.entries(s.byCategory).map(([key,v])=>el('div',{style:'display:flex;justify-content:space-between;gap:6px'},categories[key],el('b',{text:money(v)}))),
      s.helpers?hint(tf('Kostenlose Helferanmeldungen: {*}. Regulärer Beitrag: {*} (nur zum Vergleich, keine Ausgabe).',s.helpers,money(s.waived))):null,
      hint(T('Helferkosten nur einmal erfassen. Bereits in Unterkunft oder Verpflegung enthaltene Kosten nicht erneut eintragen.')),
      hint(T('PDF, Tabellen und Belege: Startseite › Einstellungen › Daten fürs Finanzamt. Keine Buchführung oder Steuerberatung.')),
      adding?null:button(T('Neue Ausgabe'),()=>{draft={date:data.today,category:'venue',paidDate:''};adding=true;render();},true)),
      adding?entry():null,card(el('div',{style:grid},field(T('Ausgaben filtern'),el('select',{onchange:e=>{filter=e.target.value;render();}},
        Object.entries({'':T('Alle'),open:T('Offene Ausgaben'),cancel:T('Storniert'),...categories}).map(([v,text])=>el('option',{value:v,selected:filter===v,text})))),
        button(T('Aktualisieren'),load)),rows.length?rows.map(row):hint(T('Keine passenden Ausgaben.'))));
  }
  return {id:'ausgaben',group:'admin',ic:'💶',title:T('Ausgaben'),sub:T('Kosten, Belege und Saldo'),render:view};
}
