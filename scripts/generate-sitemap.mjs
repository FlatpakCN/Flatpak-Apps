#!/usr/bin/env node
/**
 * 构建时动态生成 sitemap.xml
 *
 * 从 FlatpakCN 公共 API 拉取全部分类与应用 ID，输出到 dist/sitemap.xml。
 * 需在 vite build 之后执行（已串联进 npm run build）。
 *
 * 环境变量（可选）：
 *   API_BASE   - 公共 API 基础地址，默认 https://api.flatpak.cn
 *   SITE_BASE  - 站点地址，默认 https://apps.flatpak.cn
 *   DIST_DIR   - 输出目录，默认 ./dist
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const API_BASE = (process.env.API_BASE || 'https://api.flatpak.cn').replace(/\/+$/, '');
const SITE_BASE = (process.env.SITE_BASE || 'https://apps.flatpak.cn').replace(/\/+$/, '');
const DIST_DIR = process.env.DIST_DIR || resolve(process.cwd(), 'dist');
const PAGE_SIZE = 500; // 接口单页上限

/** 请求公共 API，返回 JSON */
async function fetchJson(path) {
  const res = await fetch(`${API_BASE}/api/v2${path}`);
  if (!res.ok) throw new Error(`GET ${path} -> HTTP ${res.status}`);
  return res.json();
}

/** 拉取所有分类（字符串数组，如 Game / Graphics） */
async function fetchCategories() {
  const body = await fetchJson('/collection/category');
  if (body.code !== 0 || !Array.isArray(body.data)) return [];
  return body.data.filter((c) => typeof c === 'string' && c.trim());
}

/** 分页拉取全部应用 ID（GET /api/v2/appstream?filter=apps） */
async function fetchAllAppIds() {
  const ids = [];
  let page = 1;
  let total = null;
  do {
    const body = await fetchJson(
      `/appstream?filter=apps&sort=name&page=${page}&pageSize=${PAGE_SIZE}`
    );
    if (body.code !== 0) throw new Error(`appstream 返回 code=${body.code}`);
    const data = body.data || {};
    const list = Array.isArray(data.list) ? data.list : [];
    ids.push(...list.filter((x) => typeof x === 'string' && x.trim()));
    total = Number(data.total) || ids.length;
    if (list.length === 0 || ids.length >= total) break;
    page += 1;
  } while (true);
  return ids;
}

/** XML 转义 */
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function urlEntry(loc, priority, changefreq) {
  return `  <url>\n    <loc>${esc(loc)}</loc>\n    <priority>${priority}</priority>\n    <changefreq>${changefreq}</changefreq>\n  </url>`;
}

// 并行拉取分类与应用列表；单个失败不影响整体（仅生成静态 URL）
const [categories, appIds] = await Promise.all([
  fetchCategories().catch((e) => {
    console.warn(`[sitemap] 警告：拉取分类失败，已跳过分类 URL（${e.message}）`);
    return [];
  }),
  fetchAllAppIds().catch((e) => {
    console.warn(`[sitemap] 警告：拉取应用列表失败，已跳过应用 URL（${e.message}）`);
    return [];
  }),
]);

const lines = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
];
// 静态页面
lines.push(urlEntry(`${SITE_BASE}/`, '1.0', 'daily'));
lines.push(urlEntry(`${SITE_BASE}/filter/all`, '0.7', 'weekly'));
for (const c of categories) {
  lines.push(urlEntry(`${SITE_BASE}/filter/${encodeURIComponent(c)}`, '0.7', 'weekly'));
}
lines.push(urlEntry(`${SITE_BASE}/search`, '0.6', 'weekly'));
// 应用详情页（/manage/* 需本地运行时，不收录）
for (const id of appIds) {
  lines.push(urlEntry(`${SITE_BASE}/app/${encodeURIComponent(id)}`, '0.8', 'weekly'));
}
lines.push('</urlset>');

writeFileSync(resolve(DIST_DIR, 'sitemap.xml'), lines.join('\n') + '\n');
console.log(
  `[sitemap] 已生成 sitemap.xml：静态 ${3 + categories.length} 条 + 应用 ${appIds.length} 条`
);
