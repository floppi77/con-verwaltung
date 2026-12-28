// Bon fotografieren: große Fotos werden im Browser verkleinert, kleine Dateien bleiben unverändert, zu große PDFs nennt das Formular direkt am Feld.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

/** Foto mit Rauschen (lässt sich kaum zusammendrücken) und einer dunklen Ecke oben links. */
const photo = (p, w, h, type, q) => p.evaluate(async ([w, h, type, q]) => {
  const c = document.createElement('canvas'), x = c.getContext('2d'), n = document.createElement('canvas'), y = n.getContext('2d'); c.width = w; c.height = h; n.width = n.height = 512;
  const d = y.createImageData(512, 512); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : 128 + Math.random() * 127; y.putImageData(d, 0, 0);
  for (let a = 0; a < w; a += 512) for (let b = 0; b < h; b += 512) x.drawImage(n, a, b); x.fillStyle = '#000'; x.fillRect(0, 0, w / 2, h / 2);
  const b = await new Promise(r => c.toBlob(r, type, q)), u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s);
}, [w, h, type, q]).then(b => Buffer.from(b, 'base64'));

/** Fenster „Foto zuschneiden“: beim Vorschlag bleiben. */
const apply = async p => { await p.locator('dialog.zs-dlg').getByRole('button', { name: 'Übernehmen' }).click(); await expect(p.locator('dialog.zs-dlg')).toHaveCount(0); };

/** Bereich Ausgaben mit genau einem Ladevorgang öffnen: Erst Adresse, dann Neuladen würde eine laufende Antwort verwerfen. */
const toExpenses = async p => { await p.evaluate(() => history.replaceState(null, '', '#ausgaben')); await p.reload(); };

test('Beleg: großes Foto verkleinern, kleines behalten, großes PDF ablehnen', async ({ open }) => {
  test.setTimeout(60_000);
  const slug = 'bon-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/'; let sent = null;
  await api('cons', { name: 'Bon-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin()); await api(c + 'orga/module', { modules: { ausgaben: true } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung');
  // Die Testumgebung ist eine Demo und sperrt Belege: für das Formular aufheben, das Speichern abfangen
  await p.route('**/api/' + c + 'orga/ausgaben', async r => { if (r.request().method() === 'POST') { sent = r.request().postDataJSON(); return r.fulfill({ status: 201, json: { id: 'x' } }); } return r.fulfill({ json: { ...await api(c + 'orga/ausgaben', undefined, admin()), demo: false } }); });
  await toExpenses(p); await p.locator('#aus-neu').click(); await expect(p.getByText('Kassenbon mit mehreren Steuersätzen')).toBeVisible();
  const pick = p.locator('#aus-beleg'), form = p.locator('form', { has: p.locator('[name=payee]') }); await p.locator('[name=amount]').fill('43,17'); await p.locator('[name=tax]').fill('4,02'); await p.locator('[name=payee]').fill('Muster-Markt'); await p.locator('[name=number]').fill('Bon 4711');
  await pick.setInputFiles({ name: 'gross.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1100000, 32), Buffer.from('%%EOF')]) }); await expect(p.locator('#aus-beleg-err')).toContainText('größer als 1 MiB');
  await pick.setInputFiles({ name: 'kaputt.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('kein Bild') }); await expect(p.locator('#aus-beleg-err')).toContainText('kann der Browser nicht öffnen');
  const small = await photo(p, 300, 200, 'image/png'); await pick.setInputFiles({ name: 'klein.png', mimeType: 'image/png', buffer: small }); await apply(p); await expect(form).toContainText('klein.png'); await expect(form).not.toContainText('verkleinert'); await expect(p.locator('#aus-beleg-err')).toHaveCount(0);
  await expect(pick).toHaveCount(0); await p.getByRole('button', { name: 'Entfernen' }).click();
  // kleines JPEG mit angehängten Handydaten: wird neu gespeichert, damit der Server es annimmt
  const tail = Buffer.concat([await photo(p, 300, 200, 'image/jpeg', .8), Buffer.from('HANDYDATEN')]); await pick.setInputFiles({ name: 'anhang.jpg', mimeType: 'image/jpeg', buffer: tail }); await apply(p); await expect(form).toContainText('anhang.jpg');
  await form.getByRole('button', { name: 'Ausgabe speichern' }).click(); await expect.poll(() => sent?.amount).toBe(4317); expect([...Buffer.from(sent.base64, 'base64').subarray(-2)]).toEqual([0xff, 0xd9]); sent = null;
  await p.locator('#aus-neu').click(); await p.locator('[name=amount]').fill('43,17'); await p.locator('[name=tax]').fill('4,02'); await p.locator('[name=payee]').fill('Muster-Markt'); await p.locator('[name=number]').fill('Bon 4711');
  const big = await photo(p, 2400, 4200, 'image/jpeg', .95); expect(big.length).toBeGreaterThan(3e6); // gedreht aufgenommen, wie es Handys tun: Die Ausrichtung steht nur in den Bilddaten (EXIF 6 = um 90° drehen)
  const turned = Buffer.concat([big.subarray(0, 2), Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000', 'hex'), big.subarray(2)]); await pick.setInputFiles({ name: 'IMG_1.jpeg', mimeType: 'image/jpeg', buffer: turned }); await apply(p); await expect(form).toContainText(/IMG_1\.jpg · von .* MB auf .* verkleinert/, { timeout: 20_000 });
  expect(await p.locator('[name=payee]').inputValue()).toBe('Muster-Markt'); expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
  await form.getByRole('button', { name: 'Ausgabe speichern' }).click(); await expect.poll(() => sent?.amount).toBe(4317); expect(sent.tax).toBe(402);
  const raw = Buffer.from(sent.base64, 'base64'); expect(raw.length).toBeLessThanOrEqual(1048576); expect([raw[0], raw[1], raw[2], raw.at(-2), raw.at(-1)]).toEqual([0xff, 0xd8, 0xff, 0xff, 0xd9]); // so prüft es auch der Server
  const seen = await p.evaluate(async b => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return { ratio: i.height / i.width, w: i.width, dark: x.getImageData(i.width - 5, 5, 1, 1).data[0], light: x.getImageData(5, i.height - 5, 1, 1).data[0] }; }, sent.base64);
  expect(Math.abs(seen.ratio - 2400 / 4200)).toBeLessThan(.01); expect(seen.w).toBeGreaterThan(500); expect(seen.dark).toBeLessThan(40); expect(seen.light).toBeGreaterThan(100);
});

/** Weißer Bon mit Textzeilen, um 12° gekippt auf dunklem Tisch (500 × 1100 auf 1200 × 1600). */
const receipt = p => p.evaluate(async () => {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1200; c.height = 1600; x.fillStyle = '#4a3a2c'; x.fillRect(0, 0, 1200, 1600);
  x.translate(600, 800); x.rotate(12 * Math.PI / 180); x.fillStyle = '#f2f0ea'; x.fillRect(-250, -550, 500, 1100); x.fillStyle = '#222'; x.font = '34px monospace';
  for (let y = -480; y < 500; y += 70) x.fillText('Apfelschorle    2,49', -200, y);
  return c.toDataURL('image/jpeg', .92).split(',')[1];
}).then(b => Buffer.from(b, 'base64'));
/** Größe und Helligkeit etwas innerhalb der vier Ecken. */
const look = (p, base64) => p.evaluate(async b => {
  const i = new Image(); i.src = 'data:image/jpeg;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
  const dx = Math.max(30, Math.round(i.width * .04)), dy = Math.max(30, Math.round(i.height * .03)); // der Vorschlag lässt rundum etwa 18 Bildpunkte Luft
  return { w: i.width, h: i.height, corners: [[dx, dy], [i.width - dx, dy], [dx, i.height - dy], [i.width - dx, i.height - dy]].map(([a, b2]) => x.getImageData(a, b2, 1, 1).data[0]) };
}, base64);

test('Beleg zuschneiden: Vorschlag, Ecke ziehen, drehen, ganzes Foto, abbrechen, erneut öffnen', async ({ open }, info) => {
  test.setTimeout(90_000);
  const slug = 'cut-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/'; let sent = null;
  await api('cons', { name: 'Schnitt-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin()); await api(c + 'orga/module', { modules: { ausgaben: true } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung');
  await p.route('**/api/' + c + 'orga/ausgaben', async r => { if (r.request().method() === 'POST') { sent = r.request().postDataJSON(); return r.fulfill({ status: 201, json: { id: 'x' } }); } return r.fulfill({ json: { ...await api(c + 'orga/ausgaben', undefined, admin()), demo: false } }); });
  await toExpenses(p); await p.locator('#aus-neu').click();
  const pick = p.locator('#aus-beleg'), dlg = p.locator('dialog.zs-dlg'), frame = dlg.locator('.zs-frame'), form = p.locator('form', { has: p.locator('[name=payee]') });
  const fill = async () => { await p.locator('[name=amount]').fill('43,17'); await p.locator('[name=payee]').fill('Muster-Markt'); await p.locator('[name=number]').fill('Bon 4711'); };
  const save = async () => { sent = null; await form.getByRole('button', { name: 'Ausgabe speichern' }).click(); await expect.poll(() => sent?.amount).toBe(4317); return sent; };
  const button = name => dlg.getByRole('button', { name, exact: true }), size = () => frame.boundingBox();
  await fill();
  const photo = { name: 'bon.jpg', mimeType: 'image/jpeg', buffer: await receipt(p) };
  // Abbrechen beim ersten Mal: keine Datei, Eingaben bleiben
  await pick.setInputFiles(photo); await expect(dlg).toBeVisible(); await expect(dlg.getByRole('status')).toHaveText('Bon erkannt. Bitte prüfen, ob alles drauf ist.');
  await button('Abbrechen').click(); await expect(dlg).toHaveCount(0); await expect(pick).toBeVisible(); await expect(form).not.toContainText('bon.jpg'); await expect(p.locator('[name=payee]')).toHaveValue('Muster-Markt');
  // Vorschlag: passt ohne Querscrollen, Knöpfe im Bild; gespeichert ist der Bon ohne Tisch
  await pick.setInputFiles(photo); await expect(dlg).toBeVisible();
  for (const n of ['Übernehmen', 'Abbrechen']) await expect(button(n)).toBeInViewport({ ratio: 1 });
  expect(await p.evaluate(() => { const d = document.querySelector('dialog.zs-dlg'), tools = d.querySelector('.zs-tools'); return [d.scrollWidth - d.clientWidth, tools.scrollWidth - tools.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth]; })).toEqual([0, 0, 0]);
  await p.screenshot({ path: info.outputPath('zuschnitt.png') });
  // auch sehr schmal, flach und sehr breit: kein Querscrollen, Knöpfe erreichbar, Bild sichtbar
  const own = p.viewportSize();
  for (const [width, height] of [[320, 568], [740, 360], [2560, 1440]]) {
    await p.setViewportSize({ width, height });
    for (const n of ['Übernehmen', 'Abbrechen']) await expect(button(n)).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => (await dlg.locator('canvas').boundingBox()).height, { message: width + 'x' + height }).toBeGreaterThan(60);
    expect(await p.evaluate(() => [...document.querySelectorAll('dialog.zs-dlg, .zs-tools')].map(e => e.scrollWidth - e.clientWidth)), width + 'x' + height).toEqual([0, 0]);
  }
  await p.setViewportSize(own);
  await apply(p); await expect(form).toContainText('bon.jpg');
  let got = await look(p, (await save()).base64);
  expect(got.w).toBeGreaterThan(495); expect(got.w).toBeLessThan(545); expect(got.h).toBeGreaterThan(1095); expect(got.h).toBeLessThan(1145); for (const v of got.corners) expect(v).toBeGreaterThan(200);
  // Ecke ziehen und Tastatur; Esc verwirft, „Übernehmen“ merkt sich den Stand
  await p.locator('#aus-neu').click(); await fill(); await pick.setInputFiles(photo); await expect(dlg).toBeVisible(); await apply(p);
  const again = form.getByRole('button', { name: 'Zuschneiden' }), first = await (async () => { await again.click(); await expect(dlg).toBeVisible(); return size(); })();
  const corner = await button('Ecke unten rechts verschieben (Pfeiltasten)').boundingBox(); expect(corner.width).toBeGreaterThanOrEqual(40);
  await p.mouse.move(corner.x + 22, corner.y + 22); await p.mouse.down(); await p.mouse.move(corner.x - 8, corner.y - 38, { steps: 4 }); await p.mouse.up();
  const dragged = await size(); expect(first.width - dragged.width).toBeGreaterThan(20); expect(first.height - dragged.height).toBeGreaterThan(45);
  await button('Ecke unten rechts verschieben (Pfeiltasten)').press('Shift+ArrowUp'); const keyed = await size(); expect(keyed.height).toBeLessThan(dragged.height - 3); expect(Math.abs(keyed.width - dragged.width)).toBeLessThan(1);
  await button('Ganzen Rahmen verschieben (Pfeiltasten)').press('ArrowRight'); const moved = await size(); expect(moved.x).toBeGreaterThan(keyed.x); expect(Math.abs(moved.width - keyed.width)).toBeLessThan(1);
  await p.keyboard.press('Escape'); await expect(dlg).toHaveCount(0); await again.click(); expect(Math.abs((await size()).width - first.width)).toBeLessThan(1);
  await button('Linke Kante verschieben (Pfeiltasten)').press('Shift+ArrowRight'); const narrow = await size(); await apply(p); await expect(p.locator('[name=payee]')).toHaveValue('Muster-Markt');
  await again.click(); expect(Math.abs((await size()).width - narrow.width)).toBeLessThan(1);
  // Ganzes Foto: das Original bleibt Byte für Byte
  await button('Ganzes Foto').click(); await apply(p); await expect(form).not.toContainText('verkleinert');
  expect(Buffer.from((await save()).base64, 'base64').equals(photo.buffer)).toBe(true);
  // Drehen: Breite und Höhe tauschen, der Ausschnitt bleibt auf dem Bon; „Automatisch“ stellt den Vorschlag wieder her
  await p.locator('#aus-neu').click(); await fill(); await pick.setInputFiles(photo); await expect(dlg).toBeVisible();
  await button('Rechts drehen').click(); await button('Ganzes Foto').click(); await button('Automatisch').click(); await expect(dlg.getByRole('status')).toHaveText('Bon erkannt. Bitte prüfen, ob alles drauf ist.'); await button('Automatisch').click(); await expect(dlg.getByRole('status')).toHaveText('Suche den Bon …'); await expect(dlg.getByRole('status')).toHaveText('Bon erkannt. Der Rahmen saß schon richtig.'); await expect(dlg.locator('.zs-frame.zs-flash')).toHaveCount(1); await button('Rechts drehen').click(); await button('Links drehen').click(); await apply(p);
  got = await look(p, (await save()).base64); expect(got.w).toBeGreaterThan(495); expect(got.w).toBeLessThan(545); // „Ganzes Foto“ hat die Drehung zurückgesetzt
  await p.locator('#aus-neu').click(); await fill(); await pick.setInputFiles(photo); await button('Rechts drehen').click(); await apply(p);
  got = await look(p, (await save()).base64); expect(got.w).toBeGreaterThan(1095); expect(got.h).toBeLessThan(545); for (const v of got.corners) expect(v).toBeGreaterThan(200);
});

test('Raumplan: Bild vor dem Hochladen zuschneiden, Abbrechen lädt nichts hoch', async ({ open }) => {
  let sent = [];
  const p = await open('admin', '/c/demo/verwaltung#raeume');
  await p.route('**/api/c/demo/orga/raumplan/bild?**', r => { sent.push(new URL(r.request().url()).searchParams); return r.fulfill({ json: { ok: true } }); });
  await p.locator('summary', { hasText: 'Spielräume' }).click(); await p.getByRole('button', { name: /^Saal \d/ }).click();
  const input = p.getByLabel('Bild des Raumplans wählen'), dlg = p.locator('dialog.zs-dlg'), photo = { name: 'plan.jpg', mimeType: 'image/jpeg', buffer: await receipt(p) };
  p.on('dialog', d => d.accept());
  await input.setInputFiles(photo); await expect(dlg).toBeVisible(); await expect(dlg.getByRole('button', { name: 'Automatisch' })).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Abbrechen' }).click(); await expect(dlg).toHaveCount(0); expect(sent).toHaveLength(0);
  await input.setInputFiles(photo); await dlg.getByRole('button', { name: 'Links drehen' }).click(); await apply(p);
  await expect.poll(() => sent.length).toBe(1); expect([sent[0].get('w'), sent[0].get('h')]).toEqual(['1600', '1200']);
});
