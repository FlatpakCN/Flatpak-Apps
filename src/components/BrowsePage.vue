<script setup>
import { ref, watch, onMounted, onActivated } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Carousel from './Carousel.vue';
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import AppSetCard from './AppSetCard.vue';
import DailyPickCard from './DailyPickCard.vue';
import { fetchCollection, fetchDailyPick, fetchAppCollections, fetchRankedApps, fetchBuilderApps, builderIconUrl } from '../services/api.js';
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
  { value: 'builder', label: '自建应用', icon: 'bi-hammer' },
];

/** 全部合法 tab 值（builder 不在 TYPE_MAP：它不是收藏集，数据源为构建流水线接口） */
const TAB_VALUES = new Set(TABS.map((t) => t.value));

/** 无分页数据的 tab：访问统计排行（hot/trending）与自建应用列表（builder），一次性返回 */
const NO_PAGINATION_TABS = new Set(['hot', 'trending', 'builder']);

/** 自建应用条目 → AppCard 展示字段（与普通应用卡片同结构：名称/简介/开发者/分类/推荐，
 *  图标取流水线上传的静态资源）。name/summary/developer/categories/is_recommended
 *  均来自后端合并的库内字段（管理员在字段弹窗里保存），未填写时名称回退包名。
 *  版本/架构/格式不在卡片展示，由应用详情页的构建信息徽标呈现 */
function mapBuilderApp(b) {
  return {
    app_id: b.app_id,
    name: b.name,
    summary: b.summary || '',
    icon: builderIconUrl(b),
    developer_name: b.developer_name || '',
    categories: b.categories || [],
    is_recommended: !!b.is_recommended,
    is_builder: true,
  };
}

const PAGE_SIZE = 12; // 3 列 × 4 行

const activeTab = ref('hot');
const apps = ref([]);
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
  if (page === 1) loadError.value = '';
  try {
    let list;
    // 热门 / 飙升：优先用本站访问统计排行（第 1 页），接口无数据时回退原收藏集
    if (activeTab.value === 'hot' || activeTab.value === 'trending') {
      if (append) {
        // 排行无分页，无更多数据
        currentPage.value = page;
        return;
      }
      try {
        const ranked = await fetchRankedApps(activeTab.value, 24);
        list = (ranked.list || []).map((a) => ({ ...a, app_id: a.app_id || a.id }));
      } catch (e) {
        console.warn('访问统计排行不可用，回退收藏集', e?.message);
        list = null;
      }
    } else if (activeTab.value === 'builder') {
      // 自建应用：构建流水线接口一次性返回，无分页
      if (append) {
        currentPage.value = page;
        return;
      }
      list = (await fetchBuilderApps()).map(mapBuilderApp);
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
  if (apps.value.length === 0) loading.value = true;
  else loadingMore.value = true;
  try {
    // 无分页数据的 tab（访问统计排行、自建应用）：只加载第 1 页
    if (NO_PAGINATION_TABS.has(activeTab.value)) {
      if (activeTab.value === 'builder') {
        const list = (await fetchBuilderApps()).map(mapBuilderApp);
        if (list.length > 0) await preloadIcons(list);
        if (current !== loadSeq) return;
        apps.value = list;
        currentPage.value = 1;
        return;
      }
      try {
        const ranked = await fetchRankedApps(activeTab.value, 24);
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
        <p class="mb-0">
          {{ activeTab === 'builder' ? '暂无自建应用，构建完成并通过测试后会显示在这里' : '该分类下暂无应用' }}
        </p>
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
        <!-- 标题整行是指向应用集列表页的链接，右箭头引导 -->
        <router-link to="/collections" class="home-aside__title-link">
          <h2 class="h6 fw-semibold home-aside__title mb-0">应用集</h2>
          <i class="bi bi-chevron-right home-aside__title-arrow" aria-hidden="true"></i>
        </router-link>
        <div class="home-aside__list">
          <!-- 加载骨架：与应用集卡片同构（2×2 封面位 + 名称 + 元信息） -->
          <template v-if="appCollectionsLoading">
            <div v-for="n in 4" :key="n" class="card appset-skel" aria-hidden="true">
              <div class="card-body d-flex align-items-center gap-3">
                <div class="app-skeleton appset-skel__icon flex-shrink-0"></div>
                <div class="flex-grow-1">
                  <div class="app-skeleton appset-skel__line" style="width: 55%"></div>
                  <div class="app-skeleton appset-skel__sub mt-1" style="width: 40%"></div>
                </div>
              </div>
            </div>
            <span class="visually-hidden">加载中...</span>
          </template>
          <AppSetCard v-else v-for="collection in appCollections" :key="collection.id" :collection="collection" />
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
/* 专区标题链接：整行（文字 + 右箭头）可点，进应用集列表页。
   行高与 tabs 的 nav-link（.5rem×2 padding + 1.5rem 行高）一致，
   margin 与左侧列表的 .home-list 间距（1rem）一致——首张应用集卡片与左侧首张应用卡片顶边齐平 */
.home-aside__title-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  line-height: 2.5rem;
  margin-bottom: 1rem;
  text-decoration: none;
  color: inherit;
}

.home-aside__title {
  margin-bottom: 0;
}

.home-aside__title-arrow {
  color: var(--bs-secondary-color);
  font-size: 1rem;
  transition: color 0.15s ease-in-out, transform 0.15s ease-in-out;
}

.home-aside__title-link:hover .home-aside__title-arrow {
  color: var(--app-primary);
  transform: translateX(0.125rem);
}

/* 专区列表：侧栏 18rem 内单列；窄屏专区掉到列表下方后按最小列宽自动多列 */
.home-aside__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
  gap: 0.5rem;
}

/* 应用集卡片：与 AppCard 同款质感 */
/* 应用集加载骨架：与 AppSetCard 同款质感 */
.appset-skel {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

.appset-skel__icon {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.5rem;
}

.appset-skel__line {
  height: 0.9rem;
}

.appset-skel__sub {
  height: 0.75rem;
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
