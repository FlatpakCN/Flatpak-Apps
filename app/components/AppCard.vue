<script setup>
import { computed, inject } from 'vue';
import StoreAppIcon from './StoreAppIcon.vue';
import AppIcon from './AppIcon.vue';

const props = defineProps({
  icon: { type: String, default: '' },
  title: { type: String, required: true },
  desc: { type: String, default: '' },
  appId: { type: String, default: '' },
  compact: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  recommended: { type: Boolean, default: false },
  developer: { type: String, default: '' },
  category: { type: String, default: '' },
});

const installedAppIds = inject('installedAppIds', { value: new Set() });
const installed = computed(() => installedAppIds.value.has(props.appId));
const metaText = computed(() => [props.developer, props.category].filter(part => part?.trim()).join(' · '));
</script>

<template>
  <article
    class="card app-card h-100"
    :class="{
      'app-card--clickable': appId && !loading,
      'app-card--compact': compact,
      'app-card--installed': installed,
    }"
    :aria-hidden="loading || undefined"
  >
    <component
      :is="appId && !loading ? 'RouterLink' : 'div'"
      :to="appId && !loading ? { name: 'app-detail', params: { appId } } : undefined"
      class="app-card__body"
      :aria-label="appId && !loading ? `查看 ${title}` : undefined"
    >
      <StoreAppIcon :icon="icon" :loading="loading" />
      <div v-if="loading" class="app-card__text">
        <div class="app-card__title-row app-card__placeholder-title">
          <span class="app-skeleton"></span>
        </div>
        <p class="app-card__desc app-card__placeholder-desc"><span class="app-skeleton"></span></p>
        <div v-if="!compact" class="app-card__meta app-card__placeholder-meta">
          <span class="app-skeleton"></span>
        </div>
      </div>
      <div v-else class="app-card__text">
        <div class="app-card__title-row">
          <span class="app-card__title line-clamp-1" :title="title">{{ title }}</span>
          <span v-if="recommended" class="app-card__badge" title="管理员推荐应用">推荐</span>
        </div>
        <p v-if="desc" class="app-card__desc line-clamp-2" :title="desc">{{ desc }}</p>
        <div v-if="metaText || installed" class="app-card__meta">
          <span v-if="metaText" class="line-clamp-1" :title="metaText">{{ metaText }}</span>
          <span v-if="installed" class="app-card__installed">
            <AppIcon name="check2" aria-hidden="true" /> 已安装
          </span>
        </div>
      </div>
    </component>

    <span v-if="!loading && $slots.action" class="app-card__slot">
      <slot name="action" />
    </span>
  </article>
</template>

<style scoped>
.app-card {
  position: relative;
  color: var(--fp-ink);
  background: var(--fp-surface);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-panel-radius);
  transition: background-color var(--fp-motion);
}

.app-card--clickable:hover,
.app-card--clickable:focus-within {
  background: var(--fp-tint);
}

.app-card--clickable:active {
  background: var(--fp-pressed);
}

.app-card--installed {
  background: color-mix(in srgb, var(--fp-tint) 34%, var(--fp-surface));
}

.app-card__body {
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

.app-card__body:focus-visible {
  color: var(--fp-ink);
  outline: 2px solid var(--fp-accent);
  outline-offset: -3px;
}

.app-card__text {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-rows: 1.375rem 2.375rem 1.125rem;
  align-items: center;
}

.app-card__title-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}

.app-card__title {
  font-size: 1rem;
  font-weight: 680;
  line-height: 1.375;
}

.app-card__badge {
  flex: none;
  padding-inline: 0.28rem;
  border: 1px solid var(--fp-border);
  border-radius: 2px;
  background: var(--fp-canvas);
  color: var(--fp-accent);
  font-size: 0.625rem;
  font-weight: 650;
  line-height: 1.4;
}

.app-card__desc {
  align-self: start;
  margin: 0.125rem 0 0;
  color: var(--fp-muted);
  font-size: 0.8125rem;
  line-height: 1.45;
}

.app-card__meta {
  grid-row: 3;
  display: flex;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  color: var(--fp-muted);
  font-size: 0.72rem;
  line-height: 1.35;
}

.app-card__placeholder-title > .app-skeleton {
  width: min(60%, 7rem);
  height: 0.8125rem;
}

.app-card:nth-child(3n + 2) .app-card__placeholder-title > .app-skeleton {
  width: min(45%, 5rem);
}

.app-card:nth-child(3n) .app-card__placeholder-desc > .app-skeleton {
  width: min(70%, 9rem);
}

.app-card__placeholder-desc > .app-skeleton {
  display: inline-block;
  width: min(88%, 11rem);
  height: 0.625rem;
  vertical-align: middle;
}

.app-card__placeholder-meta > .app-skeleton {
  width: min(45%, 5.75rem);
  height: 0.5rem;
}

.app-card__installed {
  flex: none;
  color: var(--fp-success);
  white-space: nowrap;
}

.app-card__slot {
  position: absolute;
  top: 0.25rem;
  right: var(--fp-card-pad);
  z-index: 2;
}

.app-card--compact {
  --store-icon-size: 2.5rem;
  --fp-card-pad: 0.75rem;
}

.app-card--compact .app-card__body {
  min-height: 3.875rem;
  padding-block: 0.5rem;
  gap: 0.625rem;
}

.app-card--compact .app-card__text {
  display: block;
}

.app-card--compact .app-card__placeholder-title {
  min-height: calc(0.875rem * 1.375);
}

.app-card--compact .app-card__title {
  font-size: 0.875rem;
}

.app-card--compact .app-card__desc {
  font-size: 0.75rem;
  -webkit-line-clamp: 1;
}

.app-card--compact .app-card__meta > span:first-child:not(.app-card__installed) {
  display: none;
}

@media (max-width: 575.98px) {
  .app-card__body {
    gap: var(--fp-space-2);
  }
}
</style>
