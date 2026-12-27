<script setup>
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import LatticeGrid from './LatticeGrid.vue';
import { firstCategoryLabel } from '../services/categories.js';

const props = defineProps({
  enrich: Boolean,
  apps: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  count: { type: Number, default: 6 },
});

const grid = ref(null);
const metadata = shallowRef(new Map());
const cards = computed(() => props.apps.map(app => {
  const details = metadata.value.get(app.app_id || app.id);
  if (!details) return app;
  return {
    ...app,
    developer_name: app.developer_name || details.developer_name,
    icon: app.icon || details.icon,
    categories: app.categories?.length ? app.categories : details.categories,
  };
}));

// 推荐接口只提供编辑文案。仅补齐进入视野的卡片，复用 Nitro 的无计数详情缓存。
onMounted(() => {
  watch([() => props.apps, () => props.loading, () => props.enrich], ([apps, loading, enrich], _, cleanup) => {
    metadata.value = new Map();
    if (!enrich || loading || !grid.value) return;
    const controller = new AbortController();
    const queue = [];
    let active = 0;
    async function drain() {
      while (queue.length && active < 2 && !controller.signal.aborted) {
        const id = queue.shift();
        active++;
        try {
          const details = await $fetch('/api/public/apps/' + encodeURIComponent(id), {
            signal: controller.signal, retry: 0,
          });
          if (controller.signal.aborted) return;
          metadata.value = new Map(metadata.value).set(id, {
            developer_name: details.developer_name,
            categories: details.categories,
            icon: details.icon || details.icons?.[0]?.url,
          });
        } catch { /* 保留原始推荐文案 */ }
        finally { active--; }
      }
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        queue.push(entry.target.dataset.catalogId);
        drain();
      }
    });
    const missing = new Set(apps.filter(app => !app.developer_name || !app.icon || !app.categories?.length)
      .map(app => app.app_id || app.id));
    for (const node of grid.value.querySelectorAll('[data-catalog-id]')) {
      if (missing.has(node.dataset.catalogId)) observer.observe(node);
    }
    cleanup(() => {
      observer.disconnect();
      controller.abort();
    });
  }, { immediate: true, flush: 'post' });
});
</script>

<template>
  <div ref="grid" class="catalog-grid-wrap" :aria-busy="loading || undefined">
    <AppCardSkeleton v-if="loading" :count="count" />
    <LatticeGrid v-else class="app-grid fp-lattice fp-lattice--cells" :items="apps.length">
      <AppCard
        v-for="app in cards"
        :data-catalog-id="enrich ? app.app_id || app.id : undefined"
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
