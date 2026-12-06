<script setup>
/**
 * 应用集卡片：封面（2×2 组合图标）+ 名称 + 元信息，点击进应用集详情页。
 * 首页专区与详情页"相关应用集"共用。
 */
import AppSetIcon from './AppSetIcon.vue';

defineProps({
  /** 应用集对象：{ id, name, description?, appCount, icons, owner: { displayName } } */
  collection: { type: Object, required: true },
});
</script>

<template>
  <router-link
    class="appset-card"
    :to="{ name: 'user-collection', params: { id: collection.id } }"
  >
    <span class="appset-card__icon flex-shrink-0">
      <AppSetIcon :icons="collection.icons || []" />
    </span>
    <span class="appset-card__text">
      <span class="appset-card__name line-clamp-1">{{ collection.name }}</span>
      <span class="appset-card__meta line-clamp-1">
        {{ collection.appCount }} 个应用 · by {{ collection.owner?.displayName || collection.owner?.username || '未知' }}
      </span>
    </span>
    <i class="bi bi-chevron-right appset-card__go" aria-hidden="true"></i>
  </router-link>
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
  transition: background-color 0.15s ease-in-out;
}

.appset-card:hover {
  background-color: var(--fp-tint);
  border-color: var(--fp-accent);
}

/* 按下：与 AppCard 一致，加深一档底色 */
.appset-card:active {
  background-color: var(--bs-secondary-bg);
}

.appset-card__icon {
  width: 2.5rem;
  height: 2.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 0.5rem;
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
</style>
