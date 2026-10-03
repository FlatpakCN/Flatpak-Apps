<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import Pagination from './Pagination.vue';
import { useSearch, useCategories, useCategoryApps, useAppList } from '../composables/useApi.js';
import * as api from '../services/api.js';
import { alert } from '../services/dialog.js';
import { matchSensitiveWord } from '../services/sensitiveWords.js';

const router = useRouter();
const route = useRoute();

// 分类中文映射
const CATEGORY_NAMES = {
  all: '全部',
  audiovideo: '影音',
  development: '开发',
  education: '教育',
  game: '游戏',
  graphics: '图形',
  healthfitness: '健康',
  network: '网络',
  office: '办公',
  science: '科学',
  system: '系统',
  utility: '工具',
};

/** 分类对应的图标（接口若返回未知分类则用兜底图标） */
const CATEGORY_ICONS = {
  all: 'bi-grid-3x3-gap',
  audiovideo: 'bi-play-circle',
  development: 'bi-code-slash',
  education: 'bi-mortarboard',
  game: 'bi-controller',
  graphics: 'bi-palette',
  healthfitness: 'bi-heart-pulse',
  network: 'bi-globe2',
  office: 'bi-briefcase',
  science: 'bi-flask',
  system: 'bi-cpu',
  utility: 'bi-tools',
};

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
  data: catResult, loading: catResultLoading, fetchCategoryApps: loadCategoryApps
} = useCategoryApps();

const {
  data: searchData, loading: searchLoading, fetchSearch: loadSearch, clearSearch
} = useSearch();

const {
  data: appListData, loading: appListLoading, fetchAppList: loadAppList
} = useAppList();

// 图标预加载状态
const catIconLoading = ref(false);
const searchIconLoading = ref(false);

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
async function doTagSearch(page = 1, tag) {
  const t = tag || activeKeywordTag.value;
  if (!t) return;
  catResultLoading.value = true;
  try {
    const data = await api.fetchSearch({ keyword_tag: t, page, pageSize: BROWSE_PAGE_SIZE, sort: 'name' });
    catResults.value = data.list || [];
    catTotalHits.value = data.total || 0;
    catTotalPages.value = Math.ceil((data.total || 0) / (data.pageSize || BROWSE_PAGE_SIZE)) || 0;
    catPage.value = data.page || page;
    preloadIcons(catResults.value);
  } catch {
    catResults.value = [];
    catTotalHits.value = 0;
    catTotalPages.value = 0;
  } finally {
    catResultLoading.value = false;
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
/** 分类 / 全部应用每页条数（与首页一致） */
const BROWSE_PAGE_SIZE = 24;

/** 搜索每页条数（首页 / 筛选为 24，搜索少一些：xl 3 列 4 行、xxl 4 列 3 行） */
const SEARCH_PAGE_SIZE = 12;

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
onMounted(async () => {
  await loadCategories();
  syncFromRoute();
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
  catIconLoading.value = true;
  try {
    if (c === ALL_CATEGORY) {
      await loadAppList({ page, pageSize: BROWSE_PAGE_SIZE, detail: 1 });
      catResults.value = appListData.value.list || [];
      catTotalHits.value = appListData.value.total || 0;
      catTotalPages.value =
        Math.ceil(appListData.value.total / (appListData.value.pageSize || BROWSE_PAGE_SIZE)) || 0;
      catPage.value = appListData.value.page || page;
    } else {
      await loadCategoryApps(c, page);
      catResults.value = catResult.value.hits || [];
      catTotalPages.value = catResult.value.totalPages || 0;
      catTotalHits.value = catResult.value.totalHits || 0;
      catPage.value = catResult.value.page || page;
    }
    // 等待所有图标下载完再展示
    await preloadIcons(catResults.value);
  } finally {
    catIconLoading.value = false;
  }
}

// 搜索
async function doSearch(page = 1, q) {
  const kw = q ?? keyword.value.trim();
  if (!kw) {
    searchResults.value = [];
    searchTotal.value = 0;
    return;
  }
  searchIconLoading.value = true;
  try {
    await loadSearch({ keyword: kw, page, pageSize: SEARCH_PAGE_SIZE });
    searchResults.value = searchData.value.list || [];
    searchTotal.value = searchData.value.total || 0;
    searchPage.value = searchData.value.page || page;
    searchPageSize.value = searchData.value.pageSize || SEARCH_PAGE_SIZE;
    // 等待所有图标下载完再展示
    await preloadIcons(searchResults.value);
  } finally {
    searchIconLoading.value = false;
  }
}

// 搜索分页
const searchTotalPages = computed(() => Math.ceil(searchTotal.value / searchPageSize.value) || 0);

// 搜索防抖 → 更新路由
let debounceTimer = null;
watch(keyword, (val) => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    router.push({ path: '/search', query: { keyword: val.trim(), page: 1 } });
  }, 400);
});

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

          <!-- 加载中用骨架屏占位，保持与加载完成后一致的高度（catResultLoading 用于非全部应用，appListLoading 用于全部应用） -->
          <AppCardSkeleton
            v-if="catResultLoading || appListLoading || catIconLoading"
            :count="BROWSE_PAGE_SIZE"
          />

          <!-- 结果 -->
          <div
            v-else-if="catResults.length > 0"
            class="row row-cols-1 row-cols-md-2 row-cols-xl-3 row-cols-xxl-4 g-3"
          >
            <div v-for="app in catResults" :key="app.app_id || app.id" class="col">
              <AppCard
                :icon="app.icon || ''"
                :title="app.name"
                :desc="app.summary"
                :app-id="app.app_id || app.id"
                :recommended="!!app.is_recommended"
              />
            </div>
          </div>

          <!-- 空状态 -->
          <div v-else class="empty-state text-center py-5">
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
          />
          <button
            v-if="keyword"
            type="button"
            class="btn app-icon-btn"
            aria-label="清除"
            @click="keyword = ''"
          >
            <i class="bi bi-x-lg" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <!-- 结果统计（加载中显示骨架） -->
      <div v-if="searchLoading || searchIconLoading" class="result-stats">
        <div class="app-skeleton stats-skeleton"></div>
      </div>
      <div v-else-if="searchTotal > 0" class="result-stats small text-body-secondary">
        共 {{ searchTotal }} 个结果，第 {{ searchPage }} / {{ searchTotalPages }} 页
      </div>

      <!-- 加载中用骨架屏占位 -->
      <AppCardSkeleton v-if="searchLoading || searchIconLoading" :count="SEARCH_PAGE_SIZE" />

      <!-- 空状态 -->
      <div v-else-if="keyword.trim() && searchResults.length === 0" class="empty-state text-center py-5">
        <i class="bi bi-search empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-0">未找到匹配的应用</p>
      </div>

      <!-- 未搜索 -->
      <div v-else-if="!keyword.trim()" class="empty-state text-center py-5">
        <i class="bi bi-search empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-0">输入关键词开始搜索</p>
      </div>

      <!-- 结果 -->
      <div v-else class="row row-cols-1 row-cols-md-2 row-cols-xl-3 row-cols-xxl-4 g-3">
        <div v-for="app in searchResults" :key="app.app_id || app.id" class="col">
          <AppCard
            :icon="app.icon || ''"
            :title="app.name"
            :desc="app.summary"
            :app-id="app.app_id || app.id"
            :recommended="!!app.is_recommended"
          />
        </div>
      </div>

      <!-- 分页（加载中由分页组件自己显示骨架） -->
      <Pagination
        :page="searchPage"
        :total-pages="searchTotalPages"
        :loading="searchLoading || searchIconLoading"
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

.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 3rem;
  opacity: 0.4;
}
</style>
