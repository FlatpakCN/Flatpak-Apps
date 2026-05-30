<script setup>
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ManageApps from './ManageApps.vue';
import ManageUpdates from './ManageUpdates.vue';
import ManageSettings from './ManageSettings.vue';

const router = useRouter();
const route = useRoute();

const activeTab = computed(() => {
  const tab = route.params.tab;
  if (['apps', 'updates', 'settings'].includes(tab)) return tab;
  return 'apps';
});

const tabTransitioning = ref(false);

function switchTab(tab) {
  if (tab === activeTab.value) return;
  tabTransitioning.value = true;
  router.push(`/manage/${tab}`);
  setTimeout(() => {
    tabTransitioning.value = false;
  }, 300);
}
</script>

<template>
  <div class="manage-page">
    <mdui-tabs class="manage-tabs" :value="activeTab">
      <mdui-tab value="apps" @click="switchTab('apps')">应用</mdui-tab>
      <mdui-tab value="updates" @click="switchTab('updates')">更新</mdui-tab>
      <mdui-tab value="settings" @click="switchTab('settings')">设置</mdui-tab>
    </mdui-tabs>

    <div v-if="tabTransitioning" class="loading-state">
      <mdui-circular-progress></mdui-circular-progress>
    </div>

    <div v-else class="tab-content">
      <ManageApps v-if="activeTab === 'apps'" />
      <ManageUpdates v-if="activeTab === 'updates'" />
      <ManageSettings v-if="activeTab === 'settings'" />
    </div>
  </div>
</template>

<style scoped>
.manage-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1200px;
  margin-left: auto;
  margin-right: auto;
  min-height: 100vh;
}

.manage-tabs {
  --mdui-tab-min-width: 0;
}

.loading-state {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.tab-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
</style>
