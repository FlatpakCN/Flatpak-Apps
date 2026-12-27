import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { createMockUpstream } from './mock-upstream.mjs';
import { createMockRuntime } from './mock-runtime.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail ? ` :: ${detail}` : ''}`);
}
async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try { const res = await fetch(url); if (res.status > 0) return; } catch {}
    await sleep(150);
  }
  throw new Error('server not ready');
}

const FAVICON = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="20" fill="#a44935"/></svg>';
const upstream = createMockUpstream();
upstream.state.authenticated = true;
const upstreamPort = await upstream.start();
const runtime = createMockRuntime();
const runtimePort = await runtime.start(52013);

const port = 3810 + Math.floor(Math.random() * 100);
const child = spawn(process.execPath, ['.output/server/index.mjs'], {
  env: {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    NUXT_API_BASE: `http://127.0.0.1:${upstreamPort}`,
    API_BASE_URL: `http://127.0.0.1:${upstreamPort}`,
    VITE_API_BASE_URL: `http://127.0.0.1:${upstreamPort}`,
    UPSTREAM_TIMEOUT_MS: '800',
  },
  stdio: ['ignore', 'ignore', 'ignore'],
});
const base = `http://127.0.0.1:${port}`;
runtime.state.browserOrigin = base;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript((mock) => {
  try {
    localStorage.setItem('api_base', mock);
    localStorage.setItem('cookie_notice_dismissed', '1');
    localStorage.setItem('non_linux_system_notice_dismissed', '1');
  } catch {}
}, `http://127.0.0.1:${upstreamPort}`);
await context.route('**/*', async (route) => {
  const url = route.request().url();
  if (url.includes('/uploads/') || url.includes('/favicon.svg')) {
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: FAVICON });
  }
  if (url.startsWith('http://127.0.0.1:') || url.startsWith('http://localhost') || url.startsWith('data:') || url.startsWith('blob:')) {
    return route.continue();
  }
  return route.abort();
});
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && /Hydration|Mismatch|hydration/i.test(m.text())) pageErrors.push(m.text()); });

const upstreamRequests = [];
page.on('request', (req) => upstreamRequests.push({ url: req.url(), method: req.method() }));

try {
  await waitForServer(`${base}/robots.txt`);

  // ===== SSR 与浏览器本机服务隔离 =====
  const runtimeBefore = runtime.state.requests.length;
  const ssrPage = await fetch(`${base}/app/org.mozilla.firefox`);
  const ssrHtml = await ssrPage.text();
  check('SSR keeps app content visible while runtime controls wait', ssrHtml.includes('检测本机服务') && ssrHtml.includes('Firefox 浏览器'));
  check('SSR renders app without touching local runtime service', ssrPage.status === 200 && runtime.state.requests.length === runtimeBefore && ssrHtml.includes('Firefox 浏览器'), `status=${ssrPage.status} runtimeReqs=${runtime.state.requests.length - runtimeBefore}`);

  // ===== 本机服务在线 + 一键安装 / 卸载写操作（模拟服务） =====
  await page.goto(`${base}/app/org.mozilla.firefox`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(document.querySelector('#__nuxt')?.__vue_app__));
  await page.waitForFunction(() => document.querySelector('.app-navbar__service')?.textContent?.includes('已连接'), null, { timeout: 10000 });
  check('runtime mock health makes topbar online', true);

  await page.waitForFunction(() => [...document.querySelectorAll('.info-card__operations button')].some((b) => b.textContent.includes('安装')), null, { timeout: 10000 });
  await page.locator('.info-card__operations button', { hasText: '安装' }).first().click();
  await page.waitForSelector('#install-remote-select', { timeout: 5000 });
  const selectedSource = await page.locator('#install-remote-select').inputValue();
  check('install dialog picks flathub source', selectedSource.includes('flathub'), selectedSource);
  await page.locator('dialog[open] .dialog-footer button', { hasText: '开始安装' }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('.info-card__operations button')].some((b) => b.textContent.includes('启动')), null, { timeout: 12000 });
  const installReq = runtime.state.requests.find((r) => r.method === 'POST' && r.path === '/api/tasks/install');
  check('install writes to mock runtime task API', installReq && installReq.body?.app_id === 'org.mozilla.firefox' && installReq.body?.remote === 'flathub', JSON.stringify(installReq));
  check('mock installed list updated after install', runtime.state.installed.some((a) => a.app_id === 'org.mozilla.firefox'));

  await page.locator('.info-card__operations button', { hasText: '卸载' }).first().click();
  await page.waitForFunction(() => [...document.querySelectorAll('.info-card__operations button')].some((b) => b.textContent.trim() === '安装'), null, { timeout: 12000 });
  const removeReq = runtime.state.requests.find((r) => r.method === 'POST' && r.path === '/api/tasks/remove');
  check('uninstall writes to mock runtime task API', removeReq && removeReq.body?.app_id === 'org.mozilla.firefox', JSON.stringify(removeReq));
  check('mock installed list updated after uninstall', !runtime.state.installed.some((a) => a.app_id === 'org.mozilla.firefox'));

  // ===== 收藏（登录态） =====
  await page.waitForFunction(() => document.querySelector('.app-top-actions button[title="收藏"]'), null, { timeout: 10000 });
  await page.locator('.app-top-actions button[title="收藏"]').click();
  await page.waitForSelector('.app-top-actions button[title="取消收藏"]', { timeout: 5000 });
  check('favorite writes account favorite API', upstream.state.favorites.app.has('org.mozilla.firefox'), [...upstream.state.favorites.app].join(','));
  check('favorite heart updates locally', true);

  // ===== 应用集：添加到应用集 =====
  await page.locator('.app-top-actions button[title="添加到应用集"]').click();
  await page.waitForSelector('.collection-picker__row', { timeout: 5000 });
  await page.locator('.collection-picker__row').first().click();
  await page.waitForFunction(() => document.querySelector('.collection-picker__row')?.textContent?.includes('1 个应用'), null, { timeout: 5000 });
  const collectionAppWrite = Object.keys(upstream.state.counts).some((p) => p.startsWith('/api/v2/user/collections/demo/apps'));
  check('add/remove collection app API called', collectionAppWrite, JSON.stringify(upstream.state.counts));
  await page.locator('dialog[open] .dialog-header .btn-close').first().click();

  // ===== 评论：发表 =====
  const composer = page.locator('.comments-editor');
  await composer.scrollIntoViewIfNeeded();
  const editor = composer.locator('textarea.vditor-sv');
  await editor.waitFor({ timeout: 12000 });
  check('comment Vditor toolbar and length limit', await composer.locator('.vditor-toolbar').isVisible() && await editor.getAttribute('maxlength') === '2000');
  await editor.press('Tab');
  check('Tab indents instead of inserting "undefined"', await editor.inputValue() === '\t');
  await editor.press('Shift+Tab');
  check('Shift+Tab outdents and keeps focus', await editor.inputValue() === '' && await editor.evaluate(el => el === document.activeElement));
  await editor.press('Shift+Tab');
  check('Shift+Tab without indentation moves focus out', await editor.evaluate(el => el !== document.activeElement));
  await editor.fill('自动化测试评论');
  await editor.selectText();
  await composer.locator('button[data-type="bold"]').click();
  check('toolbar applies bold Markdown', await editor.inputValue() === '**自动化测试评论**');
  await editor.fill('**自动化测试评论**：Great app!');
  await composer.getByRole('button', { name: '预览', exact: true }).click({ timeout: 5000 });
  check('preview renders formatted Markdown', await composer.locator('.comment-preview strong').textContent() === '自动化测试评论');
  await composer.getByRole('button', { name: '编辑', exact: true }).click();
  await composer.locator('button', { hasText: '发表评论' }).click();
  await page.locator('.comments-list strong', { hasText: '自动化测试评论' }).first().waitFor({ timeout: 8000 });
  const posted = upstream.state.comments.find(c => c.content === '**自动化测试评论**：Great app!' && c.targetKey === 'org.mozilla.firefox');
  check('comment saves raw Markdown and resets Vditor', posted && await editor.inputValue() === '');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.comment-reply-link').first().click();
  const reply = page.locator('.cm-dialog textarea.vditor-sv');
  await reply.waitFor({ timeout: 6000 });
  check('mobile reply fits screen', await page.locator('.cm-dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  const parserLoads = upstreamRequests.filter(r => r.url.includes('/_nuxt/lute.min.'));
  check('composer and reply share one same-origin Lute script', parserLoads.length === 1 && parserLoads[0].url.startsWith(base));
  await reply.fill('回复 **收到**');
  await page.locator('.cm-footer button', { hasText: '回复' }).click();
  await page.locator('.cm-dialog').waitFor({ state: 'hidden', timeout: 6000 });
  check('reply preserves Markdown and parent', upstream.state.comments.some(c => c.parentId === posted?.id && c.content === '回复 **收到**'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.app-navbar__theme').click();
  check('editor follows site theme', await composer.locator('.vditor').evaluate(el => el.classList.contains('vditor--dark') === (document.documentElement.dataset.bsTheme === 'dark')));
  await page.locator('.app-navbar__theme').click();

  await page.route('**/_nuxt/lute.min.*.js', route => route.abort());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await composer.scrollIntoViewIfNeeded();
  const fallback = composer.locator('textarea.form-control');
  await fallback.waitFor({ timeout: 8000 });
  await fallback.fill('**备用编辑**');
  check('Markdown input survives a parser network failure',
    await composer.locator('button', { hasText: '发表评论' }).isEnabled());
  await page.unroute('**/_nuxt/lute.min.*.js');

  // ===== 我的：应用集创建 =====
  await page.goto(`${base}/me?tab=collections`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(document.querySelector('#__nuxt')?.__vue_app__));
  await page.waitForSelector('button:has-text("创建应用集")', { timeout: 8000 });
  await page.locator('button', { hasText: '创建应用集' }).first().click();
  await page.waitForSelector('#coll-create-name', { timeout: 5000 });
  await page.locator('#coll-create-name').fill('自动化应用集');
  await page.locator('#coll-create-desc').fill('由自动化测试创建');
  await page.locator('dialog[open] .dialog-footer button', { hasText: '创建' }).click();
  await page.waitForFunction(() => document.body.textContent.includes('自动化应用集'), null, { timeout: 8000 });
  check('collection create POST works', upstream.state.collections.some((c) => c.name === '自动化应用集'));

  // ===== 应用集详情：登录态私有状态刷新与收藏 =====
  await page.goto(`${base}/collections/demo`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(document.querySelector('#__nuxt')?.__vue_app__));
  await page.waitForFunction(() => document.querySelector('.collection-page')?.textContent?.includes('编辑'), null, { timeout: 8000 });
  const favBtn = page.locator('.collection-header button', { hasText: '收藏' }).first();
  await favBtn.click();
  await page.waitForFunction(() => document.querySelector('.collection-header')?.textContent?.includes('已收藏'), null, { timeout: 5000 });
  check('collection favorite writes API', upstream.state.favorites.collection.has('demo'));

  // ===== 搜索 =====
  await page.goto(`${base}/search?keyword=VLC`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(document.querySelector('#__nuxt')?.__vue_app__));
  await page.waitForFunction(() => document.querySelector('.search-results')?.textContent?.includes('VLC 媒体播放器'), null, { timeout: 8000 });
  check('search returns VLC result', true);

  page.setDefaultTimeout(6500);
  await page.goto(base + '/me?auth_error=1&tab=favorites#account');
  await page.waitForURL(base + '/me?tab=favorites#account');
  await page.locator('button[title="取消收藏"]').first().click();
  await page.waitForSelector('button[title="取消收藏"]', { state: 'hidden' });
  check('my favorites removes the selected app', !upstream.state.favorites.app.has('org.mozilla.firefox'));
  await page.getByRole('button', { name: '退出登录' }).click();
  const login = page.getByRole('button', { name: '登录/注册' });
  await login.waitFor();
  check('logout closes backend session', !upstream.state.authenticated);
  const guestStart = upstreamRequests.length;
  const guest = await context.newPage();
  guest.on('request', req => upstreamRequests.push({ url: req.url(), method: req.method() }));
  await guest.goto(base + '/app/org.mozilla.firefox', { waitUntil: 'domcontentloaded' });
  await guest.locator('.comments-login-hint').scrollIntoViewIfNeeded({ timeout: 8000 });
  check('guest comments skip Vditor', !await guest.locator('.comment-vditor').count() &&
    !upstreamRequests.slice(guestStart).some(r => r.url.includes('/_nuxt/lute.min.')));
  await guest.close();
  let returnTo;
  await page.route('**/api/v2/auth/start**', route => {
    returnTo = new URL(route.request().url()).searchParams.get('returnTo');
    upstream.state.authenticated = true;
    return route.fulfill({ status: 303, headers: { location: base + returnTo } });
  });
  await login.click();
  await page.getByRole('button', { name: '退出登录' }).waitFor();
  check('login preserves tab and hash without stale auth error', returnTo === '/me?tab=favorites#account', returnTo);

  await page.goto(base + '/me?tab=collections');
  await page.locator('button', { hasText: '创建应用集' }).first().click();
  await page.locator('#coll-create-name').fill('账号一的草稿');
  upstream.state.sessionUser = { id: 8, displayName: '另一个用户' };
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('.my-user-card h2', { hasText: '另一个用户' }).waitFor();
  await page.locator('#coll-create-name').waitFor({ state: 'hidden' });
  check('account switch discards private draft', true);

  runtime.state.requiredToken = 'first1-test-1111';
  const fromRequest = runtime.state.requests.length;
  await page.goto(base + '/manage/apps');
  await page.getByRole('link', { name: '配置访问凭证' }).click();
  await page.waitForURL(base + '/manage/settings#runtime-credentials');
  check('missing credential routes to settings without loading installed list',
    !runtime.state.requests.slice(fromRequest).some(r => r.path === '/api/list'));
  const input = page.locator('#runtime-token');
  const verify = async candidate => {
    await input.fill(candidate);
    await input.press('Enter');
  };
  await verify('invalid');
  await page.getByText('凭证无效，请检查后重试').first().waitFor();
  check('invalid credential not persisted', await page.evaluate(() => !localStorage.runtime_token));
  await verify(runtime.state.requiredToken);
  await page.getByText('first1…1111').waitFor();
  runtime.state.requiredToken = 'second-test-2222';
  await verify(runtime.state.requiredToken);
  await page.getByText('second…2222').waitFor();
  check('credential rotation updates mask and storage', await page.evaluate(() => localStorage.runtime_token) === runtime.state.requiredToken);
  await page.locator('#runtime-api-url').fill('http://localhost:52013');
  check('editing address leaves active service unchanged', await page.evaluate(() => !localStorage.runtime_api_base?.includes('localhost')));
  const list = page.waitForResponse(r => new URL(r.url()).pathname === '/api/list' && r.status() === 200);
  await page.goto(base + '/manage/apps');
  await list;
  await page.getByText('暂无已安装的应用', { exact: true }).waitFor();
  check('installed apps loads with saved credential', true);
  const remotes = page.waitForResponse(r => new URL(r.url()).pathname === '/api/remotes' && r.status() === 200);
  await page.goto(base + '/manage/remotes');
  await remotes;
  check('remote management uses saved credential', true);
  await page.goto(base + '/manage/settings');
  await page.route('http://localhost:52013/api/health', route => route.fulfill({ json: { success: true }, headers: { 'access-control-allow-origin': '*' } }));
  await page.locator('#runtime-api-url').fill('http://localhost:52013');
  await page.getByRole('button', { name: '测试并保存地址' }).click();
  await page.waitForFunction(() => localStorage.runtime_api_base === 'http://localhost:52013');
  check('switching runtime clears previous token', await page.evaluate(() => !localStorage.runtime_token));

  check('no hydration/page errors in integration flow', pageErrors.length === 0, JSON.stringify(pageErrors));
} catch (error) {
  check('integration test execution', false, JSON.stringify(pageErrors) + (error.stack || String(error)));
} finally {
  await browser.close();
  child.kill();
  await runtime.stop();
  await upstream.stop();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} integration checks passed`);
  if (failed.length) process.exitCode = 1;
}
