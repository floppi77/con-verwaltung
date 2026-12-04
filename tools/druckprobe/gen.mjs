// Druckprobe: Aushang und Orga-Hinweise als HTML erzeugen (danach mit print.cjs in Electron zu PDF, Seitenzahl prüfen).
// Aufruf:  cd <ausgabeordner> && node <projekt>/tools/druckprobe/gen.mjs
import { aushang, orgaHinweise } from '../../public/verwaltung-druck.js';
import { writeFileSync } from 'node:fs';
const c = { brand: '#1e6b3c', dark: '#14482a', kicker: '#cfe8d8', sub: '#e6f2ea', soft: '#e7f3ec', ink: '#14482a' };
const base = { name: 'VPS Con 2027', subtitle: 'Vier Tage, viele Spiele.', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '12:00' };
const qr = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#000"/></svg>';
const fake = f => { let h = ''; return { document: { open() {}, write(s) { h += s; }, close() { writeFileSync(f, h); } }, focus() {}, print() {} }; };
globalThis.setTimeout = () => 0;
const logo = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
aushang(fake('aushang.html'), { con: { ...base, boardClosed: false }, url: 'https://example.org/c/vps-con-2027', logo, qr, kontakt: 'Anna, Ben oder Chris', c });
aushang(fake('aushangnick.html'), { con: { ...base, boardClosed: false, nameMode: 'nick' }, url: 'https://example.org/c/vps-con-2027', logo, qr, kontakt: 'Anna, Ben oder Chris', c });
aushang(fake('aushangzu.html'), { con: { ...base, boardClosed: true }, url: 'https://example.org/c/vps-con-2027', logo, qr, kontakt: 'Anna, Ben oder Chris', c });
orgaHinweise(fake('orga.html'), { con: base, logo, orgaUrl: 'https://example.org/c/x?admin=abc', orgaQr: qr, c });
