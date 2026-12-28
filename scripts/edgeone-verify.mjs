import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { publicPages } from './public-pages.mjs';

const dir = new URL('../.edgeone/cloud-functions/ssr-node/', import.meta.url);
const file = new URL('isr-manifest.json', dir);
const manifest = JSON.parse(await readFile(file, 'utf8'));
assert.equal(manifest.version, 1);
assert.ok(Array.isArray(manifest.routes));

// Makers 1.0.5 在缺少 chunks/build/server.mjs 时可能生成空清单。
if (!manifest.routes.length) {
  manifest.routes = publicPages.map(page => ({ ...page, tags: [] }));
  await writeFile(file, JSON.stringify(manifest, null, 2) + '\n');
}

const { applyIsr } = await import(new URL('isr-runtime.js', dir));
function cacheHeader(pathname, status = 200, init = {}) {
  const headers = new Headers(init);
  applyIsr(headers, { method: 'GET', status, pathname });
  return headers.get('eo-cdn-cache-control');
}
for (const page of publicPages) {
  const sample = page.path.replace('**', page.path.startsWith('/app/') ? 'org.mozilla.firefox' : 'all');
  assert.ok(cacheHeader(sample)?.includes('s-maxage=' + page.revalidate + ','), sample);
}
for (const path of ['/', '/filter/all', '/collections', '/manage/apps', '/me', '/search', '/collections/demo', '/api/public/home']) {
  assert.equal(cacheHeader(path), null, path);
}
for (const status of [404, 503]) assert.equal(cacheHeader('/app/org.example.Missing', status), null);
assert.equal(cacheHeader('/app/org.mozilla.firefox', 200, { 'cache-control': 'private, no-store' }), null);
assert.equal(cacheHeader('/app/org.mozilla.firefox', 200, { 'set-cookie': 'test=1' }), null);
console.log('EdgeOne ISR verified:', manifest.routes.map(route => route.path).join(', '));
