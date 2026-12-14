<script setup>
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import LatticeGrid from './LatticeGrid.vue';
import { firstCategoryLabel } from '../services/categories.js';

defineProps({
  apps: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  count: { type: Number, default: 6 },
});
</script>

<template>
  <div class="catalog-grid-wrap" :aria-busy="loading || undefined">
    <AppCardSkeleton v-if="loading" :count="count" />
    <LatticeGrid v-else class="app-grid fp-lattice fp-lattice--cells" :items="apps.length">
      <AppCard
        v-for="app in apps"
        :key="app.app_id || app.id"
        class="fp-cell"
        :app-id="app.app_id || app.id || ''"
        :icon="app.icon || ''"
        :title="app.name || app.app_id || app.id || ''"
        :desc="app.summary || ''"
        :recommended="!!app.is_recommended"
        :developer="app.developer_name || ''"
        :category="firstCategoryLabel(app)"
      />
    </LatticeGrid>
  </div>
</template>
