#!/usr/bin/env node
/**
 * 构建后静态化（在 `vite build` 之后运行）：
 *   1. 预渲染首页与分类页 dist/filter/<category>/index.html，并为每个应用生成快照
 *      dist/app-pages/<appId>/index.html —— 原始 HTML 带 title / description / canonical / og /
 *      JSON-LD 与可见内容；用户访问时 Vue 挂载会接管。
 *      /app/<appId> 本身由边缘函数 public/edge-functions/app/[appId].js 在请求时渲染（EdgeOne 不对
 *      带点号的路径段做目录索引，静态文件无法直接命中），这里的快照是 API 不可用时的兜底。
 *      两边的渲染逻辑是两份拷贝，由 check-static.mjs 核对输出一致。
 *   2. 把 vite 产物的 index.html（SPA 壳）嵌入边缘函数，替换其中的 SHELL 占位符。
 *   3. 生成 dist/sitemap.xml（首页 + 分类页 + 全量应用页，应用页带 lastmod）
 *
 * 数据来源：公共 API /api/v2/appstream（detail=1 一次取完整对象，约 9 次请求取完 4050 个应用）。
 * API 不可用时只输出静态路由 sitemap 并打印警告，不阻塞构建（可用 STRICT_STATIC=1 改为失败）。
 * 预渲染可直接关闭：PRERENDER=0。
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { CATEGORY_NAMES } from '../src/services/categories.js';

const API_BASE = (process.env.API_BASE || 'https://api.flatpak.cn').replace(/\/+$/, '');
const SITE_ORIGIN = (process.env.SITE_ORIGIN || 'https://apps.flatpak.cn').replace(/\/+$/, '');
const DIST_DIR = process.env.DIST_DIR || resolve(process.cwd(), 'dist');
const SITE_NAME = 'Flatpak Apps - Linux应用商店';
const DEFAULT_DESCRIPTION = 'Flatpak Apps - Linux 应用商店，浏览和搜索 Flatpak 应用';
const PAGE_SIZE = 500;
const SHELL_PLACEHOLDER = '__EDGE_SHELL__';
const STRICT = process.env.STRICT_STATIC === '1';
const DO_PRERENDER = process.env.PRERENDER !== '0';

/** 与 FilterPage 保持一致：healthfitness 分类页不展示 */
const HIDDEN_CATEGORIES = new Set(['healthfitness']);
const staticCategories = ['all', ...Object.keys(CATEGORY_NAMES).filter((k) => k !== 'all' && !HIDDEN_CATEGORIES.has(k))];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(path, { retries = 2 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`GET ${path} -> HTTP ${res.status}`);
      const body = await res.json();
      if (body.code !== 0) throw new Error(`GET ${path} -> code=${body.code} ${body.msg || ''}`);
      return body;
    } catch (e) {
      lastErr = e;
      if (i < retries) await sleep(1500 * (i + 1));
    }
  }
  throw lastErr;
}

/** 分页拉取全量应用（detail=1 含本地化 name/summary/description/icon/categories/releases） */
async function fetchAllApps() {
  const apps = [];
  let page = 1;
  let total = Infinity;
  while (apps.length < total) {
    const body = await fetchJson(`/api/v2/appstream?filter=apps&sort=name&page=${page}&pageSize=${PAGE_SIZE}&detail=1&locale=zh`);
    const data = body.data || {};
    const list = Array.isArray(data.list) ? data.list : [];
    if (!Number.isSafeInteger(Number(data.total)) || Number(data.total) <= 0) {
      throw new Error('应用总数缺失或为空');
    }
    total = Number(data.total);
    for (const app of list) {
      if (typeof app?.id !== 'string' || !/^[\w-]+(?:\.[\w-]+)+$/.test(app.id)) {
        throw new Error(`无效应用 ID: ${app?.id}`);
      }
      apps.push(app);
    }
    if (!list.length) break;
    page += 1;
    if (page > 100) break; // 防御：异常 total 导致死循环
  }
  const unique = new Set(apps.map((app) => app.id)).size;
  if (unique !== total || apps.length !== total) {
    throw new Error(`应用列表不完整: ${apps.length} 条，去重后 ${unique}，预期 ${total}`);
  }
  return { apps, total };
}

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

/** 用页面内容替换 index.html 中的占位/默认 meta，并注入预渲染 HTML（与 src/services/meta.js 口径一致） */
function buildPage(template, { title, description, canonical, image, type = 'website', jsonLd = null, contentHtml = '' }) {
  const desc = description || DEFAULT_DESCRIPTION;
  const img = image || `${SITE_ORIGIN}/favicon.svg`;
  let html = template;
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
  if (contentHtml) {
    if (!html.includes('<div id="app"></div>')) throw new Error('dist/index.html 缺少 <div id="app"></div> 占位');
    html = html.replace('<div id="app"></div>', () => `<div id="app">${contentHtml}</div>`);
  }
  return html;
}

function writeFile(relativeFile, html) {
  const file = join(DIST_DIR, relativeFile);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html, 'utf8');
}

function writePage(relativeDir, html) {
  writeFile(join(relativeDir, 'index.html'), html);
}

/** 把 SPA 壳嵌入 /app/<appId> 的边缘函数；壳必须是没有预渲染内容的 vite 原始产物 */
function embedShellInFunction(template) {
  const file = join(DIST_DIR, 'edge-functions', 'app', '[appId].js');
  if (!existsSync(file)) throw new Error('缺少 dist/edge-functions/app/[appId].js（应来自 public/edge-functions/app/）');
  const source = readFileSync(file, 'utf8');
  // 连同引号一起替换成 JSON 字符串字面量
  const literal = `'${SHELL_PLACEHOLDER}'`;
  if (!source.includes(literal)) throw new Error(`边缘函数 app/[appId].js 缺少 ${literal}`);
  writeFileSync(file, source.replace(literal, () => JSON.stringify(template)), 'utf8');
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

function appLinks(apps) {
  return apps.map((app) =>
    `<li><a href="/app/${encodeURIComponent(app.id)}">${escHtml(app.name || app.id)}</a></li>`
  ).join('');
}

function homePageHtml(template, apps) {
  const categories = staticCategories.map((slug) =>
    `<li><a href="/filter/${slug}">${escHtml(CATEGORY_NAMES[slug])}</a></li>`
  ).join('');
  const content = [
    '<main class="container py-4" data-prerender>',
    '<h1>Flatpak Apps - Linux 应用商店</h1>',
    `<nav aria-label="应用分类"><ul>${categories}</ul></nav>`,
    `<h2>热门应用</h2><ul>${appLinks(apps.slice(0, 24))}</ul>`,
    '</main>',
  ].join('');
  return template.replace('<div id="app"></div>', () => `<div id="app">${content}</div>`);
}

function categoryPageHtml(template, slug, apps) {
  const name = CATEGORY_NAMES[slug] || slug;
  const title = `${name} - Flatpak Apps - Linux 应用商店`;
  const canonical = `${SITE_ORIGIN}/filter/${slug}`;
  const desc = slug === 'all'
    ? '浏览 Flatpak Apps 的全部应用：按分类、热门、最新上架、最近更新查看 Linux 桌面应用。'
    : `Flatpak ${name} 分类应用：在 Flatpak Apps 中浏览、搜索并安装${name}类 Linux 桌面应用。`;
  const otherCats = staticCategories.filter((s) => s !== slug)
    .map((s) => `<li><a href="/filter/${s}">${escHtml(CATEGORY_NAMES[s] || s)}</a></li>`).join('');
  const content = [
    '<main class="container py-4" data-prerender>',
    `<h1>${escHtml(name)}</h1>`,
    `<p>${escHtml(desc)}</p>`,
    `<ul>${appLinks(apps)}</ul>`,
    '<p><a href="/">返回首页</a></p>',
    `<h2 class="h5 mt-4">其他分类</h2><ul>${otherCats}</ul>`,
    '</main>',
  ].join('');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: title.split(' - ')[0],
    description: desc,
    url: canonical,
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_ORIGIN}/` },
  };
  return buildPage(template, { title, description: desc, canonical, jsonLd, contentHtml: content });
}

function buildSitemap(entries) {
  const urls = entries.map((e) => {
    const lines = ['  <url>', `    <loc>${escHtml(e.loc)}</loc>`];
    if (e.lastmod) lines.push(`    <lastmod>${e.lastmod}</lastmod>`);
    if (e.changefreq) lines.push(`    <changefreq>${e.changefreq}</changefreq>`);
    if (e.priority) lines.push(`    <priority>${e.priority}</priority>`);
    lines.push('  </url>');
    return lines.join('\n');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

function staticEntries() {
  return [
    { loc: `${SITE_ORIGIN}/`, changefreq: 'daily', priority: '1.0' },
    ...staticCategories.map((slug) => ({
      loc: `${SITE_ORIGIN}/filter/${slug}`,
      changefreq: 'weekly',
      priority: '0.7',
    })),
  ];
}

function lastmodOf(app) {
  const ts = Array.isArray(app.releases) && app.releases[0] && Number(app.releases[0].timestamp);
  if (!ts) return '';
  const d = new Date(ts * 1000);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

async function main() {
  const t0 = Date.now();
  const templatePath = join(DIST_DIR, 'index.html');
  if (!existsSync(templatePath)) {
    console.error(`[static] 找不到 ${templatePath}，请先执行 vite build`);
    process.exitCode = 1;
    return;
  }
  const template = readFileSync(templatePath, 'utf8');
  embedShellInFunction(template);
  const entries = staticEntries();
  let apps = [];
  let total = 0;

  try {
    const res = await fetchAllApps();
    apps = res.apps;
    total = res.total;
  } catch (e) {
    console.warn(`[static] 拉取应用列表失败，跳过应用页预渲染：${e.message}`);
    if (STRICT) {
      process.exitCode = 1;
      return;
    }
  }

  if (DO_PRERENDER) {
    // 搜索页保留独立的 SPA 入口，首次请求就声明 noindex。
    const search = buildPage(template, {
      title: '搜索 - Flatpak Apps', description: '搜索 Flatpak 应用。', canonical: `${SITE_ORIGIN}/search`,
    }).replace('name="robots" content="index, follow"', 'name="robots" content="noindex, follow"');
    writePage('search', search);
    apps.sort((a, b) => (b.download_count || 0) - (a.download_count || 0));
    if (apps.length) writePage('.', homePageHtml(template, apps));
    for (const slug of staticCategories) {
      const list = slug === 'all' ? apps : apps.filter((app) =>
        Array.isArray(app.categories) && app.categories.some((cat) => String(cat).toLowerCase() === slug)
      );
      writePage(join('filter', slug), categoryPageHtml(template, slug, list));
    }
    // 应用详情页
    for (const app of apps) {
      const canonical = `${SITE_ORIGIN}/app/${encodeURIComponent(app.id)}`;
      const html = buildPage(template, {
        title: appTitle(app),
        description: appDescription(app),
        canonical,
        image: app.icon || undefined,
        jsonLd: appJsonLd(app),
        contentHtml: appContent(app),
      });
      writePage(join('app-pages', app.id), html);
    }
  }

  for (const app of apps) {
    entries.push({
      loc: `${SITE_ORIGIN}/app/${encodeURIComponent(app.id)}`,
      lastmod: lastmodOf(app),
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  writeFileSync(join(DIST_DIR, 'sitemap.xml'), buildSitemap(entries), 'utf8');
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[static] sitemap.xml: ${entries.length} 条（静态 ${staticCategories.length + 1} + 应用 ${apps.length}/${total || '?'}）`);
  console.log(`[static] 预渲染: 应用页 ${DO_PRERENDER ? apps.length : 0} 个 + 分类页 ${DO_PRERENDER ? staticCategories.length : 0} 个，用时 ${secs}s`);
}

main().catch((e) => {
  console.error(`[static] 生成失败：${e.stack || e.message}`);
  if (STRICT) process.exitCode = 1;
});
