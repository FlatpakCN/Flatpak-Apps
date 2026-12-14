import config, { resolveUrl } from './config.js';
import { fetchAppstream, fetchCollection, fetchRankedApps, fetchSearch } from './api.js';

const CACHE_MS = 2 * 60 * 1000;
const SORT_BATCH_SIZE = 500;
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

let hotCache;
let recommendedCache;
let orderedCache;

function sharedResult(previous, key, load) {
  if (previous?.key === key && previous.expires > Date.now()) return previous;
  const entry = { key, expires: Date.now() + CACHE_MS, result: null };
  entry.result = load().catch(error => {
    entry.expires = 0;
    throw error;
  });
  return entry;
}

export function fetchPopularApps() {
  hotCache = sharedResult(hotCache, config.apiBase, async () => {
    const ranked = await fetchRankedApps('hot', 24).catch(() => null);
    if (ranked?.list?.length) return ranked.list;
    return fetchCollection('popular', 1, 24);
  });
  return hotCache.result;
}

export function appId(app) {
  return app.app_id || app.id;
}

export function rankSearchMatches(apps, term) {
  const normalized = term.normalize('NFKC').toLowerCase();
  function rank(app) {
    const name = (app.name || '').normalize('NFKC').toLowerCase();
    const id = (appId(app) || '').toLowerCase();
    if (name === normalized || id === normalized) return 0;
    if (name.startsWith(normalized)) return 1;
    if (name.includes(normalized) || id.includes(normalized)) return 2;
    return 3;
  }
  return [...apps].sort((a, b) => rank(a) - rank(b));
}

export function screenshotCandidates(shot, targetWidth) {
  const sizes = (shot?.sizes ?? [])
    .filter(size => size?.src)
    .sort((a, b) => (a.width || 0) - (b.width || 0));
  if (!sizes.length) return [];
  const preferred = sizes.findIndex(size => size.width >= targetWidth);
  const index = preferred === -1 ? sizes.length - 1 : preferred;
  const byPreference = [sizes[index], ...sizes.slice(0, index).reverse(), ...sizes.slice(index + 1)];
  const unique = new Map(byPreference.map(size => [size.src, size]));
  return [...unique.values()].slice(0, 3).map(size => ({ ...size, src: resolveUrl(size.src) }));
}

export function fetchRecommendations() {
  recommendedCache = sharedResult(recommendedCache, config.apiBase, async () => {
    const apps = await fetchCollection('recommended', 1, 500);
    return apps.filter(appId);
  });
  return recommendedCache.result;
}

export async function withCatalogMetadata(apps) {
  // The recommended collection may return only a curated name, summary and icon.
  const base = config.apiBase;
  return Promise.all(apps.map(async (app) => {
    if (app.developer_name && app.icon) return app;
    const detail = await fetchAppstream(appId(app), 'zh', { countView: false, base }).catch(() => null);
    if (!detail) return app;
    return {
      ...app,
      developer_name: app.developer_name || detail.developer_name,
      icon: app.icon || detail.icon || detail.icons?.[0]?.url,
      categories: app.categories ?? detail.categories,
    };
  }));
}

async function fetchMatchingApps(filters) {
  const first = await fetchSearch({ ...filters, page: 1, pageSize: SORT_BATCH_SIZE });
  const lastPage = Math.ceil(first.total / (first.pageSize || SORT_BATCH_SIZE));
  const pages = await Promise.all(Array.from({ length: Math.max(0, lastPage - 1) }, (_item, index) =>
    fetchSearch({ ...filters, page: index + 2, pageSize: first.pageSize || SORT_BATCH_SIZE }),
  ));
  const rows = [first, ...pages].flatMap(page => page.list || []);
  return [...new Map(rows.filter(appId).map(app => [appId(app), app])).values()];
}

function includesCategory(app, category) {
  if (!category) return true;
  return app.categories?.some(value => value.toLowerCase().includes(category.toLowerCase()));
}

/** The ordinary catalogue stays server-paginated. Combined filters and site rankings
 * use an ordered snapshot so counts, controls and pagination work over the full result. */
export async function fetchCatalogPage({
  category, subcategory, keyword_tag, scope, sort, page, pageSize,
}) {
  const recommended = scope === 'recommended';
  const popular = sort === 'popular';
  const apiSort = ['created', 'updated'].includes(sort) ? sort : 'name';
  const filters = { category: subcategory || category, keyword_tag, sort: apiSort };

  if (!recommended && !popular && !subcategory) return fetchSearch({ ...filters, page, pageSize });

  const filtered = category || subcategory || keyword_tag;
  if (popular && !recommended && !filtered && page === 1) {
    const [ranking, { total }] = await Promise.all([fetchPopularApps(), fetchSearch({ pageSize: 1 })]);
    if (ranking.length >= Math.min(pageSize, total)) {
      return { list: ranking.slice(0, Math.min(pageSize, total)), total, page, pageSize };
    }
  }
  const matchSearch = !recommended || filtered || apiSort !== 'name';
  const key = JSON.stringify([config.apiBase, category, subcategory, keyword_tag, scope, sort]);

  orderedCache = sharedResult(orderedCache, key, async () => {
    const [matches, recommendations, ranking] = await Promise.all([
      matchSearch ? fetchMatchingApps(filters) : [],
      recommended ? fetchRecommendations() : [],
      popular ? fetchPopularApps() : [],
    ]);

    const recommendedById = new Map(recommendations.map(app => [appId(app), app]));
    const candidateApps = matchSearch ? matches : recommendations;
    let result = candidateApps.filter(app => (
      (!matchSearch || !subcategory || includesCategory(app, category))
      && (!recommended || recommendedById.has(appId(app)))
    ));

    if (recommended) {
      result = result.map((app) => {
        const entry = recommendedById.get(appId(app));
        return { ...app, icon: app.icon || entry.icon, is_recommended: true };
      });
    }

    if (popular) {
      const rank = new Map(ranking.map((app, index) => [appId(app), index]));
      result.sort((a, b) => (rank.get(appId(a)) ?? ranking.length) - (rank.get(appId(b)) ?? ranking.length));
    } else if (recommended && sort === 'name') {
      result.sort((a, b) => collator.compare(a.name, b.name));
    } else if (recommended && sort === 'default') {
      const matchesById = new Map(result.map(app => [appId(app), app]));
      result = recommendations.map(app => matchesById.get(appId(app))).filter(Boolean);
    }
    return result;
  });
  const apps = await orderedCache.result;
  const visible = apps.slice((page - 1) * pageSize, page * pageSize);
  const list = recommended ? await withCatalogMetadata(visible) : visible;
  return { list, total: apps.length, page, pageSize };
}
