// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
(() => {
  'use strict';
// Modul „Tisch-Chat“.
// Modul der Pinnwand mit fester Schnittstelle: sieht nur ctx (siehe CTX in 90-start.js), meldet sich bei PinnwandModul an.
// Quelle für public/pinnwand-<datei>.js (tools/pinnwand-bauen.mjs); geladen nur, wenn das Modul an ist und der Zugang bestätigt.
PinnwandModul.registrieren('chat', ctx => {
  const { $, btn, openReport, enterSends, withLinks, withNick, fmtWhen, DAYS, backend, render, noTr, T, tf } = ctx;
  // Umgestellt (Weg 1): Text der App geht durch T()/tf(), Namen und Nachrichten werden nie übersetzt. Was hier entsteht, trägt translate="no".
  const el = (tag, cls, txt) => noTr(ctx.el(tag, cls, txt));
  /* ---------- Tisch-Chat ---------- */
  let chatTable = null;
  async function loadChat(){
    const list = $('chat-list');
    try {
      const r = await backend.chatGet(chatTable.id); list.replaceChildren();
      if (!r.messages.length) list.append(el('p', 'help', T('Noch keine Nachrichten. Schreib als Erstes etwas – z. B. wer das Spiel mitbringt oder ob ihr später startet.')));
      r.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : '') + (m.host ? ' host' : '')); if (!m.mine) b.append(el('b', null, withNick(m.name, m.nickname) + (m.host ? ' ' + T('· Gastgeber') : ''))); { const tx = withLinks(el('span'), m.text); tx.setAttribute('translate', 'no'); b.append(tx); } b.append(el('small', null, fmtWhen(m.atMs))); if (!m.mine) b.append(btn(T('Melden'), 'bub-flag', () => openReport('chat', m.id, m.text, backend.chatPerson(chatTable.id)))); list.append(b); });
      list.lastElementChild && list.lastElementChild.scrollIntoView({block: 'nearest'});
      render();
    } catch (e) { $('chat-error').textContent = T(e.message); }
  }
  function openChat(t){
    chatTable = t; $('chat-error').textContent = ''; $('chat-text').value = '';
    $('chat-sub').textContent = tf('{*} · {*}, {*} Uhr', t.spiel, DAYS[t.tag], t.uhrzeit);
    $('chat-help').textContent = tf('Sehen nur {*}. Wer sich abmeldet, sieht den Chat nicht mehr.', t.own ? T('du und deine Mitspieler') : tf('{*} und alle Mitspieler', t.ersteller) + (t.erklaerer && !t.teilnehmer.some(p => p.personId === t.erklaerer.personId) && t.erklaerer.name !== t.ersteller ? ' ' + T('sowie wer die Regeln erklärt') : ''));
    $('chat-list').replaceChildren(el('p', 'help', T('Lädt …'))); $('chatmodal').showModal(); loadChat();
  }
  $('chat-send').addEventListener('click', async () => {
    const v = $('chat-text').value.trim(); if (!v) { $('chat-text').focus(); return; }
    const b = $('chat-send'); b.disabled = true; $('chat-error').textContent = '';
    try { await backend.chatSend(chatTable.id, v); $('chat-text').value = ''; await loadChat(); } catch (e) { $('chat-error').textContent = T(e.message); }
    finally { b.disabled = false; }
  });

  enterSends($('chat-text'), $('chat-send'));

  /** Live: neue Nachricht – offenen Chat neu laden (true = erledigt). */
  function onInbox(){ if ($('chatmodal').open && chatTable) { loadChat(); return true; } return false; }

  return { openChat, onInbox };
});
})();
