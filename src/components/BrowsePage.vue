<script setup>
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppSetCard from './AppSetCard.vue';
import AppSetIcon from './AppSetIcon.vue';
import CatalogGrid from './CatalogGrid.vue';
import CatalogSegments from './CatalogSegments.vue';
import DailyPickCard from './DailyPickCard.vue';
import LatticeGrid from './LatticeGrid.vue';
import StoreAppIcon from './StoreAppIcon.vue';
import { fetchAppCollections, fetchAppOfTheWeek, fetchCollection, fetchDailyPick } from '../services/api.js';
import { appId, fetchPopularApps, fetchRecommendations, screenshotCandidates, withCatalogMetadata } from '../services/catalog.js';
import { CATEGORY_ICONS, CATEGORY_NAMES } from '../services/categories.js';
import AppIcon from './AppIcon.vue';

defineOptions({ name: 'BrowsePage' });

const route = useRoute();
const router = useRouter();

const tabs = [
  { value: 'hot', label: '热门应用', collection: 'popular' },
  { value: 'trending', label: '飙升应用', collection: 'trending' },
  { value: 'new', label: '最新上架', collection: 'recently-added' },
  { value: 'update', label: '最近更新', collection: 'recently-updated' },
  { value: 'mobile', label: '移动应用', collection: 'mobile' },
  { value: 'domestic', label: '国产应用', collection: 'domestic' },
];

const primaryCategories = ['office', 'graphics', 'development', 'network', 'utility', 'audiovideo'];
const pageSize = 12;
const recommendedSize = 6;
const homeCollectionsLimit = 3;
const activeTab = computed(() => tabs.find(tab => tab.value === route.query.tab) || tabs[0]);
const catalogTabs = tabs.map(tab => ({ ...tab, to: tabTo(tab.value) }));

const apps = ref([]);
const currentPage = ref(0);
const loading = ref(true);
const loadError = ref('');
let loadedTab = '';
let request = 0;

async function loadShelf() {
  if (route.name !== 'browse') return;
  const tab = activeTab.value;
  const rawPage = typeof route.query.page === 'string' ? Number(route.query.page) : 1;
  const targetPage = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const seq = ++request;

  if (tab.value !== loadedTab || targetPage < currentPage.value) {
    loadedTab = tab.value;
    apps.value = [];
    currentPage.value = 0;
  }
  if (targetPage === currentPage.value) {
    loading.value = false;
    loadError.value = '';
    return;
  }

  loading.value = true;
  loadError.value = '';
  try {
    if (tab.value === 'hot') {
      const list = await fetchPopularApps();
      if (seq !== request) return;
      apps.value = list.slice(0, targetPage * pageSize);
      currentPage.value = targetPage;
    } else {
      const known = new Set(apps.value.map(appId));
      for (let page = currentPage.value + 1; page <= targetPage; page++) {
        const list = await fetchCollection(tab.collection, page, pageSize);
        if (seq !== request) return;
        const fresh = list.filter((app) => {
          const id = appId(app);
          if (!id || known.has(id)) return false;
          known.add(id);
          return true;
        });
        apps.value = [...apps.value, ...fresh];
        currentPage.value = page;
        if (list.length < pageSize || !fresh.length) break;
      }
    }
  } catch (error) {
    if (seq === request) loadError.value = error.message || '应用暂时无法加载';
  } finally {
    if (seq === request) loading.value = false;
  }
}

function tabTo(value) {
  return { name: 'browse', query: value === 'hot' ? {} : { tab: value } };
}

watch([activeTab, () => route.query.page], loadShelf, { immediate: true });

const weekly = ref([]);
const weeklyLoading = ref(true);
const featureIndex = ref(0);
const failedShots = ref(new Set());
const feature = computed(() => weekly.value[featureIndex.value]);

const featureTitleTier = computed(() => {
  // 按名称粗略宽度分档：中日韩字符按 2 个单位计，过长时缩小标题字号
  const weight = [...(feature.value?.name || '')].reduce((sum, ch) => sum + (/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 2 : 1), 0);
  if (weight > 28) return 'sm';
  if (weight > 16) return 'md';
  return 'lg';
});

const featureShot = computed(() => {
  const screenshots = feature.value?.screenshots ?? [];
  const shot = screenshots.find(item => item.default) || screenshots[0];
  return screenshotCandidates(shot, 540).find(size => !failedShots.value.has(size.src))?.src || '';
});

const FEATURE_AUTOPLAY_INTERVAL = 5000;
let featureTimer = null;
let isPageActive = true;

function advanceFeature(step) {
  if (weekly.value.length <= 1) return;
  featureIndex.value = (featureIndex.value + step + weekly.value.length) % weekly.value.length;
}

function stopFeatureAutoplay() {
  clearInterval(featureTimer);
  featureTimer = null;
}

function startFeatureAutoplay() {
  stopFeatureAutoplay();
  if (!isPageActive || weekly.value.length <= 1) return;
  featureTimer = setInterval(() => {
    if (document.visibilityState === 'visible') advanceFeature(1);
  }, FEATURE_AUTOPLAY_INTERVAL);
}

function changeFeature(step) {
  advanceFeature(step);
  startFeatureAutoplay();
}

watch(() => weekly.value.length, () => {
  if (featureIndex.value >= weekly.value.length) featureIndex.value = 0;
  startFeatureAutoplay();
});

const dailyPick = ref(null);
const dailyLoading = ref(true);
const collections = ref([]);
const collectionsLoading = ref(true);
const recommendations = ref([]);
const recommendedLoading = ref(true);
const recommendedError = ref(false);

async function loadRecommendations() {
  recommendedLoading.value = true;
  recommendedError.value = false;
  try {
    const list = await fetchRecommendations();
    recommendations.value = await withCatalogMetadata(list.slice(0, recommendedSize));
  } catch {
    recommendedError.value = true;
  } finally {
    recommendedLoading.value = false;
  }
}

onMounted(() => {
  isPageActive = true;
  fetchAppOfTheWeek()
    .then(list => { weekly.value = list.filter(appId); })
    .catch(() => { weekly.value = []; })
    .finally(() => { weeklyLoading.value = false; });
  fetchDailyPick()
    .then(pick => { dailyPick.value = pick; })
    .catch(() => { dailyPick.value = null; })
    .finally(() => { dailyLoading.value = false; });
  fetchAppCollections(homeCollectionsLimit)
    .then(data => { collections.value = (data.list || []).slice(0, homeCollectionsLimit); })
    .catch(() => { collections.value = []; })
    .finally(() => { collectionsLoading.value = false; });
  loadRecommendations();
});

onActivated(() => {
  isPageActive = true;
  startFeatureAutoplay();
});

onDeactivated(() => {
  isPageActive = false;
  stopFeatureAutoplay();
});

onUnmounted(() => {
  isPageActive = false;
  stopFeatureAutoplay();
});
</script>

<template>
  <div class="browse-page">
    <header class="fp-page-head browse-intro">
      <div>
        <h1>发现 Linux 应用</h1>
        <p>浏览用 Flatpak 分发的 Linux 桌面应用。</p>
      </div>
      <RouterLink to="/filter/all" class="fp-section-link fp-focus">
        浏览全部应用 <AppIcon name="arrow-right" aria-hidden="true" />
      </RouterLink>
    </header>

    <section aria-labelledby="editor-title">
      <div class="fp-section-head">
        <h2 id="editor-title">编辑精选</h2>
      </div>

      <div class="editor-board fp-lattice">
        <div
          v-if="weeklyLoading"
          class="editor-lead editor-lead--weekly editor-lead--switchable editor-lead--loading"
          aria-busy="true"
        >
          <div class="editor-lead__link" aria-hidden="true">
            <div class="editor-lead__copy">
              <span class="editor-label">本周精选</span>
              <span class="editor-lead__icon"><StoreAppIcon loading /></span>
              <div class="editor-lead__text">
                <span class="app-skeleton editor-skeleton editor-skeleton--name"></span>
                <p><span class="app-skeleton editor-skeleton editor-skeleton--summary"></span></p>
              </div>
            </div>
            <div class="editor-lead__art editor-lead__art--shot">
              <span class="app-skeleton editor-lead__shot"></span>
              <StoreAppIcon loading />
            </div>
          </div>
          <div class="editor-controls" aria-hidden="true">
            <div class="fp-icon-control"><span class="app-skeleton editor-skeleton--key"></span></div>
            <span><span class="app-skeleton editor-skeleton--index"></span></span>
            <div class="fp-icon-control"><span class="app-skeleton editor-skeleton--key"></span></div>
          </div>
          <span class="visually-hidden" role="status">正在加载本周精选</span>
        </div>

        <div v-else-if="feature" class="editor-lead editor-lead--weekly" :class="{ 'editor-lead--switchable': weekly.length > 1 }">
          <RouterLink
            id="weekly-feature"
            :to="{ name: 'app-detail', params: { appId: appId(feature) } }"
            class="editor-lead__link fp-focus"
          >
            <div class="editor-lead__copy">
              <span class="editor-label">本周精选</span>
              <span class="editor-lead__icon"><StoreAppIcon :icon="feature.icon || ''" /></span>
              <div class="editor-lead__text">
                <h3
                  class="line-clamp-2"
                  :class="`editor-lead__title--${featureTitleTier}`"
                  :title="feature.name || appId(feature)"
                >{{ feature.name || appId(feature) }}</h3>
                <p class="line-clamp-2">{{ feature.summary }}</p>
              </div>
            </div>
            <div class="editor-lead__art" :class="{ 'editor-lead__art--shot': featureShot }">
              <img
                v-if="featureShot"
                :key="featureShot"
                :src="featureShot"
                alt=""
                class="editor-lead__shot"
                decoding="async"
                @error="failedShots.add($event.currentTarget.getAttribute('src'))"
              />
              <StoreAppIcon :icon="feature.icon || ''" />
            </div>
          </RouterLink>

          <div v-if="weekly.length > 1" class="editor-controls" role="group" aria-label="本周精选切换">
            <button
              type="button"
              class="fp-icon-control fp-focus"
              aria-label="上一个精选"
              aria-controls="weekly-feature"
              @click="changeFeature(-1)"
            >
              <AppIcon name="chevron-up" aria-hidden="true" />
            </button>
            <span aria-live="polite" aria-atomic="true">{{ featureIndex + 1 }} / {{ weekly.length }}</span>
            <button
              type="button"
              class="fp-icon-control fp-focus"
              aria-label="下一个精选"
              aria-controls="weekly-feature"
              @click="changeFeature(1)"
            >
              <AppIcon name="chevron-down" aria-hidden="true" />
            </button>
          </div>
        </div>

        <RouterLink
          v-else
          :to="{ name: 'filter', params: { category: 'all' }, query: { scope: 'recommended' } }"
          class="editor-lead editor-lead--fallback fp-focus"
        >
          <div class="editor-lead__copy">
            <span class="editor-label">应用推荐</span>
            <h3>浏览推荐应用</h3>
            <span class="editor-lead__action">查看目录 <AppIcon name="arrow-up-right" aria-hidden="true" /></span>
          </div>
        </RouterLink>

        <div class="editor-side">
          <DailyPickCard v-if="dailyLoading || dailyPick" :pick="dailyPick" :loading="dailyLoading" />
          <div v-if="collectionsLoading" class="editor-topic" aria-busy="true">
            <div class="editor-topic__copy">
              <span class="editor-label">专题应用集</span>
              <h3><span class="app-skeleton editor-skeleton editor-skeleton--topic-name" aria-hidden="true"></span></h3>
              <p><span class="app-skeleton editor-skeleton editor-skeleton--summary" aria-hidden="true"></span></p>
            </div>
            <span class="app-skeleton editor-topic__icon" aria-hidden="true"></span>
            <span class="app-skeleton editor-topic__arrow editor-skeleton--key" aria-hidden="true"></span>
            <span class="visually-hidden" role="status">正在加载专题应用集</span>
          </div>
          <RouterLink
            v-else
            class="editor-topic fp-focus"
            :to="collections[0] ? { name: 'user-collection', params: { id: collections[0].id } } : '/collections'"
          >
            <div class="editor-topic__copy">
              <span class="editor-label">专题应用集</span>
              <h3 class="line-clamp-1">{{ collections[0]?.name || '浏览应用集' }}</h3>
              <p v-if="collections[0]" class="line-clamp-1">
                {{ collections[0].description || `${collections[0].appCount} 个应用` }}
              </p>
            </div>
            <span class="editor-topic__icon">
              <AppSetIcon v-if="collections[0]" :icons="collections[0].icons || []" />
              <AppIcon name="collection" v-else aria-hidden="true" />
            </span>
            <AppIcon name="arrow-up-right" class="editor-topic__arrow" aria-hidden="true" />
          </RouterLink>
        </div>
      </div>
    </section>

    <section aria-labelledby="home-categories-title">
      <div class="fp-section-head">
        <h2 id="home-categories-title">按分类浏览</h2>
      </div>
      <nav class="home-categories fp-lattice fp-lattice--cells" aria-label="常用分类">
        <RouterLink
          v-for="category in primaryCategories"
          :key="category"
          :to="{ name: 'filter', params: { category } }"
          class="home-category fp-cell fp-focus"
        >
          <AppIcon :name="CATEGORY_ICONS[category]" class="home-category__icon" />
          <span>{{ CATEGORY_NAMES[category] }}</span>
          <AppIcon name="chevron-right" class="home-category__arrow" aria-hidden="true" />
        </RouterLink>
      </nav>
    </section>

    <section class="home-catalog" aria-label="应用列表">
      <CatalogSegments class="home-catalog__tabs" :items="catalogTabs" :selected="activeTab.value" label="应用目录" />

      <CatalogGrid
        v-if="apps.length || loading && !loadError"
        :apps="apps"
        :loading="loading && !apps.length"
        :count="pageSize"
      />
      <div v-else-if="!loadError" class="fp-empty fp-lattice" role="status">
        <AppIcon name="grid" aria-hidden="true" />
        <h3>该列表暂无应用</h3>
        <RouterLink to="/filter/all" class="btn btn-outline-primary fp-focus">浏览全部应用</RouterLink>
      </div>

      <div v-if="loadError" class="home-catalog__more">
        <p role="status">{{ loadError }}</p>
        <button type="button" class="fp-key-button fp-focus" @click="loadShelf">重试</button>
      </div>
    </section>

    <section v-if="recommendedLoading || recommendedError || recommendations.length" aria-labelledby="recommended-title">
      <div class="fp-section-head">
        <h2 id="recommended-title">推荐应用</h2>
        <RouterLink to="/filter/all?scope=recommended" class="fp-section-link fp-focus">
          查看推荐目录 <AppIcon name="arrow-right" aria-hidden="true" />
        </RouterLink>
      </div>
      <CatalogGrid
        v-if="!recommendedError"
        :apps="recommendations"
        :loading="recommendedLoading"
        :count="recommendedSize"
      />
      <div v-else class="fp-empty fp-lattice" role="status">
        <p>推荐应用暂时无法加载</p>
        <button type="button" class="btn btn-outline-primary fp-focus" @click="loadRecommendations">重试</button>
      </div>
    </section>

    <section v-if="collectionsLoading || collections.length" aria-labelledby="home-collections-title">
      <div class="fp-section-head">
        <h2 id="home-collections-title">应用集</h2>
        <RouterLink to="/collections" class="fp-section-link fp-focus">
          全部应用集 <AppIcon name="arrow-right" aria-hidden="true" />
        </RouterLink>
      </div>
      <LatticeGrid
        class="collection-grid fp-lattice fp-lattice--cells"
        :items="collectionsLoading ? homeCollectionsLimit : collections.length"
        :aria-busy="collectionsLoading || undefined"
      >
        <template v-if="collectionsLoading">
          <AppSetCard v-for="n in homeCollectionsLimit" :key="n" class="fp-cell" />
          <span class="visually-hidden" role="status">正在加载应用集</span>
        </template>
        <AppSetCard
          v-for="collection in collections"
          v-else
          :key="collection.id"
          :collection="collection"
          class="fp-cell"
        />
      </LatticeGrid>
    </section>
  </div>
</template>

<style scoped>
.browse-page {
  display: flex;
  flex-direction: column;
  gap: clamp(1.625rem, 2.8vw, 2.5rem);
}

.browse-intro {
  padding-bottom: var(--fp-space-3);
  margin-bottom: calc(-1 * var(--fp-space-3));
}

.browse-intro h1 {
  font-size: var(--fp-heading-size);
  letter-spacing: -0.05em;
}

.editor-board {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
}

.editor-lead.editor-lead--switchable {
  --editor-controls-width: 2.5rem;
  padding-inline-end: var(--editor-controls-width);
}

.editor-controls {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  z-index: 1;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto minmax(0, 1fr);
  width: var(--editor-controls-width);
  border-inline-start: 1px solid var(--fp-cell-line);
  color: var(--fp-muted);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  text-align: center;
  white-space: nowrap;
}

.editor-controls > .fp-icon-control {
  width: 100%;
  height: 100%;
  min-height: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  font-size: 0.75rem;
}

.editor-controls > span {
  padding-block: 0.375rem;
  border-block: 1px solid var(--fp-cell-line);
}

.editor-controls > .fp-icon-control:hover {
  background: var(--fp-tint);
}

.editor-controls > .fp-icon-control:active {
  background: var(--fp-pressed);
}

/* PC 端图标在标题/简介左侧；移动端图标在右侧图区里，这里隐藏 */
.editor-lead__icon {
  display: none;
}

/* 标题最多两行、简介固定两行，过长时缩小标题字号；卡片高度由 min-height 兜住，切换精选时不变 */
.editor-lead__text {
  min-width: 0;
}

.editor-lead__text h3.editor-lead__title--md {
  font-size: clamp(1.25rem, 2.5vw, 1.75rem);
}

.editor-lead__text h3.editor-lead__title--sm {
  font-size: clamp(1.125rem, 2.1vw, 1.5rem);
}

.editor-lead__text p {
  min-height: 2.9em;
}

/* PC：左侧为图标和文案，右侧为截图，切换控件贴卡片右边缘 */
@media (min-width: 768px) {
  .editor-lead.editor-lead--weekly {
    --featured-image-width: 52%;
    align-items: stretch;
    /* 标题换到两行时也不撑高卡片 */
    min-height: 13.5rem;
  }

  .editor-lead__link {
    display: flex;
    align-items: stretch;
    gap: 0;
  }

  .editor-lead--weekly .editor-lead__copy {
    flex: 1;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-content: center;
    align-items: center;
    column-gap: 1rem;
  }

  .editor-lead--weekly .editor-lead__copy > .editor-label {
    grid-column: 1 / -1;
  }

  .editor-lead--weekly .editor-lead__copy > .editor-lead__icon {
    display: flex;
    --store-icon-size: clamp(2.75rem, 4vw, 3.625rem);
  }

  /* 无截图时右侧不占位，文字区占满 */
  .editor-lead__art:not(.editor-lead__art--shot) {
    display: none;
  }

  .editor-lead__art--shot {
    flex: 0 0 var(--featured-image-width);
    min-height: 0;
    margin: 0.75rem 0.75rem 0.75rem 0;
    padding: 1px;
    overflow: hidden;
  }

  .editor-lead__art--shot .store-app-icon {
    display: none;
  }

  .editor-lead__shot {
    width: 100%;
    height: 10rem;
    max-width: 21rem;
    max-height: 100%;
    object-fit: contain;
    object-position: center;
    border-radius: var(--fp-panel-radius);
    outline: 1px solid var(--fp-border);
  }
}

@media (min-width: 992px) {
  .editor-lead--weekly {
    --featured-image-width: 56%;
  }
}

.editor-lead {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: var(--fp-space-4);
  min-width: 0;
  min-height: 13.25rem;
  padding: clamp(1.125rem, 2.6vw, 2rem);
  color: var(--fp-ink);
  background: var(--fp-plate);
  text-decoration: none;
  transition: background-color var(--fp-motion);
}

.editor-lead--weekly {
  position: relative;
  display: flex;
}

.editor-lead__link {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  flex: 1;
  align-items: center;
  gap: inherit;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.editor-lead__link::after {
  content: '';
  position: absolute;
  inset: 0;
}

.editor-lead__link:focus-visible {
  outline: none;
}

.editor-lead__link:focus-visible::after {
  outline: 2px solid var(--fp-accent);
  outline-offset: -3px;
}

a.editor-lead:hover,
.editor-lead--weekly:has(.editor-lead__link:hover) {
  color: var(--fp-ink);
  background: color-mix(in srgb, var(--fp-plate) 72%, var(--fp-selection));
}

.editor-lead__copy {
  min-width: 0;
}

.editor-label {
  color: var(--fp-accent);
  font-size: 0.75rem;
  font-weight: 650;
  letter-spacing: 0.06em;
}

.editor-lead h3 {
  margin: 0.375rem 0 0;
  font-size: clamp(1.375rem, 2.85vw, 2.125rem);
  font-weight: 720;
  line-height: 1.17;
  letter-spacing: -0.04em;
  overflow-wrap: anywhere;
}

.editor-lead p,
.editor-topic p {
  margin: 0.375rem 0 0;
  color: var(--fp-muted);
  font-size: 0.875rem;
}

.editor-lead__action {
  display: inline-flex;
  align-items: center;
  gap: var(--fp-space-1);
  margin-top: 1.125rem;
  border-bottom: 1px solid var(--fp-rule);
  padding-bottom: 0.1875rem;
  color: var(--fp-ink);
  font-size: 0.8125rem;
}

:is(a.editor-lead, .editor-lead__link):hover .editor-lead__action {
  color: var(--fp-accent);
  border-color: var(--fp-accent);
}

.editor-lead__art {
  --store-icon-size: clamp(4.5rem, 11vw, 8.125rem);
  position: relative;
  display: grid;
  place-items: center;
  min-width: 0;
}

.editor-lead__art--shot {
  --store-icon-size: clamp(3.125rem, 6vw, 4.25rem);
}

.editor-lead__art--shot .store-app-icon {
  position: absolute;
  inset: auto auto -0.5rem -0.25rem;
}

.editor-lead--loading {
  --bs-secondary-bg: color-mix(in srgb, var(--fp-plate) 72%, var(--fp-rule));
  --bs-tertiary-bg: color-mix(in srgb, var(--fp-plate) 86%, var(--fp-rule));
  pointer-events: none;
}

.editor-skeleton {
  display: inline-block;
  vertical-align: middle;
}

.editor-skeleton--name {
  width: min(85%, 9rem);
  height: 1.75rem;
}

.editor-skeleton--topic-name {
  width: min(80%, 6rem);
  height: 0.875rem;
}

.editor-skeleton--summary {
  width: min(85%, 12rem);
  height: 0.625rem;
}

.editor-skeleton--key {
  width: 0.75rem;
  height: 0.625rem;
}

.editor-skeleton--index {
  display: inline-block;
  width: 1.5rem;
  height: 0.625rem;
  vertical-align: middle;
}

.editor-side {
  display: grid;
  grid-auto-rows: 1fr;
  border-inline-start: 1px solid var(--fp-cell-line);
}

.editor-topic {
  display: flex;
  align-items: center;
  gap: var(--fp-space-2);
  min-height: 6.5rem;
  min-width: 0;
  padding: var(--fp-space-3) var(--fp-card-pad);
  color: var(--fp-ink);
  background: var(--fp-surface);
  text-decoration: none;
  transition: background-color var(--fp-motion);
}

.editor-topic:not(:first-child) {
  border-top: 1px solid var(--fp-cell-line);
}

.editor-topic:only-child {
  grid-column: 1 / -1;
}

a.editor-topic:hover {
  color: var(--fp-ink);
  background: var(--fp-tint);
}

.editor-topic__copy {
  flex: 1;
  min-width: 0;
}

.editor-topic h3 {
  margin: 0.2rem 0 0;
  font-size: 1rem;
  font-weight: 680;
}

.editor-topic p {
  margin-top: 0.25rem;
  font-size: 0.8125rem;
}

.editor-topic__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 3.5rem;
  height: 3.5rem;
  color: var(--fp-accent);
  font-size: 1.5rem;
}

.editor-topic__arrow {
  margin-inline-start: var(--fp-space-1);
  color: var(--fp-muted);
  font-size: 0.875rem;
}

.editor-board :deep(.fp-focus:focus-visible) {
  outline-offset: -3px;
}

.home-categories {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
}

.home-category {
  display: flex;
  align-items: center;
  gap: clamp(0.375rem, 0.8vw, 0.625rem);
  min-height: 3.75rem;
  padding-inline: clamp(0.625rem, 1.35vw, 1.25rem);
  color: var(--fp-ink);
  text-decoration: none;
  font-size: 0.875rem;
  font-weight: 560;
  transition: background-color var(--fp-motion);
}

.home-category:hover {
  color: var(--fp-accent);
  background: var(--fp-tint);
}

.home-category:focus-visible {
  outline-offset: -3px;
}

.home-category__icon {
  color: var(--fp-accent);
  font-size: 1.0625rem;
}

.home-category__arrow {
  margin-inline-start: auto;
  color: var(--fp-muted);
  font-size: 0.6875rem;
}

.home-catalog {
  scroll-margin-block-start: var(--fp-space-3);
  min-width: 0;
}

.home-catalog__tabs {
  margin-block-end: var(--fp-space-2);
}

/* PC：tabs 到卡片的间距与分区小标题一致（24px） */
@media (min-width: 768px) {
  .home-catalog__tabs {
    margin-block-end: var(--fp-space-4);
  }
}

.home-catalog__more {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--fp-space-2);
  padding-top: var(--fp-space-4);
  color: var(--fp-muted);
  font-size: 0.875rem;
}

.home-catalog__more p {
  margin: 0;
}

@media (max-width: 991.98px) {
  .home-categories {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (min-width: 768px) and (max-width: 1043.98px) {
  .editor-board {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767.98px) {
  .editor-board {
    grid-template-columns: minmax(0, 1fr);
  }

  .editor-lead {
    gap: var(--fp-space-3);
    min-height: 11rem;
  }

  .editor-lead.editor-lead--switchable {
    padding-inline-end: calc(var(--editor-controls-width) + var(--fp-space-3));
  }

  .editor-side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border-inline-start: 0;
    border-block-start: 1px solid var(--fp-border);
  }

  .editor-topic:not(:first-child) {
    border-top: 0;
    border-inline-start: 1px solid var(--fp-border);
  }

  /* 移动端隐藏本周精选截图：文字占主宽度，右侧只保留应用图标 */
  .editor-lead--weekly .editor-lead__link {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .editor-lead--weekly .editor-lead__shot {
    display: none;
  }

  .editor-lead--weekly .editor-lead__art {
    --store-icon-size: clamp(4rem, 15vw, 5rem);
  }

  .editor-lead--weekly .editor-lead__art .store-app-icon {
    position: static;
    inset: auto;
  }
}

@media (max-width: 479.98px) {
  .editor-lead {
    min-height: 10rem;
  }

  .editor-side :deep(.daily-pick),
  .editor-topic {
    --store-icon-size: 2.375rem;
    min-height: 5.75rem;
    padding-inline: 0.625rem;
    gap: 0.375rem;
  }

  .editor-topic__icon {
    width: 2.375rem;
    height: 2.375rem;
  }

  .home-category__arrow,
  .editor-side :deep(.daily-pick__arrow),
  .editor-topic__arrow {
    display: none;
  }

  .home-category {
    flex-direction: column;
    justify-content: center;
    font-size: 0.75rem;
  }
}

@media (max-width: 359.98px) {
  .editor-side {
    grid-template-columns: minmax(0, 1fr);
  }

  .editor-topic:not(:first-child) {
    border-inline-start: 0;
    border-block-start: 1px solid var(--fp-border);
  }
}
</style>
