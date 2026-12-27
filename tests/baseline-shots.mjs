import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const shotsDir = resolve('tests/screenshots-baseline');
mkdirSync(shotsDir, { recursive: true });
const FAVICON = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="20" fill="#a44935"/></svg>';
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const base = 'http://127.0.0.1:5273';
const mock = 'http://127.0.0.1:4010';
const pages = [
  ['desktop-light-home', '/', 'desktop', 'light'],
  ['desktop-dark-home', '/', 'desktop', 'dark'],
  ['desktop-light-app', '/app/org.mozilla.firefox', 'desktop', 'light'],
  ['desktop-dark-app', '/app/org.mozilla.firefox', 'desktop', 'dark'],
  ['mobile-light-home', '/', 'mobile', 'light'],
  ['mobile-dark-home', '/', 'mobile', 'dark'],
];
for (const [name, path, vp, theme] of pages) {
  const viewport = vp === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const ctx = await browser.newContext({ viewport, colorScheme: theme });
  await ctx.addInitScript(({ mock, t }) => {
    localStorage.setItem('api_base', mock);
    localStorage.setItem('theme', t);
    localStorage.setItem('cookie_notice_dismissed', '1');
    localStorage.setItem('non_linux_system_notice_dismissed', '1');
  }, { mock, t: theme });
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.includes('/uploads/') || url.includes('/favicon.svg')) {
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: FAVICON });
    }
    if (url.startsWith('http://127.0.0.1:') || url.startsWith('http://localhost')) return route.continue();
    return route.abort();
  });
  const page = await ctx.newPage();
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/`); if (r.status) break; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1800);
  const file = resolve(shotsDir, `${name}.png`);
  await page.screenshot({ path: file });
  console.log('captured', file);
  await ctx.close();
}
await browser.close();
