<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppCard from './AppCard.vue';
import Pagination from './Pagination.vue';
import { useSearch, useCategories, useCategoryApps, useAppList } from '../composables/useApi.js';
import '@mdui/icons/apps-outage.js';
import '@mdui/icons/search.js';
import '@mdui/icons/search-off.js';

const router = useRouter();
const route = useRoute();

// 分类中文映射
const CATEGORY_NAMES = {
  all: '全部应用',
  audiovideo: '音视频',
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

// 搜索
const keyword = ref('');
const searchInputRef = ref(null);
const searchResults = ref([]);
const searchPage = ref(1);
const searchTotal = ref(0);
const searchPageSize = ref(20);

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
    const cat = route.params.category || ALL_CATEGORY;
    selectedCategory.value = cat;
    const p = parseInt(route.query.page) || 1;
    doCategoryBrowse(p, cat);
    // 设置页面标题：分类名称 + 页码 + 筛选
    const catLabel = CATEGORY_NAMES[cat] || cat;
    const pageStr = p > 1 ? ` - 第 ${p} 页` : '';
    document.title = `${catLabel}${pageStr} - 筛选 | Flatpak Apps`;
  }
}

// 选择分类
function selectCategory(cat) {
  if (cat === selectedCategory.value) return;
  selectedCategory.value = cat;
  router.push({ path: `/filter/${cat}`, query: { page: 1 } });
}

// 按分类浏览
async function doCategoryBrowse(page = 1, cat) {
  const c = cat || selectedCategory.value || ALL_CATEGORY;
  catIconLoading.value = true;
  try {
    if (c === ALL_CATEGORY) {
      await loadAppList({ page, pageSize: 24, detail: 1 });
      catResults.value = appListData.value.list || [];
      catTotalHits.value = appListData.value.total || 0;
      catTotalPages.value = Math.ceil(appListData.value.total / (appListData.value.pageSize || 24)) || 0;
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
    await loadSearch({ keyword: kw, page, pageSize: 20 });
    searchResults.value = searchData.value.list || [];
    searchTotal.value = searchData.value.total || 0;
    searchPage.value = searchData.value.page || page;
    searchPageSize.value = searchData.value.pageSize || 20;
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

// 翻页
function goToPage(page) {
  if (activeTab.value === 'category') {
    router.push({ path: route.path, query: { page } });
  } else {
    router.push({ path: '/search', query: { keyword: keyword.value.trim(), page } });
  }
  window.scrollTo(0, 0);
}

// 点击应用
function openApp(appId) {
  router.push({ name: 'app-detail', params: { appId } });
}
</script>

<template>
  <div class="filter-page">
    <!-- ===== 分类浏览 ===== -->
    <template v-if="activeTab === 'category'">
      <!-- 分类芯片 -->
      <div class="category-chips">
        <mdui-chip
          variant="filter"
          :selected="selectedCategory === ALL_CATEGORY"
          @click="selectCategory(ALL_CATEGORY)"
        >
          {{ CATEGORY_NAMES[ALL_CATEGORY] }}
        </mdui-chip>
        <mdui-chip
          v-for="cat in categories"
          :key="cat"
          variant="filter"
          :selected="selectedCategory === cat"
          @click="selectCategory(cat)"
        >
          {{ CATEGORY_NAMES[cat] || cat }}
        </mdui-chip>
      </div>

      <!-- 结果统计 -->
      <div v-if="catTotalHits > 0" class="result-stats">
        共 {{ catTotalHits }} 个应用，第 {{ catPage }} / {{ catTotalPages }} 页
      </div>

      <!-- 加载（catResultLoading 用于非全部应用，appListLoading 用于全部应用） -->
      <div v-if="catResultLoading || appListLoading || catIconLoading" class="loading-state">
        <mdui-circular-progress></mdui-circular-progress>
      </div>

      <!-- 结果 -->
      <div v-else-if="catResults.length > 0" class="app-grid">
        <AppCard
          v-for="app in catResults"
          :key="app.app_id || app.id"
          :icon="app.icon || ''"
          :title="app.name"
          :desc="app.summary"
          :app-id="app.app_id || app.id"
          @click="openApp"
        />
      </div>

      <!-- 空状态 -->
      <div v-else class="empty-state">
        <mdui-icon-apps-outage class="empty-icon"></mdui-icon-apps-outage>
        <p>该分类下暂无应用</p>
      </div>

      <!-- 分页 -->
      <Pagination
        v-if="catTotalPages > 1 && !(catResultLoading || appListLoading || catIconLoading)"
        :page="catPage"
        :total-pages="catTotalPages"
        @update:page="goToPage"
      />
    </template>

    <!-- ===== 搜索页面 ===== -->
    <template v-if="activeTab === 'search'">
      <!-- 搜索框 -->
      <mdui-text-field
        ref="searchInputRef"
        v-model="keyword"
        label="搜索应用"
        placeholder="输入关键词..."
        variant="outlined"
        clearable
        autocomplete="off"
        class="search-input"
      >
        <mdui-icon-search slot="icon"></mdui-icon-search>
      </mdui-text-field>

      <!-- 结果统计 -->
      <div v-if="searchTotal > 0" class="result-stats">
        共 {{ searchTotal }} 个结果，第 {{ searchPage }} / {{ searchTotalPages }} 页
      </div>

      <!-- 加载 -->
      <div v-if="searchLoading || searchIconLoading" class="loading-state">
        <mdui-circular-progress></mdui-circular-progress>
      </div>

      <!-- 空状态 -->
      <div v-else-if="keyword.trim() && searchResults.length === 0" class="empty-state">
        <mdui-icon-search-off class="empty-icon"></mdui-icon-search-off>
        <p>未找到匹配的应用</p>
      </div>

      <!-- 未搜索 -->
      <div v-else-if="!keyword.trim()" class="empty-state">
        <mdui-icon-search class="empty-icon"></mdui-icon-search>
        <p>输入关键词开始搜索</p>
      </div>

      <!-- 结果 -->
      <div v-else class="app-grid">
        <AppCard
          v-for="app in searchResults"
          :key="app.app_id || app.id"
          :icon="app.icon || ''"
          :title="app.name"
          :desc="app.summary"
          :app-id="app.app_id || app.id"
          @click="openApp"
        />
      </div>

      <!-- 分页 -->
      <Pagination
        v-if="searchTotalPages > 1 && !(searchLoading || searchIconLoading)"
        :page="searchPage"
        :total-pages="searchTotalPages"
        @update:page="goToPage"
      />
    </template>
  </div>
</template>

<style scoped>
.filter-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1200px;
  margin-left: auto;
  margin-right: auto;
  min-height: 100vh;
}

.category-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.search-input {
  width: 100%;
}

.result-stats {
  font-size: 0.875rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.loading-state {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 0;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.empty-icon {
  font-size: 48px;
  opacity: 0.4;
}

.app-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}
</style>
