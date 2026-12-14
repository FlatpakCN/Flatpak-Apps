<script setup>
import { computed, nextTick, onActivated, onDeactivated, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CatalogGrid from './CatalogGrid.vue';
import CatalogSearchForm from './CatalogSearchForm.vue';
import Pagination from './Pagination.vue';
import { fetchCategories, fetchSearch } from '../services/api.js';
import { fetchPopularApps, rankSearchMatches } from '../services/catalog.js';
import config from '../services/config.js';
import { CATEGORY_NAMES } from '../services/categories.js';
import { alert } from '../services/dialog.js';
import { getMainContentEl, getScrollPosition } from '../services/scrollMemory.js';
import { matchSensitiveWord } from '../services/sensitiveWords.js';
import AppIcon from './AppIcon.vue';

defineOptions({ name: 'SearchPage' });

const route = useRoute();
const router = useRouter();
const pageSize = 42;
const number = new Intl.NumberFormat('zh-CN');
const historyKey = 'flatpak-search-history';
const searchForm = ref(null);
const draft = ref('');
const content = ref({ list: [], total: 0, page: 1, pageSize });
const categories = ref(Object.keys(CATEGORY_NAMES).filter(value => value !== 'all'));
const loading = ref(false);
const error = ref('');
const popular = ref([]);
const popularLoading = ref(true);
const history = ref(readHistory());

const submitted = computed(() => typeof route.query.keyword === 'string' ? route.query.keyword.trim() : '');
const category = computed(() => typeof route.query.category === 'string' ? route.query.category.toLowerCase() : '');
const page = computed(() => {
  const value = Number(route.query.page);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
});
const totalPages = computed(() => Math.ceil(content.value.total / (content.value.pageSize || pageSize)));
const categoryOptions = computed(() => category.value && !categories.value.includes(category.value)
  ? [...categories.value, category.value]
  : categories.value);
const requestKey = computed(() => route.name === 'search'
  ? JSON.stringify([submitted.value, category.value, page.value, config.apiBase])
  : '');

const hotSearches = computed(() => {
  const names = popular.value.map(app => app.name).filter(name => name && name.length <= 32);
  return [...new Set([...names, 'Firefox', '微信', '图像', '笔记', '终端', '视频'])].slice(0, 6);
});

function readHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(historyKey) || '[]');
    if (Array.isArray(saved)) return saved.filter(value => typeof value === 'string' && value.trim()).slice(0, 8);
  } catch { /* 受限的浏览环境仍允许搜索 */ }
  return [];
}

function saveHistory(terms) {
  history.value = terms;
  try { localStorage.setItem(historyKey, JSON.stringify(terms)); } catch { /* 会话内仍保留记录 */ }
}

function remember(term) {
  if (history.value[0] === term) return;
  saveHistory([term, ...history.value.filter(value => value.toLowerCase() !== term.toLowerCase())].slice(0, 8));
}

let lastComplianceKeyword = '';
let renderedKey = '';
let controller;

function notifyCompliance(term) {
  if (term === lastComplianceKeyword || !matchSensitiveWord(term)) return;
  lastComplianceKeyword = term;
  alert({
    headline: '温馨提示',
    description: '您搜索的内容涉及敏感词。根据国家相关法律法规，请自觉遵守法律法规，文明上网，合理使用搜索功能。',
  });
}

function searchTo(term, inCategory = '', pageNumber = 1) {
  const query = {};
  if (term) query.keyword = term;
  if (term && inCategory) query.category = inCategory;
  if (pageNumber > 1) query.page = pageNumber;
  return { name: 'search', query };
}

const pageTo = pageNumber => searchTo(submitted.value, category.value, pageNumber);

async function loadResults() {
  const key = requestKey.value;
  const term = submitted.value;
  const requestedPage = page.value;
  controller?.abort();
  controller = null;
  error.value = '';
  if (!key || !term) {
    loading.value = false;
    content.value = { list: [], total: 0, page: 1, pageSize };
    return;
  }

  const nextRequest = new AbortController();
  controller = nextRequest;
  loading.value = true;
  try {
    const data = await fetchSearch({
      keyword: term,
      category: category.value,
      page: requestedPage,
      pageSize,
    }, { signal: nextRequest.signal });
    if (nextRequest.signal.aborted || key !== requestKey.value) return;
    const maxPage = Math.max(1, Math.ceil(data.total / (data.pageSize || pageSize)));
    if (requestedPage > maxPage) {
      router.replace(pageTo(maxPage));
      return;
    }
    content.value = { ...data, list: rankSearchMatches(data.list || [], term) };
    renderedKey = key;
  } catch (cause) {
    if (nextRequest.signal.aborted || key !== requestKey.value) return;
    error.value = cause.message || '搜索暂时不可用';
    content.value = { list: [], total: 0, page: 1, pageSize };
  } finally {
    if (controller === nextRequest) {
      loading.value = false;
      controller = null;
    }
  }
}

watch(requestKey, (key) => {
  if (!key) {
    controller?.abort();
    return;
  }
  draft.value = submitted.value;
  if (submitted.value) {
    remember(submitted.value);
    notifyCompliance(submitted.value);
  }
  if (key === renderedKey) return;
  renderedKey = '';
  loadResults();
}, { immediate: true });

function submitSearch(term) {
  if (!term) return;
  draft.value = term;
  const target = searchTo(term, term === submitted.value ? category.value : '');
  if (router.resolve(target).fullPath === route.fullPath) loadResults();
  else router.push(target);
}

function clearSearch() {
  draft.value = '';
  searchForm.value?.resetSuggestions();
  router.replace(searchTo(''));
  nextTick(() => searchForm.value?.focus());
}

onMounted(() => {
  fetchCategories()
    .then((list) => {
      if (list.length) categories.value = [...new Set(list.map(value => value.toLowerCase()))].filter(value => value !== 'all');
    })
    .catch(() => {});
  fetchPopularApps()
    .then(list => { popular.value = list.slice(0, 6); })
    .catch(() => { popular.value = []; })
    .finally(() => { popularLoading.value = false; });
  if (!submitted.value && window.matchMedia('(pointer: fine)').matches) searchForm.value?.focus();
});

onActivated(() => {
  const el = getMainContentEl();
  if (el) el.scrollTop = getScrollPosition(route.fullPath);
});

onDeactivated(() => searchForm.value?.resetSuggestions());
</script>

<template>
  <div class="store-search app-page">
    <header class="fp-page-head">
      <div><h1>搜索应用</h1></div>
    </header>

    <CatalogSearchForm
      ref="searchForm"
      v-model="draft"
      :submitted="submitted"
      @search="submitSearch"
      @clear="clearSearch"
    />

    <template v-if="!submitted">
      <section class="search-index fp-lattice" aria-label="搜索记录与热门搜索">
        <div class="search-index__part">
          <div class="search-index__head">
            <h2>最近搜索</h2>
            <button v-if="history.length" type="button" class="fp-section-link fp-focus search-clear-history" @click="saveHistory([])">
              <AppIcon name="trash3" aria-hidden="true" /> 清空记录
            </button>
          </div>
          <div v-if="history.length" class="search-terms">
            <button
              v-for="term in history"
              :key="term"
              type="button"
              class="fp-key-button fp-focus"
              @click="submitSearch(term)"
            ><AppIcon name="clock-history" aria-hidden="true" /> {{ term }}</button>
          </div>
          <p v-else class="search-index__empty">暂无搜索记录</p>
        </div>
        <div class="search-index__part">
          <div class="search-index__head"><h2>热门搜索</h2></div>
          <div class="search-terms">
            <button
              v-for="term in hotSearches"
              :key="term"
              type="button"
              class="fp-key-button fp-focus"
              @click="submitSearch(term)"
            >{{ term }}</button>
          </div>
        </div>
      </section>

      <section v-if="popularLoading || popular.length" aria-labelledby="search-popular-title">
        <div class="fp-section-head">
          <h2 id="search-popular-title">热门应用</h2>
          <RouterLink to="/filter/all?sort=popular" class="fp-section-link fp-focus">
            浏览热门应用 <AppIcon name="arrow-right" aria-hidden="true" />
          </RouterLink>
        </div>
        <CatalogGrid :apps="popular" :loading="popularLoading" :count="6" />
      </section>
    </template>

    <section v-else class="search-results" aria-labelledby="search-results-title">
      <header class="search-results__header">
        <div>
          <h2 id="search-results-title">搜索结果</h2>
          <p v-if="!error" role="status">
            「{{ submitted }}」 ·
            <template v-if="loading">
              <span class="app-skeleton catalog-count-skeleton" aria-hidden="true"></span>
              <span class="visually-hidden">正在搜索应用</span>
            </template>
            <template v-else>{{ number.format(content.total) }} 个应用</template>
          </p>
        </div>
        <div class="search-results__category">
          <label for="search-result-category">分类</label>
          <select
            id="search-result-category"
            class="form-select fp-focus"
            :value="category"
            @change="router.push(searchTo(submitted, $event.target.value))"
          >
            <option value="">全部分类</option>
            <option v-for="value in categoryOptions" :key="value" :value="value">{{ CATEGORY_NAMES[value] || value }}</option>
          </select>
        </div>
      </header>

      <div v-if="error" class="fp-empty fp-lattice" role="alert">
        <AppIcon name="exclamation-circle" aria-hidden="true" />
        <h3>搜索暂时不可用</h3>
        <p>{{ error }}</p>
        <button type="button" class="btn btn-outline-primary fp-focus" @click="loadResults">重试</button>
      </div>
      <CatalogGrid v-else-if="loading || content.list.length" :apps="content.list" :loading="loading" :count="pageSize" />
      <div v-else class="fp-empty fp-lattice" role="status">
        <AppIcon name="search" aria-hidden="true" />
        <h3>没有找到匹配的应用</h3>
        <p>{{ category ? '可以查看其他分类，或试试不同的关键词。' : '试试应用的原名，或使用更短的关键词。' }}</p>
        <RouterLink
          v-if="category"
          :to="searchTo(submitted)"
          class="btn btn-outline-primary fp-focus"
        >查看全部分类</RouterLink>
        <button v-else type="button" class="btn btn-outline-primary fp-focus" @click="clearSearch">清空并重新搜索</button>
      </div>

      <Pagination
        class="search-pager"
        :page="content.page"
        :total-pages="totalPages"
        :loading="loading"
        :page-to="pageTo"
        @update:page="router.push(pageTo($event))"
      />
    </section>
  </div>
</template>

<style scoped>
.store-search {
  gap: var(--fp-space-4);
}

.search-index {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-bottom: var(--fp-space-2);
}

.search-index__part {
  min-width: 0;
  padding: var(--fp-space-3) var(--fp-card-pad) var(--fp-space-4);
}

.search-index__part + .search-index__part {
  border-inline-start: 1px solid var(--fp-border);
}

.search-index__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--fp-space-2);
  min-height: 2.125rem;
  margin-bottom: var(--fp-space-2);
}

.search-index__head h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 680;
}

.search-clear-history {
  padding-inline: 0;
  border: 0;
  background: transparent;
}

.search-index__empty {
  margin: 0;
  color: var(--fp-muted);
  font-size: 0.875rem;
}

.search-terms {
  display: flex;
  flex-wrap: wrap;
  gap: var(--fp-space-1);
  min-width: 0;
}

.search-terms button {
  font-size: 0.8125rem;
  text-align: start;
  overflow-wrap: anywhere;
  max-width: 100%;
  border-color: var(--fp-border);
}

.search-terms button .app-icon {
  flex: none;
  color: var(--fp-muted);
}

.search-results {
  display: flex;
  flex-direction: column;
  gap: var(--fp-space-3);
}

/* PC：结果占主列，分页独占右侧一列；只有一页时该列仍占位，避免布局跳动 */
@media (min-width: 768px) {
  .search-results {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 3.5rem;
    align-items: start;
    gap: var(--fp-space-3) clamp(1.25rem, 2.3vw, 2.125rem);
  }

  .search-results > * {
    grid-column: 1;
  }

  /* 分页在右侧一列内垂直居中悬浮（4rem 为分页自身高度的一半） */
  .search-results > .search-pager {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: start;
    top: calc((100dvh - var(--fp-nav-height)) / 2 - 4rem);
    bottom: auto;
  }
}

.search-results__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--fp-space-3);
}

.search-results__header h2 {
  margin: 0;
  font-size: 1.375rem;
  font-weight: 700;
}

.search-results__header p {
  margin: 0.25rem 0 0;
  color: var(--fp-muted);
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

.search-results__header > div {
  min-width: 0;
}

.search-results__category {
  display: flex;
  align-items: center;
  gap: var(--fp-space-1);
  color: var(--fp-muted);
  font-size: 0.8125rem;
}

.search-results__category label {
  flex: none;
}

.search-results__category select {
  border-color: var(--fp-rule);
  font-size: inherit;
}

@media (max-width: 599.98px) {
  .search-index {
    grid-template-columns: minmax(0, 1fr);
  }

  .search-index__part + .search-index__part {
    border-inline-start: 0;
    border-block-start: 1px solid var(--fp-border);
  }
}
</style>
