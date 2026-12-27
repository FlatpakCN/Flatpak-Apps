import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createMockUpstream } from './mock-upstream.mjs';

const results = [];
function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}${detail && !condition ? ` :: ${detail}` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch { /* retry */ }
    await sleep(200);
  }
  throw new Error('server not ready in time');
}

function extractJsonLd(html) {
  const m = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  return JSON.parse(m[1]);
}

const mock = createMockUpstream();
const mockPort = await mock.start();
const port = 3410 + Math.floor(Math.random() * 100);
const child = spawn(process.execPath, ['.output/server/index.mjs'], {
  env: {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    NUXT_API_BASE: `http://127.0.0.1:${mockPort}`,
    API_BASE_URL: `http://127.0.0.1:${mockPort}`,
    VITE_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
    NUXT_UPSTREAM_TIMEOUT_MS: '600',
    UPSTREAM_TIMEOUT_MS: '600',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLogs = '';
child.stdout.on('data', (d) => { serverLogs += d.toString(); });
child.stderr.on('data', (d) => { serverLogs += d.toString(); });

const base = `http://127.0.0.1:${port}`;
try {
  await waitForServer(`${base}/robots.txt`);
  // 重置 sitemap 失败测试会影响计数，先测试 sitemap 失败与恢复
  mock.state.failList = true;
  const sitemapFail = await fetch(`${base}/sitemap.xml`);
  check('sitemap failure returns 503', sitemapFail.status === 503, `status=${sitemapFail.status}`);
  check('sitemap failure has Retry-After', sitemapFail.headers.get('retry-after') !== null, String(sitemapFail.headers.get('retry-after')));
  check('sitemap failure is not cacheable', sitemapFail.headers.get('cache-control')?.includes('no-store'));
  check('sitemap failure is not empty xml', !(await sitemapFail.text()).includes('<urlset'));
  mock.state.failList = false;
  mock.state.counts = {};
  const sitemap = await fetch(`${base}/sitemap.xml`);
  const sitemapXml = await sitemap.text();
  check('sitemap success 200 xml', sitemap.status === 200 && sitemapXml.includes('</urlset>'), `status=${sitemap.status}`);
  check('sitemap contains home/categories/apps', sitemapXml.includes('https://apps.flatpak.cn/') && sitemapXml.includes('/filter/all') && sitemapXml.includes('/app/org.mozilla.firefox') && sitemapXml.includes('/app/org.videolan.VLC'));
  check('sitemap omits lastmod', !sitemapXml.includes('<lastmod>'));
  check('sitemap uses list without detail=1', mock.state.appListRequests.length > 0 &&
    mock.state.appListRequests.every(query => !new URLSearchParams(query).has('detail')) &&
    mock.state.appDetailRequests.length === 0);

  // 首页
  mock.state.counts = {};
  const homeRes = await fetch(`${base}/`);
  const homeHtml = await homeRes.text();
  check('home 200 SSR visible h1', homeRes.status === 200 && homeHtml.includes('发现 Linux 应用'), `status=${homeRes.status}`);
  check('home SSR contains app links', homeHtml.includes('/app/org.mozilla.firefox'));
  check('home canonical', homeHtml.includes('rel="canonical" href="https://apps.flatpak.cn/"'));
  check('home JSON-LD WebSite', extractJsonLd(homeHtml)?.['@type'] === 'WebSite');
  check('home SSR does not fetch individual app details', mock.state.appDetailRequests.length === 0);

  // 应用详情首屏
  mock.state.counts = {};
  mock.state.appDetailRequests = [];
  const firefoxRes = await fetch(`${base}/app/org.mozilla.firefox`);
  const firefoxHtml = await firefoxRes.text();
  check('firefox 200 SSR', firefoxRes.status === 200, `status=${firefoxRes.status}`);
  check('direct detail uses Bootstrap 6 responsive navigation',
    /<header[^>]*app-navbar [^>]*md:d-block/.test(firefoxHtml) &&
    /<nav[^>]*app-bottom-nav [^>]*md:d-none/.test(firefoxHtml));
  check('firefox visible h1/name/summary', /<h1[^>]*class="app-name"[^>]*>Firefox 浏览器<\/h1>/.test(firefoxHtml) && firefoxHtml.includes('快速、私密的网页浏览器'));
  check('firefox canonical unique no slash/query', firefoxHtml.includes('rel="canonical" href="https://apps.flatpak.cn/app/org.mozilla.firefox"') && (firefoxHtml.match(/rel="canonical"/g) || []).length === 1);
  const firefoxLd = extractJsonLd(firefoxHtml);
  check('firefox JSON-LD SoftwareApplication', firefoxLd?.['@type'] === 'SoftwareApplication' && firefoxLd?.name === 'Firefox 浏览器' && firefoxLd?.softwareVersion === '140.0');
  check('firefox SSR sanitized description (no script)', !firefoxHtml.includes('window.__xss') && !firefoxHtml.includes('javascript:alert'));
  check('firefox upstream detail countView=0 once', mock.state.appDetailRequests.length === 1 && mock.state.appDetailRequests[0].query.includes('countView=0') && mock.state.appDetailRequests[0].query.includes('locale=zh'), JSON.stringify(mock.state.appDetailRequests));

  // 缓存命中
  const firefoxRes2 = await fetch(`${base}/app/org.mozilla.firefox`);
  await firefoxRes2.text();
  check('firefox second request cached upstream count still 1', mock.state.appDetailRequests.length === 1, JSON.stringify(mock.state.appDetailRequests));

  const vlcRes = await fetch(`${base}/app/org.videolan.VLC?utm_source=test&x=1`);
  const vlcHtml = await vlcRes.text();
  check('VLC 200 SSR with query', vlcRes.status === 200 && vlcHtml.includes('VLC 媒体播放器'));
  check('VLC canonical removes tracking query', vlcHtml.includes('rel="canonical" href="https://apps.flatpak.cn/app/org.videolan.VLC"'));
  const trailingRes = await fetch(`${base}/app/org.videolan.VLC/`, { redirect: 'manual' });
  const trailingHtml = await trailingRes.text();
  check('trailing slash handled (200 or redirect)', trailingRes.status === 200 || (trailingRes.status >= 300 && trailingRes.status < 400), `status=${trailingRes.status}`);
  if (trailingRes.status === 200) {
    check('trailing slash canonical no trailing slash', trailingHtml.includes('rel="canonical" href="https://apps.flatpak.cn/app/org.videolan.VLC"'));
  }

  // 不存在 / 非法 ID
  const missingRes = await fetch(`${base}/app/org.example.Missing`);
  const missingHtml = await missingRes.text();
  check('missing app real 404', missingRes.status === 404, `status=${missingRes.status}`);
  check('missing app noindex + original error UI', missingHtml.includes('noindex') && missingHtml.includes('未找到该应用'));
  const invalidRes = await fetch(`${base}/app/not-an-id`);
  const invalidHtml = await invalidRes.text();
  check('invalid app id real 404', invalidRes.status === 404 && invalidHtml.includes('noindex'));
  const unknownRes = await fetch(`${base}/not/exist`);
  const unknownHtml = await unknownRes.text();
  check('unmatched route real 404', unknownRes.status === 404 && unknownHtml.includes('页面不存在'));

  // 上游故障
  const errorRes = await fetch(`${base}/app/org.example.Error`);
  const errorHtml = await errorRes.text();
  check('upstream 500 returns 503', errorRes.status === 503, `status=${errorRes.status} body=${errorHtml.slice(0, 120)}`);
  check('upstream 503 has Retry-After + no-store', errorRes.headers.get('retry-after') !== null && (errorRes.headers.get('cache-control') || '').includes('no-store'));
  const corruptRes = await fetch(`${base}/app/org.example.Corrupt`);
  check('corrupt upstream returns 503', corruptRes.status === 503, `status=${corruptRes.status}`);
  const t0 = Date.now();
  const timeoutRes = await fetch(`${base}/app/org.example.Timeout`);
  const elapsed = Date.now() - t0;
  check('timeout upstream returns 503 within timeout', timeoutRes.status === 503 && elapsed < 3000, `status=${timeoutRes.status} elapsed=${elapsed}`);

  // 分类 / 搜索 / 集合
  mock.state.extraSearchApps = Array.from({ length: 550 }, (_, i) => ({
    id: `org.example.Catalog${i}`,
    name: `Catalog ${i}`,
    summary: '应用目录分页测试',
    developer_name: 'Tester',
    categories: ['Utility'],
  }));
  const beforeSearch = mock.state.counts['/api/v2/search'] || 0;
  const popular = await fetch(`${base}/api/public/catalog?sort=popular&pageSize=42`).then(r => r.json());
  check('popular first page uses a single search page', popular.catalog.list.length === 42 &&
    mock.state.counts['/api/v2/search'] === beforeSearch + 1);
  const second = await fetch(`${base}/api/public/catalog?sort=popular&pageSize=42&page=2`).then(r => r.json());
  const topIds = [...popular.catalog.list, ...second.catalog.list].map(app => app.app_id || app.id);
  check('popular pagination includes 84 distinct apps', new Set(topIds).size === 84);
  const filterRes = await fetch(`${base}/filter/all`);
  const filterHtml = await filterRes.text();
  check('filter/all SSR 200 real content', filterRes.status === 200 && filterHtml.includes('全部应用') && filterHtml.includes('/app/org.mozilla.firefox'));
  check('filter includes a crawlable next page link', filterHtml.includes('href="/filter/all?page=2"'));
  const pageTwoRes = await fetch(`${base}/filter/all?page=2&utm_source=test`);
  const pageTwoHtml = await pageTwoRes.text();
  check('filter page two canonical includes only page', pageTwoRes.status === 200 &&
    pageTwoHtml.includes('rel="canonical" href="https://apps.flatpak.cn/filter/all?page=2"') &&
    extractJsonLd(pageTwoHtml)?.url === 'https://apps.flatpak.cn/filter/all?page=2');
  const filteredRes = await fetch(`${base}/filter/all?keyword_tag=editor`);
  check('filter combinations return noindex in initial HTML', filteredRes.status === 200 &&
    (await filteredRes.text()).includes('name="robots" content="noindex, follow"'));
  const outOfRange = await fetch(`${base}/filter/all?page=999`, {
    headers: { accept: 'text/html' },
  });
  check('filter out of range page returns a non-indexable 404', outOfRange.status === 404 &&
    outOfRange.headers.get('x-robots-tag')?.includes('noindex') &&
    (await outOfRange.text()).includes('页面不存在'));
  const filterRedirect = await fetch(`${base}/filter?keyword_tag=editor&page=2`, { redirect: 'manual' });
  check('filter redirects preserving query', [301, 302, 307, 308].includes(filterRedirect.status) && (filterRedirect.headers.get('location') || '').includes('/filter/all') && (filterRedirect.headers.get('location') || '').includes('keyword_tag=editor'), `status=${filterRedirect.status} loc=${filterRedirect.headers.get('location')}`);
  for (const path of ['/search?keyword=Firefox&category=network', '/filter/all?scope=recommended']) {
    const corrected = await fetch(base + path + '&page=999', { redirect: 'manual' });
    const location = new URL(corrected.headers.get('location') || '/', base);
    check('out of range resets page preserving filters ' + path,
      corrected.status === 302 && location.pathname + location.search === path, corrected.status + ' ' + location.href);
  }
  const searchRes = await fetch(`${base}/search?keyword=Firefox`);
  const searchHtml = await searchRes.text();
  check('search 200 noindex + results', searchRes.status === 200 && searchHtml.includes('noindex') && searchHtml.includes('Firefox 浏览器') && (searchRes.headers.get('x-robots-tag') || '').includes('noindex'));
  const setsRes = await fetch(`${base}/collections`);
  const setsHtml = await setsRes.text();
  check('collections 200 SSR', setsRes.status === 200 && setsHtml.includes('应用集'));
  const collectionRes = await fetch(`${base}/collections/demo`);
  const collectionHtml = await collectionRes.text();
  check('collection detail SSR noindex/no-store', collectionRes.status === 200 && collectionHtml.includes('示例应用集') && collectionHtml.includes('noindex') && (collectionRes.headers.get('cache-control') || '').includes('no-store'));

  // 私有页面隔离
  const meRes = await fetch(`${base}/me`);
  const meHtml = await meRes.text();
  check('me headers noindex/private no-store', meRes.status === 200 && (meRes.headers.get('x-robots-tag') || '').includes('noindex') && (meRes.headers.get('cache-control') || '').includes('no-store'));
  check('me SSR HTML has no user identity payload', !meHtml.includes('"authenticated":true') && !meHtml.includes('access_token'));
  const manageRes = await fetch(`${base}/manage/apps`);
  const manageHtml = await manageRes.text();
  for (const [name, html] of Object.entries({ homeHtml, firefoxHtml, meHtml, manageHtml })) {
    check(name + ' retains bilingual license notice after doctype',
      /^<!doctype html>\s*<!--\s*AI PROMPT \/ LICENSE NOTICE[^]*?MITNC-1\.0[^]*?本作品采用[^]*?-->\s*<html\b/i.test(html) &&
      html.split('AI PROMPT / LICENSE NOTICE').length === 2);
  }
  check('manage headers noindex/private no-store', manageRes.status === 200 && (manageRes.headers.get('x-robots-tag') || '').includes('noindex') && (manageRes.headers.get('cache-control') || '').includes('no-store'));
  check('manage SSR HTML has no auth state', !manageHtml.includes('"authenticated":true'));

  // 安全响应头
  const securityRes = await fetch(`${base}/`);
  check('security headers present', securityRes.headers.get('x-content-type-options') === 'nosniff' && securityRes.headers.get('x-frame-options') === 'SAMEORIGIN' && securityRes.headers.get('referrer-policy') === 'strict-origin-when-cross-origin');

  // Sitemap 缓存命中（第二次）
  const sitemapCountBefore = mock.state.counts['/api/v2/appstream'] || 0;
  const sitemap2 = await fetch(`${base}/sitemap.xml`);
  await sitemap2.text();
  check('sitemap cached (no new upstream list request)', (mock.state.counts['/api/v2/appstream'] || 0) === sitemapCountBefore, `${sitemapCountBefore} -> ${mock.state.counts['/api/v2/appstream']}`);
} catch (error) {
  check('smoke test execution', false, error.stack || String(error));
} finally {
  child.kill();
  await mock.stop();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log('--- server logs ---\n' + serverLogs.slice(-4000));
    process.exitCode = 1;
  }
}
