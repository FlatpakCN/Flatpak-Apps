<script setup>
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ManageApps from './ManageApps.vue';
import ManageUpdates from './ManageUpdates.vue';
import ManageRemotes from './ManageRemotes.vue';
import ManageSettings from './ManageSettings.vue';

const router = useRouter();
const route = useRoute();

const activeTab = computed(() => {
  const tab = route.params.tab;
  if (['apps', 'updates', 'remotes', 'settings'].includes(tab)) return tab;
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
      <mdui-tab value="remotes" @click="switchTab('remotes')">远程仓库</mdui-tab>
      <mdui-tab value="settings" @click="switchTab('settings')">设置</mdui-tab>
    </mdui-tabs>

    <div class="tab-content" :class="{ 'tab-transitioning': tabTransitioning }">
      <ManageApps v-if="activeTab === 'apps'" />
      <ManageUpdates v-if="activeTab === 'updates'" />
      <ManageRemotes v-if="activeTab === 'remotes'" />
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
  position: relative;
}

.manage-tabs {
  --mdui-tab-min-width: 0;
}

.tab-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.tab-transitioning {
  opacity: 0.6;
  transition: opacity 0.2s;
}
</style>
