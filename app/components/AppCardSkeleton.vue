<script setup>
import AppCard from './AppCard.vue';

defineProps({
  count: { type: Number, default: 12 },
  compact: { type: Boolean, default: false },
});
</script>

<template>
  <div
    :class="compact ? 'app-card-skeleton--flat' : 'app-grid fp-lattice fp-lattice--cells'"
    aria-busy="true"
  >
    <AppCard
      v-for="n in count"
      :key="n"
      :class="{ 'fp-cell': !compact }"
      :compact="compact"
      title=""
      loading
    />
    <span class="visually-hidden" role="status">正在加载应用</span>
  </div>
</template>

<style scoped>
/* 侧栏的列数由外层列表决定，骨架卡片直接参与同一个网格。 */
.app-card-skeleton--flat {
  display: contents;
}
</style>
