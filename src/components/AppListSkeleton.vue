<script setup>
/**
 * 单列列表骨架屏（管理页的应用 / 远程仓库列表使用）
 *
 * 行高与真实卡片一致，避免加载时页面高度塌陷导致跳动。
 * 观感对齐管理页真实卡片：无边框、圆角、常驻阴影，末行为徽章占位。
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
          <!-- 名称（.app-name 1rem / 行高 1.4）与 ID（0.75rem）占位 -->
          <div class="app-skeleton skeleton-line"></div>
          <div class="app-skeleton skeleton-line-xs mt-1"></div>
          <!-- 徽章行：与真实卡片 app-meta 徽章同高（0.9375rem 文本 + 上下 padding） -->
          <div class="skeleton-badge-row d-flex gap-1 mt-1">
            <div class="app-skeleton skeleton-badge"></div>
            <div class="app-skeleton skeleton-badge"></div>
            <div class="app-skeleton skeleton-badge skeleton-badge--sm"></div>
          </div>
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

/* 卡片观感对齐管理页真实列表卡片：无边框、圆角、常驻阴影 */
.card {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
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

.card--compact .skeleton-badge-row {
  display: none;
}

.skeleton-icon {
  width: 3rem;
  height: 3rem;
  border-radius: 0.75rem;
}

/* 管理页卡片是单行徽章 + 文本三行，行高与真实元素对齐（不再用 min-height 硬撑） */
.app-skeleton-text {
  min-height: 0;
}

/* 名称行：与 .app-name（1rem / 1.4）一致 */
.skeleton-line {
  height: 1.4rem;
}

/* ID 行：与 .app-id-text（0.75rem / 1.5 Bootstrap 默认）一致 */
.skeleton-line-xs {
  height: 1.125rem;
}

/* 紧凑版保留原有两行结构 */
.card--compact .skeleton-line {
  height: 1rem;
}

.card--compact .skeleton-line-xs {
  height: 0.875rem;
}

/* 徽章行：与真实卡片 app-meta 徽章同高（Bootstrap badge 文本 0.9375rem + 上下 0.35em padding） */
.skeleton-badge {
  width: 4rem;
  height: 1.5rem;
  border-radius: 50rem;
}

.skeleton-badge--sm {
  width: 2.75rem;
}
</style>
