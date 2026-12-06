<script setup>
import { computed, ref, watch } from 'vue';
import { resolveUrl } from '../services/config.js';

const props = defineProps({
  pick: { type: Object, default: null },
  loading: { type: Boolean, default: false },
});

const resolvedIcon = computed(() => resolveUrl(props.pick?.icon || ''));
const iconFailed = ref(false);
const showIcon = computed(() => !iconFailed.value && /^(https?:\/\/|\/)/.test(resolvedIcon.value));

watch(resolvedIcon, () => { iconFailed.value = false; });
</script>

<template>
  <component
    :is="pick?.app_id ? 'router-link' : 'div'"
    :to="pick?.app_id ? { name: 'app-detail', params: { appId: pick.app_id } } : undefined"
    class="card fp-panel daily-pick fp-focus h-100"
    :aria-busy="loading || undefined"
  >
    <div class="card-body daily-pick__body">
      <h2 class="daily-pick__label">每日应用</h2>
      <div v-if="loading" class="d-flex align-items-center gap-2" role="status">
        <span class="app-skeleton daily-pick__icon" aria-hidden="true"></span>
        <span class="app-skeleton daily-pick__placeholder" aria-hidden="true"></span>
        <span class="visually-hidden">正在加载每日应用</span>
      </div>

      <div v-else-if="pick" class="d-flex align-items-center gap-2">
        <span class="daily-pick__icon">
          <img v-if="showIcon" :src="resolvedIcon" alt="" @error="iconFailed = true" />
          <i v-else class="bi bi-box-seam" aria-hidden="true"></i>
        </span>
        <div class="min-w-0">
          <h3 class="h6 fw-semibold mb-1 line-clamp-1">{{ pick.name || pick.app_id }}</h3>
          <p v-if="pick.summary" class="small mb-0 line-clamp-2">{{ pick.summary }}</p>
        </div>
      </div>
    </div>
  </component>
</template>

<style scoped>
.daily-pick {
  color: var(--fp-ink);
  text-decoration: none;
}

a.daily-pick:hover {
  border-color: var(--fp-accent);
}

.daily-pick__body {
  display: grid;
  align-content: start;
  gap: 0.5rem;
  padding: 0.75rem 0.875rem;
}

.daily-pick__label {
  margin: 0;
  color: var(--fp-accent);
  font-size: 0.8125rem;
  font-weight: 600;
}

.daily-pick__icon {
  display: inline-grid;
  place-items: center;
  flex: none;
  inline-size: 2.625rem;
  block-size: 2.625rem;
  overflow: hidden;
  border-radius: var(--fp-control-radius);
  color: var(--fp-accent);
  font-size: 1.25rem;
}

.daily-pick__icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.daily-pick__body p {
  color: var(--fp-muted);
}

.daily-pick__placeholder {
  inline-size: min(65%, 8rem);
  block-size: 0.875rem;
}

@media (min-width: 576px) {
  .daily-pick__body {
    align-content: center;
    padding: 1rem;
  }
}
</style>
