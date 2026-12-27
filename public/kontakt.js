// Kontaktformular unter dem Impressum (/impressum): schickt die Nachricht an /api/kontakt.
// Texte für Erfolg und Fehler stehen (übersetzt) als data-Attribute am Formular.
(function () {
  var f = document.getElementById('kontakt');
  if (!f) return;
  var err = f.querySelector('.err'), ok = f.querySelector('.kontakt-ok'), btn = f.querySelector('button[type=submit]');
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    err.textContent = ''; btn.disabled = true;
    var body = {};
    ['name', 'email', 'message', 'website'].forEach(function (k) { body[k] = f.elements[k].value; });
    fetch('/api/kontakt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { err.textContent = x.j.error || f.getAttribute('data-fail'); btn.disabled = false; return; }
        ok.textContent = f.getAttribute('data-ok'); ok.hidden = false;
        Array.prototype.forEach.call(f.querySelectorAll('input, textarea, label, button'), function (n) { if (!n.closest('[aria-hidden]')) n.hidden = true; });
      })
      .catch(function () { err.textContent = f.getAttribute('data-fail'); btn.disabled = false; });
  });
})();
