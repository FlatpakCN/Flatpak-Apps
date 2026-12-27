<script setup>
import { onMounted, ref, watch } from 'vue';
import AppModal from './AppModal.vue';
import { siteNotice, siteNoticeActive } from '../services/notice.js';
import AppIcon from './AppIcon.vue';

const props = defineProps({
  deferPopup: { type: Boolean, default: false },
});
const storageKey = `site-notice-dismissed:${siteNotice.id}`;
const mounted = ref(false);
const detailsOpen = ref(false);
let dismissed = false;

onMounted(() => {
  try { dismissed = localStorage.getItem(storageKey) === '1'; } catch { /* 存储受限时使用当前页面状态 */ }
  mounted.value = true;
});

watch([mounted, siteNoticeActive, () => props.deferPopup], ([ready, active, deferred]) => {
  if (!active) detailsOpen.value = false;
  else if (ready && !deferred && !dismissed && siteNotice.popup) detailsOpen.value = true;
}, { flush: 'post' });

function closeDetails() {
  detailsOpen.value = false;
  dismissed = true;
  try { localStorage.setItem(storageKey, '1'); } catch { /* 存储受限时使用当前页面状态 */ }
}
</script>

<template>
  <div
    v-if="siteNoticeActive"
    class="alert theme-warning rounded-0 mb-0 d-flex flex-wrap align-items-center justify-content-center column-gap-2 row-gap-0 py-2 small"
  >
    <span class="d-inline-flex align-items-baseline gap-2">
      <AppIcon name="info-circle-fill" class="flex-shrink-0" aria-hidden="true" />
      <span>{{ siteNotice.text }}</span>
    </span>
    <button
      type="button"
      class="btn btn-link alert-link fp-focus border-0 p-0 small text-nowrap"
      aria-haspopup="dialog"
      @click="detailsOpen = true"
    >查看详情</button>
  </div>

  <AppModal :model-value="detailsOpen" :headline="siteNotice.title" scrollable @close="closeDetails">
    <p>{{ siteNotice.intro }}</p>
    <ul class="ps-4">
      <li v-for="resource in siteNotice.resources" :key="resource.href" class="mb-1">
        {{ resource.prefix }}<a :href="resource.href" target="_blank" rel="noopener">{{ resource.label }}</a>。
      </li>
    </ul>
    <p class="mb-0">{{ siteNotice.closing }}</p>
    <template #footer>
      <button type="button" class="btn btn-solid theme-primary" @click="closeDetails">知道了</button>
    </template>
  </AppModal>
</template>
