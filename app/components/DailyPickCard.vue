<script setup>
import StoreAppIcon from './StoreAppIcon.vue';
import { appId } from '../services/catalog.js';
import AppIcon from './AppIcon.vue';

defineProps({
  pick: { type: Object, default: null },
  loading: { type: Boolean, default: false },
});
</script>

<template>
  <component
    :is="pick && appId(pick) ? 'RouterLink' : 'div'"
    :to="pick && appId(pick) ? { name: 'app-detail', params: { appId: appId(pick) } } : undefined"
    class="daily-pick fp-focus"
    :aria-busy="loading || undefined"
  >
    <div class="daily-pick__text">
      <p class="daily-pick__label">每日应用</p>
      <template v-if="loading">
        <h3 aria-hidden="true"><span class="app-skeleton daily-pick__skeleton"></span></h3>
        <p class="daily-pick__summary" aria-hidden="true">
          <span class="app-skeleton daily-pick__skeleton daily-pick__skeleton--summary"></span>
        </p>
        <span class="visually-hidden" role="status">正在加载每日应用</span>
      </template>
      <template v-else-if="pick">
        <h3 class="line-clamp-1">{{ pick.name || appId(pick) }}</h3>
        <p v-if="pick.summary" class="daily-pick__summary line-clamp-1">{{ pick.summary }}</p>
      </template>
    </div>
    <StoreAppIcon v-if="pick || loading" :icon="pick?.icon || ''" :loading="loading" />
    <span v-if="loading" class="app-skeleton daily-pick__arrow daily-pick__skeleton--arrow" aria-hidden="true"></span>
    <AppIcon name="arrow-up-right" v-if="pick" class="daily-pick__arrow" aria-hidden="true" />
  </component>
</template>

<style scoped>
.daily-pick {
  --store-icon-size: 3.5rem;
  display: flex;
  align-items: center;
  gap: var(--fp-space-2);
  min-width: 0;
  min-height: 6.5rem;
  padding: var(--fp-space-3) var(--fp-card-pad);
  color: var(--fp-ink);
  background: var(--fp-surface);
  text-decoration: none;
  transition: background-color var(--fp-motion);
}

a.daily-pick:hover {
  color: var(--fp-ink);
  background: var(--fp-tint);
}

.daily-pick__text {
  flex: 1;
  min-width: 0;
}

.daily-pick__label {
  margin: 0 0 0.2rem;
  color: var(--fp-accent);
  font-size: 0.75rem;
  font-weight: 650;
}

.daily-pick h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 680;
}

.daily-pick__summary {
  margin: 0.25rem 0 0;
  color: var(--fp-muted);
  font-size: 0.8125rem;
}

.daily-pick__arrow {
  margin-inline-start: var(--fp-space-1);
  color: var(--fp-muted);
  font-size: 0.875rem;
}

.daily-pick__skeleton {
  display: inline-block;
  width: min(65%, 6rem);
  height: 0.875rem;
  vertical-align: middle;
}

.daily-pick__skeleton--summary {
  width: min(85%, 9rem);
  height: 0.625rem;
}

.daily-pick__skeleton--arrow {
  flex: none;
  width: 0.875rem;
  height: 0.625rem;
}
</style>
