<script setup>
import AppIcon from './AppIcon.vue';

defineProps({
  items: { type: Array, required: true },
  selected: { type: String, required: true },
  label: { type: String, required: true },
});
</script>

<template>
  <nav class="catalog-segments" :aria-label="label">
    <RouterLink
      v-for="item in items"
      :key="item.value"
      :to="item.to"
      class="fp-focus"
      :class="{ 'is-active': selected === item.value }"
      :aria-current="selected === item.value ? 'true' : 'false'"
    >
      <AppIcon v-if="item.icon" :name="item.icon" />
      {{ item.label }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.catalog-segments {
  display: flex;
  width: max-content;
  max-width: 100%;
  overflow-x: auto;
  border: 1px solid var(--fp-rule);
  border-radius: var(--fp-control-radius);
  scrollbar-width: thin;
}

.catalog-segments a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--fp-space-1);
  min-height: 2.125rem;
  padding: 0.25rem clamp(0.675rem, 1.3vw, 1rem);
  color: var(--fp-muted);
  background: var(--fp-surface);
  font-size: 0.8125rem;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color var(--fp-motion);
}

.catalog-segments a + a {
  border-inline-start: 1px solid var(--fp-border);
}

.catalog-segments a:hover {
  color: var(--fp-ink);
  background: var(--fp-tint);
}

.catalog-segments .is-active {
  color: var(--fp-accent);
  background: var(--fp-tint);
  box-shadow: inset 0 -2px var(--fp-accent), inset 0 1px 2px color-mix(in srgb, var(--fp-ink) 7%, transparent);
  font-weight: 650;
}

.catalog-segments a:focus-visible {
  outline-offset: -3px;
}
</style>
