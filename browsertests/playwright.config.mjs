import { defineConfig, devices } from '@playwright/test';
import { URL_BASE } from './umgebung.mjs';
const phone = devices['iPhone 12 Mini'], turned = devices['iPhone 12 Mini landscape'];
// PW_CHROMIUM: schon vorhandenes Chrome/Chromium benutzen, statt eins zu laden (z. B. /usr/bin/chromium)
const own = process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {};
export default defineConfig({
  testDir: '.', testMatch: '*.pw.mjs', outputDir: '../.wrangler/browsertests-ergebnis' + (process.env.PW_PORT || ''), timeout: process.env.CI ? 100000 : 30000, /* die Prüfrechner auf GitHub sind unterschiedlich schnell; lange Abläufe brauchen dort mit iPhone-Technik über eine Minute */ expect: { timeout: process.env.CI ? 20000 : 7000 }, workers: process.env.CI ? 3 : 4, fullyParallel: true, forbidOnly: !!process.env.CI, retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : [['line']], globalSetup: './umgebung.mjs',
  use: { trace: 'off', screenshot: 'only-on-failure' },
  webServer: { command: 'node browsertests/server.mjs', cwd: '..', url: URL_BASE + '/api/status', timeout: 90000, reuseExistingServer: false },
  projects: [
    { name: 'chrome-pc', use: { browserName: 'chromium', viewport: { width: 1300, height: 900 }, ...own } },
    { name: 'safari-pc', use: { browserName: 'webkit', viewport: { width: 1300, height: 900 } } },
    { name: 'safari-iphone', use: { ...phone } },
    { name: 'safari-iphone-quer', use: { ...turned } },
    ...(process.env.PW_CHROMIUM ? [{ name: 'chrome-handy', use: { ...phone, browserName: 'chromium', defaultBrowserType: undefined, ...own } }, { name: 'chrome-quer', use: { ...turned, browserName: 'chromium', defaultBrowserType: undefined, ...own } }] : []),
  ],
});
