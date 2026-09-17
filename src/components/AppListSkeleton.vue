<script setup>
/**
 * 单列列表骨架屏（管理页的应用 / 远程仓库列表使用）
 *
 * 行高与真实卡片一致，避免加载时页面高度塌陷导致跳动。
 */
defineProps({
  count: { type: Number, default: 4 },
});
</script>

<template>
  <div class="d-flex flex-column gap-2" aria-busy="true">
    <div v-for="n in count" :key="n" class="card">
      <div class="card-body d-flex align-items-center gap-3">
        <div class="app-skeleton skeleton-icon flex-shrink-0"></div>
        <div class="app-skeleton-text flex-grow-1">
          <div class="app-skeleton skeleton-line" style="width: 40%"></div>
          <div class="app-skeleton skeleton-line-sm mt-1" style="width: 65%"></div>
          <div class="app-skeleton skeleton-line-sm mt-1" style="width: 50%"></div>
        </div>
      </div>
    </div>
    <span class="visually-hidden">加载中...</span>
  </div>
</template>

<style scoped>
.skeleton-icon {
  width: 3rem;
  height: 3rem;
  border-radius: 0.75rem;
}

.app-skeleton-text {
  min-height: 4.1rem;
}

.skeleton-line {
  height: 1rem;
}

.skeleton-line-sm {
  height: 0.875rem;
}
</style>
