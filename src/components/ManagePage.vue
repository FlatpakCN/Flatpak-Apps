<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ManageApps from './ManageApps.vue';
import ManageRemotes from './ManageRemotes.vue';
import ManageSettings from './ManageSettings.vue';

const router = useRouter();
const route = useRoute();

const tabs = [
  { value: 'apps', label: '应用', icon: 'bi-box-seam' },
  { value: 'remotes', label: '远程仓库', icon: 'bi-hdd-network' },
  { value: 'settings', label: '设置', icon: 'bi-gear' },
];

const activeTab = computed(() => {
  const tab = route.params.tab;
  if (['apps', 'remotes', 'settings'].includes(tab)) return tab;
  return 'apps';
});

function switchTab(tab) {
  if (tab === activeTab.value) return;
  router.push(`/manage/${tab}`);
}
</script>

<template>
  <div class="manage-page app-page">
    <ul class="nav nav-pills flex-nowrap overflow-auto manage-tabs">
      <li v-for="tab in tabs" :key="tab.value" class="nav-item">
        <button
          type="button"
          class="nav-link d-flex align-items-center gap-2 text-nowrap"
          :class="{ active: activeTab === tab.value }"
          @click="switchTab(tab.value)"
        >
          <i :class="['bi', tab.icon]" aria-hidden="true"></i>
          {{ tab.label }}
        </button>
      </li>
    </ul>

    <div class="tab-content d-flex flex-column gap-3">
      <ManageApps v-if="activeTab === 'apps'" />
      <ManageRemotes v-if="activeTab === 'remotes'" />
      <ManageSettings v-if="activeTab === 'settings'" />
    </div>
  </div>
</template>

<style scoped>
.manage-tabs {
  gap: 0.5rem;
}

/* 各标签页内容高度差异较大，给一个高度下限避免切换时页面塌陷、跳动 */
.tab-content {
  min-height: 26rem;
}
</style>
