/**
 * /app/<appId> 的服务端渲染（EdgeOne Pages 边缘函数）。
 *
 * EdgeOne 对带点号的路径段不做目录索引，/app/<appId> 无法用静态文件直接命中，edgeone.json 的重写
 * 也不可靠（实测取决于产物里是否存在 app/ 目录、部署里是否有函数）。这里改为请求时取公共 API 的
 * 应用详情，按 scripts/generate-static.mjs 相同的口径生成 title / description / canonical / og /
 * JSON-LD 与可见内容，注入 SPA 壳后返回；Vue 挂载后接管页面。
 *
 * 应用页的渲染逻辑与 generate-static.mjs 是两份拷贝，改动请同步；check-static.mjs 会核对两边输出一致。
 * API 不可用时回退到构建期生成的静态快照 /app-pages/<appId>/index.html。
 *
 * SHELL 的占位符由 generate-static.mjs 在构建时替换为 vite 产物的 index.html，省掉一次运行时请求。
 */

const SITE_ORIGIN = 'https://apps.flatpak.cn';
const API_BASE = 'https://api.flatpak.cn';
const SITE_NAME = 'Flatpak Apps - Linux应用商店';
const DEFAULT_DESCRIPTION = 'Flatpak Apps - Linux 应用商店，浏览和搜索 Flatpak 应用';
const APP_ID_RE = /^[\w-]+(?:\.[\w-]+)+$/;
const API_TIMEOUT_MS = 8000;
const SHELL = '__EDGE_SHELL__';

function escHtml(s) {
  return String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}

function escAttr(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(text, max = 150) {
  const s = String(text || '').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max).replace(/[\s,，。;；:：、-]+$/, '')}…`;
}

const jsonForScript = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

/** 与 generate-static.mjs 的 buildPage 相同：替换壳里的默认 meta 并注入预渲染内容 */
function buildPage({ title, description, canonical, image, type = 'website', jsonLd = null, contentHtml = '' }) {
  const desc = description || DEFAULT_DESCRIPTION;
  const img = image || `${SITE_ORIGIN}/favicon.svg`;
  let html = SHELL;
  html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escHtml(title)}</title>`);
  html = html.replace(/<meta name="description" content="[^"]*"/, () => `<meta name="description" content="${escAttr(desc)}"`);
  html = html.replace(/<link rel="canonical" href="[^"]*"/, () => `<link rel="canonical" href="${escAttr(canonical)}"`);
  html = html.replace(/<meta property="og:type" content="[^"]*"/, () => `<meta property="og:type" content="${escAttr(type)}"`);
  html = html.replace(/<meta property="og:title" content="[^"]*"/, () => `<meta property="og:title" content="${escAttr(title)}"`);
  html = html.replace(/<meta property="og:description" content="[^"]*"/, () => `<meta property="og:description" content="${escAttr(desc)}"`);
  html = html.replace(/<meta property="og:url" content="[^"]*"/, () => `<meta property="og:url" content="${escAttr(canonical)}"`);
  html = html.replace(/<meta property="og:image" content="[^"]*"/, () => `<meta property="og:image" content="${escAttr(img)}"`);
  html = html.replace(/<meta name="twitter:title" content="[^"]*"/, () => `<meta name="twitter:title" content="${escAttr(title)}"`);
  html = html.replace(/<meta name="twitter:description" content="[^"]*"/, () => `<meta name="twitter:description" content="${escAttr(desc)}"`);
  html = html.replace(/<meta name="twitter:image" content="[^"]*"/, () => `<meta name="twitter:image" content="${escAttr(img)}"`);
  const ld = jsonLd ? jsonForScript(jsonLd) : '';
  html = html.replace(/<script type="application\/ld\+json" id="page-jsonld">[\s\S]*?<\/script>/, () => ld ? `<script type="application/ld+json" id="page-jsonld">${ld}</script>` : '');
  if (contentHtml) html = html.replace('<div id="app"></div>', () => `<div id="app">${contentHtml}</div>`);
  return html;
}

function appTitle(app) {
  return `${app.name || app.id}${app.summary ? ` - ${app.summary}` : ''} - Flatpak Apps - Linux应用商店`;
}

function appDescription(app) {
  return truncate([app.summary, stripHtml(app.description || '')].filter(Boolean).join('。'), 150) || DEFAULT_DESCRIPTION;
}

function appJsonLd(app) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name || app.id,
    operatingSystem: 'Linux',
    applicationCategory: (Array.isArray(app.categories) && app.categories[0]) || 'Utilities',
    url: `${SITE_ORIGIN}/app/${encodeURIComponent(app.id)}`,
  };
  if (app.summary) data.description = app.summary;
  if (app.icon) data.image = app.icon;
  if (app.developer_name) data.author = { '@type': 'Organization', name: app.developer_name };
  const latest = Array.isArray(app.releases) && app.releases[0];
  if (latest && latest.version) data.softwareVersion = latest.version;
  if (app.is_free_license !== false) data.offers = { '@type': 'Offer', price: '0', priceCurrency: 'USD' };
  return data;
}

function appContent(app) {
  const name = app.name || app.id;
  const plain = stripHtml(app.description || '').slice(0, 900);
  const latest = Array.isArray(app.releases) && app.releases[0];
  const cats = Array.isArray(app.categories) ? app.categories.filter(Boolean) : [];
  const dl = typeof app.download_count === 'number' ? app.download_count : null;
  return [
    '<main class="container py-4" data-prerender>',
    `<h1 class="mb-2">${escHtml(name)}</h1>`,
    app.summary ? `<p class="lead">${escHtml(app.summary)}</p>` : '',
    app.icon ? `<p><img src="${escAttr(app.icon)}" alt="${escAttr(name)} 图标" width="96" height="96" loading="lazy"></p>` : '',
    '<dl class="row">',
    app.developer_name ? `<dt class="col-auto">开发者</dt><dd class="col">${escHtml(app.developer_name)}</dd>` : '',
    cats.length ? `<dt class="col-auto">分类</dt><dd class="col">${escHtml(cats.join(' / '))}</dd>` : '',
    latest && latest.version ? `<dt class="col-auto">最新版本</dt><dd class="col">${escHtml(latest.version)}</dd>` : '',
    app.project_license ? `<dt class="col-auto">许可证</dt><dd class="col">${escHtml(app.project_license)}</dd>` : '',
    dl !== null ? `<dt class="col-auto">累计下载</dt><dd class="col">${dl.toLocaleString('zh-CN')} 次</dd>` : '',
    '</dl>',
    plain ? `<h2 class="h5 mt-4">应用介绍</h2><p>${escHtml(plain)}</p>` : '',
    app.source === 'flathub'
      ? `<h2 class="h5 mt-4">Flatpak 安装命令</h2><pre><code>flatpak install flathub ${escHtml(app.id)}</code></pre>`
      : '',
    '<p><a href="/filter/all">浏览全部应用</a> · <a href="/">返回 Flatpak Apps 首页</a></p>',
    '</main>',
  ].filter(Boolean).join('');
}

function buildAppPage(app) {
  const canonical = `${SITE_ORIGIN}/app/${encodeURIComponent(app.id)}`;
  return buildPage({
    title: appTitle(app),
    description: appDescription(app),
    canonical,
    image: app.icon || undefined,
    jsonLd: appJsonLd(app),
    contentHtml: appContent(app),
  });
}

/** 应用不存在：带 SPA 壳返回 404，前端路由会渲染「应用未找到」 */
function notFound(appId) {
  const html = buildPage({
    title: `应用未找到 - Flatpak Apps - Linux应用商店`,
    description: '应用不存在或已被隐藏。',
    canonical: `${SITE_ORIGIN}/app/${encodeURIComponent(appId)}`,
  }).replace('name="robots" content="index, follow"', 'name="robots" content="noindex, follow"');
  return new Response(html, {
    status: 404,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=600', 'x-robots-tag': 'noindex', 'x-app-page': 'not-found' },
  });
}

/** API 不可用时读取构建期的静态快照；读不到返回 null */
async function fetchSnapshot(appId) {
  try {
    const res = await fetch(`${SITE_ORIGIN}/app-pages/${encodeURIComponent(appId)}/index.html`);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export async function onRequest(context) {
  const appId = context.params?.appId || '';
  const method = context.request?.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('', { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  if (!APP_ID_RE.test(appId)) return notFound(appId);

  let app = null;
  let apiStatus = 0;
  try {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), API_TIMEOUT_MS) : null;
    try {
      const res = await fetch(`${API_BASE}/api/v2/appstream/${encodeURIComponent(appId)}`, {
        headers: { accept: 'application/json' },
        signal: controller?.signal,
      });
      apiStatus = res.status;
      if (res.ok) {
        const body = await res.json();
        if (body?.code === 0 && body.data?.id) app = body.data;
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    /* 网络异常或超时：走静态快照兜底 */
  }

  if (apiStatus === 404) return notFound(appId);
  const htmlHeaders = (source) => ({
    'content-type': 'text/html; charset=utf-8',
    // 应用详情变化不频繁，允许边缘缓存一段时间，减少对公共 API 的调用
    'cache-control': 'public, max-age=600, stale-while-revalidate=86400',
    'x-app-page': source,
  });
  if (app) return new Response(buildAppPage(app), { status: 200, headers: htmlHeaders('function') });

  const snapshot = await fetchSnapshot(appId);
  if (snapshot) return new Response(snapshot, { status: 200, headers: htmlHeaders('snapshot') });
  return new Response(SHELL, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'retry-after': '300', 'x-app-page': 'unavailable' } });
}
