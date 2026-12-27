import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CATEGORY_NAMES } from '../src/services/categories.js';

const dist = process.env.DIST_DIR || 'dist';
const origin = (process.env.SITE_ORIGIN || 'https://apps.flatpak.cn').replace(/\/+$/, '');
const read = (file) => readFileSync(join(dist, file), 'utf8');
// 应用页是 app-pages/<appId>/index.html（见 generate-static.mjs），其余页面是 <path>/index.html
const fileOf = (path) => (path.startsWith('/app/') ? `app-pages${path.slice(4)}/index.html` : join(path, 'index.html'));
const urls = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
const appPaths = urls.map((u) => new URL(u).pathname).filter((p) => p.startsWith('/app/'));
const categories = Object.keys(CATEGORY_NAMES).filter((slug) => slug !== 'healthfitness');
const required = new Set(['/', ...categories.map((slug) => `/filter/${slug}`)]);
const catalog = read('filter/all/index.html');
const links = new Set([...catalog.matchAll(/href="(\/app\/[^"]+)"/g)].map((m) => m[1]));
assert(links.size > 0, '全部应用页缺少应用链接');
assert.equal(new Set(urls).size, urls.length, 'sitemap 包含重复网址');
for (const url of urls) {
  const path = new URL(url).pathname;
  assert.equal(url, origin + path, `网址包含参数、片段或错误域名: ${url}`);
  assert(required.delete(path) || (/^\/app\/[\w.-]+$/.test(path) && links.delete(path)),
    `sitemap 包含非公开页面或未列出的应用: ${url}`);
  const html = read(fileOf(path));
  assert(html.includes(`rel="canonical" href="${url}"`), `canonical 错误: ${url}`);
  assert(html.includes('data-prerender') && html.includes('<h1'), `缺少正文: ${url}`);
  assert(!html.includes('name="robots" content="noindex'), `页面禁止收录: ${url}`);
}
assert.equal(required.size + links.size, 0, 'sitemap 缺少公开页面');
assert.match(read('search/index.html'), /name="robots" content="noindex, follow"/);

// /app/<appId> 由边缘函数渲染，其输出应与构建期快照一致（两份渲染逻辑保持同步的回归保护）。
// 下载量与版本号在构建与核对之间可能变化，比较时剔除。
const fnFile = join(resolve(dist), 'edge-functions', 'app', '[appId].js');
assert(!readFileSync(fnFile, 'utf8').includes('__EDGE_SHELL__'), '边缘函数的 SHELL 占位符未被替换');
const { onRequest } = await import(pathToFileURL(fnFile).href);
const render = (appId, method = 'GET') =>
  onRequest({ params: { appId }, request: new Request(`${origin}/app/${encodeURIComponent(appId)}`, { method }) });
const stable = (html) => html
  .replace(/累计下载<\/dt><dd class="col">[^<]*<\/dd>/, '')
  .replace(/最新版本<\/dt><dd class="col">[^<]*<\/dd>/, '')
  .replace(/"softwareVersion":"[^"]*"/, '');
for (const path of [appPaths[0], appPaths[appPaths.length >> 1], appPaths.at(-1)]) {
  const res = await render(path.slice(5));
  assert.equal(res.status, 200, `边缘函数状态异常: ${path}`);
  assert.equal(res.headers.get('x-app-page'), 'function', `边缘函数未走 API 渲染: ${path}`);
  assert.equal(stable(await res.text()), stable(read(fileOf(path))), `边缘函数输出与静态快照不一致: ${path}`);
}
const missing = await render('not-a-real-app-xyz');
assert.equal(missing.status, 404, '边缘函数对不存在的应用应返回 404');
assert.equal(missing.headers.get('x-robots-tag'), 'noindex', '边缘函数的 404 应带 X-Robots-Tag: noindex');
console.log(`[static] 已核对 ${urls.length} 个公开网址、搜索页 noindex 及边缘函数渲染`);
