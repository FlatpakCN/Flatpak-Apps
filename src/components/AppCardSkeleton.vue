<script setup>
/**
 * 应用卡片骨架屏
 *
 * 尺寸与 AppCard 保持一致（图标 3rem、标题 1 行、摘要 2 行），
 * 因此加载时的页面高度与加载完成后基本一致，切换选项卡时不会出现高度塌陷与跳动。
 */
defineProps({
  count: { type: Number, default: 12 },
});
</script>

<template>
  <div class="row row-cols-1 row-cols-md-2 row-cols-xl-3 row-cols-xxl-3 g-3" aria-busy="true">
    <div v-for="n in count" :key="n" class="col">
      <div class="card h-100">
        <div class="card-body d-flex align-items-center gap-3">
          <div class="app-skeleton skeleton-icon flex-shrink-0"></div>
          <div class="app-skeleton-text flex-grow-1">
            <div class="app-skeleton skeleton-line" style="width: 55%"></div>
            <div class="app-skeleton skeleton-line-sm mt-1" style="width: 90%"></div>
            <div class="app-skeleton skeleton-line-xs mt-1" style="width: 45%"></div>
          </div>
        </div>
      </div>
    </div>
    <span class="visually-hidden">加载中...</span>
  </div>
</template>

<style scoped>
/* 与 AppCard 同款阴影与边框处理，加载前后观感一致 */
.card {
  border: 0;
  box-shadow: var(--app-shadow);
}

.skeleton-icon {
  width: 3rem;
  height: 3rem;
  border-radius: 0.75rem;
}

/* 与 AppCard 的「标题 1 行 + 摘要 2 行 + 信息行」等高 */
.app-skeleton-text {
  min-height: 5.3rem;
}

.skeleton-line {
  height: 1rem;
}

.skeleton-line-sm {
  height: 0.875rem;
}

/* 信息行：与 .app-card__meta（0.75rem / 行高 1.4）一致 */
.skeleton-line-xs {
  height: 1.05rem;
}
</style>
