<script setup>
import { computed, ref, watch, onMounted, onActivated } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Carousel from './Carousel.vue';
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import AppSetCard from './AppSetCard.vue';
import DailyPickCard from './DailyPickCard.vue';
import { fetchCollection, fetchDailyPick, fetchAppCollections, fetchRankedApps } from '../services/api.js';
import { useHorizontalScrollHint } from '../composables/useHorizontalScrollHint.js';
import { firstCategoryLabel } from '../services/categories.js';
import { getScrollPosition, getMainContentEl } from '../services/scrollMemory.js';

// keep-alive 按组件名缓存（App.vue 的 router-view include），从详情页返回时保留列表与滚动位置
defineOptions({ name: 'BrowsePage' });
const emit = defineEmits(['openSearch']);

const route = useRoute();
const router = useRouter();

// 标签条横向滚动：被遮挡时两侧显示渐隐遮罩
const tabsEl = ref(null);
const { canScrollStart, canScrollEnd, update: updateScrollHint } = useHorizontalScrollHint(tabsEl);

// Tab → collection type 映射
const TYPE_MAP = {
  hot: 'popular',
  trending: 'trending',
  new: 'recently-added',
  update: 'recently-updated',
  mobile: 'mobile',
  domestic: 'domestic',
};

const TABS = [
  { value: 'hot', label: '热门应用', icon: 'bi-fire' },
  { value: 'trending', label: '飙升应用', icon: 'bi-graph-up-arrow' },
  { value: 'new', label: '最新发布', icon: 'bi-stars' },
  { value: 'update', label: '最近更新', icon: 'bi-clock-history' },
  { value: 'mobile', label: '移动应用', icon: 'bi-phone' },
  { value: 'domestic', label: '国产应用', icon: 'bi-flag' },
];

/** 全部合法 tab 值 */
const TAB_VALUES = new Set(TABS.map((t) => t.value));

const PAGE_SIZE = 12; // 3 列 × 4 行
const FIRST_BATCH = 6; // 在两列和三列的布局里都能排满

const activeTab = ref('hot');
const apps = ref([]);
const appGroups = computed(() => [apps.value.slice(0, FIRST_BATCH), apps.value.slice(FIRST_BATCH)]);
const currentPage = ref(0);
const hasMore = ref(false);
const loading = ref(true);
const loadingMore = ref(false);
const loadError = ref('');

let requestedPage = 0;
let loadSeq = 0;

async function fetchTabPage(tab, page) {
  // 站内热门排行为空或失败时，用公共热门列表兜底。
  if (tab === 'hot') {
    try {
      const ranked = await fetchRankedApps('hot', 24);
      if (ranked.list?.length) return ranked.list;
    } catch (e) {
      console.warn('访问统计排行不可用，回退公共热门列表', e?.message);
    }
  }
  return fetchCollection(TYPE_MAP[tab], page, PAGE_SIZE);
}

async function loadApps() {
  const current = ++loadSeq;
  const tab = activeTab.value;
  const targetPage = requestedPage;
  loading.value = currentPage.value === 0;
  loadingMore.value = !loading.value;
  loadError.value = '';

  try {
    for (let page = currentPage.value + 1; page <= targetPage; page++) {
      const list = await fetchTabPage(tab, page);
      if (current !== loadSeq) return;

      // 列表返回后立即展示，图标由每张卡片单独加载。
      apps.value = [...apps.value, ...list];
      currentPage.value = page;
      hasMore.value = tab !== 'hot' && list.length === PAGE_SIZE;
      if (!hasMore.value) break;
    }
  } catch (e) {
    if (current !== loadSeq) return;
    console.error('获取收藏集失败', e);
    loadError.value = e?.message || '请求失败';
  } finally {
    if (current === loadSeq) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

function switchTab(tab) {
  if (tab === activeTab.value) return;
  // 只写 URL，由路由监听统一驱动加载（默认标签不写参数，保持首页地址干净）
  router.push({ query: tab === 'hot' ? {} : { tab } });
}

/**
 * 把选中标签横向滚动到标签条可视区中央（移动端标签溢出时用）。
 * 桌面端标签不溢出时 scrollIntoView 是无操作；block: 'nearest' 保证纵向位置不动。
 */
function centerActiveTab(behavior = 'smooth') {
  const active = tabsEl.value?.querySelector('.nav-link.active');
  active?.scrollIntoView({ behavior, inline: 'center', block: 'nearest' });
}

// 标签变化后（点击切换、带 ?tab 直达、前进后退）把选中标签滚到中间；
// flush: 'post' 等 DOM 高亮更新完成后再定位
watch(activeTab, () => centerActiveTab(), { flush: 'post' });

function loadMore() {
  if (loading.value || loadingMore.value || !hasMore.value) return;
  router.push({ query: { ...route.query, page: currentPage.value + 1 } });
}

// URL 同步涵盖标签切换、分页和浏览器历史记录。
function syncFromRoute() {
  const tab = TAB_VALUES.has(route.query.tab) ? route.query.tab : 'hot';
  const queryPage = Number(route.query.page);
  const page = tab !== 'hot' && Number.isSafeInteger(queryPage) && queryPage > 0 ? queryPage : 1;
  const tabChanged = tab !== activeTab.value;
  if (!tabChanged && page === requestedPage) return;
  requestedPage = page;

  if (tabChanged || page < currentPage.value) {
    activeTab.value = tab;
    apps.value = [];
    currentPage.value = 0;
    hasMore.value = false;
  }

  // 后退到已加载的页时，保留列表并失效仍在途中的下一页请求。
  if (page === currentPage.value) {
    ++loadSeq;
    loading.value = false;
    loadingMore.value = false;
    loadError.value = '';
    return;
  }

  loadApps();
}

watch(() => route.fullPath, () => {
  if (route.path === '/') syncFromRoute();
});

// 每周精选接口不可用时的轮播内容
const carouselSlides = [
  {
    title: '浏览已安装的应用',
    desc: '查看系统中所有 Flatpak 应用',
  },
  {
    title: '发现新应用',
    desc: '从 Flathub 探索成千上万的 Flatpak 应用',
  },
  {
    title: '一键管理',
    desc: '安装、更新、卸载，轻松搞定',
  },
];

// ===== 每日应用（轮播右侧卡片）=====
const dailyPick = ref(null);
const dailyLoading = ref(true);

async function loadDailyPick() {
  try {
    dailyPick.value = await fetchDailyPick();
  } catch (e) {
    console.warn('获取每日应用失败', e);
    dailyPick.value = null;
  } finally {
    dailyLoading.value = false;
  }
}

// ===== 应用集专区（右侧栏；公开接口，仅非空应用集）=====
const appCollections = ref([]);
const appCollectionsLoading = ref(true);
const showCollections = computed(() => appCollectionsLoading.value || appCollections.value.length > 0);

async function loadAppCollections() {
  try {
    const data = await fetchAppCollections(8);
    appCollections.value = data.list || [];
  } catch (e) {
    console.warn('获取应用集专区失败', e);
    appCollections.value = [];
  } finally {
    appCollectionsLoading.value = false;
  }
}

onMounted(() => {
  syncFromRoute();
  loadDailyPick();
  loadAppCollections();
});

// 返回本页时恢复离开前的滚动位置。
// 保存发生在 router.afterEach 重置 scrollTop 之前（按路径记在 scrollMemory），
// onActivated 晚于 afterEach 触发，恢复值不会被重置动作冲掉。
onActivated(() => {
  const el = getMainContentEl();
  if (el) el.scrollTop = getScrollPosition('/');
});
</script>

<template>
  <div class="browse-page app-page">
    <div class="browse-mobile-brand d-flex d-lg-none align-items-center justify-content-between gap-2">
      <span class="d-inline-flex d-md-none align-items-center gap-1 fw-bold">
        <span class="fp-brand-mark" aria-hidden="true"></span>
        Flatpak Apps
      </span>
      <a href="https://flatpak.cn" target="_blank" rel="noopener" class="ms-auto small fp-focus">
        Flatpak 官网 <i class="bi bi-box-arrow-up-right ms-1" aria-hidden="true"></i>
      </a>
    </div>

    <section aria-labelledby="browse-title" class="browse-intro">
      <h1 id="browse-title">发现 Linux 应用</h1>
      <button type="button" class="btn fp-focus browse-search" aria-haspopup="dialog" @click="emit('openSearch')">
        <i class="bi bi-search" aria-hidden="true"></i>
        <span>搜索应用</span>
        <kbd class="browse-key ms-auto d-none d-sm-inline-block">Ctrl / ⌘ K</kbd>
      </button>
    </section>

    <div class="row g-2 g-md-3">
      <div class="col-12" :class="{ 'col-sm-8 col-lg-9': dailyLoading || dailyPick }">
        <Carousel :slides="carouselSlides" :autoplay="false" item-label="精选应用" />
      </div>
      <div v-if="dailyLoading || dailyPick" class="col-12 col-sm-4 col-lg-3">
        <DailyPickCard :pick="dailyPick" :loading="dailyLoading" />
      </div>
    </div>

    <section
      class="home-results"
      :class="{ 'home-results--with-collections': showCollections }"
      aria-labelledby="browse-results-title"
    >
      <h2 id="browse-results-title" class="browse-results-title h5 fw-semibold mb-0">浏览应用</h2>

      <div class="browse-results-tabs scroll-fade">
        <ul
          ref="tabsEl"
          class="nav nav-pills flex-nowrap overflow-auto browse-tabs"
          aria-label="应用列表"
          @scroll.passive="updateScrollHint"
        >
          <li v-for="tab in TABS" :key="tab.value" class="nav-item">
            <button
              type="button"
              class="nav-link text-nowrap d-flex align-items-center gap-2 fp-focus"
              :class="{ active: activeTab === tab.value }"
              :aria-pressed="activeTab === tab.value"
              @click="switchTab(tab.value)"
            >
              <i :class="['bi', tab.icon]" aria-hidden="true"></i>
              {{ tab.label }}
            </button>
          </li>
        </ul>
        <span
          class="scroll-fade__mask scroll-fade__mask--start"
          :class="{ 'is-visible': canScrollStart }"
          aria-hidden="true"
        ></span>
        <span
          class="scroll-fade__mask scroll-fade__mask--end"
          :class="{ 'is-visible': canScrollEnd }"
          aria-hidden="true"
        ></span>
      </div>

      <template v-for="(group, index) in appGroups" :key="index">
        <div v-if="loading || group.length || index === 0" class="home-result-group">
          <AppCardSkeleton v-if="loading" :count="FIRST_BATCH" />

          <div v-else-if="group.length" class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3">
            <div v-for="app in group" :key="app.app_id || app.id" class="col">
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

          <div v-else-if="loadError" class="card fp-panel empty-state text-center p-4" role="status">
            <i class="bi bi-exclamation-triangle empty-icon" aria-hidden="true"></i>
            <p class="mb-1">加载失败，请稍后重试</p>
            <p class="small mb-3">{{ loadError }}</p>
            <button type="button" class="btn btn-outline-primary fp-focus align-self-center" @click="loadApps">
              重试
            </button>
          </div>
          <div v-else class="card fp-panel empty-state text-center p-4" role="status">
            <i class="bi bi-grid-3x3-gap empty-icon" aria-hidden="true"></i>
            <p class="mb-0">该分类下暂无应用</p>
          </div>
        </div>

        <aside v-if="index === 0 && showCollections" class="home-aside" aria-labelledby="home-collections-title">
          <h2 id="home-collections-title" class="home-aside__title h5 fw-semibold">
            <router-link to="/collections" class="home-aside__title-link fp-focus">
              应用集 <i class="bi bi-chevron-right small" aria-hidden="true"></i>
            </router-link>
          </h2>
          <p class="home-aside__intro">按使用场景整理的应用清单。</p>
          <div class="home-aside__list">
            <template v-if="appCollectionsLoading">
              <AppSetCard v-for="n in 4" :key="n" featured />
              <span class="visually-hidden" role="status">正在加载应用集</span>
            </template>
            <AppSetCard
              v-else
              v-for="collection in appCollections"
              :key="collection.id"
              :collection="collection"
              featured
            />
          </div>
        </aside>
      </template>

      <div v-if="loadingMore || (!loading && apps.length && (hasMore || loadError))" class="home-result-group">
        <AppCardSkeleton v-if="loadingMore" :count="PAGE_SIZE" />

        <div v-else class="d-flex flex-column align-items-center py-2">
          <p v-if="loadError" class="mb-2 small text-body-secondary" role="status">{{ loadError }}</p>
          <button
            v-if="loadError"
            type="button"
            class="btn btn-outline-primary fp-focus"
            @click="loadApps"
          >重试</button>
          <button v-else type="button" class="btn btn-outline-primary fp-focus" @click="loadMore">
            加载更多
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.browse-page {
  color: var(--fp-ink);
  gap: 1rem;
}

.browse-mobile-brand {
  min-height: 1.875rem;
}

.browse-mobile-brand .fp-brand-mark {
  inline-size: 1.5rem;
  block-size: 1.5rem;
}

.browse-mobile-brand a {
  color: var(--fp-accent);
  text-decoration: none;
}

.browse-mobile-brand a:hover {
  text-decoration: underline;
}

.browse-intro h1 {
  margin-bottom: 0.625rem;
  font-size: var(--fp-heading-size);
  font-weight: 700;
}

.browse-search {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: min(100%, 42rem);
  min-height: 2.875rem;
  padding-inline: 0.875rem;
  text-align: left;
  color: var(--fp-muted);
  background: var(--fp-surface);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-control-radius);
}

.browse-search:hover,
.browse-search:active {
  color: var(--fp-accent);
  background: var(--fp-surface);
  border-color: var(--fp-accent);
}

.browse-key {
  padding: 0.125rem 0.375rem;
  color: var(--fp-muted);
  background: var(--fp-canvas);
  border: 1px solid var(--fp-border);
  border-radius: 0.25rem;
}

.home-results {
  display: grid;
  align-items: start;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem 1rem;
  margin-top: 0.25rem;
}

.browse-results-title,
.browse-results-tabs {
  grid-column: 1;
  min-width: 0;
}

.browse-tabs {
  gap: 0.25rem;
  padding: 0.125rem;
}

.browse-tabs .nav-link {
  border-radius: var(--fp-control-radius);
  padding: 0.4375rem 0.6875rem;
  font-size: 0.875rem;
}

.browse-tabs .nav-link:focus-visible {
  outline-offset: -2px;
}

.home-result-group {
  grid-column: 1;
  min-width: 0;
}

.home-aside {
  --appset-card-min-height: 3.75rem;
  min-width: 0;
}

.home-aside__title {
  margin: 0 0 0.375rem;
}

.home-aside__intro {
  margin: 0 0 0.75rem;
  color: var(--fp-muted);
  font-size: 0.875rem;
}

.home-aside__title-link {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: inherit;
  text-decoration: none;
}

.home-aside__title-link:hover {
  color: var(--fp-accent);
}

.home-aside__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.empty-state {
  color: var(--fp-muted);
}

.empty-icon {
  font-size: 1.5rem;
  color: var(--fp-accent);
}

@media (max-width: 991.98px) {
  .home-aside__list > :deep(.appset-card:nth-child(n + 3)) {
    display: none;
  }
}

@media (min-width: 992px) {
  .home-results--with-collections {
    --home-card-height: 7.5rem;
    grid-template-columns: minmax(0, 1fr) minmax(12rem, 22%);
  }

  .home-aside {
    --appset-cover-size: clamp(2.875rem, 4vw, 3.75rem);
    --appset-card-min-height: var(--home-card-height);
    display: grid;
    grid-column: 2;
    grid-row: 1 / span 5;
    grid-template-rows: subgrid;
    align-self: stretch;
  }

  .home-aside__title {
    grid-row: 1;
    margin: 0;
  }

  .home-aside__intro {
    grid-row: 2;
    align-self: center;
    margin: 0;
  }

  .home-aside__list {
    grid-row: 3 / -1;
    align-self: start;
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: minmax(var(--home-card-height), auto);
    gap: 1rem;
  }

  .home-results--with-collections .home-result-group :deep(.row .card) {
    min-height: var(--home-card-height);
  }
}

@media (prefers-reduced-motion: reduce) {
  .browse-page :deep(.app-skeleton) {
    animation: none;
  }
}
</style>
