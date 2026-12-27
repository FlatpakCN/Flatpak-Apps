import { getDataSource } from '../utils/dataSource';
import { APP_ID_RE } from '../utils/appId';
import { PublicDataError, normalizePublicError } from '../utils/errors';
import { getSiteOrigin } from '../utils/config';

// 与 app/services/categories.js 保持一致（公开分类页 slug；healthfitness 不展示）
const CATEGORY_SLUGS = [
  'all',
  'audiovideo',
  'development',
  'education',
  'game',
  'graphics',
  'network',
  'office',
  'science',
  'system',
  'utility',
];
const PAGE_SIZE = 500;
const MAX_PAGES = 100;
const REFRESH_BUDGET_MS = 20_000;可以
function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
const SITEMAP_TTL = positiveInt(process.env.SITEMAP_CACHE_TTL, 3600);

function escXml(value: string): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;',
  } as Record<string, string>)[c]);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function checkRefreshBudget(deadline: number) {
  if (Date.now() >= deadline) {
    throw new PublicDataError(503, 'timeout', 'Sitemap 刷新超时');
  }
}

async function fetchPageWithRetry(source: ReturnType<typeof getDataSource>, page: number, deadline: number) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    checkRefreshBudget(deadline);
    try {
      const data = await source.getAppList({
        filter: 'apps',
        sort: 'name',
        page,
        pageSize: PAGE_SIZE,
      });
      return data;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await sleep(300 * (attempt + 1));
    }
  }
  throw lastError;
}

async function collectAppIds(): Promise<string[]> {
  const source = getDataSource();
  const deadline = Date.now() + REFRESH_BUDGET_MS;
  const ids: string[] = [];
  const seen = new Set<string>();
  let page = 1;
  let total = -1;

  while (page <= MAX_PAGES) {
    const data = await fetchPageWithRetry(source, page, deadline);
    checkRefreshBudget(deadline);
    const list = Array.isArray(data.list) ? data.list : [];
    const pageTotal = Number(data.total);
    if (!Number.isSafeInteger(pageTotal) || pageTotal <= 0) {
      throw new PublicDataError(503, 'upstream', '应用总数缺失或为空');
    }
    if (total === -1) total = pageTotal;
    if (pageTotal !== total) {
      throw new PublicDataError(503, 'upstream', '应用总数在分页过程中发生变化');
    }
    for (const id of list) {
      if (typeof id !== 'string' || !APP_ID_RE.test(id)) {
        throw new PublicDataError(503, 'upstream', '应用列表包含无效 ID');
      }
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
    if (list.length === 0) break;
    if (ids.length >= total) break;
    if (list.length < PAGE_SIZE) break;
    page += 1;
  }

  if (total <= 0 || ids.length !== total || seen.size !== total) {
    throw new PublicDataError(
      503,
      'upstream',
      `应用列表不完整（${ids.length}/${total > 0 ? total : '?'}）`,
    );
  }
  return ids;
}

function buildXml(appIds: string[]): string {
  const origin = getSiteOrigin();
  const entries: Array<{ loc: string; changefreq?: string; priority?: string }> = [
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
  ];
  const slugs = CATEGORY_SLUGS;
  for (const slug of slugs) {
    entries.push({ loc: `${origin}/filter/${slug}`, changefreq: 'weekly', priority: '0.7' });
  }
  entries.push({ loc: `${origin}/collections`, changefreq: 'weekly', priority: '0.6' });
  for (const id of appIds) {
    entries.push({
      loc: `${origin}/app/${encodeURIComponent(id)}`,
      changefreq: 'weekly',
      priority: '0.8',
    });
  }
  const urls = entries.map((entry) => {
    const lines = ['  <url>', `    <loc>${escXml(entry.loc)}</loc>`];
    // 列表接口没有可靠的更新时间字段，按任务要求省略 lastmod
    if (entry.changefreq) lines.push(`    <changefreq>${entry.changefreq}</changefreq>`);
    if (entry.priority) lines.push(`    <priority>${entry.priority}</priority>`);
    lines.push('  </url>');
    return lines.join('\n');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

const cachedSitemapXml = cachedFunction(
  async () => buildXml(await collectAppIds()),
  { name: 'public-sitemap', maxAge: SITEMAP_TTL, swr: true },
);

export default defineEventHandler(async (event) => {
  try {
    const xml = await cachedSitemapXml();
    if (!xml || !xml.includes('</urlset>')) {
      throw new PublicDataError(503, 'upstream', 'Sitemap 生成不完整');
    }
    setResponseHeader(event, 'Content-Type', 'application/xml; charset=utf-8');
    setResponseHeader(
      event,
      'Cache-Control',
      `public, max-age=${SITEMAP_TTL}, stale-while-revalidate=86400`,
    );
    return xml;
  } catch (error) {
    const normalized = normalizePublicError(error);
    setResponseHeader(event, 'Retry-After', normalized.retryAfter || '60');
    setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0');
    throw createError({
      statusCode: 503,
      statusMessage: 'Service Unavailable',
      message: 'Sitemap 暂时不可用，请稍后重试',
    });
  }
});
