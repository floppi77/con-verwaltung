// Bilder für die Anleitungen: npm run anleitungen (Aufruf und Ablauf siehe docs/Entwicklung.md, „Anleitungen“)
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import base from '../browsertests/playwright.config.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), own = process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {};
export default { ...base, testDir: here, testMatch: 'bilder.pw.mjs', outputDir: path.join(here, '../.wrangler/bilder-ergebnis'), globalSetup: path.join(here, '../browsertests/umgebung.mjs'),
  webServer: { ...base.webServer, cwd: path.join(here, '..') }, timeout: 40000, retries: 1, reporter: [['line']], workers: 8, projects: [{ name: 'bilder', use: { browserName: 'chromium', ...own } }] };
