/**
 * 页面级 SEO meta 管理（SPA 运行时）
 * 统一维护 title / description / canonical / og / twitter / robots / JSON-LD。
 * 构建期预渲染脚本 scripts/generate-static.mjs 与这里的口径保持一致；
 * 站点 logo 用 favicon.svg 作为默认 og:image（暂无位图分享图）。
 */

export const SITE_ORIGIN = 'https://apps.flatpak.cn';
export const SITE_NAME = 'Flatpak Apps - Linux应用商店';
export const DEFAULT_TITLE = 'Flatpak Apps - Linux应用商店';
export const DEFAULT_DESCRIPTION = 'Flatpak Apps - Linux 应用商店，浏览和搜索 Flatpak 应用';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/favicon.svg`;
const JSONLD_ID = 'page-jsonld';

function upsertMeta(attr, key, content) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function setJsonLd(data) {
  let el = document.getElementById(JSONLD_ID);
  if (!data) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = JSONLD_ID;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

function normalizeUrl(path) {
  if (!path) return `${SITE_ORIGIN}/`;
  if (/^https?:\/\//i.test(path)) return path;
  return SITE_ORIGIN + (path.startsWith('/') ? path : `/${path}`);
}

/**
 * 更新当前页面的 meta（不传的字段用站点默认值）
 * @param {object} opts
 * @param {string} [opts.title]       完整标题
 * @param {string} [opts.description] 页面描述
 * @param {string} [opts.path]        站内路径（canonical / og:url，不含查询串）
 * @param {string} [opts.type]        og:type，默认 website
 * @param {string} [opts.image]       og:image / twitter:image
 * @param {boolean} [opts.noindex]    是否 noindex
 * @param {object|null} [opts.jsonLd] JSON-LD 结构化数据（null 移除）
 */
export function setPageMeta({ title, description, path, type = 'website', image, noindex = false, jsonLd = null } = {}) {
  const pageTitle = title || DEFAULT_TITLE;
  const pageDesc = description || DEFAULT_DESCRIPTION;
  const url = normalizeUrl(path || `${location.pathname}${location.search}`);
  const img = image || DEFAULT_OG_IMAGE;

  document.title = pageTitle;
  upsertMeta('name', 'description', pageDesc);
  upsertMeta('name', 'robots', noindex ? 'noindex, follow' : 'index, follow');
  upsertLink('canonical', url);

  upsertMeta('property', 'og:type', type);
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:title', pageTitle);
  upsertMeta('property', 'og:description', pageDesc);
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:image', img);

  upsertMeta('name', 'twitter:card', 'summary');
  upsertMeta('name', 'twitter:title', pageTitle);
  upsertMeta('name', 'twitter:description', pageDesc);
  upsertMeta('name', 'twitter:image', img);

  setJsonLd(jsonLd);
}

/** 去掉 HTML 标签与常见实体，得到一段纯文本（用于 description） */
export function stripHtml(html) {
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

/** 截断到指定长度（按字符数），超长补省略号 */
export function truncate(text, max = 150) {
  const s = String(text || '').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max).replace(/[\s,，。;；:：、-]+$/, '')}…`;
}

export default { setPageMeta, stripHtml, truncate, SITE_ORIGIN, SITE_NAME, DEFAULT_TITLE, DEFAULT_DESCRIPTION };
