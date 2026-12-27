import { getDataSource } from './dataSource';
import type { PublicDataSource, SearchParams } from './dataSource/types';

const SORT_BATCH_SIZE = 500;

export function appIdOf(app: any): string {
  return app?.app_id || app?.id || '';
}

function uniqueApps(rows: any[]): any[] {
  return [...new Map(rows.filter(appIdOf).map((app) => [appIdOf(app), app])).values()];
}

export function rankSearchMatches(apps: any[], term: string): any[] {
  const normalized = String(term || '').normalize('NFKC').toLowerCase();
  function rank(app: any) {
    const name = String(app?.name || '').normalize('NFKC').toLowerCase();
    const id = String(appIdOf(app)).toLowerCase();
    if (name === normalized || id === normalized) return 0;
    if (name.startsWith(normalized)) return 1;
    if (name.includes(normalized) || id.includes(normalized)) return 2;
    return 3;
  }
  return [...apps].sort((a, b) => rank(a) - rank(b));
}

async function fetchMatchingApps(source: PublicDataSource, filters: SearchParams): Promise<any[]> {
  const first = await source.getSearch({ ...filters, page: 1, pageSize: SORT_BATCH_SIZE });
  const lastPage = Math.ceil(first.total / (first.pageSize || SORT_BATCH_SIZE));
  const rows = [...first.list];
  for (let page = 2; page <= lastPage; page++) {
    const next = await source.getSearch({ ...filters, page, pageSize: first.pageSize || SORT_BATCH_SIZE });
    if (!next.list.length) break;
    rows.push(...next.list);
  }
  return uniqueApps(rows);
}

function includesCategory(app: any, category: string): boolean {
  if (!category) return true;
  const target = category.toLowerCase();
  return (app.categories || []).some((value: any) =>
    String(value || '').toLowerCase().includes(target),
  );
}

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export async function fetchPopularApps(source = getDataSource()): Promise<any[]> {
  try {
    const ranked = await source.getRankedApps('hot', 24);
    if (ranked?.list?.length) return ranked.list;
  } catch {
    // 排行接口不可用时回退原收藏集接口
  }
  return source.getCollection('popular', 1, 24);
}

export async function fetchRecommendations(source = getDataSource()): Promise<any[]> {
  const apps = await source.getCollection('recommended', 1, 500);
  return apps.filter(appIdOf);
}

export interface CatalogQuery {
  category?: string;
  subcategory?: string;
  keyword_tag?: string;
  scope?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export async function fetchCatalogPage(query: CatalogQuery = {}, source = getDataSource()) {
  const page = Number.isSafeInteger(Number(query.page)) && Number(query.page) > 0 ? Number(query.page) : 1;
  const pageSize =
    Number.isSafeInteger(Number(query.pageSize)) && Number(query.pageSize) > 0
      ? Math.min(Number(query.pageSize), 100)
      : 42;
  const category = String(query.category || '').trim();
  const subcategory = String(query.subcategory || '').trim();
  const keyword_tag = String(query.keyword_tag || '').trim();
  const scope = query.scope === 'recommended' ? 'recommended' : 'all';
  const sort = String(query.sort || 'default');

  const recommended = scope === 'recommended';
  const popular = sort === 'popular';
  const apiSort = ['created', 'updated'].includes(sort) ? sort : 'name';
  const filters: SearchParams = {
    category: subcategory || category || undefined,
    keyword_tag: keyword_tag || undefined,
    sort: apiSort,
  };

  if (!recommended && !popular && !subcategory) {
    return source.getSearch({ ...filters, page, pageSize });
  }

  const filtered = category || subcategory || keyword_tag;
  if (popular && !recommended && !filtered) {
    // 热门榜优先，其余结果按上游名称顺序补齐。读到当前页末尾即可停止。
    const size = Math.max(64, pageSize);
    const [ranking, first] = await Promise.all([
      fetchPopularApps(source),
      source.getSearch({ ...filters, page: 1, pageSize: size }),
    ]);
    const { total } = first;
    const start = (page - 1) * pageSize;
    if (start >= total) return { list: [], total, page, pageSize };
    const rows = uniqueApps([...ranking, ...first.list]);
    const seen = new Set(rows.map(appIdOf));
    const end = Math.min(start + pageSize, total);
    const batchSize = first.pageSize || size;
    for (let next = 2; rows.length < end && (next - 1) * batchSize < total; next++) {
      const batch = await source.getSearch({ ...filters, page: next, pageSize: batchSize });
      if (!batch.list.length) break;
      for (const item of batch.list) {
        const id = appIdOf(item);
        if (id && !seen.has(id)) {
          seen.add(id);
          rows.push(item);
        }
      }
    }
    return { list: rows.slice(start, end), total, page, pageSize };
  }

  const matchSearch = !recommended || !!filtered || apiSort !== 'name';
  const [matches, recommendations, ranking] = await Promise.all([
    matchSearch ? fetchMatchingApps(source, filters) : Promise.resolve([]),
    recommended ? fetchRecommendations(source) : Promise.resolve([]),
    popular ? fetchPopularApps(source) : Promise.resolve([]),
  ]);

  const recommendedById = new Map(recommendations.map((app) => [appIdOf(app), app]));
  const candidateApps = matchSearch ? matches : recommendations;
  let result = candidateApps.filter(
    (app) =>
      (!matchSearch || !subcategory || includesCategory(app, category)) &&
      (!recommended || recommendedById.has(appIdOf(app))),
  );

  if (recommended) {
    result = result.map((app) => {
      const entry = recommendedById.get(appIdOf(app));
      return { ...app, icon: app.icon || entry?.icon, is_recommended: true };
    });
  }

  if (popular) {
    const rank = new Map(ranking.map((app, index) => [appIdOf(app), index]));
    result.sort(
      (a, b) =>
        (rank.get(appIdOf(a)) ?? ranking.length) - (rank.get(appIdOf(b)) ?? ranking.length),
    );
  } else if (recommended && sort === 'name') {
    result.sort((a, b) => collator.compare(a.name, b.name));
  } else if (recommended && sort === 'default') {
    const matchesById = new Map(result.map((app) => [appIdOf(app), app]));
    result = recommendations.map((app) => matchesById.get(appIdOf(app))).filter(Boolean);
  }

  const list = result.slice((page - 1) * pageSize, page * pageSize);
  return { list, total: result.length, page, pageSize };
}

const HOME_TABS: Record<string, string> = {
  hot: 'popular',
  trending: 'trending',
  new: 'recently-added',
  update: 'recently-updated',
  mobile: 'mobile',
  domestic: 'domestic',
};
const HOME_PAGE_SIZE = 12;

async function fetchHomeShelf(
  tabValue: string,
  page: number,
  source: PublicDataSource,
): Promise<any[]> {
  const tab = HOME_TABS[tabValue] ? tabValue : 'hot';
  if (tab === 'hot') {
    const list = await fetchPopularApps(source);
    return list.slice(0, page * HOME_PAGE_SIZE);
  }
  const collection = HOME_TABS[tab];
  const apps: any[] = [];
  const known = new Set<string>();
  for (let current = 1; current <= page; current += 1) {
    const list = await source.getCollection(collection, current, HOME_PAGE_SIZE);
    const fresh = list.filter((app) => {
      const id = appIdOf(app);
      if (!id || known.has(id)) return false;
      known.add(id);
      return true;
    });
    apps.push(...fresh);
    if (list.length < HOME_PAGE_SIZE || !fresh.length) break;
  }
  return apps;
}

export async function fetchHomeData(
  { tab = 'hot', page = 1 }: { tab?: string; page?: number } = {},
  source = getDataSource(),
) {
  const safePage = Number.isSafeInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
  const sections = await Promise.allSettled([
    source.getAppsOfTheWeek(),
    source.getDailyPick(),
    source.getAppCollections(3),
    fetchRecommendations(source),
    fetchHomeShelf(tab, safePage, source),
  ]);
  const [weeklyRes, dailyRes, collectionsRes, recommendationsRes, shelfRes] = sections;
  if (shelfRes.status === 'rejected') throw shelfRes.reason;
  const shelf = shelfRes.value;

  const weekly = weeklyRes.status === 'fulfilled'
    ? (weeklyRes.value || []).filter(appIdOf)
    : [];
  const dailyPick = dailyRes.status === 'fulfilled' ? dailyRes.value : null;
  const collections =
    collectionsRes.status === 'fulfilled'
      ? (collectionsRes.value?.list || []).slice(0, 3)
      : [];
  // 优先复用已加载的栏目，不为渲染推荐卡片额外读取详情。
  const known = new Map([...shelf, ...weekly, dailyPick].filter(appIdOf).map(app => [appIdOf(app), app]));
  const recommendations =
    recommendationsRes.status === 'fulfilled'
      ? recommendationsRes.value.slice(0, 6).map(app => {
        const other = known.get(appIdOf(app));
        return {
          ...app,
          developer_name: app.developer_name || other?.developer_name,
          categories: app.categories ?? other?.categories,
          icon: app.icon || other?.icon,
        };
      })
      : [];

  return {
    weekly,
    dailyPick,
    collections,
    recommendations,
    shelf: { tab, page: safePage, apps: shelf, pageSize: HOME_PAGE_SIZE },
  };
}
