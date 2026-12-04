// Alle *.html im Ordner (letztes Argument) mit Electron als PDF drucken (A4 aus @page), z. B.:
//   electron --no-sandbox tools/druckprobe/print.cjs <ordner>   und dann: pdfinfo <ordner>/orga.pdf
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const dir = process.argv.at(-1);
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.html'))) {
    const w = new BrowserWindow({ show: false, width: 1000, height: 1400 });
    await w.loadFile(path.join(dir, f));
    await new Promise(r => setTimeout(r, 800));
    fs.writeFileSync(path.join(dir, f.replace(/\.html$/, '.pdf')), await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true }));
    w.destroy();
  }
  app.quit();
});
