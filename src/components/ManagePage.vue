<script setup>
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ManageApps from './ManageApps.vue';
import ManageRemotes from './ManageRemotes.vue';
import ManageSettings from './ManageSettings.vue';
import CodeInput from './CodeInput.vue';
import {
  RUNTIME_INSTALL_COMMAND,
  RUNTIME_REPO_URL,
  checkRuntime,
  runtimeKnownDown,
  useRuntimeStatus,
} from '../services/runtimeStatus.js';

const router = useRouter();
const route = useRoute();

const runtimeStatus = useRuntimeStatus();

const ALL_TABS = [
  { value: 'apps', label: '应用', icon: 'bi-box-seam' },
  { value: 'remotes', label: '远程仓库', icon: 'bi-hdd-network' },
  { value: 'settings', label: '设置', icon: 'bi-gear' },
];

/** 未安装运行时（已确认连不上）时只保留「设置」页签 */
const tabs = computed(() =>
  runtimeKnownDown.value ? ALL_TABS.filter((tab) => tab.value === 'settings') : ALL_TABS,
);

const activeTab = computed(() => {
  const tab = route.params.tab;
  if (['apps', 'remotes', 'settings'].includes(tab)) return tab;
  return 'apps';
});

// 运行时不可用时直接落到设置页（含地址配置，便于用户改地址后重连）
watch(
  [runtimeKnownDown, activeTab],
  () => {
    if (runtimeKnownDown.value && activeTab.value !== 'settings') {
      router.replace('/manage/settings');
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="manage-page app-page">
    <ul class="nav nav-pills flex-nowrap overflow-auto manage-tabs">
      <li v-for="tab in tabs" :key="tab.value" class="nav-item">
        <router-link
          class="nav-link d-flex align-items-center gap-2 text-nowrap"
          :class="{ active: activeTab === tab.value }"
          :to="`/manage/${tab.value}`"
        >
          <i :class="['bi', tab.icon]" aria-hidden="true"></i>
          {{ tab.label }}
        </router-link>
      </li>
    </ul>

    <div class="tab-content d-flex flex-column gap-3">
      <!-- 未安装服务 / 浏览器拦截本地网络：提示卡片，宽度与设置页卡片一致 -->
      <div v-if="runtimeKnownDown" class="card runtime-missing">
        <div class="card-body d-flex flex-column gap-3">
          <div class="d-flex align-items-center gap-2">
            <i class="bi bi-exclamation-circle fs-5 text-warning" aria-hidden="true"></i>
            <span v-if="runtimeStatus.blocked" class="fw-medium">浏览器已拦截本地网络请求</span>
            <span v-else class="fw-medium">
              尚未安装
              <a :href="RUNTIME_REPO_URL" target="_blank" rel="noopener">FlatpakCN 服务</a>
            </span>
          </div>
          <template v-if="runtimeStatus.blocked">
            <p class="mb-0 text-body-secondary small">
              本页需要访问您电脑上的 FlatpakCN 服务，浏览器要求先获得授权：
              点击地址栏左侧的站点设置，将「本地网络访问」权限设为「允许」，然后刷新页面重试。
            </p>
            <div>
              <button type="button" class="btn btn-sm btn-outline-primary" @click="checkRuntime({ immediate: true })">
                <i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>重新检测
              </button>
            </div>
          </template>
          <template v-else>
            <p class="mb-0 text-body-secondary small">
              应用安装、卸载与远程仓库管理都依赖本机 FlatpakCN 服务。在终端执行以下命令即可一键安装并开机自启：
            </p>
            <CodeInput :code="RUNTIME_INSTALL_COMMAND" label="安装 FlatpakCN 服务的命令" />
            <p class="mb-0 text-body-secondary small">
              FlatpakCN 服务为开源软件，仅在本地监听，不会上传您的个人数据。
            </p>
          </template>
        </div>
      </div>

      <ManageApps v-if="activeTab === 'apps' && !runtimeKnownDown" />
      <ManageRemotes v-if="activeTab === 'remotes' && !runtimeKnownDown" />
      <ManageSettings v-if="activeTab === 'settings'" />
    </div>
  </div>
</template>

<style scoped>
.manage-tabs {
  gap: 0.5rem;
}

/* 运行时缺失提示卡片：宽度与设置页卡片（.settings-wrap）一致 */
.runtime-missing {
  width: 100%;
  max-width: 600px;
  /* 与设置项卡片一致：无边框 + 统一阴影 */
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

/* 各标签页内容高度差异较大，给一个高度下限避免切换时页面塌陷、跳动 */
.tab-content {
  min-height: 26rem;
}
</style>
