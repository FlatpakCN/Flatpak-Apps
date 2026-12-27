<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import AppSetCard from './AppSetCard.vue';
import CatalogSegments from './CatalogSegments.vue';
import LatticeGrid from './LatticeGrid.vue';
import AppIcon from './AppIcon.vue';

defineOptions({ name: 'AppSetsPage' });

const props = defineProps({
  collectionsData: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
});
const emit = defineEmits(['retry']);

const route = useRoute();
const sort = computed(() => route.query.sort === 'hot' ? 'hot' : 'new');
const sortOptions = [
  { value: 'new', label: '最新更新', to: { name: 'collections' } },
  { value: 'hot', label: '最受欢迎', to: { name: 'collections', query: { sort: 'hot' } } },
];
const collections = computed(() => props.collectionsData || []);
</script>

<template>
  <div class="app-sets-page app-page">
    <header class="fp-page-head">
      <div>
        <h1>应用集</h1>
        <p>浏览用户整理分享的应用集。</p>
      </div>
      <CatalogSegments :items="sortOptions" :selected="sort" label="应用集排序" />
    </header>

    <div v-if="error" class="fp-lattice fp-empty" role="alert">
      <AppIcon name="exclamation-circle" aria-hidden="true" />
      <h2>应用集加载失败</h2>
      <p>{{ error }}</p>
      <button type="button" class="btn btn-outline theme-primary fp-focus" @click="emit('retry')">重试</button>
    </div>

    <div v-else-if="!loading && collections.length === 0" class="fp-lattice fp-empty" role="status">
      <AppIcon name="collection" aria-hidden="true" />
      <h2>还没有可展示的应用集</h2>
      <RouterLink to="/me?tab=collections" class="btn btn-outline theme-primary fp-focus">管理我的应用集</RouterLink>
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
