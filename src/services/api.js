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

import config from './config.js';
import { getAccessToken } from './logto.js';

// ---------------------------------------------------------------------------
// 底层请求工具
// ---------------------------------------------------------------------------

/**
 * 基础 fetch 封装，自动拼接 /api/v2 前缀
 * 已登录 Logto 时自动附加 Authorization: Bearer 头（未登录则匿名请求）
 * @param {string} path  - 以 / 开头的路径（如 /appstream）
 * @param {object} [options] - fetch 选项
 * @returns {Promise<any>}  JSON 响应 body
 */
async function apiFetch(path, options = {}) {
  const base = config.apiBase.replace(/\/+$/, '');
  const prefix = base.endsWith('/api/v2') ? '' : '/api/v2';
  const url = `${base}${prefix}${path}`;
  const { headers: extraHeaders, ...rest } = options;
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  const token = await getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  // 跨站（apps.flatpak.cn → api.flatpak.cn）默认不携带 Cookie；带上父域会话 Cookie，
  // 与 Bearer 二选一生效，避免"头部显示已登录但收藏/应用集全部 401"
  const res = await fetch(url, { ...rest, headers, credentials: 'include' });
  if (!res.ok) {
    const err = new Error(`API ${res.status}: ${res.statusText}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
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
export async function fetchAppstream(appId, locale = 'en', { countView = true } = {}) {
  const qs = new URLSearchParams();
  if (locale) qs.set('locale', locale);
  if (!countView) qs.set('countView', '0');
  const query = qs.toString() ? `?${qs}` : '';
  const body = await apiFetch(`/appstream/${encodeURIComponent(appId)}${query}`);
  // 业务失败（HTTP 200 + code!=0）必须抛错：静默返回 null 会让详情页整页空白且无重试入口
  if (!body || body.code !== 0) {
    const err = new Error(body?.message || `加载应用详情失败（${appId}）`);
    err.status = err.status ?? null;
    throw err;
  }
  return body.data ?? null;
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
export async function fetchSearch(params = {}) {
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
  const data = await apiFetch(`/search${qs.toString() ? '?' + qs : ''}`);
  return unwrap(data, null, { list: [], total: 0, page: params.page || 1, pageSize: parseInt(qs.get('pageSize')) });
}

/**
 * 热门 / 飙升应用排行（本站访问统计；空排行时前端回退到收藏集接口）
 * @param {'hot'|'trending'} kind - hot=全时段热门，trending=近 7 天飙升
 * @param {number} [limit=12]
 * @returns {Promise<{ list: object[], total: number, kind: string }>}
 */
export async function fetchRankedApps(kind = 'hot', limit = 12) {
  const data = await apiFetch(`/app-collections/${encodeURIComponent(kind)}?limit=${encodeURIComponent(limit)}`);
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
  const data = await apiFetch('/collection/category');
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
 *   popular / trending / recently-added / recently-updated / mobile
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
  const data = await apiFetch(`/collection/${encodeURIComponent(type)}?${qs}`);
  const raw = unwrap(data, null, null);
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (raw.hits) return raw.hits;
  if (raw.apps) return raw.apps;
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
  const data = await apiFetch(path);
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
  const data = await apiFetch(`/app-picks/app-of-the-week/${encodeURIComponent(now)}`);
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
  const data = await apiFetch(`/app-picks/apps-of-the-week/${encodeURIComponent(now)}`);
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
  const base = config.apiBase.replace(/\/+$/, '');
  const prefix = base.endsWith('/api/v2') ? '' : '/api/v2';
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  const token = await getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  // 跨站部署下默认不携带 Cookie：本地无 Logto 会话但父域 Cookie 有效时，
  // 不带 credentials 的请求会全部 401（Comments.vue 的提交早已是 include，此处对齐）
  const res = await fetch(`${base}${prefix}${path}`, { ...options, headers, credentials: 'include' });
  let body = null;
  try {
    body = await res.json();
  } catch {
    // 非 JSON 响应（网关错误页等）
  }
  if (!res.ok || !body || body.code !== 0) {
    const err = new Error(body?.message || `API ${res.status}: ${res.statusText}`);
    err.status = res.status;
    throw err;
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
  if (keyword.trim()) params.set('keyword', keyword.trim());
  if (sort === 'hot') params.set('sort', 'hot');
  return userCollectionFetch(`/app-collections?${params.toString()}`);
}

/**
 * 包含某应用的应用集（应用详情页"相关应用集"；公开，按累计访问量取前 6）
 * @param {string} appId
 * @param {number} [limit=6]
 * @returns {Promise<{ list: Array<{id, name, description, appCount, icons, owner, updatedAt}>, total: number }>}
 */
export async function fetchAppCollectionsForApp(appId, limit = 6) {
  return userCollectionFetch(`/app-collections/for-app/${encodeURIComponent(appId)}?limit=${encodeURIComponent(limit)}`);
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
// 11. 自建应用（构建流水线）  -  GET /api/v2/builder/apps
//                GET /api/v2/builder/flatpakref/:appId
// ---------------------------------------------------------------------------

/**
 * 获取自建应用列表（构建流水线产出且状态为 built/tested 的应用）
 *
 * 后端已统一 { code, message, data } 包装（data 内为 { apps, updated_at }）；
 * 为兼容旧版裸 JSON 响应，两种形状都接受。
 *
 * @returns {Promise<Array<{app_id: string, name: string, version: string, arch: string,
 *   format: string, built_at: string|null, smoke: string|null, flatpakref_url: string,
 *   screenshots: string[], flatpakref_local_url: string}>>}
 */
export async function fetchBuilderApps() {
  const body = await apiFetch('/builder/apps');
  const data = Array.isArray(body?.apps) ? body : (unwrap(body, null, {}) || {});
  return Array.isArray(data?.apps) ? data.apps : [];
}

/**
 * 自建应用图标地址。
 * 图标由构建流水线上传到静态资源站（与 flatpakref 同一站点），
 * 从 flatpakref_url 推导资源基址，避免前端写死域名。
 * @param {{app_id: string, flatpakref_url?: string}} builderApp
 * @returns {string}
 */
export function builderIconUrl(builderApp) {
  const base = (builderApp?.flatpakref_url || '').replace(/\/flatpakref\/.*$/, '') || 'https://dl.flatpak.cn';
  return `${base}/icons/${encodeURIComponent(builderApp.app_id)}.png`;
}

// ---------------------------------------------------------------------------
// 工具函数（不直接调用 API）
// ---------------------------------------------------------------------------

/** 计算本周一的日期字符串 yyyy-mm-dd */
function _thisMondayStr() {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(now);
  monday.setDate(diff);
  return monday.toISOString().split('T')[0];
}

// ---------------------------------------------------------------------------
// 导出 config（兼容旧导入）
// ---------------------------------------------------------------------------
export { config };
