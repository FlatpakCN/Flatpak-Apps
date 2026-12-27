/**
 * 公共 API 服务模块
 * 覆盖所有 /api/v2 端点，统一处理 prefix、错误、响应解包
 *
 * 使用示例：
 *   import { fetchAppstream, fetchSearch, fetchDailyPick } from '../services/api.js';
 *   const apps = await fetchCollection('popular');
 *   const detail = await fetchAppstream('org.gimp.GIMP', 'zh');
 *   const results = await fetchSearch({ keyword: 'gimp', page: 1 });
 *   const daily = await fetchDailyPick();
 */

import config, { resolveApiBase } from './config.js';
import { withNoticeHint } from './notice.js';

// ---------------------------------------------------------------------------
// 底层请求工具
// ---------------------------------------------------------------------------

let catalogRetryAt = 0;

// 边缘 catalog 聚合端点存在回源绕路且缓存长期不命中的问题，首屏会被拖慢数秒，
// 暂时停用；调用方的 catalog 参数保持原样，待端点修复后改回 true 即可恢复。
const CATALOG_ENABLED = false;

function publicApiBase(base) {
  const url = base.replace(/\/+$/, '');
  return url.endsWith('/api/v2') ? url : `${url}/api/v2`;
}

async function fetchWithCatalog(api, path, request, catalog) {
  const usable = CATALOG_ENABLED && catalog && api === 'https://api.flatpak.cn/api/v2' && Date.now() >= catalogRetryAt;
  if (!usable) return fetch(`${api}${path}`, request);

  const response = await fetch(`${api}/catalog?${new URLSearchParams(catalog)}`, request).catch(() => null);
  if (response && (response.headers.has('X-Catalog-Cache') || ![404, 405, 502].includes(response.status))) {
    return response;
  }
  // Give the edge route time to recover without doubling origin requests on every page visit.
  catalogRetryAt = Date.now() + 60_000;
  return fetch(`${api}${path}`, request);
}

/**
 * 基础 fetch 封装，自动拼接 /api/v2 前缀
 * 公开接口不发送会话 Cookie。
 * @param {string} path  - 以 / 开头的路径（如 /appstream）
 * @param {object} [options] - fetch 选项
 * @returns {Promise<any>}  JSON 响应 body
 */
async function apiFetch(path, options = {}) {
  const { base = resolveApiBase(), catalog, ...rest } = options;
  const api = publicApiBase(base);
  const request = { ...rest, credentials: 'omit' };
  try {
    const res = await fetchWithCatalog(api, path, request, catalog);
    if (!res.ok) {
      const err = new Error(`API ${res.status}: ${res.statusText}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } catch (err) {
    if (request.signal?.aborted) throw err;
    // 公告生效期间，网络错误 / 服务端错误的提示换成维护说明；其余错误原样抛出
    throw withNoticeHint(err);
  }
}

/**
 * 根据响应外层 code 判断成功（0 = 成功），自动解包 data
 * @param {object} body  - apiFetch 返回的原始 JSON
 * @param {string} [dataPath] - data 内部的深层路径，如 'data.hits'
 * @param {*} [fallback] - 解包失败 / data 不存在时的兜底值
 * @returns {*}
 */
function unwrap(body, dataPath, fallback = null) {
  if (!body || body.code !== 0) {
    return fallback;
  }
  if (!dataPath) return body.data;
  // 支持点号路径：'data.hits' → body.data.hits
  const parts = dataPath.split('.');
  let val = body;
  for (const k of parts) {
    if (val == null) return fallback;
    val = val[k];
  }
  return val ?? fallback;
}

// ---------------------------------------------------------------------------
// 1. 应用列表  -  GET /api/v2/appstream
// ---------------------------------------------------------------------------

/**
 * 获取应用 ID 列表（分页）
 * @param {object} [params]
 * @param {string} [params.filter='apps']  - 应用类型过滤
 * @param {string} [params.sort='name']    - 排序方式: name / created-at / last-updated-at
 * @param {number} [params.page=1]
 * @param {number} [params.pageSize=100]   - 上限 500
 * @param {boolean|number} [params.detail] - 传入 true/1 时返回完整应用对象，而非仅 app_id
 * @returns {Promise<{ list: (string[]|object[]), total: number, page: number, pageSize: number }>}
 */
export async function fetchAppList(params = {}) {
  const qs = new URLSearchParams();
  if (params.filter) qs.set('filter', params.filter);
  if (params.sort) qs.set('sort', params.sort);
  if (params.page) qs.set('page', params.page);
  if (params.pageSize) qs.set('pageSize', params.pageSize);
  if (params.detail) qs.set('detail', String(params.detail));
  const data = await apiFetch(`/appstream${qs.toString() ? '?' + qs : ''}`);
  return unwrap(data, null, { list: [], total: 0, page: 1, pageSize: 100 });
}

// ---------------------------------------------------------------------------
// 2. 应用详情  -  GET /api/v2/appstream/:appId
// ---------------------------------------------------------------------------

/**
 * 获取单个应用的完整详情
 * @param {string} appId            - 应用 ID，如 org.gimp.GIMP
 * @param {string} [locale]         - 语言代码，如 zh / en
 * @param {object} [options]
 * @param {boolean} [options.countView=true] - 是否计入详情页访问统计；
 *                                             程序性批量拉取请传 false，避免污染热门/趋势计数
 * @returns {Promise<object|null>}
 */
export async function fetchAppstream(appId, locale = 'en', { countView = true, base } = {}) {
  const qs = new URLSearchParams();
  if (locale) qs.set('locale', locale);
  if (!countView) qs.set('countView', '0');
  const query = qs.toString() ? `?${qs}` : '';
  const body = await apiFetch(`/appstream/${encodeURIComponent(appId)}${query}`, { base });
  // 业务失败（HTTP 200 + code!=0）必须抛错：静默返回 null 会让详情页整页空白且无重试入口
  if (!body || body.code !== 0) {
    const err = new Error(body?.message || `加载应用详情失败（${appId}）`);
    err.status = err.status ?? null;
    throw err;
  }
  return body.data ?? null;
}

export async function recordAppDownload(appId, action) {
  const body = await apiFetch(`/appstream/${encodeURIComponent(appId)}/downloads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
    keepalive: true,
  });
  return unwrap(body, 'data.download_count');
}

const SUMMARY_BATCH_SIZE = 25;
const SUMMARY_TTL_MS = 5 * 60 * 1000;
let summaryCacheBase;
let summaryCache = new Map();

async function fetchSummaryBatch(ids, base) {
  const params = new URLSearchParams();
  for (const id of ids) params.append('id', id);
  try {
    const body = await apiFetch(`/appstream/batch/summary?${params}`, { base });
    if (body?.code !== 0 || !Array.isArray(body.data)) throw new Error('获取应用摘要失败');
    return body.data;
  } catch (error) {
    if (error.status !== 404 && error.status !== 405) throw error;
    // 自定义镜像或仍运行旧版后端时，继续兼容原来的详情接口。
    const details = await Promise.allSettled(ids.map(id => fetchAppstream(id, 'zh', { countView: false, base })));
    return details.filter(result => result.status === 'fulfilled' && result.value).map(({ value }) => ({
      id: value.id || value.app_id,
      name: value.name,
      summary: value.summary,
      icon: value.icon || value.icons?.[0]?.url || null,
    }));
  }
}

/** 已安装应用列表和搜索共用的公开摘要，包括并发请求中的结果。 */
export async function fetchAppSummaries(appIds) {
  const ids = [...new Set(appIds.filter(id => typeof id === 'string' && id.trim() && id.length <= 255))];
  const base = publicApiBase(resolveApiBase());
  if (summaryCacheBase !== base) {
    summaryCacheBase = base;
    summaryCache = new Map();
  }
  const cache = summaryCache;
  const now = Date.now();
  for (const [id, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(id);
  }

  const missing = ids.filter(id => !cache.has(id));
  for (let offset = 0; offset < missing.length; offset += SUMMARY_BATCH_SIZE) {
    const batch = missing.slice(offset, offset + SUMMARY_BATCH_SIZE);
    const results = fetchSummaryBatch(batch, base).then(items => new Map(items.map(item => [item.id, item])));
    for (const id of batch) {
      const entry = { expiresAt: now + SUMMARY_TTL_MS };
      entry.result = results.then(items => items.get(id)).catch(() => {
        if (cache.get(id) === entry) cache.delete(id);
      });
      cache.set(id, entry);
    }
  }
  const summaries = await Promise.all(ids.map(id => cache.get(id).result));
  return summaries.filter(Boolean);
}

// ---------------------------------------------------------------------------
// 3. 应用搜索  -  GET /api/v2/search
// ---------------------------------------------------------------------------

/**
 * 多条件搜索应用
 * @param {object} [params]
 * @param {string} [params.keyword]      - 关键词（中英文模糊匹配）
 * @param {string} [params.category]     - 分类筛选
 * @param {string} [params.keyword_tag]  - 关键词标签
 * @param {string} [params.developer]    - 开发者
 * @param {string} [params.type]         - 应用类型：desktop-application / console-application / addon
 * @param {string} [params.license]      - 许可证筛选
 * @param {string|boolean} [params.mobile]  - 移动端适配: 'true' / 'false'
 * @param {string|boolean} [params.free]    - 自由许可: 'true' / 'false'
 * @param {string|boolean} [params.eol]     - 停止维护: 'true' / 'false'
 * @param {number} [params.page=1]
 * @param {number} [params.pageSize=24]     - 上限 500
 * @param {string} [params.sort='name']     - name / created / updated
 * @returns {Promise<{ list: object[], total: number, page: number, pageSize: number }>}
 */
export async function fetchSearch(params = {}, { signal } = {}) {
  const qs = new URLSearchParams();
  if (params.keyword) qs.set('keyword', params.keyword);
  if (params.category) qs.set('category', params.category);
  if (params.keyword_tag) qs.set('keyword_tag', params.keyword_tag);
  if (params.developer) qs.set('developer', params.developer);
  if (params.type) qs.set('type', params.type);
  if (params.license) qs.set('license', params.license);
  if (params.mobile !== undefined) qs.set('mobile', String(params.mobile));
  if (params.free !== undefined) qs.set('free', String(params.free));
  if (params.eol !== undefined) qs.set('eol', String(params.eol));
  if (params.page) qs.set('page', params.page);
  qs.set('pageSize', String(params.pageSize ?? 24));
  if (params.sort) qs.set('sort', params.sort);
  const data = await apiFetch(`/search?${qs}`, { signal });
  if (data?.code !== 0) throw new Error(data?.message || '搜索应用失败');
  return unwrap(data, null, { list: [], total: 0, page: params.page || 1, pageSize: parseInt(qs.get('pageSize')) });
}

/**
 * 热门 / 飙升应用排行（本站访问统计；空排行时前端回退到收藏集接口）
 * @param {'hot'|'trending'} kind - hot=全时段热门，trending=近 7 天飙升
 * @param {number} [limit=12]
 * @returns {Promise<{ list: object[], total: number, kind: string }>}
 */
export async function fetchRankedApps(kind = 'hot', limit = 12) {
  const catalog = kind === 'hot' || kind === 'trending' ? { section: kind, limit } : undefined;
  const data = await apiFetch(`/app-collections/${encodeURIComponent(kind)}?limit=${encodeURIComponent(limit)}`, { catalog });
  return unwrap(data, null, { list: [], total: 0, kind });
}

// ---------------------------------------------------------------------------
// 4. 分类列表  -  GET /api/v2/collection/category
// ---------------------------------------------------------------------------

/**
 * 获取所有应用分类（来自 Flathub 同步缓存）
 * @returns {Promise<string[]>}
 */
export async function fetchCategories() {
  const data = await apiFetch('/collection/category', { catalog: { section: 'categories' } });
  return unwrap(data, null, []);
}

// ---------------------------------------------------------------------------
// 5. 分类应用  -  GET /api/v2/collection/category/:category
// ---------------------------------------------------------------------------

/**
 * 按分类查询应用列表
 * @param {string} category  - 分类名称，如 Game / Graphics（不区分大小写）
 * @param {number} [page=1]
 * @param {number} [hitsPerPage=24]  - 上限 500
 * @returns {Promise<{ hits: object[], query: string, page: number, totalPages: number, totalHits: number, hitsPerPage: number }>}
 */
export async function fetchCategoryApps(category, page = 1, hitsPerPage = 24) {
  const qs = new URLSearchParams();
  qs.set('page', String(page));
  qs.set('hitsPerPage', String(hitsPerPage));
  const data = await apiFetch(`/collection/category/${encodeURIComponent(category)}?${qs}`);
  return unwrap(data, null, { hits: [], query: '', page, totalPages: 0, totalHits: 0, hitsPerPage });
}

// ---------------------------------------------------------------------------
// 6. 应用集  -  GET /api/v2/collection/:type
// ---------------------------------------------------------------------------

/**
 * 获取缓存的 Flathub 应用集数据（自动注入本地化信息）
 *
 * 支持的 type：
 *   popular / trending / recently-added / recently-updated / mobile / domestic
 *
 * 响应格式不固定，可能为数组或 { hits: [...] } 或 { apps: [...] }
 * 根据文档，此函数统一返回数组
 *
 * @param {string} type      - 应用集类型
 * @param {number} [page=1]
 * @param {number} [pageSize=24]  - 上限 500
 * @returns {Promise<object[]>}
 */
export async function fetchCollection(type, page = 1, pageSize = 24) {
  const qs = new URLSearchParams();
  qs.set('page', String(page));
  qs.set('pageSize', String(pageSize));
  const body = await apiFetch(`/collection/${encodeURIComponent(type)}?${qs}`);
  if (body?.code !== 0) throw new Error(body?.message || '获取收藏集失败');
  const raw = body.data;
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.hits)) return raw.hits;
  if (Array.isArray(raw?.apps)) return raw.apps;
  return [];
}

// ---------------------------------------------------------------------------
// 7. 每日精选  -  GET /api/v2/app-picks/app-of-the-day[/:date]
// ---------------------------------------------------------------------------

/**
 * 获取每日精选应用
 * @param {string} [date]  - 日期（可选，当前版本忽略，返回最新）
 * @returns {Promise<object|null>}  { app_id, name, summary, description, icon, screenshots, _localized }
 */
export async function fetchDailyPick(date) {
  const path = date
    ? `/app-picks/app-of-the-day/${encodeURIComponent(date)}`
    : '/app-picks/app-of-the-day';
  const data = await apiFetch(path, { catalog: date ? undefined : { section: 'daily' } });
  return unwrap(data, null, null);
}

// ---------------------------------------------------------------------------
// 8. 每周精选  -  GET /api/v2/app-picks/app-of-the-week[/:date]
//                GET /api/v2/app-picks/apps-of-the-week[/:date]
// ---------------------------------------------------------------------------

/**
 * 获取每周精选应用列表（单数路径 app-of-the-week）
 * @param {string} [date]  - 日期（可选）
 * @returns {Promise<object[]>}
 */
export async function fetchAppOfTheWeek(date) {
  const now = date || _thisMondayStr();
  const data = await apiFetch(`/app-picks/app-of-the-week/${encodeURIComponent(now)}`, {
    catalog: date ? undefined : { section: 'weekly' },
  });
  const raw = unwrap(data, null, null);
  if (!raw) return [];
  return raw.apps ?? [];
}

/**
 * 获取每周精选应用列表（复数路径 apps-of-the-week）
 * @param {string} [date]  - 日期（可选）
 * @returns {Promise<{ apps: object[], title?: string, subtitle?: string, description?: string, _localized?: boolean }>}
 */
export async function fetchAppsOfTheWeek(date) {
  const now = date || _thisMondayStr();
  const data = await apiFetch(`/app-picks/apps-of-the-week/${encodeURIComponent(now)}`, {
    catalog: date ? undefined : { section: 'weekly' },
  });
  return unwrap(data, null, { apps: [] });
}

// ---------------------------------------------------------------------------
// 9. 用户应用集（"我的"页面）  -  /api/v2/user/collections
// ---------------------------------------------------------------------------

/**
 * 应用集接口专用 fetch：与 apiFetch 相同的鉴权逻辑，但错误时保留后端
 * 返回的 message（如"请先登录""应用集名称需为 1-60 个字符"），并校验业务码
 */
async function userCollectionFetch(path, options = {}) {
  const { credentials = 'include', catalog, headers: extraHeaders, ...rest } = options;
  const headers = new Headers(extraHeaders);
  if (typeof rest.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  let res;
  try {
    res = await fetchWithCatalog(publicApiBase(resolveApiBase()), path, { ...rest, headers, credentials }, catalog);
  } catch (err) {
    throw withNoticeHint(err);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    // 非 JSON 响应（网关错误页等）
  }
  if (!res.ok || !body || body.code !== 0) {
    const err = new Error(body?.message || `API ${res.status}: ${res.statusText}`);
    err.status = res.status;
    throw withNoticeHint(err);
  }
  return body.data ?? body;
}

/**
 * 应用集专区（首页右侧栏 / 全局搜索的应用集结果 / 应用集列表页；公开接口，仅收录非空应用集）
 * @param {number} [limit=10] - 数量上限（后端最大 100；搜索时后端自动放宽到 50）
 * @param {string} [keyword] - 搜索关键词（按名称 / 说明模糊匹配）
 * @param {'new'|'hot'} [sort='new'] - 排序：最新更新 / 按累计访问量
 * @returns {Promise<{ list: Array<{id, name, description, appCount, icons, owner, updatedAt}>, total: number }>}
 */
export async function fetchAppCollections(limit = 10, keyword = '', sort = 'new') {
  const params = new URLSearchParams({ limit: String(limit) });
  const term = keyword.trim();
  if (term) params.set('keyword', term);
  if (sort === 'hot') params.set('sort', 'hot');
  return userCollectionFetch(`/app-collections?${params}`, {
    credentials: 'omit',
    catalog: term ? undefined : { section: 'collections', limit, sort },
  });
}

/**
 * 包含某应用的应用集（应用详情页"相关应用集"；公开，按累计访问量取前 6）
 * @param {string} appId
 * @param {number} [limit=6]
 * @returns {Promise<{ list: Array<{id, name, description, appCount, icons, owner, updatedAt}>, total: number }>}
 */
export async function fetchAppCollectionsForApp(appId, limit = 6) {
  return userCollectionFetch(`/app-collections/for-app/${encodeURIComponent(appId)}?limit=${encodeURIComponent(limit)}`, { credentials: 'omit' });
}

/**
 * 我的应用集列表
 * @param {string} [containsAppId] - 传入应用 ID 时，每个应用集附带 containsApp 标记
 * @returns {Promise<{ list: Array<{id, name, appCount, containsApp?: boolean}> }>}
 */
export async function fetchUserCollections(containsAppId) {
  const query = containsAppId ? `?contains=${encodeURIComponent(containsAppId)}` : '';
  return userCollectionFetch(`/user/collections${query}`);
}

/** 创建应用集（名称可重复，id 由服务端生成；说明可选，最多 500 字） */
export async function createUserCollection(name, description = '') {
  return userCollectionFetch('/user/collections', {
    method: 'POST',
    body: JSON.stringify({ name, description }),
  });
}

/** 更新应用集信息（name / description 至少一项；应用集详情页的重命名与说明编辑共用） */
export async function updateUserCollection(id, { name, description } = {}) {
  const body = {};
  if (name != null) body.name = name;
  if (description != null) body.description = description;
  return userCollectionFetch(`/user/collections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

/** 删除应用集（成员级联清理） */
export async function deleteUserCollection(id) {
  return userCollectionFetch(`/user/collections/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/** 应用集内应用列表（本地化信息 + 图标，已隐藏应用被后端跳过） */
export async function fetchUserCollectionApps(id) {
  return userCollectionFetch(`/user/collections/${encodeURIComponent(id)}/apps`);
}

/** 添加应用到应用集；重复添加幂等（added=false） */
export async function addAppToUserCollection(id, appId) {
  return userCollectionFetch(`/user/collections/${encodeURIComponent(id)}/apps`, {
    method: 'POST',
    body: JSON.stringify({ appId }),
  });
}

/** 从应用集移除应用 */
export async function removeAppFromUserCollection(id, appId) {
  return userCollectionFetch(`/user/collections/${encodeURIComponent(id)}/apps/${encodeURIComponent(appId)}`, {
    method: 'DELETE',
  });
}

// ---------------------------------------------------------------------------
// 10. 账户收藏（收藏应用 / 收藏别人的应用集）  -  /api/v2/user/favorites
// ---------------------------------------------------------------------------

/**
 * 我的收藏列表
 * @param {'app'|'collection'} type - app 返回应用展示信息；collection 返回应用集与作者信息
 * @returns {Promise<{ list: object[], total: number }>}
 */
export async function fetchUserFavorites(type) {
  return userCollectionFetch(`/user/favorites?type=${encodeURIComponent(type)}`);
}

/** 收藏应用 / 应用集（重复收藏幂等） */
export async function addUserFavorite(type, id) {
  return userCollectionFetch('/user/favorites', {
    method: 'POST',
    body: JSON.stringify({ type, id }),
  });
}

/** 取消收藏 */
export async function removeUserFavorite(type, id) {
  return userCollectionFetch(`/user/favorites/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/**
 * 我的评论列表（分页，附目标类型与名称）
 * @param {number} [page=1]
 * @param {number} [pageSize=10] - 上限 50
 * @returns {Promise<{ list: Array<{id, targetType, targetKey, parentId, content, status, createdAt, parentExcerpt, targetName}>, total, page, pageSize, totalPages }>}
 */
export async function fetchMyComments(page = 1, pageSize = 10) {
  return userCollectionFetch(`/user/comments?page=${encodeURIComponent(page)}&pageSize=${encodeURIComponent(pageSize)}`);
}

// ---------------------------------------------------------------------------
// 工具函数（不直接调用 API）
// ---------------------------------------------------------------------------

/** 计算本周一的日期字符串 yyyy-mm-dd（用本地时间，避免东八区周一早 8 点前 toISOString 取到上周日） */
function _thisMondayStr() {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(now.getFullYear(), now.getMonth(), diff);
  const pad = (n) => String(n).padStart(2, '0');
  return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
}

// ---------------------------------------------------------------------------
// 导出 config（兼容旧导入）
// ---------------------------------------------------------------------------
export { config };
