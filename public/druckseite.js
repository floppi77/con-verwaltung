/* Alle Druckseiten der Verwaltung: Druckknopf, A4-Blätter mit „Seite x von y“, Namensschilder einpassen.
   Eigene Datei statt Skript im Dokument: Die Seiten erlauben nur Skripte vom eigenen Server (Content-Security-Policy),
   so kann Code aus einem Eingabefeld selbst dann nicht laufen, wenn er irgendwo als HTML landen würde. */
document.querySelectorAll('[data-drucken]').forEach(function (b) { b.addEventListener('click', function () { print(); }); }); // i18n-ok: Selektor
/* Aufteilen: Blöcke der Reihe nach einfüllen; Tabellen und Listen zeilenweise, Überschrift wandert mit dem nächsten Block. */
(function(){var src=document.getElementById('src');if(!src)return;var PAGE_OF=src.getAttribute('data-page-of'),out=document.getElementById('sheets'),foot=src.getAttribute('data-foot'),body;
function sheet(first){var s=document.createElement('div');s.className='sheet'+(first?' first':'');var b=document.createElement('div');b.className='sheet-body';
var f=document.createElement('div');f.className='sheet-foot';var l=document.createElement('span');l.textContent=foot;f.appendChild(l);f.appendChild(document.createElement('span'));
s.appendChild(b);s.appendChild(f);out.appendChild(s);return b;}
function fits(){return body.scrollHeight<=body.clientHeight+1;}
function carry(){var l=body.lastElementChild;if(l&&l.tagName==='H3'&&body.children.length>1){body.removeChild(l);return l;}return null;}
function next(){var h=carry();body=sheet(false);if(h)body.appendChild(h);}
function run(){
body=sheet(true);var blocks=[];
Array.prototype.forEach.call(src.children,function(e){if(e.tagName==='MAIN')Array.prototype.forEach.call(e.children,function(c){blocks.push(c);});else if(e.tagName!=='FOOTER')blocks.push(e);});
blocks.forEach(function(b){
 if(b.tagName==='TABLE'||b.tagName==='UL'){
  var items=Array.prototype.slice.call(b.tagName==='TABLE'?b.querySelectorAll('tr'):b.children),holder=null;
  items.forEach(function(it){
   if(!holder){holder=b.cloneNode(false);body.appendChild(holder);}
   holder.appendChild(it);
   if(!fits()){holder.removeChild(it);if(!holder.children.length)body.removeChild(holder);next();holder=b.cloneNode(false);body.appendChild(holder);holder.appendChild(it);}
  });
 }else{body.appendChild(b);if(!fits()){body.removeChild(b);next();body.appendChild(b);}}
});
var all=out.querySelectorAll('.sheet-foot span:last-child');
Array.prototype.forEach.call(all,function(e,i){e.textContent=PAGE_OF.replace('\u0001',i+1).replace('\u0002',all.length);});
src.parentNode.removeChild(src);
}
(document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve()).then(run);
})();
/* Namensschilder: größte Schrift, bei der fast alle Namen in eine Zeile passen; lange Namen einzeln kleiner. */
(function(){
  var names = Array.prototype.slice.call(document.querySelectorAll('.badge .name'));
  var fits = function(n){ return n.scrollWidth <= n.clientWidth + 1; };
  var set = function(n, pt){ n.style.fontSize = pt + 'pt'; };
  var run = function(){
    var sizes = [30, 28, 26, 24, 22, 20], base = 20;
    for (var i = 0; i < sizes.length; i++) {
      names.forEach(function(n){ set(n, sizes[i]); });
      if (names.filter(fits).length >= Math.max(1, Math.floor(names.length * 0.9))) { base = sizes[i]; break; }
    }
    names.forEach(function(n){
      var pt = base; set(n, pt);
      while (!fits(n) && pt > 16) { pt -= 1; set(n, pt); }
      if (!fits(n)) n.classList.add('wrap');
    });
  };
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(run);
})();
