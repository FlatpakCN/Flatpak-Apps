<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CatalogGrid from './CatalogGrid.vue';
import CatalogSegments from './CatalogSegments.vue';
import Pagination from './Pagination.vue';
import { fetchCategories } from '../services/api.js';
import { fetchCatalogPage } from '../services/catalog.js';
import config from '../services/config.js';
import { CATALOG_TAGS, CATEGORY_ICONS, CATEGORY_NAMES, SUBCATEGORIES } from '../services/categories.js';
import { setPageMeta } from '../services/meta.js';
import AppIcon from './AppIcon.vue';

defineOptions({ name: 'FilterPage' });

const route = useRoute();
const router = useRouter();
const pageSize = 42;
const number = new Intl.NumberFormat('zh-CN');
const alternateSorts = [
  ['popular', '热门优先'],
  ['created', '最新上架'],
  ['updated', '最近更新'],
];
const catalog = ref({ list: [], total: 0, page: 1, pageSize });
const loading = ref(true);
const error = ref('');
const categoryNav = ref(null);
/** 分类页不展示的分类 */
const HIDDEN_CATEGORIES = new Set(['healthfitness']);
const categories = ref(Object.keys(CATEGORY_NAMES).filter(name => name !== 'all' && !HIDDEN_CATEGORIES.has(name)));

const category = computed(() => typeof route.params.category === 'string'
  ? route.params.category.toLowerCase() || 'all'
  : 'all');
const categoryName = computed(() => CATEGORY_NAMES[category.value] || category.value);
const subcategories = computed(() => SUBCATEGORIES[category.value] || []);
const tags = computed(() => CATALOG_TAGS[category.value] || []);
const subcategory = computed(() => subcategories.value.some(([value]) => value === route.query.subcategory)
  ? route.query.subcategory
  : '');
const tag = computed(() => typeof route.query.keyword_tag === 'string' ? route.query.keyword_tag.trim() : '');
const scope = computed(() => route.query.scope === 'recommended' ? 'recommended' : 'all');
const sorts = computed(() => scope.value === 'recommended'
  ? [['default', '推荐顺序'], ...alternateSorts, ['name', '按名称']]
  : [['default', '按名称'], ...alternateSorts]);
const sort = computed(() => sorts.value.some(([value]) => value === route.query.sort) ? route.query.sort : 'default');
const page = computed(() => {
  const value = Number(route.query.page);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
});

const totalPages = computed(() => Math.ceil(catalog.value.total / (catalog.value.pageSize || pageSize)));
const hasFilters = computed(() => !!(subcategory.value || tag.value || scope.value !== 'all' || sort.value !== 'default'));
const hasCustomTag = computed(() => tag.value && !tags.value.some(([value]) => value === tag.value));
const requestKey = computed(() => route.name === 'filter'
  ? JSON.stringify([category.value, subcategory.value, tag.value, scope.value, sort.value, page.value, config.apiBase])
  : '');

function toFilter(patch = {}) {
  const state = {
    category: category.value, subcategory: subcategory.value, keyword_tag: tag.value, scope: scope.value,
    sort: sort.value, page: 1, ...patch,
  };
  const query = {};
  if (state.subcategory) query.subcategory = state.subcategory;
  if (state.keyword_tag) query.keyword_tag = state.keyword_tag;
  if (state.scope !== 'all') query.scope = state.scope;
  if (state.sort !== 'default') query.sort = state.sort;
  if (state.page > 1) query.page = state.page;
  return { name: 'filter', params: { category: state.category }, query };
}

function categoryTo(value) {
  return toFilter({ category: value, subcategory: '', keyword_tag: '' });
}

const scopeItems = computed(() => [
  { value: 'all', label: '全部应用', to: toFilter({ scope: 'all' }) },
  { value: 'recommended', label: '推荐应用', to: toFilter({ scope: 'recommended' }) },
]);
const resetTo = computed(() => ({ name: 'filter', params: { category: category.value } }));
const pageTo = value => toFilter({ page: value });

let request = 0;
let renderedKey = '';

async function loadCatalog(force = false) {
  const key = requestKey.value;
  if (!key || !force && key === renderedKey) return;

  const seq = ++request;
  loading.value = true;
  error.value = '';
  try {
    const data = await fetchCatalogPage({
      category: category.value === 'all' ? '' : category.value,
      subcategory: subcategory.value,
      keyword_tag: tag.value,
      scope: scope.value,
      sort: sort.value,
      page: page.value,
      pageSize,
    });
    if (seq !== request || key !== requestKey.value) return;
    const maxPage = Math.max(1, Math.ceil(data.total / (data.pageSize || pageSize)));
    if (page.value > maxPage) {
      router.replace(pageTo(maxPage));
      return;
    }
    catalog.value = data;
    renderedKey = key;
  } catch (cause) {
    if (seq !== request || key !== requestKey.value) return;
    error.value = cause.message || '读取应用目录失败';
    catalog.value = { list: [], total: 0, page: 1, pageSize };
  } finally {
    if (seq === request) loading.value = false;
  }
}

watch(requestKey, (key) => {
  if (!key) {
    if (loading.value) {
      ++request;
      loading.value = false;
    }
    return;
  }
  if (key !== renderedKey) {
    renderedKey = '';
    loadCatalog();
  }
}, { immediate: true });

watch([category, tag, page, () => catalog.value.total], () => {
  if (route.name !== 'filter') return;
  const pageSuffix = page.value > 1 ? ` - 第 ${page.value} 页` : '';
  const title = tag.value ? `「${tag.value}」标签` : categoryName.value;
  const descBase = tag.value ? `Flatpak「${tag.value}」标签下的应用列表` : `${categoryName.value} 分类下的 Flatpak 应用列表`;
  const count = catalog.value.total ? `，共 ${catalog.value.total} 款` : '';
  setPageMeta({
    title: `${title}${pageSuffix} - Flatpak Apps - Linux 应用商店`,
    description: `${descBase}${count}，可在 Flatpak Apps 中查看详情并安装。`,
    path: `/filter/${category.value}`,
  });
}, { immediate: true, flush: 'post' });

function revealActiveCategory() {
  if (!window.matchMedia('(max-width: 899.98px)').matches) return;
  const nav = categoryNav.value;
  const active = nav?.querySelector('[aria-current="page"]');
  if (nav && active) nav.scrollLeft = active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.clientWidth) / 2;
}

watch(category, () => nextTick(revealActiveCategory));

onMounted(() => {
  fetchCategories()
    .then((list) => {
      if (list.length) {
        categories.value = [...new Set(list.map(value => value.toLowerCase()))]
          .filter(value => value !== 'all' && !HIDDEN_CATEGORIES.has(value));
      }
    })
    .catch(() => {});
  revealActiveCategory();
});
</script>

<template>
  <div class="category-page app-page">
    <div class="category-layout">
      <aside class="category-index">
        <div class="fp-section-head">
          <h2>应用类别</h2>
        </div>
        <div class="fp-lattice">
          <nav ref="categoryNav" class="category-index__links" aria-label="一级应用分类">
            <RouterLink
              v-for="item in ['all', ...categories]"
              :key="item"
              :to="categoryTo(item)"
              class="fp-focus"
              :class="{ 'is-active': category === item }"
              :aria-current="category === item ? 'page' : undefined"
            >
              <AppIcon :name="CATEGORY_ICONS[item] || 'bi-box-seam'" />
              <span>{{ CATEGORY_NAMES[item] || item }}</span>
              <AppIcon name="chevron-right" class="category-index__arrow" aria-hidden="true" />
            </RouterLink>
          </nav>
        </div>
      </aside>

      <section class="category-results" aria-labelledby="category-results-title">
        <header class="category-results__head">
          <div class="category-results__heading">
            <h1 id="category-results-title" tabindex="-1">{{ categoryName }}</h1>
            <p class="category-results__count" role="status">
              <template v-if="loading">
                <span class="app-skeleton catalog-count-skeleton" aria-hidden="true"></span>
                <span class="visually-hidden">正在加载应用数量</span>
              </template>
              <template v-else>{{ error ? '加载失败' : `${number.format(catalog.total)} 个应用` }}</template>
            </p>
          </div>
          <div class="category-results__controls">
            <CatalogSegments :items="scopeItems" :selected="scope" label="应用范围" />
            <div class="catalog-sort">
              <label for="catalog-sort-order">排序</label>
              <select id="catalog-sort-order" class="form-select fp-focus" :value="sort" @change="router.push(toFilter({ sort: $event.target.value }))">
                <option v-for="[value, label] in sorts" :key="value" :value="value">{{ label }}</option>
              </select>
            </div>
          </div>
        </header>

        <div v-if="subcategories.length || tags.length || hasFilters" class="category-filters fp-lattice" aria-label="筛选条件">
          <div v-if="subcategories.length" class="catalog-facet">
            <span class="catalog-facet__label">子分类</span>
            <div class="catalog-facet__options">
              <RouterLink
                v-for="[value, label] in subcategories"
                :key="value"
                :to="toFilter({ subcategory: value === subcategory ? '' : value })"
                class="catalog-chip fp-focus"
                :class="{ 'is-active': subcategory === value }"
                :aria-current="subcategory === value ? 'true' : 'false'"
                :aria-label="subcategory === value ? `取消子分类 ${label}` : label"
              >{{ label }} <AppIcon name="x" v-if="subcategory === value" aria-hidden="true" /></RouterLink>
            </div>
          </div>

          <div v-if="tags.length || tag" class="catalog-facet">
            <span class="catalog-facet__label">标签</span>
            <div class="catalog-facet__options">
              <RouterLink
                v-for="[value, label] in tags"
                :key="value"
                :to="toFilter({ keyword_tag: value === tag ? '' : value })"
                class="catalog-chip fp-focus"
                :class="{ 'is-active': tag === value }"
                :aria-current="tag === value ? 'true' : 'false'"
                :aria-label="tag === value ? `取消标签 ${label}` : label"
              >{{ label }} <AppIcon name="x" v-if="tag === value" aria-hidden="true" /></RouterLink>
              <RouterLink
                v-if="hasCustomTag"
                :to="toFilter({ keyword_tag: '' })"
                class="catalog-chip fp-focus is-active"
                aria-current="true"
                :aria-label="`取消标签 ${tag}`"
              >{{ tag }} <AppIcon name="x" aria-hidden="true" /></RouterLink>
            </div>
          </div>

          <RouterLink v-if="hasFilters" :to="resetTo" class="fp-section-link fp-focus category-filters__reset">
            <AppIcon name="arrow-counterclockwise" aria-hidden="true" /> 重置筛选
          </RouterLink>
        </div>

        <div v-if="error" class="fp-empty fp-lattice" role="alert">
          <AppIcon name="exclamation-circle" aria-hidden="true" />
          <h3>应用目录加载失败</h3>
          <p>{{ error }}</p>
          <button type="button" class="btn btn-outline-primary fp-focus" @click="loadCatalog(true)">重试</button>
        </div>
        <CatalogGrid v-else-if="loading || catalog.list.length" :apps="catalog.list" :loading="loading" :count="pageSize" />
        <div v-else class="fp-empty fp-lattice" role="status">
          <AppIcon name="grid" aria-hidden="true" />
          <h3>该条件下暂无应用</h3>
          <RouterLink
            v-if="hasFilters || category !== 'all'"
            :to="hasFilters ? resetTo : '/filter/all'"
            class="btn btn-outline-primary fp-focus"
          >{{ hasFilters ? '重置筛选' : '查看全部应用' }}</RouterLink>
        </div>

      </section>

      <Pagination
        class="category-pager"
        :page="catalog.page"
        :total-pages="totalPages"
        :loading="loading"
        :page-to="pageTo"
        @update:page="router.push(pageTo($event))"
      />
    </div>
  </div>
</template>

<style scoped>
.category-page {
  gap: var(--fp-space-4);
}

.category-layout {
  --category-head-height: calc(2.125rem + 2px);
  /* 与 .app-content 的上内边距一致，滚动时停在初始位置 */
  --category-sticky-top: clamp(1.75rem, 3.3vw, 3rem);
  display: grid;
  grid-template-columns: 11.75rem minmax(0, 1fr) 3.5rem;
  align-items: start;
  gap: clamp(1.25rem, 2.3vw, 2.125rem);
}

/* 分页在右侧一列内垂直居中悬浮（4rem 为分页自身高度的一半） */
@media (min-width: 768px) {
  .category-layout > .category-pager {
    align-self: start;
    top: calc((100dvh - var(--fp-nav-height)) / 2 - 4rem);
    bottom: auto;
  }
}

.category-index {
  display: flex;
  flex-direction: column;
  gap: var(--fp-space-2);
  position: sticky;
  top: var(--category-sticky-top);
}

.category-index .fp-section-head {
  align-items: flex-end;
  min-height: var(--category-head-height);
  margin-bottom: 0;
}

/* 小节标题字号比页面大标题小，视觉上会偏低：整体上移补齐顶部间距 */
.category-index .fp-section-head,
.category-results__head {
  margin-block-start: calc(-1 * 0.875rem);
}

.category-index__links {
  display: flex;
  flex-direction: column;
  max-height: calc(
    100dvh - var(--fp-nav-height) - var(--category-sticky-top)
    - var(--category-head-height) - var(--fp-space-2) - var(--fp-space-3)
  );
  overflow: auto;
  scrollbar-width: thin;
}

.category-index__links a {
  display: flex;
  align-items: center;
  gap: var(--fp-space-2);
  min-height: 2.625rem;
  padding: 0.4rem 0.875rem;
  color: var(--fp-ink);
  font-size: 0.875rem;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color var(--fp-motion);
}

.category-index__links a + a {
  border-top: 1px solid var(--fp-guide);
}

.category-index__links a:hover {
  background: var(--fp-tint);
}

.category-index__links a.is-active {
  font-weight: 650;
  box-shadow: inset 2px 0 var(--fp-accent);
  background: var(--fp-tint);
}

.category-index__links a .app-icon {
  color: var(--fp-accent);
  font-size: 0.9375rem;
}

.category-index__links a:focus-visible,
.catalog-facet a:focus-visible {
  outline-offset: -2px;
}

.category-index__links .category-index__arrow {
  margin-inline-start: auto;
  color: var(--fp-muted);
  font-size: 0.625rem;
}

.category-results {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.category-results > * + * {
  margin-top: var(--fp-space-3);
}

.category-results > .category-results__head + * {
  margin-top: var(--fp-space-2);
}

.category-results__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: var(--fp-space-2);
  min-height: var(--category-head-height);
}

.category-results__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--fp-space-2);
  min-width: 0;
}

.category-results__head h1 {
  margin: 0;
  color: var(--fp-ink);
  font-size: 1.1875rem;
  font-weight: 680;
  letter-spacing: -0.025em;
  overflow-wrap: anywhere;
}

.category-results__count {
  margin: 0;
  color: var(--fp-muted);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.category-results__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--fp-space-2);
}

.catalog-sort {
  display: flex;
  align-items: center;
  gap: var(--fp-space-1);
  font-size: 0.8125rem;
  color: var(--fp-muted);
}

.catalog-sort select {
  height: calc(2.125rem + 2px);
  max-width: 10rem;
  border-color: var(--fp-rule);
  padding-top: 0.25rem;
  padding-bottom: 0.25rem;
  font-size: inherit;
}

.catalog-sort label {
  flex: none;
  white-space: nowrap;
}

.category-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  padding: 0.15rem var(--fp-space-3);
}

.catalog-facet {
  display: flex;
  flex: 1 1 100%;
  align-items: baseline;
  gap: var(--fp-space-2);
  min-width: 0;
  padding-block: 0.65rem;
}

.catalog-facet + .catalog-facet {
  border-top: 1px solid var(--fp-guide);
}

.catalog-facet__label {
  flex: none;
  min-width: 2.75rem;
  color: var(--fp-muted);
  font-size: 0.75rem;
  font-weight: 650;
}

.catalog-facet__options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
}

.catalog-chip {
  align-items: center;
  display: inline-flex;
  gap: 0.25rem;
  min-height: 1.875rem;
  max-width: 100%;
  padding: 0.2rem 0.55rem;
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-control-radius);
  color: var(--fp-muted);
  font-size: 0.8125rem;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.catalog-chip:hover {
  color: var(--fp-accent);
  border-color: var(--fp-rule);
}

.catalog-chip.is-active {
  color: var(--fp-ink);
  background: var(--fp-selection);
  border-color: var(--fp-rule);
  box-shadow: inset 0 1px 2px color-mix(in srgb, var(--fp-ink) 12%, transparent);
}

.category-filters__reset {
  margin-left: auto;
}

@media (max-width: 899.98px) {
  .category-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .category-index {
    position: relative;
    top: 0;
  }

  .category-index__links {
    flex-direction: row;
  }

  .category-index__links a + a {
    border-top: 0;
    border-inline-start: 1px solid var(--fp-guide);
  }

  .category-index__links a.is-active {
    box-shadow: inset 0 -2px var(--fp-accent);
  }

  .category-index__arrow {
    display: none;
  }
}

/* PC：标题到内容/列表的间距与右侧推荐应用一致（space-4） */
@media (min-width: 768px) {
  .category-index {
    gap: var(--fp-space-4);
  }

  .category-results > .category-results__head + * {
    margin-top: var(--fp-space-4);
  }
}
</style>
