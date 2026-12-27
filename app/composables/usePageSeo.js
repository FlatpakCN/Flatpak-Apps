import { API_BASE_URL, LATEST_RUNTIME_VERSION } from '../services/env.js';
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_NAME, SITE_ORIGIN, stripHtml, truncate } from '../services/meta.js';

const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/favicon.svg`;

export { API_BASE_URL, LATEST_RUNTIME_VERSION, SITE_ORIGIN, SITE_NAME, DEFAULT_TITLE, DEFAULT_DESCRIPTION, stripHtml, truncate };

export function normalizeCanonical(path = '/', page = 1) {
  const cleanPath = String(path || '/').split(/[?#]/)[0].replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  const query = Number.isSafeInteger(page) && page > 1 ? `?page=${page}` : '';
  return `${SITE_ORIGIN}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}${query}`;
}

export function absoluteAssetUrl(url) {
  if (!url) return DEFAULT_OG_IMAGE;
  const value = String(url);
  if (/^(https?:)?\/\//i.test(value) || value.startsWith('data:')) return value;
  return `${API_BASE_URL}${value.startsWith('/') ? '' : '/'}${value}`;
}

export function safeJsonLd(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function appJsonLd(app, canonicalUrl) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name || app.id,
    operatingSystem: 'Linux',
    applicationCategory: (Array.isArray(app.categories) && app.categories[0]) || 'Utilities',
    url: canonicalUrl,
  };
  if (app.summary) data.description = app.summary;
  if (app.icon) data.image = absoluteAssetUrl(app.icon);
  if (app.developer_name) data.author = { '@type': 'Organization', name: app.developer_name };
  const latest = Array.isArray(app.releases) && app.releases[0];
  if (latest && latest.version) data.softwareVersion = latest.version;
  return data;
}

/**
 * 统一页面 SEO：title / description / canonical / OG / Twitter / robots / 安全 JSON-LD。
 * 支持传入 getter，使 query 或数据变化时响应式更新。
 */
export function usePageSeo(options) {
  useHead(() => {
    const opts = typeof options === 'function' ? options() : options;
    const title = opts.title || DEFAULT_TITLE;
    const description = opts.description || DEFAULT_DESCRIPTION;
    const url = normalizeCanonical(opts.path || '/', opts.page);
    const image = opts.image ? absoluteAssetUrl(opts.image) : DEFAULT_OG_IMAGE;
    const noindex = opts.noindex === true;
    const meta = [
      { name: 'description', content: description },
      { name: 'robots', content: noindex ? 'noindex, follow' : 'index, follow' },
      { property: 'og:type', content: opts.type || 'website' },
      { property: 'og:site_name', content: SITE_NAME },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: image },
      { name: 'twitter:card', content: 'summary' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: image },
    ];
    const script = opts.jsonLd
      ? [
          {
            type: 'application/ld+json',
            id: 'page-jsonld',
            innerHTML: safeJsonLd(opts.jsonLd),
          },
        ]
      : [];
    return {
      title,
      meta,
      link: [{ rel: 'canonical', href: url }],
      script,
    };
  });
}

export function useNoindexHead() {
  useHead({
    meta: [{ name: 'robots', content: 'noindex, nofollow' }],
  });
}
