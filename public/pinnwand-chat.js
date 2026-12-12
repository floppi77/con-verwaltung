// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
(() => {
  'use strict';
// Modul „Tisch-Chat“.
// Modul der Pinnwand mit fester Schnittstelle: sieht nur ctx (siehe CTX in 90-start.js), meldet sich bei PinnwandModul an.
// Quelle für public/pinnwand-<datei>.js (tools/pinnwand-bauen.mjs); geladen nur, wenn das Modul an ist und der Zugang bestätigt.
PinnwandModul.registrieren('chat', ctx => {
  const { $, el, withNick, fmtWhen, DAYS, backend, render } = ctx;
  /* ---------- Tisch-Chat ---------- */
  let chatTable = null;
  async function loadChat(){
    const list = $('chat-list');
    try {
      const r = await backend.chatGet(chatTable.id); list.replaceChildren();
      if (!r.messages.length) list.append(el('p', 'help', 'Noch keine Nachrichten. Schreib als Erstes etwas – z. B. wer das Spiel mitbringt oder ob ihr später startet.'));
      r.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : '') + (m.host ? ' host' : '')); if (!m.mine) b.append(el('b', null, withNick(m.name, m.nickname) + (m.host ? ' · Gastgeber' : ''))); { const tx = el('span', null, m.text); tx.setAttribute('translate', 'no'); b.append(tx); } b.append(el('small', null, fmtWhen(m.atMs))); list.append(b); });
      list.lastElementChild && list.lastElementChild.scrollIntoView({block: 'nearest'});
      render();
    } catch (e) { $('chat-error').textContent = e.message; }
  }
  function openChat(t){
    chatTable = t; $('chat-error').textContent = ''; $('chat-text').value = '';
    $('chat-sub').textContent = t.spiel + ' · ' + DAYS[t.tag] + ', ' + t.uhrzeit + ' Uhr';
    $('chat-help').textContent = 'Sehen nur ' + (t.own ? 'du und deine Mitspieler' : t.ersteller + ' und alle Mitspieler') + '. Wer sich abmeldet, sieht den Chat nicht mehr.';
    $('chat-list').replaceChildren(el('p', 'help', 'Lädt …')); $('chatmodal').showModal(); loadChat();
  }
  $('chat-send').addEventListener('click', async () => {
    const v = $('chat-text').value.trim(); if (!v) { $('chat-text').focus(); return; }
    const b = $('chat-send'); b.disabled = true; $('chat-error').textContent = '';
    try { await backend.chatSend(chatTable.id, v); $('chat-text').value = ''; await loadChat(); } catch (e) { $('chat-error').textContent = e.message; }
    finally { b.disabled = false; }
  });

  /** Live: neue Nachricht – offenen Chat neu laden (true = erledigt). */
  function onInbox(){ if ($('chatmodal').open && chatTable) { loadChat(); return true; } return false; }

  return { openChat, onInbox };
});
})();
