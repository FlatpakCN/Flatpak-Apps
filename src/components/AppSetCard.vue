<script setup>
/**
 * 应用集卡片：封面（2×2 组合图标）+ 名称 + 元信息，点击进应用集详情页。
 * 首页、应用集列表页与详情页共用，省略 collection 时显示等高骨架。
 */
import AppSetIcon from './AppSetIcon.vue';

defineProps({
  /** 应用集对象：{ id, name, description?, appCount, icons, owner: { displayName } } */
  collection: { type: Object, default: null },
  featured: { type: Boolean, default: false },
});
</script>

<template>
  <component
    :is="collection ? 'RouterLink' : 'div'"
    class="appset-card fp-focus"
    :class="{ 'appset-card--featured': featured }"
    :to="collection ? { name: 'user-collection', params: { id: collection.id } } : undefined"
    :aria-hidden="collection ? undefined : true"
  >
    <span class="appset-card__icon flex-shrink-0" :class="{ 'app-skeleton': !collection }">
      <AppSetIcon v-if="collection" :icons="collection.icons || []" />
    </span>
    <span v-if="collection" class="appset-card__text">
      <span class="appset-card__name line-clamp-1">{{ collection.name }}</span>
      <span v-if="featured && collection.description" class="appset-card__description line-clamp-1">
        {{ collection.description }}
      </span>
      <span class="appset-card__meta line-clamp-1">
        {{ collection.appCount }} 个应用 · by {{ collection.owner?.displayName || collection.owner?.username || '未知' }}
      </span>
    </span>
    <span v-else class="appset-card__text">
      <span class="appset-card__name appset-skeleton-title app-skeleton"></span>
      <span v-if="featured" class="appset-card__description appset-skeleton-description app-skeleton"></span>
      <span class="appset-skeleton-meta app-skeleton"></span>
    </span>
    <i v-if="collection" class="bi bi-chevron-right appset-card__go" aria-hidden="true"></i>
  </component>
</template>

<style scoped>
/* 应用集卡片：与 AppCard 同款质感 */
.appset-card {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.5rem 0.625rem;
  background: var(--fp-surface);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-panel-radius);
  text-decoration: none;
  color: inherit;
  transition: background-color 0.15s ease-in-out, border-color 0.15s ease-in-out;
}

a.appset-card:hover {
  background-color: var(--fp-tint);
  border-color: var(--fp-accent);
}

/* 按下：与 AppCard 一致，加深一档底色 */
a.appset-card:active {
  background-color: var(--bs-secondary-bg);
}

.appset-card__icon {
  width: var(--appset-cover-size, 2.5rem);
  height: var(--appset-cover-size, 2.5rem);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--fp-control-radius);
  color: var(--app-primary);
  font-size: 1.2rem;
  overflow: hidden;
}

.appset-card__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.appset-card__name {
  font-weight: 500;
  font-size: 0.9rem;
  line-height: 1.35;
}

.appset-card__meta {
  font-size: 0.75rem;
  color: var(--bs-secondary-color);
  line-height: 1.35;
}

.appset-card__go {
  color: var(--bs-secondary-color);
  font-size: 1rem;
}
.appset-card__description {
  display: none;
}

.appset-card--featured {
  min-height: var(--appset-card-min-height, 6.5rem);
  padding: 0.625rem 0.75rem;
  container: appset-card / inline-size;
}

.appset-skeleton-title {
  width: 55%;
  height: 1rem;
}

.appset-skeleton-description {
  width: 75%;
  height: 0.8125rem;
}

.appset-skeleton-meta {
  width: 40%;
  height: 0.75rem;
  margin-top: 0.25rem;
}

@container appset-card (min-width: 10rem) {
  .appset-card--featured .appset-card__icon {
    width: var(--appset-cover-size, 3.5rem);
    height: var(--appset-cover-size, 3.5rem);
    font-size: 1.625rem;
  }

  .appset-card--featured .appset-card__text {
    gap: 0.25rem;
  }

  .appset-card--featured .appset-card__name {
    font-size: 1rem;
    font-weight: 600;
  }

  .appset-card--featured .appset-card__meta,
  .appset-card--featured .appset-card__description {
    font-size: 0.8125rem;
    line-height: 1.35;
  }

  .appset-card--featured .appset-card__description {
    display: -webkit-box;
    color: var(--fp-muted);
  }
}

@media (prefers-reduced-motion: reduce) {
  .appset-card {
    transition: none;
  }
}
</style>
