<script setup>
import { computed, ref, watch } from 'vue';
import { resolveUrl } from '../services/config.js';
import AppIcon from './AppIcon.vue';

const props = defineProps({
  icon: { type: String, default: '' },
  loading: { type: Boolean, default: false },
});
const iconFailed = ref(false);
const src = computed(() => resolveUrl(props.icon));
const showImage = computed(() => !iconFailed.value && /^(https?:\/\/|data:image\/|\/)/.test(src.value));
watch(src, () => { iconFailed.value = false; });
</script>

<template>
  <span class="store-app-icon" :class="{ 'app-skeleton': loading }" aria-hidden="true">
    <template v-if="!loading">
      <img v-if="showImage" :src="src" alt="" decoding="async" @error="iconFailed = true" />
      <AppIcon name="box-seam" v-else class="store-app-icon__fallback" />
    </template>
  </span>
</template>

<style scoped>
.store-app-icon {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: var(--store-icon-size, var(--fp-card-icon));
  height: var(--store-icon-size, var(--fp-card-icon));
  color: var(--fp-muted);
}

.store-app-icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: var(--fp-icon-shadow);
}

.store-app-icon.app-skeleton {
  border-radius: var(--fp-control-radius);
}

.store-app-icon__fallback {
  width: 86%;
  height: 86%;
  display: grid;
  place-items: center;
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-control-radius);
  background: var(--fp-tint);
  font-size: var(--store-icon-placeholder, 1.3rem);
}
</style>
