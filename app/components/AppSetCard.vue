<script setup>
/**
 * 应用集卡片：封面（2×2 组合图标）+ 名称 + 简介 + 元信息，点击进应用集详情页。
 * 样式与 AppCard 对齐，首页、应用集列表页、详情页与「我的」共用；
 * 省略 collection 时显示等高骨架。
 */
import AppSetIcon from './AppSetIcon.vue';

defineProps({
  /** 应用集对象：{ id, name, description?, appCount, icons, owner: { displayName } } */
  collection: { type: Object, default: null },
});
</script>

<template>
  <article class="appset-card" :class="{ 'appset-card--clickable': collection }">
    <component
      :is="collection ? 'RouterLink' : 'div'"
      class="appset-card__body"
      :to="collection ? { name: 'user-collection', params: { id: collection.id } } : undefined"
      :aria-label="collection ? `查看 ${collection.name}` : undefined"
      :aria-hidden="collection ? undefined : true"
    >
      <span class="appset-card__icon flex-shrink-0" :class="{ 'app-skeleton': !collection }">
        <AppSetIcon v-if="collection" :icons="collection.icons || []" />
      </span>
      <span class="appset-card__text">
        <template v-if="collection">
          <span class="appset-card__name line-clamp-1" :title="collection.name">{{ collection.name }}</span>
          <span class="appset-card__desc line-clamp-2" :title="collection.description">{{ collection.description }}</span>
          <span class="appset-card__meta line-clamp-1">
            {{ collection.appCount }} 个应用 · {{ collection.owner?.displayName || collection.owner?.username || '未知' }}
          </span>
        </template>
        <template v-else>
          <span class="appset-skeleton-title app-skeleton"></span>
          <span class="appset-skeleton-description app-skeleton"></span>
          <span class="appset-skeleton-meta app-skeleton"></span>
        </template>
      </span>
    </component>

    <span v-if="$slots.action" class="appset-card__slot">
      <slot name="action" />
    </span>
  </article>
</template>

<style scoped>
/* 应用集卡片：与 AppCard 同款质感 */
.appset-card {
  position: relative;
  display: flex;
  flex-direction: column;
  color: var(--fp-ink);
  background: var(--fp-surface);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-panel-radius);
  transition: background-color var(--fp-motion);
}

.appset-card--clickable:hover,
.appset-card--clickable:focus-within {
  background: var(--fp-tint);
}

.appset-card--clickable:active {
  background: var(--fp-pressed);
}

.appset-card__body {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--fp-space-3);
  min-width: 0;
  min-height: var(--fp-card-height);
  padding: 0.875rem var(--fp-card-pad);
  color: inherit;
  text-decoration: none;
}

.appset-card__body:focus-visible {
  color: var(--fp-ink);
  outline: 2px solid var(--fp-accent);
  outline-offset: -3px;
}

.appset-card__icon {
  width: var(--appset-cover-size, var(--fp-card-icon));
  height: var(--appset-cover-size, var(--fp-card-icon));
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--fp-control-radius);
  overflow: hidden;
}

.appset-card__text {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-rows: 1.375rem 2.375rem 1.125rem;
  align-items: center;
}

.appset-card__name {
  font-size: 1rem;
  font-weight: 680;
  line-height: 1.375;
}

.appset-card__desc {
  align-self: start;
  margin-top: 0.125rem;
  color: var(--fp-muted);
  font-size: 0.8125rem;
  line-height: 1.45;
}

.appset-card__meta {
  grid-row: 3;
  color: var(--fp-muted);
  font-size: 0.72rem;
  line-height: 1.35;
}

.appset-card__slot {
  position: absolute;
  top: 0.25rem;
  right: var(--fp-card-pad);
  z-index: 2;
}

.appset-skeleton-title {
  width: 55%;
  height: 1rem;
}

.appset-skeleton-description {
  align-self: start;
  width: 75%;
  height: 0.8125rem;
  margin-top: 0.3125rem;
}

.appset-skeleton-meta {
  grid-row: 3;
  width: 40%;
  height: 0.75rem;
}

@media (max-width: 575.98px) {
  .appset-card__body {
    gap: var(--fp-space-2);
  }
}
</style>
