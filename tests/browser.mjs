import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMockUpstream } from './mock-upstream.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let base = process.env.FIXTURE_BASE;
let mockBase = process.env.MOCK_BASE;
let mock = null;
let child = null;
if (!base) {
  mock = createMockUpstream();
  mock.state.weeklyIds = [];
  const mockPort = await mock.start();
  mockBase = `http://127.0.0.1:${mockPort}`;
  const port = 4110 + Math.floor(Math.random() * 100);
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['.output/server/index.mjs'], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      NUXT_API_BASE: mockBase,
      API_BASE_URL: mockBase,
      VITE_API_BASE_URL: mockBase,
      NUXT_UPSTREAM_TIMEOUT_MS: '800',
      UPSTREAM_TIMEOUT_MS: '800',
    },
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  process.on('exit', () => { try { child?.kill(); } catch {} });
  for (let i = 0; i < 150; i += 1) {
    try {
      const res = await fetch(`${base}/robots.txt`);
      if (res.status > 0) break;
    } catch {}
    await sleep(150);
  }
}
const edgePath = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const shotsDir = resolve('tests/screenshots');
mkdirSync(shotsDir, { recursive: true });
const FAVICON = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="20" fill="#a44935"/><text x="64" y="82" text-anchor="middle" font-size="64" fill="#fff">F</text></svg>';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail ? ` :: ${detail}` : ''}`);
}

const browser = await chromium.launch({ executablePath: edgePath, headless: true });
const consoles = [];
const requests = [];
function wire(page, label) {
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) {
      const text = msg.text();
      if (text.includes('favicon') || text.includes('ERR_CONNECTION_REFUSED') || text.includes('Failed to load resource')) return;
      consoles.push({ label, type: msg.type(), text });
    }
  });
  page.on('pageerror', (err) => consoles.push({ label, type: 'pageerror', text: String(err) }));
  page.on('request', (req) => requests.push({ label, url: req.url(), method: req.method() }));
}
async function prepareContext({ viewport, colorScheme, themeValue = null }) {
  const ctx = await browser.newContext({ viewport, colorScheme });
  await ctx.addInitScript(({ mock, t }) => {
    try {
      localStorage.setItem('api_base', mock);
      if (t) localStorage.setItem('theme', t);
      localStorage.setItem('cookie_notice_dismissed', '1');
      localStorage.setItem('non_linux_system_notice_dismissed', '1');
    } catch {}
  }, { mock: mockBase, t: themeValue });
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.includes('/uploads/') || url.includes('/favicon.svg')) {
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: FAVICON });
    }
    if (url.startsWith(base) || url.startsWith(mockBase) || url.startsWith('data:') || url.startsWith('blob:')) {
      return route.continue();
    }
    return route.abort();
  });
  return ctx;
}
async function gotoReady(page, path) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => Boolean(document.querySelector('#__nuxt')?.__vue_app__), null, { timeout: 15000 });
  await page.waitForTimeout(250);
}

// ===== 功能验证 =====
const context = await prepareContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
const page = await context.newPage();
wire(page, 'main');

requests.length = 0;
await gotoReady(page, '/app/org.mozilla.firefox');
await page.waitForFunction(() => document.querySelector('h1.app-name')?.textContent?.includes('Firefox'), null, { timeout: 10000 });
const detail = await page.evaluate(() => ({
  title: document.title,
  h1: document.querySelector('h1')?.textContent,
  summary: document.querySelector('.app-summary')?.textContent,
  canonical: document.querySelector('link[rel=canonical]')?.href,
  jsonLd: JSON.parse(document.querySelector('#page-jsonld')?.textContent || 'null'),
  theme: document.documentElement.getAttribute('data-bs-theme'),
  overflow: document.documentElement.scrollWidth > window.innerWidth || document.querySelector('.main-content').scrollWidth > document.querySelector('.main-content').clientWidth,
  descriptionScript: !!document.querySelector('.description-content script'),
  descriptionBadLink: [...document.querySelectorAll('.description-content a')].some((a) => (a.getAttribute('href') || '').startsWith('javascript:')),
}));
check('browser detail title/h1/summary', detail.h1 === 'Firefox 浏览器' && detail.summary?.includes('快速、私密'), JSON.stringify(detail));
check('browser detail canonical/jsonld', detail.canonical === 'https://apps.flatpak.cn/app/org.mozilla.firefox' && detail.jsonLd?.['@type'] === 'SoftwareApplication');
check('browser detail sanitized description', !detail.descriptionScript && !detail.descriptionBadLink);
check('browser detail no horizontal overflow desktop', !detail.overflow, JSON.stringify(detail));
await page.waitForTimeout(1300);
const viewReqs = requests.filter((r) => r.url.endsWith('/view') && r.method === 'POST');
const detailApiReqs = requests.filter((r) => /\/api\/public\/apps\/org\.mozilla\.firefox$/.test(r.url));
check('browser detail no duplicate hydration data request', detailApiReqs.length === 0, `data=${detailApiReqs.length} reqs=${requests.filter(r=>r.url.includes('/api/public')).map(r=>r.url).join(' | ')}`);
check('browser detail view count fired once', viewReqs.length === 1, `view=${viewReqs.length}`);

// 客户端路由切换 /app/firefox -> /app/vlc
await page.waitForSelector('aside.detail-sidebar a[href="/app/org.videolan.VLC"]', { timeout: 10000 });
const requestsBeforeNav = requests.length;
await page.evaluate(() => { window.__spaMarker = 'kept'; });
await page.locator('aside.detail-sidebar a[href="/app/org.videolan.VLC"]').first().click();
await page.waitForFunction(() => document.querySelector('h1.app-name')?.textContent === 'VLC 媒体播放器', null, { timeout: 10000 });
await page.waitForTimeout(1300);
const sessionChecks = requests.slice(requestsBeforeNav).filter(r => r.url.endsWith('/api/v2/auth/session') && r.method === 'GET');
check('SPA page switch rechecks account session once', sessionChecks.length === 1, String(sessionChecks.length));
const afterNav = await page.evaluate(() => ({
  marker: window.__spaMarker,
  h1: document.querySelector('h1.app-name')?.textContent,
  canonical: document.querySelector('link[rel=canonical]')?.href,
  title: document.title,
  oldContentGone: !(document.querySelector('.detail-main')?.textContent || '').includes('Firefox 浏览器'),
}));
check('client route switch SPA updates content/meta', afterNav.marker === 'kept' && afterNav.h1 === 'VLC 媒体播放器' && afterNav.canonical === 'https://apps.flatpak.cn/app/org.videolan.VLC' && afterNav.title.includes('VLC 媒体播放器') && afterNav.oldContentGone, JSON.stringify(afterNav));
const navRequests = requests.slice(requestsBeforeNav);
const vlcDataReqs = navRequests.filter((r) => r.url.includes('/api/public/apps/org.videolan.VLC'));
const vlcCommentsReqs = navRequests.filter((r) => r.url.includes('/api/v2/comments') && r.url.includes('org.videolan.VLC'));
const vlcRelatedReqs = navRequests.filter((r) => r.url.includes('/for-app/org.videolan.VLC'));
check('client route switch fetches VLC once without duplicate calls', vlcDataReqs.length === 1 && vlcCommentsReqs.length === 1 && vlcRelatedReqs.length === 1, `data=${vlcDataReqs.length} comments=${vlcCommentsReqs.length} related=${vlcRelatedReqs.length}`);

// 直接打开详情页，覆盖桌面导航与移动导航的切换边界。
for (const width of [767, 768]) {
  await page.setViewportSize({ width, height: 844 });
  await gotoReady(page, '/app/org.mozilla.firefox');
  const desktop = width >= 768;
  const top = await page.locator('.app-navbar__nav').isVisible();
  const bottom = await page.locator('.app-bottom-nav').isVisible();
  check('direct detail navigation at ' + width, top === desktop && bottom !== desktop);
  if (desktop) {
    check('compact desktop service icon visible', await page.locator('.app-navbar__service .app-icon').isVisible());
    check('compact desktop has one search control', await page.locator('.app-navbar__actions > button[aria-label="打开快速搜索"]:visible').count() === 0 &&
      await page.locator('.app-navbar__search-link').isVisible());
  }
}
await page.setViewportSize({ width: 1440, height: 900 });

// 主题切换与持久化
const beforeTheme = await page.evaluate(() => document.documentElement.getAttribute('data-bs-theme'));
await page.locator('.app-navbar__theme').click();
const afterTheme = await page.evaluate(() => ({
  theme: document.documentElement.getAttribute('data-bs-theme'),
  stored: localStorage.getItem('theme'),
}));
check('theme toggle works and persists', afterTheme.theme !== beforeTheme && ['light', 'dark'].includes(afterTheme.theme) && afterTheme.stored === afterTheme.theme, JSON.stringify({ beforeTheme, afterTheme }));
if (afterTheme.theme === 'dark') await page.locator('.app-navbar__theme').click();

// 首页交互
let releaseWeekly;
if (mock) {
  const gate = new Promise(resolve => { releaseWeekly = resolve; });
  await page.route('**/app-picks/app-of-the-week/**', async route => {
    await gate;
    await route.continue();
  }, { times: 1 });
}
await gotoReady(page, '/');
if (mock) {
  const feature = page.locator('#weekly-feature');
  const counter = page.locator('.editor-controls [aria-live]');
  const categoryTop = () => page.locator('.home-categories').evaluate(el => el.getBoundingClientRect().top);
  await page.locator('a.daily-pick').waitFor({ timeout: 8000 });
  const beforeWeekly = await categoryTop();
  check('pending weekly does not show a carousel placeholder', await page.locator('.editor-lead').count() === 0);
  const weeklyResponse = page.waitForResponse(r => r.url().includes('/app-picks/app-of-the-week/'));
  releaseWeekly();
  await (await weeklyResponse).finished();
  await page.locator('.editor-side:only-child').waitFor({ timeout: 8000 });
  check('empty weekly keeps categories in place', Math.abs(await categoryTop() - beforeWeekly) < 1);
  check('empty weekly hides entire lead even with recommendations',
    await page.locator('.editor-lead, .editor-controls').count() === 0 &&
    await page.locator('#recommended-title').isVisible());
  check('remaining cards fill editor board', await page.locator('.editor-side').evaluate(el =>
    Math.abs(el.offsetWidth - el.parentElement.clientWidth) <= 1));
  mock.state.weeklyIds = ['org.gimp.GIMP'];
  await gotoReady(page, '/');
  await feature.waitFor({ timeout: 8000 });
  check('single custom pick displays without carousel controls',
    await feature.getAttribute('href') === '/app/org.gimp.GIMP' &&
    await page.locator('.editor-controls').count() === 0);
  mock.state.weeklyIds = ['org.mozilla.firefox', 'org.videolan.VLC', 'org.gimp.GIMP'];
  await gotoReady(page, '/');
  await page.locator('[aria-label="本周精选切换"]').waitFor({ timeout: 8000 });
  check('weekly API supplies three picks', await counter.textContent() === '1 / 3');
  await page.locator('.editor-controls button').first().click();
  check('weekly wraparound matches app and count',
    await counter.textContent() === '3 / 3' &&
    await feature.getAttribute('href') === '/app/org.gimp.GIMP' &&
    await feature.locator('h3').textContent() === 'GIMP');
  await page.locator('.editor-controls button').last().click();
  check('weekly next restores first app and count',
    await counter.textContent() === '1 / 3' &&
    await feature.getAttribute('href') === '/app/org.mozilla.firefox');
}
check('home SSR hydrated visible h1', await page.locator('h1').first().textContent() === '发现 Linux 应用');
check('home no horizontal overflow desktop', await page.evaluate(() => {
  const main = document.querySelector('.main-content');
  return main.scrollWidth <= main.clientWidth + 1;
}));

await gotoReady(page, '/filter/all?scope=recommended');
await page.locator('[data-catalog-id="org.mozilla.firefox"] .app-card__meta').filter({ hasText: 'Mozilla' }).waitFor({ timeout: 8000 });
check('sparse recommendation shows developer after entering viewport', true);

// 搜索
await gotoReady(page, '/search?keyword=Firefox');
await page.waitForFunction(() => document.querySelector('.search-results')?.textContent?.includes('Firefox 浏览器'), null, { timeout: 10000 });
check('search client displays results', (await page.locator('.search-results').textContent()).includes('Firefox 浏览器'));
check('search meta noindex', await page.evaluate(() => document.querySelector('meta[name="robots"]')?.content.includes('noindex')));

const category = page.locator('#search-result-category');
await category.selectOption('network');
await page.waitForURL(url => url.searchParams.get('category') === 'network');
check('category selection survives navigation', await category.inputValue() === 'network');

const searchBox = page.locator('.catalog-search-form [role="combobox"]');
await searchBox.fill('VLC');
await page.locator('.catalog-suggest [role="option"]').first().waitFor({ timeout: 5000 });
await searchBox.press('ArrowDown');
check('keyboard selects a suggestion', await searchBox.evaluate(el =>
  document.getElementById(el.getAttribute('aria-activedescendant'))?.getAttribute('aria-selected') === 'true'));
await searchBox.press('Escape');
check('Escape dismisses suggestions', await searchBox.getAttribute('aria-expanded') === 'false');

await searchBox.press('Control+k');
await page.locator('dialog.gs-panel[open] .gs-input').waitFor({ timeout: 5000 });
check('quick search accepts keyboard input', await page.locator('.gs-input').evaluate(el => document.activeElement === el));
await page.keyboard.press('Escape');
check('quick search restores focus', await searchBox.evaluate(el => document.activeElement === el));

// 分类筛选
await gotoReady(page, '/filter/all');
check('filter page SSR content', (await page.locator('h1').textContent()).includes('全部应用'));
const filterLinks = await page.locator('.catalog-chip').count();
check('filter has interactive facet links', filterLinks > 0, String(filterLinks));
if (filterLinks > 0) {
  await page.locator('.catalog-chip').first().click();
  await page.waitForTimeout(500);
  check('filter chip updates URL client-side', page.url().includes('keyword_tag='), page.url());
}

if (mock) {
  for (const path of ['/search?keyword=Firefox&category=network', '/filter/all?scope=recommended']) {
    await gotoReady(page, path + '&page=999');
    await page.waitForURL(base + path, { timeout: 8000 });
    check('client corrects page preserving filters ' + path, true);
  }
  await gotoReady(page, '/collections/demo');
  await page.getByText('示例应用集', { exact: true }).first().waitFor({ timeout: 8000 });
  check('collection API renders content', true);
  await gotoReady(page, '/filter/all?page=999');
  check('invalid catalog page displays 404', (await page.locator('body').textContent()).includes('页面不存在'));
}

// 私有页面与本地服务离线提示
await gotoReady(page, '/me');
check('me page renders client personal page', (await page.locator('h1').textContent()) === '我的');
check('me page login prompt visible', (await page.locator('.my-page').textContent()).includes('登录'));
await gotoReady(page, '/manage/apps');
await page.waitForTimeout(400);
const manageText = await page.locator('.manage-page').textContent();
check('offline management skips installed list and update checks',
  !consoles.some(c => /加载已安装应用列表失败|检查更新失败/.test(c.text)));
check('manage page offline notice visible', manageText.includes('尚未安装') || manageText.includes('服务未连接') || manageText.includes('浏览器已拦截') || manageText.includes('尚未安装'), manageText.slice(0, 200));

// 404
const notFoundRes = await page.goto(`${base}/app/org.example.Missing`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.notfound-state', { timeout: 10000 });
check('404 page browser renders original error UI', notFoundRes.status() === 404 && (await page.locator('.notfound-state').textContent()).includes('未找到该应用'));
check('404 page meta noindex', await page.evaluate(() => document.querySelector('meta[name="robots"]')?.content.includes('noindex')));

console.log('main console issues:', consoles.length ? consoles : 'none');
check('no hydration/console errors on main flows', consoles.filter((c) => /Hydration|Mismatch|hydration|Vue warn|Uncaught/i.test(c.text)).length === 0, JSON.stringify(consoles.slice(0, 10)));
await context.close();

// ===== 截图矩阵 =====
const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
];
const pages = [
  ['home', '/'],
  ['app-firefox', '/app/org.mozilla.firefox'],
  ['app-vlc', '/app/org.videolan.VLC'],
  ['filter', '/filter/all'],
  ['search', '/search?keyword=Firefox'],
  ['collections', '/collections'],
  ['collection-demo', '/collections/demo'],
  ['me', '/me'],
  ['manage', '/manage/apps'],
];
const shotPaths = [];
for (const vp of viewports) {
  for (const theme of ['light', 'dark']) {
    const ctx = await prepareContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: theme, themeValue: theme });
    const p = await ctx.newPage();
    wire(p, `${vp.name}-${theme}`);
    for (const [name, path] of pages) {
      await gotoReady(p, path);
      const state = await p.evaluate(() => {
        const main = document.querySelector('.main-content') || document.documentElement;
        return {
          overflow: Math.max(0, main.scrollWidth - main.clientWidth),
          theme: document.documentElement.getAttribute('data-bs-theme'),
          topNav: document.querySelector('.app-navbar__nav')?.getBoundingClientRect().height,
          bottomNav: document.querySelector('.app-bottom-nav')?.getBoundingClientRect().height,
          h1: document.querySelector('h1')?.textContent || '',
        };
      });
      check(`no horizontal overflow ${vp.name}/${theme}/${name}`, state.overflow <= 1, `overflow=${state.overflow}`);
      if (vp.name === 'desktop') check(`desktop top nav visible ${theme}/${name}`, state.topNav > 0 && state.bottomNav === 0, JSON.stringify(state));
      if (vp.name === 'mobile') check(`mobile bottom nav visible ${theme}/${name}`, state.bottomNav > 0 && state.topNav === 0, JSON.stringify(state));
      const file = resolve(shotsDir, `${vp.name}-${theme}-${name}.png`);
      await p.screenshot({ path: file, fullPage: false });
      shotPaths.push(file);
    }
    await ctx.close();
  }
}
console.log('screenshots:', shotPaths.length, shotsDir);
console.log('all console issues:', consoles.length ? consoles.slice(0, 20) : 'none');
check('no hydration/console errors across screenshot matrix', consoles.filter((c) => /Hydration|Mismatch|hydration|Vue warn|Uncaught/i.test(c.text)).length === 0, JSON.stringify(consoles.slice(0, 10)));

await browser.close();
if (child) child.kill();
if (mock) await mock.stop();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} browser checks passed`);
if (failed.length) process.exitCode = 1;
