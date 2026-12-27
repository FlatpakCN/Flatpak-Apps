import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORY_NAMES } from '../src/services/categories.js';

const dist = process.env.DIST_DIR || 'dist';
const origin = (process.env.SITE_ORIGIN || 'https://apps.flatpak.cn').replace(/\/+$/, '');
const read = (file) => readFileSync(join(dist, file), 'utf8');
// 应用页是 app-pages/<appId>/index.html（见 generate-static.mjs），其余页面是 <path>/index.html
const fileOf = (path) => (path.startsWith('/app/') ? `app-pages${path.slice(4)}/index.html` : join(path, 'index.html'));
const urls = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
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
console.log(`[static] 已核对 ${urls.length} 个公开网址及搜索页 noindex`);
