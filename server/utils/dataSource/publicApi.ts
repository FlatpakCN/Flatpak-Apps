import { upstreamGet } from '../upstream';
import { PublicDataError } from '../errors';
import type { AppListParams, PublicDataSource, SearchParams } from './types';

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

// 详情数据缓存 1 小时内的浏览不会重复访问上游；页面 HTML 另有独立的 SWR 策略。
// 说明：默认详情数据缓存 300 秒，HTML 成功响应按路由规则缓存 1 小时，避免叠加两层长缓存。
const TTL_DETAIL = positiveInt(process.env.CACHE_TTL_APP_DETAIL, 300);
const TTL_LIST = positiveInt(process.env.CACHE_TTL_LIST, 120);
const TTL_SEARCH = positiveInt(process.env.CACHE_TTL_SEARCH, 60);
const TTL_COLLECTION = positiveInt(process.env.CACHE_TTL_COLLECTION, 120);

function thisMondayStr(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(now.getFullYear(), now.getMonth(), diff);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
}

function unwrapCollection(raw: any): any[] {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.hits)) return raw.hits;
  if (Array.isArray(raw?.apps)) return raw.apps;
  return [];
}

/** Nitro 缓存键会作为存储文件名，统一转成跨平台安全的 base64url 片段 */
function safeCacheKey(...parts: any[]): string {
  return parts
    .map((part) =>
      Buffer.from(typeof part === 'string' ? part : JSON.stringify(part ?? null)).toString('base64url'),
    )
    .join('.');
}

const cachedAppDetail = cachedFunction(
  async (appId: string, locale: string) => {
    return upstreamGet<any>(`/appstream/${encodeURIComponent(appId)}`, {
      query: { locale, countView: 0 },
      notFoundAs404: true,
    });
  },
  {
    name: 'public-app-detail',
    maxAge: TTL_DETAIL,
    swr: true,
    getKey: (appId: string, locale: string) => safeCacheKey(appId, locale),
  },
);

const cachedCategories = cachedFunction(
  async () => (await upstreamGet<string[]>('/collection/category')) || [],
  { name: 'public-categories', maxAge: TTL_LIST, swr: true },
);

const cachedSearch = cachedFunction(
  async (params: SearchParams) => {
    const query: Record<string, any> = {};
    for (const key of [
      'keyword',
      'category',
      'keyword_tag',
      'developer',
      'type',
      'license',
      'mobile',
      'free',
      'eol',
      'sort',
    ] as const) {
      const value = params[key];
      if (value !== undefined && value !== '' && value !== null) query[key] = value;
    }
    query.page = params.page || 1;
    query.pageSize = params.pageSize ?? 24;
    const data = await upstreamGet<any>('/search', { query });
    return {
      list: Array.isArray(data?.list) ? data.list : [],
      total: Number(data?.total) || 0,
      page: Number(data?.page) || query.page,
      pageSize: Number(data?.pageSize) || query.pageSize,
    };
  },
  {
    name: 'public-search',
    maxAge: TTL_SEARCH,
    swr: true,
    getKey: (params: SearchParams) => safeCacheKey(params),
  },
);

const cachedCollection = cachedFunction(
  async (type: string, page: number, pageSize: number) => {
    const data = await upstreamGet<any>(`/collection/${encodeURIComponent(type)}`, {
      query: { page, pageSize },
    });
    return unwrapCollection(data);
  },
  {
    name: 'public-collection',
    maxAge: TTL_COLLECTION,
    swr: true,
    getKey: (type: string, page: number, pageSize: number) => safeCacheKey(type, page, pageSize),
  },
);

const cachedCategoryApps = cachedFunction(
  async (category: string, page: number, hitsPerPage: number) => {
    const data = await upstreamGet<any>(
      `/collection/category/${encodeURIComponent(category)}`,
      { query: { page, hitsPerPage } },
    );
    return {
      hits: Array.isArray(data?.hits) ? data.hits : [],
      query: data?.query || category,
      page: Number(data?.page) || page,
      totalPages: Number(data?.totalPages) || 0,
      totalHits: Number(data?.totalHits) || 0,
      hitsPerPage: Number(data?.hitsPerPage) || hitsPerPage,
    };
  },
  {
    name: 'public-category-apps',
    maxAge: TTL_LIST,
    swr: true,
    getKey: (category: string, page: number, hitsPerPage: number) =>
      safeCacheKey(category, page, hitsPerPage),
  },
);

const cachedRanked = cachedFunction(
  async (kind: string, limit: number) => {
    const data = await upstreamGet<any>(`/app-collections/${encodeURIComponent(kind)}`, {
      query: { limit },
    });
    const list = Array.isArray(data?.list) ? data.list : Array.isArray(data) ? data : [];
    return { list, total: Number(data?.total) || list.length, kind: data?.kind || kind };
  },
  {
    name: 'public-ranked',
    maxAge: TTL_COLLECTION,
    swr: true,
    getKey: (kind: string, limit: number) => safeCacheKey(kind, limit),
  },
);

const cachedDailyPick = cachedFunction(
  async (date?: string) => {
    const path = date
      ? `/app-picks/app-of-the-day/${encodeURIComponent(date)}`
      : '/app-picks/app-of-the-day';
    return upstreamGet<any>(path);
  },
  {
    name: 'public-daily-pick',
    maxAge: TTL_COLLECTION,
    swr: true,
    getKey: (date?: string) => date || 'latest',
  },
);

const cachedWeekly = cachedFunction(
  async (date: string) => {
    const data = await upstreamGet<any>(
      `/app-picks/app-of-the-week/${encodeURIComponent(date)}`,
    );
    return Array.isArray(data?.apps) ? data.apps : [];
  },
  {
    name: 'public-weekly',
    maxAge: TTL_COLLECTION,
    swr: true,
    getKey: (date: string) => date,
  },
);

const cachedAppCollections = cachedFunction(
  async (limit: number, keyword: string, sort: string) => {
    const data = await upstreamGet<any>('/app-collections', {
      query: {
        limit,
        keyword: keyword.trim() || undefined,
        sort: sort === 'hot' ? 'hot' : undefined,
      },
    });
    return {
      list: Array.isArray(data?.list) ? data.list : [],
      total: Number(data?.total) || 0,
    };
  },
  {
    name: 'public-app-collections',
    maxAge: TTL_COLLECTION,
    swr: true,
    getKey: (limit: number, keyword: string, sort: string) =>
      safeCacheKey(limit, keyword.trim(), sort),
  },
);

const cachedAppCollectionsForApp = cachedFunction(
  async (appId: string, limit: number) => {
    const data = await upstreamGet<any>(
      `/app-collections/for-app/${encodeURIComponent(appId)}`,
      { query: { limit } },
    );
    return {
      list: Array.isArray(data?.list) ? data.list : [],
      total: Number(data?.total) || 0,
    };
  },
  {
    name: 'public-app-collections-for-app',
    maxAge: TTL_COLLECTION,
    swr: true,
    getKey: (appId: string, limit: number) => safeCacheKey(appId, limit),
  },
);

const cachedUserCollectionApps = cachedFunction(
  async (id: string) => {
    return upstreamGet<any>(`/user/collections/${encodeURIComponent(id)}/apps`);
  },
  {
    name: 'public-user-collection',
    maxAge: TTL_COLLECTION,
    swr: true,
    getKey: (id: string) => id,
  },
);

const cachedAppList = cachedFunction(
  async (params: AppListParams) => {
    const query: Record<string, any> = {
      filter: params.filter || 'apps',
      sort: params.sort || 'name',
      page: params.page || 1,
      pageSize: params.pageSize || 100,
    };
    // 注意：Sitemap 与列表读取绝不传 detail=1，避免全量应用详情请求。
    const data = await upstreamGet<any>('/appstream', { query });
    return {
      list: Array.isArray(data?.list) ? data.list : [],
      total: Number(data?.total) || 0,
      page: Number(data?.page) || query.page,
      pageSize: Number(data?.pageSize) || query.pageSize,
    };
  },
  {
    name: 'public-app-list',
    maxAge: TTL_LIST,
    swr: true,
    getKey: (params: AppListParams) => safeCacheKey(params || {}),
  },
);

/**
 * 浏览统计：现有后端协议只有详情接口带 countView 会自增，且要求使用 countView=0 读取
 * 缓存/SSR 数据。这里用独立的客户端触发路径调用 detail（不带 countView=0）完成真实浏览计数，
 * 不复用响应内容，也不影响 SSR 首屏请求与缓存。
 */
async function recordAppView(appId: string, locale = 'zh'): Promise<void> {
  try {
    await upstreamGet(`/appstream/${encodeURIComponent(appId)}`, {
      query: { locale },
      timeoutMs: 8000,
    });
  } catch (error) {
    // 浏览统计失败不影响页面；明确不存在时也不抛出业务错误
    if (error instanceof PublicDataError && error.statusCode === 404) return;
    // 静默：统计通道失败不阻塞用户操作
  }
}

export function createPublicApiDataSource(): PublicDataSource {
  return {
    name: 'public-api',
    getAppDetail: (appId, locale = 'zh') => cachedAppDetail(appId, locale),
    getAppList: (params = {}) => cachedAppList(params),
    getSearch: (params = {}) => cachedSearch(params),
    getCategories: () => cachedCategories(),
    getCategoryApps: (category, page = 1, hitsPerPage = 24) =>
      cachedCategoryApps(category, page, hitsPerPage),
    getCollection: (type, page = 1, pageSize = 24) => cachedCollection(type, page, pageSize),
    getRankedApps: (kind, limit = 12) => cachedRanked(kind, limit) as Promise<any>,
    getDailyPick: (date) => cachedDailyPick(date),
    getAppsOfTheWeek: (date) => cachedWeekly(date || thisMondayStr()),
    getAppCollections: (limit = 10, keyword = '', sort = 'new') =>
      cachedAppCollections(limit, keyword, sort),
    getAppCollectionsForApp: (appId, limit = 6) => cachedAppCollectionsForApp(appId, limit),
    getUserCollectionApps: (id) => cachedUserCollectionApps(id),
    recordAppView,
  };
}
