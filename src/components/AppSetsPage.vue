<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import AppSetCard from './AppSetCard.vue';
import CatalogSegments from './CatalogSegments.vue';
import LatticeGrid from './LatticeGrid.vue';
import { fetchAppCollections } from '../services/api.js';
import AppIcon from './AppIcon.vue';

const route = useRoute();
const sort = computed(() => route.query.sort === 'hot' ? 'hot' : 'new');
const sortOptions = [
  { value: 'new', label: '最新更新', to: { name: 'collections' } },
  { value: 'hot', label: '最受欢迎', to: { name: 'collections', query: { sort: 'hot' } } },
];
const collections = ref([]);
const loading = ref(true);
const error = ref('');
let request = 0;

async function load() {
  const seq = ++request;
  loading.value = true;
  error.value = '';
  try {
    const data = await fetchAppCollections(100, '', sort.value);
    if (seq === request) collections.value = data.list || [];
  } catch (cause) {
    if (seq === request) error.value = cause.message || '加载应用集失败';
  } finally {
    if (seq === request) loading.value = false;
  }
}

watch(sort, load, { immediate: true });
</script>

<template>
  <div class="app-sets-page app-page">
    <header class="fp-page-head">
      <div>
        <h1>应用集</h1>
        <p>浏览社区按使用场景整理的应用清单。</p>
      </div>
      <CatalogSegments :items="sortOptions" :selected="sort" label="应用集排序" />
    </header>

    <div v-if="error" class="fp-lattice fp-empty" role="alert">
      <AppIcon name="exclamation-circle" aria-hidden="true" />
      <h2>应用集加载失败</h2>
      <p>{{ error }}</p>
      <button type="button" class="btn btn-outline-primary fp-focus" @click="load">重试</button>
    </div>

    <div v-else-if="!loading && collections.length === 0" class="fp-lattice fp-empty" role="status">
      <AppIcon name="collection" aria-hidden="true" />
      <h2>还没有可展示的应用集</h2>
      <RouterLink to="/me?tab=collections" class="btn btn-outline-primary fp-focus">管理我的应用集</RouterLink>
    </div>

    <LatticeGrid v-else class="collection-grid fp-lattice fp-lattice--cells" :items="collections.length" :aria-busy="loading || undefined">
      <template v-if="loading">
        <AppSetCard v-for="item in Math.min(collections.length || 6, 6)" :key="item" class="fp-cell" />
        <span class="visually-hidden" role="status">正在加载应用集</span>
      </template>
      <AppSetCard
        v-else
        v-for="collection in collections"
        :key="collection.id"
        :collection="collection"
        class="fp-cell"
      />
    </LatticeGrid>
  </div>
</template>

<style scoped>
.app-sets-page {
  gap: var(--fp-space-4);
}
</style>
