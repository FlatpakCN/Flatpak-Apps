<script setup>
import { ref, watch, onMounted, onActivated } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Carousel from './Carousel.vue';
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import AppSetIcon from './AppSetIcon.vue';
import DailyPickCard from './DailyPickCard.vue';
import { fetchCollection, fetchDailyPick, fetchAppCollections } from '../services/api.js';
import { useHorizontalScrollHint } from '../composables/useHorizontalScrollHint.js';
import { firstCategoryLabel } from '../services/categories.js';
import { saveScrollPosition, getScrollPosition, getMainContentEl } from '../services/scrollMemory.js';

// keep-alive 按组件名缓存（App.vue 的 router-view include），从详情页返回时保留列表与滚动位置
defineOptions({ name: 'BrowsePage' });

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

const PAGE_SIZE = 12; // 3 列 × 4 行

const activeTab = ref('hot');
const apps = ref([]);
const currentPage = ref(1);
const loading = ref(true);
const loadingMore = ref(false);
/** 收藏集加载失败时的提示（与「暂无应用」区分开，避免误导排查方向） */
const loadError = ref('');

function hasMore() {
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

async function loadApps(page, append = false) {
  if (page === 1) {
    loading.value = true;
  } else {
    loadingMore.value = true;
  }
  if (page === 1) loadError.value = '';
  try {
    const list = await fetchCollection(TYPE_MAP[activeTab.value], page, PAGE_SIZE);

    // 等待新加载的图标全部下载完再渲染
    if (list.length > 0) {
      await preloadIcons(list);
    }

    if (append) {
      apps.value = [...apps.value, ...list];
    } else {
      apps.value = list;
    }
    currentPage.value = page;
  } catch (e) {
    console.error('获取收藏集失败', e);
    loadError.value = e?.message || '请求失败';
    if (!append) apps.value = [];
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

function switchTab(tab) {
  if (tab === activeTab.value) return;
  // 只写 URL，由路由监听统一驱动加载（默认标签不写参数，保持首页地址干净）
  router.push({ query: tab === 'hot' ? {} : { tab } });
}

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
  const qTab = TYPE_MAP[route.query.tab] ? route.query.tab : 'hot';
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
  if (apps.value.length === 0) loading.value = true;
  else loadingMore.value = true;
  try {
    for (let p = start; p <= end; p++) {
      const list = await fetchCollection(TYPE_MAP[activeTab.value], p, PAGE_SIZE);
      if (list.length > 0) await preloadIcons(list);
      apps.value = [...apps.value, ...list];
      currentPage.value = p;
      if (list.length < PAGE_SIZE) break;
    }
  } catch (e) {
    console.error('获取收藏集失败', e);
    loadError.value = e?.message || '请求失败';
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

// 路由变化统一驱动数据加载（标签切换 / 加载更多 / 前进后退都走这里）；
// 离开首页的导航不处理（组件即将卸载，别再发请求）
watch(() => route.fullPath, () => {
  if (route.path !== '/') return;
  syncFromRoute();
});

// 轮播图幻灯片（接口不可用时的兜底数据，颜色会由组件统一提亮为浅色调）
const carouselSlides = [
  {
    title: '浏览已安装的应用',
    desc: '查看系统中所有 Flatpak 应用',
    color: '#667eea',
  },
  {
    title: '发现新应用',
    desc: '从 Flathub 探索成千上万的 Flatpak 应用',
    color: '#f5576c',
  },
  {
    title: '一键管理',
    desc: '安装、更新、卸载，轻松搞定',
    color: '#4facfe',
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

async function loadAppCollections() {
  try {
    const data = await fetchAppCollections(10);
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
    <!-- 轮播 + 每日应用（桌面端并排，窄屏上下排列） -->
    <div class="home-hero">
      <div class="home-hero__main">
        <Carousel :slides="carouselSlides" />
      </div>
      <div v-if="dailyLoading || dailyPick" class="home-hero__aside">
        <DailyPickCard
          :pick="dailyPick"
          :loading="dailyLoading"
        />
      </div>
    </div>

    <!-- 左列：tabs + 应用列表（宽屏时与应用集专区并排） -->
    <div class="home-body">
      <div class="home-list">
      <!-- 横向滚动标签：被遮挡时两侧渐隐（虚化） -->
      <div class="scroll-fade">
      <ul
        ref="tabsEl"
        class="nav nav-pills flex-nowrap overflow-auto browse-tabs"
        @scroll.passive="updateScrollHint"
      >
        <li v-for="tab in TABS" :key="tab.value" class="nav-item">
          <button
            type="button"
            class="nav-link text-nowrap d-flex align-items-center gap-2"
            :class="{ active: activeTab === tab.value }"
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

    <!-- 加载中用骨架屏占位，保持与加载完成后一致的高度，避免切换标签时页面跳动 -->
    <AppCardSkeleton v-if="loading" :count="PAGE_SIZE" />

    <template v-else>
      <!-- 加载失败：区别于「暂无应用」，并提供重试 -->
      <div v-if="loadError && apps.length === 0" class="empty-state text-center py-5">
        <i class="bi bi-exclamation-triangle empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-1">加载失败，请稍后重试</p>
        <p class="small mb-3">{{ loadError }}</p>
        <button type="button" class="btn btn-outline-primary btn-sm" @click="loadApps(1)">
          重试
        </button>
      </div>

      <div v-else-if="apps.length === 0" class="empty-state text-center py-5">
        <i class="bi bi-grid-3x3-gap empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-0">该分类下暂无应用</p>
      </div>

      <div v-else class="row row-cols-1 row-cols-md-2 row-cols-xl-3 row-cols-xxl-3 g-3">
        <div
          v-for="app in apps"
          :key="app.app_id || app.id"
          class="col"
        >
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

      <!-- 加载更多：用骨架卡片占位，高度与真实卡片一致 -->
      <AppCardSkeleton v-if="loadingMore" :count="PAGE_SIZE" />

      <div v-else-if="hasMore()" class="d-flex justify-content-center py-3">
        <button type="button" class="btn btn-outline-primary" @click="loadMore">
          加载更多
        </button>
      </div>
    </template>
      </div>

      <!-- 应用集专区：宽屏在应用列表右侧纵向排列（与应用详情右侧栏布局一致），窄屏掉到列表下方 -->
      <aside v-if="appCollectionsLoading || appCollections.length > 0" class="home-aside">
        <h2 class="h6 fw-semibold home-aside__title">应用集</h2>
        <div class="home-aside__list">
          <div v-if="appCollectionsLoading" class="text-body-secondary small">
            <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>加载中...
          </div>
          <router-link
            v-else
            v-for="collection in appCollections"
            :key="collection.id"
            class="appset-card"
            :to="{ name: 'user-collection', params: { id: collection.id } }"
          >
            <span class="appset-card__icon flex-shrink-0">
              <AppSetIcon :icons="collection.icons || []" />
            </span>
            <span class="appset-card__text">
              <span class="appset-card__name line-clamp-1">{{ collection.name }}</span>
              <span class="appset-card__meta line-clamp-1">{{ collection.appCount }} 个应用 · by {{ collection.owner.displayName }}</span>
            </span>
            <i class="bi bi-chevron-right appset-card__go" aria-hidden="true"></i>
          </router-link>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
/* 首页首屏：左轮播 + 右每日应用 */
.home-hero {
  display: flex;
  align-items: stretch;
  gap: 1rem;
}

.home-hero__main {
  flex: 1;
  min-width: 0;
}

.home-hero__aside {
  flex: 0 0 18rem;
  display: flex;
}

/* 平板：保持同一行，每日应用收窄一些，给轮播留出宽度 */
@media (max-width: 991.98px) {
  .home-hero__aside {
    flex-basis: 15rem;
  }
}

/* 手机：仍然并排，每日应用占 45% */
@media (max-width: 767.98px) {
  .home-hero {
    gap: 0.75rem;
  }

  .home-hero__aside {
    flex: 0 0 45%;
  }
}

/* 窄屏（<540px）：改为上下两栏，每日应用放到轮播下方并占满宽度 */
@media (max-width: 539.98px) {
  .home-hero {
    flex-direction: column;
  }

  .home-hero__aside {
    flex: none;
  }
}

.browse-tabs {
  gap: 0.5rem;
}

/* 应用集专区容器：窄屏专区排在列表下方；宽屏与列表并排（与应用详情右栏布局一致）。
   注意专区只包「列表 + 专区」两栏，hero 不参与 row 布局——否则轮播内容的
   最小宽度会把整页撑出横向滚动条 */
.home-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

/* 左列：tabs + 应用列表（沿用 .app-page 的纵向 1rem 间距） */
.home-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  flex: 1 1 auto;
  min-width: 0;
}
/* 专区标题：行高与 tabs 的 nav-link（.5rem×2 padding + 1.5rem 行高）一致，
   使「应用集」标题与「热门应用」 pills 居中同行 */
.home-aside__title {
  line-height: 2.5rem;
  margin-bottom: 0.5rem;
}

/* 专区列表：侧栏 18rem 内单列；窄屏专区掉到列表下方后按最小列宽自动多列 */
.home-aside__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
  gap: 0.5rem;
}

/* 应用集卡片：与 AppCard 同款质感 */
.appset-card {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.5rem 0.625rem;
  background: var(--bs-body-bg);
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
  text-decoration: none;
  color: inherit;
  transition: background-color 0.15s ease-in-out;
}

.appset-card:hover {
  background-color: var(--bs-tertiary-bg);
}

.appset-card__icon {
  width: 2.5rem;
  height: 2.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 0.5rem;
  color: var(--app-primary);
  font-size: 1.2rem;
  overflow: hidden;
}

.appset-card__icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.appset-card__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.appset-card__name {
  font-weight: 500;
  font-size: 0.9rem;
  line-height: 1.35;
}

.appset-card__meta {
  font-size: 0.75rem;
  color: var(--bs-secondary-color);
  line-height: 1.35;
}

.appset-card__go {
  color: var(--bs-secondary-color);
  font-size: 1rem;
}

/* 宽屏：应用列表与应用集专区并排，布局与应用详情右侧栏一致 */
@media (min-width: 992px) {
  .home-body {
    flex-direction: row;
    align-items: flex-start;
  }

  .home-aside {
    flex: 0 0 18rem;
  }
}

.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 3rem;
  opacity: 0.4;
}
</style>
