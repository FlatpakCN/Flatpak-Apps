/**
 * useApi - API 调用组合式组件
 *
 * 封装 公共API文档.md 中所有 8 类公共端点，
 * 每个函数返回 { data, loading, error, fetch() } 响应式状态。
 *
 * 使用示例：
 *   const {
 *     appList, appListLoading, appListError, fetchAppList
 *   } = useAppList();
 *   await fetchAppList({ page: 1, pageSize: 50 });
 *
 *   const { detail, detailLoading, fetchDetail } = useAppstream();
 *   await fetchDetail('org.gimp.GIMP', 'zh');
 */

import { ref } from 'vue';
import * as api from '../services/api.js';

// ===========================================================================
// 1. 应用列表  —  GET /api/v2/appstream
// ===========================================================================

/**
 * @returns {{ data: import('vue').Ref<{list:(string[]|object[]),total:number,page:number,pageSize:number}>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchAppList: (params?:object) => Promise<void> }}
 */
export function useAppList() {
  const data = ref({ list: [], total: 0, page: 1, pageSize: 100 });
  const loading = ref(false);
  const error = ref(null);

  async function fetchAppList(params = {}) {
    loading.value = true;
    error.value = null;
    try {
      data.value = await api.fetchAppList(params);
    } catch (e) {
      error.value = e.message || '获取应用列表失败';
    } finally {
      loading.value = false;
    }
  }

  return { data, loading, error, fetchAppList };
}

// ===========================================================================
// 2. 应用详情  —  GET /api/v2/appstream/:appId
// ===========================================================================

/**
 * 批量获取应用详情（并行请求）
 * @param {string[]} appIds - 应用 ID 数组
 * @param {string} [locale='zh']
 * @returns {Promise<object[]>} 成功获取到的详情对象数组（过滤掉失败的）
 */
export async function fetchAppstreamBatch(appIds, locale = 'zh') {
  // 批量拉取属于程序性调用（如管理页刷新已安装应用详情），
  // 不计入详情页访问统计
  const results = await Promise.allSettled(
    appIds.map(id => api.fetchAppstream(id, locale, { countView: false }))
  );
  return results
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value);
}

/**
 * @returns {{ data: import('vue').Ref<object|null>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchDetail: (appId:string, locale?:string) => Promise<void> }}
 */
export function useAppstream() {
  const data = ref(null);
  const loading = ref(false);
  const error = ref(null);
  /** 最近一次请求失败的 HTTP 状态码（如 404），成功或网络错误时为 null */
  const errorStatus = ref(null);
  // 请求序号守卫：应用间快速跳转时两个 fetchDetail 并发，
  // 旧响应晚到会覆盖新应用的数据（URL 是 B 显示的是 A），必须丢弃过期响应
  let seq = 0;

  async function fetchDetail(appId, locale = 'zh') {
    const current = ++seq;
    loading.value = true;
    error.value = null;
    errorStatus.value = null;
    data.value = null;
    try {
      const result = await api.fetchAppstream(appId, locale);
      if (current !== seq) return; // 已有更新的请求，丢弃本次结果
      data.value = result;
    } catch (e) {
      if (current !== seq) return;
      error.value = e.message || '获取应用详情失败';
      errorStatus.value = e.status ?? null;
    } finally {
      if (current === seq) loading.value = false;
    }
  }

  return { data, loading, error, errorStatus, fetchDetail };
}

// ===========================================================================
// 3. 应用搜索  —  GET /api/v2/search
// ===========================================================================

/**
 * @returns {{ data: import('vue').Ref<{list:object[],total:number,page:number,pageSize:number}>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchSearch: (params?:object) => Promise<void>, clearSearch: () => void }}
 */
export function useSearch() {
  const data = ref({ list: [], total: 0, page: 1, pageSize: 24 });
  const loading = ref(false);
  const error = ref(null);

  async function fetchSearch(params = {}) {
    loading.value = true;
    error.value = null;
    try {
      data.value = await api.fetchSearch(params);
    } catch (e) {
      error.value = e.message || '搜索失败';
      data.value = { list: [], total: 0, page: 1, pageSize: 24 };
    } finally {
      loading.value = false;
    }
  }

  function clearSearch() {
    data.value = { list: [], total: 0, page: 1, pageSize: 24 };
    error.value = null;
  }

  return { data, loading, error, fetchSearch, clearSearch };
}

// ===========================================================================
// 4. 分类列表  —  GET /api/v2/collection/category
// ===========================================================================

/**
 * @returns {{ data: import('vue').Ref<string[]>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchCategories: () => Promise<void> }}
 */
export function useCategories() {
  const data = ref([]);
  const loading = ref(false);
  const error = ref(null);

  async function fetchCategories() {
    loading.value = true;
    error.value = null;
    try {
      data.value = await api.fetchCategories();
    } catch (e) {
      error.value = e.message || '获取分类列表失败';
    } finally {
      loading.value = false;
    }
  }

  return { data, loading, error, fetchCategories };
}

// ===========================================================================
// 5. 分类应用  —  GET /api/v2/collection/category/:category
// ===========================================================================

/**
 * @returns {{ data: import('vue').Ref<{hits:object[],query:string,page:number,totalPages:number,totalHits:number,hitsPerPage:number}>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchCategoryApps: (category:string, page?:number, hitsPerPage?:number) => Promise<void> }}
 */
export function useCategoryApps() {
  const data = ref({ hits: [], query: '', page: 1, totalPages: 0, totalHits: 0, hitsPerPage: 24 });
  const loading = ref(false);
  const error = ref(null);

  async function fetchCategoryApps(category, page = 1, hitsPerPage = 24) {
    loading.value = true;
    error.value = null;
    try {
      data.value = await api.fetchCategoryApps(category, page, hitsPerPage);
    } catch (e) {
      error.value = e.message || '获取分类应用失败';
      data.value = { hits: [], query: '', page: 1, totalPages: 0, totalHits: 0, hitsPerPage };
    } finally {
      loading.value = false;
    }
  }

  return { data, loading, error, fetchCategoryApps };
}

// ===========================================================================
// 6. 收藏集  —  GET /api/v2/collection/:type
// ===========================================================================

/**
 * @returns {{ data: import('vue').Ref<object[]>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchCollection: (type:string, page?:number, pageSize?:number) => Promise<void> }}
 */
export function useCollection() {
  const data = ref([]);
  const loading = ref(false);
  const error = ref(null);
  // 序号守卫：快速切换 tab / 分类时丢弃晚到的旧响应（高亮与内容不一致问题）
  let seq = 0;

  async function fetchCollection(type, page = 1, pageSize = 24) {
    const current = ++seq;
    loading.value = true;
    error.value = null;
    try {
      const result = await api.fetchCollection(type, page, pageSize);
      if (current !== seq) return;
      data.value = result;
    } catch (e) {
      if (current !== seq) return;
      error.value = e.message || '获取收藏集失败';
      data.value = [];
    } finally {
      if (current === seq) loading.value = false;
    }
  }

  return { data, loading, error, fetchCollection };
}

// ===========================================================================
// 7. 每日精选  —  GET /api/v2/app-picks/app-of-the-day[/:date]
// ===========================================================================

/**
 * @returns {{ data: import('vue').Ref<object|null>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchDailyPick: (date?:string) => Promise<void> }}
 */
export function useDailyPick() {
  const data = ref(null);
  const loading = ref(false);
  const error = ref(null);

  async function fetchDailyPick(date) {
    loading.value = true;
    error.value = null;
    try {
      data.value = await api.fetchDailyPick(date);
    } catch (e) {
      error.value = e.message || '获取每日精选失败';
    } finally {
      loading.value = false;
    }
  }

  return { data, loading, error, fetchDailyPick };
}

// ===========================================================================
// 8. 每周精选  —  GET /api/v2/app-picks/app-of-the-week[/:date]
//                GET /api/v2/app-picks/apps-of-the-week[/:date]
// ===========================================================================

/**
 * @returns {{ data: import('vue').Ref<object[]>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchAppOfTheWeek: (date?:string) => Promise<void> }}
 */
export function useAppOfTheWeek() {
  const data = ref([]);
  const loading = ref(false);
  const error = ref(null);

  async function fetchAppOfTheWeek(date) {
    loading.value = true;
    error.value = null;
    try {
      data.value = await api.fetchAppOfTheWeek(date);
    } catch (e) {
      error.value = e.message || '获取每周精选失败';
      data.value = [];
    } finally {
      loading.value = false;
    }
  }

  return { data, loading, error, fetchAppOfTheWeek };
}

/**
 * @returns {{ data: import('vue').Ref<{apps:object[],title?:string,subtitle?:string,description?:string}>, loading: import('vue').Ref<boolean>, error: import('vue').Ref<string|null>, fetchAppsOfTheWeek: (date?:string) => Promise<void> }}
 */
export function useAppsOfTheWeek() {
  const data = ref({ apps: [] });
  const loading = ref(false);
  const error = ref(null);

  async function fetchAppsOfTheWeek(date) {
    loading.value = true;
    error.value = null;
    try {
      data.value = await api.fetchAppsOfTheWeek(date);
    } catch (e) {
      error.value = e.message || '获取每周精选失败';
      data.value = { apps: [] };
    } finally {
      loading.value = false;
    }
  }

  return { data, loading, error, fetchAppsOfTheWeek };
}

// ===========================================================================
// 一次性加载多个收藏集（首页常用）
// ===========================================================================

/**
 * 并行加载多个收藏集，返回按名称索引的对象
 * @param {string[]} types  - 收藏集名称数组，如 ['popular', 'trending']
 * @param {number} [page=1]
 * @param {number} [pageSize=20]
 * @returns {Promise<Record<string, object[]>>}
 */
export async function fetchMultiCollections(types, page = 1, pageSize = 24) {
  const entries = await Promise.all(
    types.map(type => api.fetchCollection(type, page, pageSize).catch(() => []))
  );
  const result = {};
  types.forEach((type, i) => { result[type] = entries[i]; });
  return result;
}

export default {
  useAppList,
  useAppstream,
  useSearch,
  useCategories,
  useCategoryApps,
  useCollection,
  useDailyPick,
  useAppOfTheWeek,
  useAppsOfTheWeek,
  fetchMultiCollections,
};
