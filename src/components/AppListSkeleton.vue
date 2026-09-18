<script setup>
/**
 * 单列列表骨架屏（管理页的应用 / 远程仓库列表使用）
 *
 * 行高与真实卡片一致，避免加载时页面高度塌陷导致跳动。
 */
defineProps({
  count: { type: Number, default: 4 },
  /** 紧凑版：与 AppCard 的 compact 变体对齐 */
  compact: { type: Boolean, default: false },
  /** 扁平化：根节点不生成盒子，骨架卡片直接参与父级的网格布局（详情页侧栏使用） */
  flat: { type: Boolean, default: false },
});
</script>

<template>
  <div :class="flat ? 'skeleton-list--flat' : 'd-flex flex-column gap-2'" aria-busy="true">
    <div v-for="n in count" :key="n" class="card" :class="{ 'card--compact': compact }">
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
/* 扁平化：自身不生成盒子，让内部骨架卡片成为父容器的直接网格项 */
.skeleton-list--flat {
  display: contents;
}

/* 紧凑版：与 AppCard compact 的内边距、图标尺寸一致 */
.card--compact .card-body {
  padding: 0.5rem 0.75rem;
  gap: 0.625rem;
}

.card--compact .skeleton-icon {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.5rem;
}

.card--compact .app-skeleton-text {
  min-height: 0;
}

.card--compact .skeleton-line-sm:nth-of-type(3),
.card--compact .app-skeleton-text > :nth-child(3) {
  display: none;
}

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
