<script setup>
import { ref, computed, watch, onMounted, onUnmounted, onActivated, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import Pagination from './Pagination.vue';
import { useCategories, useCategoryApps, useAppList } from '../composables/useApi.js';
import * as api from '../services/api.js';
import { resolveUrl } from '../services/config.js';
import { alert } from '../services/dialog.js';
import { matchSensitiveWord } from '../services/sensitiveWords.js';
import { CATEGORY_NAMES, CATEGORY_ICONS, firstCategoryLabel } from '../services/categories.js';
import {
  getSearchHistory, addSearchHistory, removeSearchHistory, clearSearchHistory,
} from '../services/searchHistory.js';
import { getScrollPosition, getMainContentEl } from '../services/scrollMemory.js';

// keep-alive 按组件名缓存（App.vue 的 router-view include），
// 从详情页返回搜索结果 / 分类浏览时保留列表与滚动位置
defineOptions({ name: 'FilterPage' });

const router = useRouter();
const route = useRoute();

/** 分类侧栏图标（接口若返回未知分类则用兜底图标） */
const DEFAULT_CATEGORY_ICON = 'bi-box-seam';

function categoryIcon(cat) {
  return CATEGORY_ICONS[cat] || DEFAULT_CATEGORY_ICON;
}

const ALL_CATEGORY = 'all';

// API 封装
const {
  data: categories, loading: catLoading, fetchCategories: loadCategories
} = useCategories();

const {
  data: catResult, loading: catResultLoading, error: catResultError, fetchCategoryApps: loadCategoryApps
} = useCategoryApps();

const {
  data: appListData, loading: appListLoading, error: appListError, fetchAppList: loadAppList
} = useAppList();

// 图标预加载状态
const catIconLoading = ref(false);
const searchIconLoading = ref(false);

// 列表加载失败提示（分类/标签/搜索通道共用展示位；失败必须可见、可重试，
// 否则要么残留上一个关键词的旧结果、要么被误读成"该分类下没有应用"）
const listError = ref('');
const searchError = ref('');

/** 预加载图标图片，确保图片下载完再展示 */
function preloadIcons(list) {
  const urls = list
    .map((app) => app.icon)
    .filter((icon) => icon && (icon.startsWith('http://') || icon.startsWith('https://')));

  if (urls.length === 0) return;

  return Promise.allSettled(
    urls.map(
      (url) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = resolve;
          img.onerror = resolve; // 加载失败也不阻塞
          img.src = url;
        }),
    ),
  );
}

// 分类浏览
const selectedCategory = ref(ALL_CATEGORY);
const catResults = ref([]);
const catPage = ref(1);
const catTotalPages = ref(0);
const catTotalHits = ref(0);

// 标签筛选（/filter?keyword_tag=xxx）：复用搜索通道，结果与分类浏览共用展示区
const activeKeywordTag = ref('');

/** 按标签检索应用（AppStream keywords 精确 ILIKE 匹配，后端已排除隐藏应用） */
// 分类/标签通道竞态守卫：快速切分类/翻页时旧响应晚到不得覆盖新状态
let catSeq = 0;

async function doTagSearch(page = 1, tag) {
  const t = tag || activeKeywordTag.value;
  if (!t) return;
  const seq = ++catSeq;
  catResultLoading.value = true;
  listError.value = '';
  try {
    const data = await api.fetchSearch({ keyword_tag: t, page, pageSize: BROWSE_PAGE_SIZE, sort: 'name' });
    if (seq !== catSeq) return; // 已有更新的分类/翻页请求，丢弃本次结果
    catResults.value = data.list || [];
    catTotalHits.value = data.total || 0;
    catTotalPages.value = Math.ceil((data.total || 0) / (data.pageSize || BROWSE_PAGE_SIZE)) || 0;
    catPage.value = data.page || page;
    preloadIcons(catResults.value);
  } catch (e) {
    if (seq !== catSeq) return;
    catResults.value = [];
    catTotalHits.value = 0;
    catTotalPages.value = 0;
    listError.value = e?.message || '加载失败';
  } finally {
    if (seq === catSeq) catResultLoading.value = false;
  }
}

// 搜索
const keyword = ref('');

// 敏感词合规提醒：命中词表时弹模态框提醒遵守法律法规，不拦截搜索
let lastComplianceKeyword = '';

/** 同一关键词只提醒一次，避免翻页 / 重复搜索时反复打扰 */
function maybeAlertCompliance(kw) {
  if (!kw || kw === lastComplianceKeyword) return;
  if (matchSensitiveWord(kw)) {
    lastComplianceKeyword = kw;
    alert({
      headline: '温馨提示',
      description:
        '您搜索的内容涉及敏感词。根据国家相关法律法规，请自觉遵守法律法规，文明上网，合理使用搜索功能。',
    });
  }
}

// ===== 搜索联想 / 历史下拉 =====
const suggestOpen = ref(false);
const suggestItems = ref([]);
const suggestLoading = ref(false);
const highlightIndex = ref(-1);
const searchBoxRef = ref(null);
const historyItems = ref(getSearchHistory());


function refreshHistory() {
  historyItems.value = getSearchHistory();
}

/** 下拉行合并视图：空输入显示历史，有输入显示联想结果 + 完整搜索动作行 */
const suggestRows = computed(() => {
  if (!suggestOpen.value) return [];
  const kw = keyword.value.trim();
  if (!kw) {
    return historyItems.value.map((item) => ({ type: 'history', kw: item }));
  }
  return [
    ...suggestItems.value.map((item) => ({ type: 'app', app: item })),
    { type: 'search', kw },
  ];
});

const showSuggestPanel = computed(() => {
  if (!suggestOpen.value) return false;
  if (!keyword.value.trim()) return historyItems.value.length > 0;
  return true;
});

// ===== 统一搜索管线 =====
let searchTimer = null;
let searchSeq = 0;
let renderedKeyword = ''; // 页面当前已渲染结果的搜索词
let renderedPage = 1;

// 输入停顿后只发一次搜索请求，结果同时喂给联想下拉与页面结果列表；
// 路由仅做 URL 同步（replace），并因关键词已渲染而跳过重复请求——
// 消除打字过程中「联想 + 页面」两份搜索请求导致的重复统计



watch(keyword, (val) => {
  highlightIndex.value = -1;
  clearTimeout(searchTimer);
  const kw = val.trim();
  if (!kw) {
    suggestItems.value = [];
    suggestLoading.value = false;
    searchResults.value = [];
    searchTotal.value = 0;
    renderedKeyword = '';
    renderedPage = 1;
    return;
  }
  suggestLoading.value = true;
  searchIconLoading.value = true;
  searchTimer = setTimeout(() => runSearch(kw), 350);
});

async function runSearch(kw) {
  const seq = ++searchSeq;
  try {
    const data = await api.fetchSearch({ keyword: kw, page: 1, pageSize: SEARCH_PAGE_SIZE });
    if (seq !== searchSeq) return; // 只采纳最后一次输入的响应
    searchError.value = '';
    const list = data.list || [];
    // 联想下拉（前 6 条）
    suggestItems.value = list.filter((item) => item.app_id || item.id);
    addSearchHistory(kw);
    refreshHistory();
    // 页面结果
    searchResults.value = list;
    searchTotal.value = data.total || 0;
    searchPage.value = data.page || 1;
    searchPageSize.value = data.pageSize || SEARCH_PAGE_SIZE;
    renderedKeyword = kw;
    renderedPage = 1;
    // URL 同步（replace 不新增历史；随后 syncFromRoute 会因关键词已渲染而跳过重复请求）
    if ((route.query.keyword || '').trim() !== kw) {
      router.replace({ path: '/search', query: { keyword: kw } });
    }
    // 等待所有图标下载完再展示
    await preloadIcons(searchResults.value);
  } catch (e) {
    if (seq !== searchSeq) return;
    // 失败必须可见：清掉上一个关键词的旧结果，避免显示错误的搜索结果
    searchError.value = e?.message || '搜索失败';
    searchResults.value = [];
    searchTotal.value = 0;
  } finally {
    if (seq === searchSeq) {
      searchIconLoading.value = false;
      suggestLoading.value = false;
    }
  }
}

function suggestIconUrl(icon) {
  if (!icon) return '';
  return resolveUrl(icon);
}

function onSearchFocus() {
  suggestOpen.value = true;
  refreshHistory();
}

function closeSuggest() {
  suggestOpen.value = false;
  suggestItems.value = [];
  suggestLoading.value = false;
  highlightIndex.value = -1;
}

function onDocClick(e) {
  if (suggestOpen.value && searchBoxRef.value && !searchBoxRef.value.contains(e.target)) {
    closeSuggest();
  }
}

function onSearchKeydown(e) {
  if (!showSuggestPanel.value) return;
  const rows = suggestRows.value;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (rows.length === 0) return;
    const delta = e.key === 'ArrowDown' ? 1 : -1;
    highlightIndex.value = (highlightIndex.value + delta + rows.length) % rows.length;
  } else if (e.key === 'Enter') {
    if (highlightIndex.value >= 0 && rows[highlightIndex.value]) {
      e.preventDefault();
      activateSuggestRow(rows[highlightIndex.value]);
    }
  } else if (e.key === 'Escape') {
    closeSuggest();
  }
}

/** 激活下拉行：联想应用→进详情；历史 / 动作行→执行搜索 */
function activateSuggestRow(row) {
  closeSuggest();
  if (row.type === 'app') {
    router.push({ name: 'app-detail', params: { appId: row.app.app_id || row.app.id } });
    return;
  }
  const kw = row.kw;
  keyword.value = kw;
  refreshHistory();
  // keyword 与 kw 相同时 watch 不会触发，这里显式跳转兜底
  router.push({ path: '/search', query: { keyword: kw, page: 1 } });
}

function onRemoveHistory(kw) {
  removeSearchHistory(kw);
  refreshHistory();
}

function onClearHistory() {
  clearSearchHistory();
  refreshHistory();
}
/** 分类 / 全部应用每页条数（24 = 3 列 × 8 行） */
const BROWSE_PAGE_SIZE = 24;

/** 搜索每页条数（与卡片网格一致：xl/xxl 均 3 列，3 行 = 9） */
const SEARCH_PAGE_SIZE = 9;

const searchInputRef = ref(null);
const searchResults = ref([]);
const searchPage = ref(1);
const searchTotal = ref(0);
const searchPageSize = ref(SEARCH_PAGE_SIZE);

// 从路由读取状态
const activeTab = computed(() => {
  if (route.path.startsWith('/search')) return 'search';
  return 'category';
});

// 加载分类列表
onMounted(() => {
  loadCategories();
  syncFromRoute();
  // 点击搜索框以外区域时收起联想下拉
  document.addEventListener('click', onDocClick);
});

onUnmounted(() => {
  document.removeEventListener('click', onDocClick);
  clearTimeout(searchTimer);
});

// 返回本页时恢复离开前的滚动位置（保存由 router.afterEach 在重置前完成）
onActivated(() => {
  const el = getMainContentEl();
  if (el) el.scrollTop = getScrollPosition(route.path);
});

// 路由变化时同步状态
watch(() => route.fullPath, () => {
  syncFromRoute();
});

function syncFromRoute() {
  if (route.path.startsWith('/search')) {
    const q = route.query.keyword || '';
    if (keyword.value !== q) {
      keyword.value = q;
    }
    const p = parseInt(route.query.page) || 1;
    if (q) {
      maybeAlertCompliance(q);
      // 打字管线刚渲染过同样的关键词与页码（URL 同步触发）：跳过重复请求
      if (q === renderedKeyword && p === renderedPage) {
        return;
      }
      doSearch(p, q);
    } else {
      searchResults.value = [];
      searchTotal.value = 0;
    }
    // 自动聚焦搜索输入框
    nextTick(() => {
      searchInputRef.value?.focus();
    });
  } else if (route.path.startsWith('/filter')) {
    // 标签筛选：/filter?keyword_tag=xxx，复用搜索通道按 keyword_tag 检索
    const tag = route.query.keyword_tag || '';
    if (tag) {
      activeKeywordTag.value = tag;
      selectedCategory.value = ''; // 清除分类导航高亮（当前处于标签筛选模式）
      const p = parseInt(route.query.page) || 1;
      doTagSearch(p, tag);
      document.title = `「${tag}」标签 - 筛选 - Flatpak Apps - Linux应用商店`;
      return;
    }
    activeKeywordTag.value = '';
    const cat = route.params.category || ALL_CATEGORY;
    selectedCategory.value = cat;
    const p = parseInt(route.query.page) || 1;
    doCategoryBrowse(p, cat);
    // 设置页面标题：分类名称 + 页码 + 筛选
    const catLabel = CATEGORY_NAMES[cat] || cat;
    const pageStr = p > 1 ? ` - 第 ${p} 页` : '';
    document.title = `${catLabel}${pageStr} - 筛选 - Flatpak Apps - Linux应用商店`;
  }
}

// 按分类浏览
async function doCategoryBrowse(page = 1, cat) {
  const c = cat || selectedCategory.value || ALL_CATEGORY;
  const seq = ++catSeq;
  catIconLoading.value = true;
  listError.value = '';
  try {
    if (c === ALL_CATEGORY) {
      await loadAppList({ page, pageSize: BROWSE_PAGE_SIZE, detail: 1 });
      if (seq !== catSeq) return;
      // useAppList 失败时不重置 data——必须检查 error，否则会把上一页的旧列表当成本页结果
      if (appListError.value) {
        listError.value = appListError.value;
        catResults.value = [];
        catTotalHits.value = 0;
        catTotalPages.value = 0;
        return;
      }
      catResults.value = appListData.value.list || [];
      catTotalHits.value = appListData.value.total || 0;
      catTotalPages.value =
        Math.ceil(appListData.value.total / (appListData.value.pageSize || BROWSE_PAGE_SIZE)) || 0;
      catPage.value = appListData.value.page || page;
    } else {
      await loadCategoryApps(c, page);
      if (seq !== catSeq) return;
      if (catResultError.value) {
        listError.value = catResultError.value;
        return; // useCategoryApps 失败时已把 data 重置为空结构
      }
      catResults.value = catResult.value.hits || [];
      catTotalPages.value = catResult.value.totalPages || 0;
      catTotalHits.value = catResult.value.totalHits || 0;
      catPage.value = catResult.value.page || page;
    }
    // 等待所有图标下载完再展示
    await preloadIcons(catResults.value);
  } catch (e) {
    if (seq !== catSeq) return;
    listError.value = e?.message || '加载失败';
    catResults.value = [];
  } finally {
    if (seq === catSeq) catIconLoading.value = false;
  }
}

// 搜索（路由驱动：URL 直达 / 分页 / 前进后退）
async function doSearch(page = 1, q) {
  const kw = q ?? keyword.value.trim();
  if (!kw) {
    searchResults.value = [];
    searchTotal.value = 0;
    return;
  }
  // 打字管线刚渲染过同样的关键词与页码：跳过重复请求
  if (kw === renderedKeyword && page === renderedPage) {
    return;
  }
  // 记入搜索历史并收起联想下拉
  addSearchHistory(kw);
  refreshHistory();
  closeSuggest();
  const seq = ++searchSeq; // 与打字管线共用守卫：路由直达/翻页与输入竞态取最后一次
  searchIconLoading.value = true;
  try {
    const data = await api.fetchSearch({ keyword: kw, page, pageSize: SEARCH_PAGE_SIZE });
    if (seq !== searchSeq) return; // 已有更新的搜索，丢弃本次结果
    searchError.value = '';
    searchResults.value = data.list || [];
    searchTotal.value = data.total || 0;
    searchPage.value = data.page || page;
    searchPageSize.value = data.pageSize || SEARCH_PAGE_SIZE;
    renderedKeyword = kw;
    renderedPage = page;
    // 等待所有图标下载完再展示
    await preloadIcons(searchResults.value);
  } catch (e) {
    if (seq !== searchSeq) return;
    searchError.value = e?.message || '搜索失败';
    searchResults.value = [];
    searchTotal.value = 0;
  } finally {
    if (seq === searchSeq) searchIconLoading.value = false;
  }
}

/** 重试当前通道的加载（错误横幅按钮）：重新按当前路由触发 */
function retryLoad() {
  searchError.value = '';
  listError.value = '';
  // 失败路径没有更新 renderedKeyword/renderedPage，syncFromRoute 会重新发起请求
  syncFromRoute();
}

// 搜索分页
const searchTotalPages = computed(() => Math.ceil(searchTotal.value / searchPageSize.value) || 0);

// 翻页（跳页对话框等程序化跳转走这里；分页条上的页码由 Pagination 渲染成真实链接）
function goToPage(page) {
  router.push(pageTo(page));
}

/** 分页条每一页的链接目标：翻页后由路由变化统一驱动数据加载 */
function pageTo(p) {
  if (activeTab.value === 'category') {
    // 标签筛选模式：翻页保留 keyword_tag 参数
    if (activeKeywordTag.value) {
      return { path: route.path, query: { keyword_tag: activeKeywordTag.value, page: p } };
    }
    return { path: route.path, query: { page: p } };
  }
  return { path: '/search', query: { keyword: keyword.value.trim(), page: p } };
}
</script>

<template>
  <div class="filter-page app-page">
    <!-- ===== 分类浏览 ===== -->
    <template v-if="activeTab === 'category'">
      <!-- 桌面端：左侧分类栏 + 右侧结果；移动端：分类条在结果上方 -->
      <div class="filter-layout">
        <nav class="filter-sidebar" aria-label="应用分类">
          <ul class="nav nav-pills category-chips">
            <li class="nav-item">
              <!-- 分类切换是站内真实链接：分类页可被爬虫顺着链接发现 -->
              <router-link
                class="nav-link d-flex align-items-center gap-2"
                :class="{ active: selectedCategory === ALL_CATEGORY }"
                :aria-current="selectedCategory === ALL_CATEGORY ? 'page' : undefined"
                :to="`/filter/${ALL_CATEGORY}`"
              >
                <i :class="['bi', categoryIcon(ALL_CATEGORY)]" aria-hidden="true"></i>
                {{ CATEGORY_NAMES[ALL_CATEGORY] }}
              </router-link>
            </li>
            <li v-for="cat in categories" :key="cat" class="nav-item">
              <router-link
                class="nav-link d-flex align-items-center gap-2"
                :class="{ active: selectedCategory === cat }"
                :aria-current="selectedCategory === cat ? 'page' : undefined"
                :to="`/filter/${cat}`"
              >
                <i :class="['bi', categoryIcon(cat)]" aria-hidden="true"></i>
                {{ CATEGORY_NAMES[cat] || cat }}
              </router-link>
            </li>
          </ul>
        </nav>

        <div class="filter-results">
          <!-- 标签筛选模式：显示当前标签与"清除筛选"入口 -->
          <div v-if="activeKeywordTag" class="result-stats d-flex align-items-center gap-2">
            <h1 class="h5 mb-0">
              <i class="bi bi-tag me-1" aria-hidden="true"></i>{{ activeKeywordTag }}
            </h1>
            <router-link class="btn btn-sm btn-outline-secondary" to="/filter/all">
              <i class="bi bi-x-lg me-1" aria-hidden="true"></i>清除筛选
            </router-link>
          </div>
          <!-- 结果统计（加载中显示骨架） -->
          <div v-else-if="catResultLoading || appListLoading || catIconLoading" class="result-stats">
            <div class="app-skeleton stats-skeleton"></div>
          </div>
          <div v-else-if="catTotalHits > 0" class="result-stats small text-body-secondary">
            共 {{ catTotalHits }} 个应用，第 {{ catPage }} / {{ catTotalPages }} 页
          </div>

          <!-- 加载失败：明确提示 + 重试（区别于"该分类下暂无应用"） -->
          <div v-if="listError" class="alert alert-danger d-flex align-items-center gap-2" role="alert">
            <i class="bi bi-exclamation-triangle" aria-hidden="true"></i>
            <span class="small">加载失败：{{ listError }}</span>
            <button type="button" class="btn btn-sm btn-outline-danger ms-auto" @click="retryLoad">
              <i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>重试
            </button>
          </div>

          <!-- 加载中用骨架屏占位，保持与加载完成后一致的高度（catResultLoading 用于非全部应用，appListLoading 用于全部应用） -->
          <AppCardSkeleton
            v-if="!listError && (catResultLoading || appListLoading || catIconLoading)"
            :count="BROWSE_PAGE_SIZE"
          />

          <!-- 结果 -->
          <div
            v-else-if="catResults.length > 0"
            class="row row-cols-1 row-cols-md-2 row-cols-xl-3 row-cols-xxl-3 g-3"
          >
            <div v-for="app in catResults" :key="app.app_id || app.id" class="col">
              <AppCard
                :icon="app.icon || ''"
                :title="app.name"
                :desc="app.summary"
                :app-id="app.app_id || app.id"
                :recommended="!!app.is_recommended"
                :developer="app.developer_name || ''"
                :category="firstCategoryLabel(app)"
              />
            </div>
          </div>

          <!-- 空状态 -->
          <div v-else-if="!listError" class="empty-state text-center py-5">
            <i class="bi bi-grid-3x3-gap empty-icon d-block mb-2" aria-hidden="true"></i>
            <p class="mb-0">该分类下暂无应用</p>
          </div>

          <!-- 分页（加载中由分页组件自己显示骨架） -->
          <Pagination
            :page="catPage"
            :total-pages="catTotalPages"
            :loading="catResultLoading || appListLoading || catIconLoading"
            :page-to="pageTo"
            @update:page="goToPage"
          />
        </div>
      </div>
    </template>

    <!-- ===== 搜索页面 ===== -->
    <template v-if="activeTab === 'search'">
      <!-- 搜索框 -->
      <div class="search-input">
        <label class="form-label" for="filter-search-input">搜索应用</label>
        <div ref="searchBoxRef" class="search-box">
          <div class="input-group">
            <span class="input-group-text">
              <i class="bi bi-search" aria-hidden="true"></i>
            </span>
            <input
              id="filter-search-input"
              ref="searchInputRef"
              v-model="keyword"
              type="text"
              class="form-control"
              placeholder="输入关键词..."
              autocomplete="off"
              @focus="onSearchFocus"
              @keydown="onSearchKeydown"
            />
            <button
              v-if="keyword"
              type="button"
              class="btn app-icon-btn"
              aria-label="清除"
              @click="keyword = ''; searchInputRef?.focus()"
            >
              <i class="bi bi-x-lg" aria-hidden="true"></i>
            </button>
          </div>

          <!-- 联想 / 搜索历史下拉 -->
          <div v-if="showSuggestPanel" class="search-suggest">
            <template v-if="keyword.trim()">
              <button
                v-for="(row, i) in suggestRows"
                :key="row.type + '-' + (row.app ? (row.app.app_id || row.app.id) : row.kw)"
                type="button"
                class="search-suggest__row"
                :class="{ 'is-highlight': highlightIndex === i }"
                @mousedown.prevent
                @mousemove="highlightIndex = i"
                @click="activateSuggestRow(row)"
              >
                <template v-if="row.type === 'app'">
                  <span class="search-suggest__icon">
                    <img v-if="suggestIconUrl(row.app.icon)" :src="suggestIconUrl(row.app.icon)" alt="" />
                    <i v-else class="bi bi-box-seam" aria-hidden="true"></i>
                  </span>
                  <span class="search-suggest__text">
                    <span class="search-suggest__name line-clamp-1">{{ row.app.name }}</span>
                    <span v-if="row.app.summary" class="search-suggest__summary line-clamp-1">{{ row.app.summary }}</span>
                  </span>
                </template>
                <template v-else>
                  <span class="search-suggest__icon">
                    <i class="bi bi-search" aria-hidden="true"></i>
                  </span>
                  <span class="search-suggest__text">
                    <span class="search-suggest__name line-clamp-1">搜索“{{ row.kw }}”</span>
                  </span>
                  <i v-if="suggestLoading && i === suggestRows.length - 1" class="bi bi-arrow-repeat search-suggest__spin" aria-hidden="true"></i>
                </template>
              </button>
            </template>
            <template v-else>
              <div class="search-suggest__header">
                <span>最近搜索</span>
                <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" @click="onClearHistory">清空</button>
              </div>
              <button
                v-for="(row, i) in suggestRows"
                :key="'history-' + row.kw"
                type="button"
                class="search-suggest__row"
                :class="{ 'is-highlight': highlightIndex === i }"
                @mousedown.prevent
                @mousemove="highlightIndex = i"
                @click="activateSuggestRow(row)"
              >
                <span class="search-suggest__icon">
                  <i class="bi bi-clock-history" aria-hidden="true"></i>
                </span>
                <span class="search-suggest__text">
                  <span class="search-suggest__name line-clamp-1">{{ row.kw }}</span>
                </span>
                <span
                  class="search-suggest__remove"
                  role="button"
                  tabindex="-1"
                  aria-label="删除该条历史"
                  @mousedown.prevent
                  @click.stop="onRemoveHistory(row.kw)"
                >
                  <i class="bi bi-x-lg" aria-hidden="true"></i>
                </span>
              </button>
            </template>
          </div>
        </div>
      </div>

      <!-- 结果统计（加载中显示骨架） -->
      <div v-if="searchIconLoading" class="result-stats">
        <div class="app-skeleton stats-skeleton"></div>
      </div>
      <div v-else-if="searchTotal > 0" class="result-stats small text-body-secondary">
        共 {{ searchTotal }} 个结果，第 {{ searchPage }} / {{ searchTotalPages }} 页
      </div>

      <!-- 加载失败：明确提示 + 重试（区别于"未找到匹配的应用"） -->
      <div v-if="searchError" class="alert alert-danger d-flex align-items-center gap-2" role="alert">
        <i class="bi bi-exclamation-triangle" aria-hidden="true"></i>
        <span class="small">搜索失败：{{ searchError }}</span>
        <button type="button" class="btn btn-sm btn-outline-danger ms-auto" @click="retryLoad">
          <i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>重试
        </button>
      </div>

      <!-- 加载中用骨架屏占位 -->
      <AppCardSkeleton v-if="!searchError && searchIconLoading" :count="SEARCH_PAGE_SIZE" />

      <!-- 空状态 -->
      <div v-else-if="!searchError && keyword.trim() && searchResults.length === 0" class="empty-state text-center py-5">
        <i class="bi bi-search empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-0">未找到匹配的应用</p>
      </div>

      <!-- 未搜索 -->
      <div v-else-if="!searchError && !keyword.trim()" class="empty-state text-center py-5">
        <i class="bi bi-search empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-0">输入关键词开始搜索</p>
        <router-link to="/me" class="btn btn-outline-primary btn-sm mt-3">
          <i class="bi bi-heart me-1" aria-hidden="true"></i>看看我的收藏
        </router-link>
      </div>

      <!-- 结果 -->
      <div v-else-if="!searchError" class="row row-cols-1 row-cols-md-2 row-cols-xl-3 row-cols-xxl-3 g-3">
        <div v-for="app in searchResults" :key="app.app_id || app.id" class="col">
          <AppCard
            :icon="app.icon || ''"
            :title="app.name"
            :desc="app.summary"
            :app-id="app.app_id || app.id"
            :recommended="!!app.is_recommended"
            :developer="app.developer_name || ''"
            :category="firstCategoryLabel(app)"
          />
        </div>
      </div>

      <!-- 分页（加载中由分页组件自己显示骨架） -->
      <Pagination
        :page="searchPage"
        :total-pages="searchTotalPages"
        :loading="searchIconLoading"
        :page-to="pageTo"
        @update:page="goToPage"
      />
    </template>
  </div>
</template>

<style scoped>
/* 分类切换：与首页/管理的标签保持同一套样式（Bootstrap 原生 nav-pills）。
   方向由这里控制，不要用 Bootstrap 的 .flex-column —— 那个工具类带 !important，
   会让移动端媒体查询里的 flex-direction 失效 */
.category-chips {
  flex-direction: column;
  gap: 0.25rem;
}

/* 侧栏中的分类按钮等宽（button 默认按内容宽度收缩，长短会不一致） */
.category-chips .nav-link {
  width: 100%;
}

/* 分类页布局：桌面端左栏分类（纵向）+ 右侧结果 */
.filter-layout {
  display: flex;
  align-items: flex-start;
  gap: 1.25rem;
}

.filter-sidebar {
  flex: 0 0 11rem;
  position: sticky;
  top: 0.5rem;
  max-height: calc(100vh - var(--app-navbar-height) - 1rem);
  overflow-y: auto;
}

.filter-results {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

/* 移动端：分类移到结果上方，改成按自然宽度换行的标签条 */
@media (max-width: 767.98px) {
  .filter-layout {
    flex-direction: column;
    /* 桌面端用 flex-start 防止侧栏被拉伸；改成纵向后必须恢复 stretch，
       否则子项会按内容宽度收缩，空状态之类的居中内容会跑到左边 */
    align-items: stretch;
    gap: 1rem;
  }

  .filter-sidebar {
    flex: none;
    width: 100%;
    position: static;
    max-height: none;
    overflow: visible;
  }

  /* 分类按自然宽度一排排换行，全部可见，不用横向滚动 */
  .category-chips {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .category-chips .nav-link {
    width: auto;
    white-space: nowrap;
  }
}

/* 搜索框：限宽居中（PC 上铺满整行太长），加高并加一点阴影 */
.search-input {
  width: 100%;
  max-width: 40rem;
  margin-inline: auto;
}

.search-input .form-label {
  /* 只让标签居中，不影响输入内容的对齐 */
  text-align: center;
}

.search-input .input-group {
  /* input-group 自身默认没有圆角，直接加阴影会露出直角，这里补上 */
  border-radius: var(--bs-border-radius);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08), 0 2px 8px rgba(0, 0, 0, 0.06);
}

/* 加高：输入框与两侧的图标、清除按钮一起抬 */
.search-input .form-control,
.search-input .input-group-text,
.search-input .btn {
  padding-top: 0.625rem;
  padding-bottom: 0.625rem;
}

/* 清除按钮跟随搜索框高度：.app-icon-btn 固定 2.25rem，
   在抬高后的输入框里会矮一截且顶部对齐；
   配色与左侧的 input-group-text 保持一致（浅底 + 常规文字色） */
.search-input .app-icon-btn {
  align-self: stretch;
  width: 2.75rem;
  height: auto;
  padding: 0;
  background-color: var(--bs-tertiary-bg);
  border: var(--bs-border-width) solid var(--bs-border-color);
  /* 与左侧 input-group-text 共用同一个文字色变量 */
  color: var(--app-input-addon-color);
}

.search-input .app-icon-btn:hover {
  background-color: var(--bs-secondary-bg);
  color: var(--app-input-addon-color);
}

/* 结果统计的骨架：与一行小字同高 */
.stats-skeleton {
  width: 12rem;
  height: 1rem;
}

/* ===== 搜索联想 / 历史下拉 ===== */
.search-box {
  position: relative;
}

.search-suggest {
  position: absolute;
  top: calc(100% + 0.25rem);
  left: 0;
  right: 0;
  z-index: 1050;
  background: var(--bs-body-bg);
  border: 1px solid var(--bs-border-color);
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
  max-height: 20rem;
  overflow-y: auto;
  overflow-x: hidden;
}

.search-suggest__row {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  width: 100%;
  padding: 0.5rem 0.75rem;
  background: transparent;
  border: 0;
  text-align: left;
  color: inherit;
}

.search-suggest__row.is-highlight,
.search-suggest__row:hover {
  background: var(--bs-tertiary-bg);
}

.search-suggest__icon {
  width: 2rem;
  height: 2rem;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 0.5rem;
  color: var(--bs-secondary-color);
  font-size: 1rem;
  overflow: hidden;
}

.search-suggest__icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.search-suggest__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.search-suggest__name {
  font-weight: 500;
  font-size: 0.875rem;
  line-height: 1.35;
}

.search-suggest__summary {
  font-size: 0.75rem;
  color: var(--bs-secondary-color);
  line-height: 1.35;
}

/* 联想请求进行中的小转圈（动作行尾部） */
.search-suggest__spin {
  flex: none;
  color: var(--bs-secondary-color);
  animation: suggest-spin 0.9s linear infinite;
}

@keyframes suggest-spin {
  to {
    transform: rotate(360deg);
  }
}

.search-suggest__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.375rem 0.75rem;
  font-size: 0.75rem;
  color: var(--bs-secondary-color);
  border-bottom: 1px solid var(--bs-border-color);
}

.search-suggest__remove {
  flex: none;
  display: inline-flex;
  padding: 0.3rem 0.4rem;
  color: var(--bs-secondary-color);
  border-radius: 0.375rem;
  font-size: 0.75rem;
}

.search-suggest__remove:hover {
  color: var(--bs-danger);
  background: var(--bs-tertiary-bg);
}

.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 3rem;
  opacity: 0.4;
}
</style>
