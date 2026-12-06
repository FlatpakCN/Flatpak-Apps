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
import { saveScrollPosition, getScrollPosition, getMainContentEl } from '../services/scrollMemory.js';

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

/** 无分页数据的 tab：访问统计排行（hot）一次性返回 */
const NO_PAGINATION_TABS = new Set(['hot']);

const PAGE_SIZE = 12; // 3 列 × 4 行
const FIRST_BATCH = 6; // 在两列和三列的布局里都能排满

const activeTab = ref('hot');
const apps = ref([]);
const appGroups = computed(() => [apps.value.slice(0, FIRST_BATCH), apps.value.slice(FIRST_BATCH)]);
const currentPage = ref(1);
const loading = ref(true);
const loadingMore = ref(false);
/** 收藏集加载失败时的提示（与「暂无应用」区分开，避免误导排查方向） */
const loadError = ref('');

function hasMore() {
  // 无分页数据的 tab（访问统计排行、自建应用列表）：只有恰好填满整数页时才显示"加载更多"，
  // 且加载后不会再有新数据（无分页分支直接返回），避免无意义的按钮闪现
  if (NO_PAGINATION_TABS.has(activeTab.value)) {
    return false;
  }
  return apps.value.length % PAGE_SIZE === 0 && apps.value.length > 0;
}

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

// 请求序号守卫：快速切 tab 时两个加载并发，旧 tab 的响应晚到会覆盖新 tab 的列表
// （标签高亮与内容不一致），写入前校验序号
let loadSeq = 0;

async function loadApps(page, append = false) {
  const current = ++loadSeq;
  if (page === 1) {
    loading.value = true;
  } else {
    loadingMore.value = true;
  }
  loadError.value = '';
  try {
    let list;
    // 热门：用本站访问统计排行（第 1 页），接口无数据时回退收藏集；
    // 飙升：直接用原收藏集接口（/collection/trending）
    if (activeTab.value === 'hot') {
      if (append) {
        // 排行无分页，无更多数据
        currentPage.value = page;
        return;
      }
      try {
        const ranked = await fetchRankedApps('hot', 24);
        list = (ranked.list || []).map((a) => ({ ...a, app_id: a.app_id || a.id }));
      } catch (e) {
        console.warn('访问统计排行不可用，回退收藏集', e?.message);
        list = null;
      }
    }
    if (!list) {
      list = await fetchCollection(TYPE_MAP[activeTab.value], page, PAGE_SIZE);
    }

    // 等待新加载的图标全部下载完再渲染
    if (list.length > 0) {
      await preloadIcons(list);
    }

    if (current !== loadSeq) return; // 已切到其它 tab，丢弃本次结果
    if (append) {
      apps.value = [...apps.value, ...list];
    } else {
      apps.value = list;
    }
    currentPage.value = page;
  } catch (e) {
    console.error('获取收藏集失败', e);
    if (current !== loadSeq) return;
    loadError.value = e?.message || '请求失败';
    if (!append) apps.value = [];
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
  if (loading.value || loadingMore.value || !hasMore()) return;
  router.push({ query: { ...route.query, page: currentPage.value + 1 } });
}

/**
 * 从 URL 同步状态并加载数据（与 FilterPage 相同的模式：操作只改路由，这里统一消费）。
 * 支持：切换标签、加载更多、浏览器前进/后退、直接打开带 ?tab/?page 的链接。
 * @param {boolean} [force] 首次挂载时为 true，即使页码与当前一致也要加载
 */
function syncFromRoute(force = false) {
  const qTab = TAB_VALUES.has(route.query.tab) ? route.query.tab : 'hot';
  const qPage = Math.max(1, parseInt(route.query.page, 10) || 1);

  // 换了标签：一律重置列表，再按目标页加载
  if (qTab !== activeTab.value) {
    activeTab.value = qTab;
    apps.value = [];
    currentPage.value = 1;
    if (qPage > 1) loadRange(1, qPage);
    else loadApps(1);
    return;
  }

  // 页码一致且非首次挂载：无需处理
  if (!force && qPage === currentPage.value) return;
  if (force && qPage === currentPage.value && apps.value.length > 0) return;

  if (qPage < currentPage.value) {
    // 后退到更早的页：清空后从第 1 页重建到目标页
    apps.value = [];
    currentPage.value = 1;
    if (qPage > 1) loadRange(1, qPage);
    else loadApps(1);
  } else if (qPage === currentPage.value + 1 && apps.value.length > 0) {
    // 前进一页：走加载更多（追加）
    loadApps(qPage, true);
  } else {
    // 首次挂载直接带 page、或跨页前进：从第 1 页顺序补齐到目标页，保证列表连续
    loadRange(1, qPage);
  }
}

/**
 * 顺序加载 [start, end] 区间的页并追加（跨页补齐用）。
 * 列表为空时显示整屏骨架，否则显示加载更多骨架；某页不满一页则提前结束。
 */
async function loadRange(start, end) {
  const current = ++loadSeq;
  loadError.value = '';
  if (apps.value.length === 0) loading.value = true;
  else loadingMore.value = true;
  try {
    // 无分页数据的 tab（热门访问统计排行）：只加载第 1 页
    if (NO_PAGINATION_TABS.has(activeTab.value)) {
      try {
        const ranked = await fetchRankedApps('hot', 24);
        const list = (ranked.list || []).map((a) => ({ ...a, app_id: a.app_id || a.id }));
        if (list.length > 0) await preloadIcons(list);
        if (current !== loadSeq) return;
        apps.value = list;
        currentPage.value = 1;
      } catch (e) {
        console.warn('访问统计排行不可用，回退收藏集', e?.message);
        const list = await fetchCollection(TYPE_MAP[activeTab.value], 1, PAGE_SIZE);
        if (list.length > 0) await preloadIcons(list);
        if (current !== loadSeq) return;
        apps.value = list;
        currentPage.value = 1;
      }
      return;
    }
    for (let p = start; p <= end; p++) {
      const list = await fetchCollection(TYPE_MAP[activeTab.value], p, PAGE_SIZE);
      if (list.length > 0) await preloadIcons(list);
      if (current !== loadSeq) return;
      apps.value = [...apps.value, ...list];
      currentPage.value = p;
      if (list.length < PAGE_SIZE) break;
    }
  } catch (e) {
    console.error('获取收藏集失败', e);
    if (current !== loadSeq) return;
    loadError.value = e?.message || '请求失败';
  } finally {
    if (current === loadSeq) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

// 路由变化统一驱动数据加载（标签切换 / 加载更多 / 前进后退都走这里）；
// 离开首页的导航不处理（组件即将卸载，别再发请求）
watch(() => route.fullPath, () => {
  if (route.path !== '/') return;
  syncFromRoute();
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
  syncFromRoute(true);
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
            <button type="button" class="btn btn-outline-primary fp-focus align-self-center" @click="loadApps(1)">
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

      <div v-if="loadingMore || (!loading && apps.length && (hasMore() || loadError))" class="home-result-group">
        <AppCardSkeleton v-if="loadingMore" :count="PAGE_SIZE" />

        <div v-else class="d-flex flex-column align-items-center py-2">
          <p v-if="loadError" class="mb-2 small text-body-secondary" role="status">{{ loadError }}</p>
          <button
            v-if="loadError"
            type="button"
            class="btn btn-outline-primary fp-focus"
            @click="loadApps(currentPage + 1, true)"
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
