import { spawn } from 'node:child_process';
import { createMockUpstream } from './mock-upstream.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail ? ` :: ${detail}` : ''}`);
}
async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch { /* retry */ }
    await sleep(150);
  }
  throw new Error('server not ready');
}

const mock = createMockUpstream();
const mockPort = await mock.start();
const port = 3710 + Math.floor(Math.random() * 100);
const child = spawn(process.execPath, ['.output/server/index.mjs'], {
  env: {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    NUXT_API_BASE: `http://127.0.0.1:${mockPort}`,
    API_BASE_URL: `http://127.0.0.1:${mockPort}`,
    VITE_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
    CACHE_TTL_APP_DETAIL: '1',
    CACHE_TTL_LIST: '1',
    CACHE_TTL_SEARCH: '1',
    CACHE_TTL_COLLECTION: '1',
    SITEMAP_CACHE_TTL: '1',
    UPSTREAM_TIMEOUT_MS: '800',
  },
  stdio: ['ignore', 'ignore', 'ignore'],
});
const base = `http://127.0.0.1:${port}`;
try {
  await waitForServer(`${base}/robots.txt`);

  mock.state.appDetailRequests = [];
  const r1 = await fetch(`${base}/api/public/apps/org.videolan.VLC`);
  const j1 = await r1.json();
  check('data cache initial fetch returns app', r1.status === 200 && j1.id === 'org.videolan.VLC');
  check('data cache initial upstream request has countView=0', mock.state.appDetailRequests.length === 1 && mock.state.appDetailRequests[0].query.includes('countView=0'), JSON.stringify(mock.state.appDetailRequests));

  const r2 = await fetch(`${base}/api/public/apps/org.videolan.VLC`);
  await r2.json();
  check('data cache hit within TTL avoids upstream', mock.state.appDetailRequests.length === 1, `count=${mock.state.appDetailRequests.length}`);

  await sleep(1200);
  const r3 = await fetch(`${base}/api/public/apps/org.videolan.VLC`);
  const j3 = await r3.json();
  check('expired SWR request returns stale data immediately', r3.status === 200 && j3.id === 'org.videolan.VLC');
  await sleep(500);
  check('expired SWR triggers one background refresh', mock.state.appDetailRequests.length === 2, `count=${mock.state.appDetailRequests.length}`);
  const r4 = await fetch(`${base}/api/public/apps/org.videolan.VLC`);
  await r4.json();
  check('refresh result is cached', mock.state.appDetailRequests.length === 2, `count=${mock.state.appDetailRequests.length}`);

  // 无可用旧缓存时上游故障 -> 503 + Retry-After/no-store
  mock.state.failDetail = true;
  const failRes = await fetch(`${base}/api/public/apps/org.gimp.GIMP`);
  check('upstream failure without cache returns 503', failRes.status === 503, `status=${failRes.status}`);
  check('503 includes Retry-After + no-store', failRes.headers.get('retry-after') !== null && (failRes.headers.get('cache-control') || '').includes('no-store'));

  // 有旧缓存时故障继续返回旧数据（不发布 503）
  await sleep(1200);
  const staleRes = await fetch(`${base}/api/public/apps/org.videolan.VLC`);
  const staleJson = await staleRes.json();
  check('expired cache with upstream failure serves stale entry', staleRes.status === 200 && staleJson.id === 'org.videolan.VLC', `status=${staleRes.status}`);
  await sleep(300);

  // 浏览计数通道：不带 countView=0
  mock.state.failDetail = false;
  mock.state.appDetailRequests = [];
  const viewRes = await fetch(`${base}/api/public/apps/org.mozilla.firefox/view`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  await viewRes.json();
  const viewCall = mock.state.appDetailRequests.at(-1);
  check('view counter calls detail without countView=0', viewRes.status === 200 && viewCall && !viewCall.query.includes('countView=0'), JSON.stringify(mock.state.appDetailRequests));
} catch (error) {
  check('cache test execution', false, error.stack || String(error));
} finally {
  child.kill();
  await mock.stop();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} cache checks passed`);
  if (failed.length) process.exitCode = 1;
}
