<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import ManageApps from './ManageApps.vue';
import ManageRemotes from './ManageRemotes.vue';
import ManageSettings from './ManageSettings.vue';
import CodeInput from './CodeInput.vue';
import CatalogSegments from './CatalogSegments.vue';
import AppIcon from './AppIcon.vue';
import {
  RUNTIME_INSTALL_COMMAND,
  RUNTIME_REPO_URL,
  checkRuntime,
  runtimeKnownDown,
  useRuntimeStatus,
} from '../services/runtimeStatus.js';

import { authState, RUNTIME_CREDENTIALS_ROUTE } from '../services/runtimeAuth.js';

const route = useRoute();

const runtimeStatus = useRuntimeStatus();

// 页签始终全部保留：运行时离线（未安装 / 浏览器拦截本地网络请求）时
// 由页内提示卡说明原因，不再强制重定向到设置页（那会让用户觉得「页面点不开」）
const tabs = [
  { value: 'apps', label: '应用', icon: 'bi-box-seam', to: '/manage/apps' },
  { value: 'remotes', label: '远程仓库', icon: 'bi-hdd-network', to: '/manage/remotes' },
  { value: 'settings', label: '设置', icon: 'bi-gear', to: '/manage/settings' },
];

const activeTab = computed(() => {
  const tab = route.params.tab;
  if (['apps', 'remotes', 'settings'].includes(tab)) return tab;
  return 'apps';
});
</script>

<template>
  <div class="manage-page app-page">
    <header class="fp-page-head">
      <div>
        <h1>本机管理</h1>
        <p>管理已安装的 Flatpak 应用、软件源和商店设置。</p>
      </div>
      <CatalogSegments :items="tabs" :selected="activeTab" label="本机管理导航" />
    </header>

    <div class="tab-content d-flex flex-column gap-3">
      <!-- 未安装服务 / 浏览器拦截本地网络：提示卡片，宽度与设置页卡片一致 -->
      <div v-if="runtimeKnownDown" class="card runtime-missing fp-lattice">
        <div class="card-body d-flex flex-column gap-3">
          <div class="d-flex align-items-center gap-2">
            <AppIcon name="exclamation-circle" class="fs-md fg-warning" aria-hidden="true" />
            <span v-if="runtimeStatus.blocked" class="fw-medium">浏览器已拦截本地网络请求</span>
            <span v-else class="fw-medium">
              尚未安装
              <a :href="RUNTIME_REPO_URL" target="_blank" rel="noopener">FlatpakCN 服务</a>
            </span>
          </div>
          <template v-if="runtimeStatus.blocked">
            <p class="mb-0 fg-2 small">
              本页需要访问您电脑上的 FlatpakCN 服务，浏览器要求先获得授权：
              点击地址栏左侧的站点设置，将「本地网络访问」权限设为「允许」，然后刷新页面重试。
            </p>
            <div>
              <button type="button" class="btn btn-sm btn-outline theme-primary" @click="checkRuntime({ immediate: true })">
                <AppIcon name="arrow-clockwise" class="me-1" aria-hidden="true" />重新检测
              </button>
            </div>
          </template>
          <template v-else>
            <p class="mb-0 fg-2 small">
              应用安装、卸载与远程仓库管理都依赖本机 FlatpakCN 服务。在终端执行以下命令即可一键安装并开机自启：
            </p>
            <CodeInput :code="RUNTIME_INSTALL_COMMAND" label="安装 FlatpakCN 服务的命令" />
            <p class="mb-0 fg-2 small">
              FlatpakCN 服务为开源软件，仅在本地监听，不会上传您的个人数据。
            </p>
          </template>
        </div>
      </div>

      <ManageSettings v-if="activeTab === 'settings'" />
      <div v-else-if="runtimeStatus.checking" role="status" class="d-flex align-items-center gap-2">
        <span class="spinner-border spinner-sm" aria-hidden="true"></span>正在检测本机服务
      </div>
      <template v-else-if="runtimeStatus.ok">
        <div v-if="authState.status === 'missing' || authState.status === 'invalid'" class="card fp-lattice">
          <div class="card-body">
            <p class="fw-medium">{{ authState.status === 'invalid' ? '访问凭证无效，请重新验证。' : '管理本机应用和仓库需要访问凭证。' }}</p>
            <RouterLink :to="RUNTIME_CREDENTIALS_ROUTE" class="btn btn-outline theme-primary">配置访问凭证</RouterLink>
          </div>
        </div>
        <ManageApps v-else-if="activeTab === 'apps'" />
        <ManageRemotes v-else-if="activeTab === 'remotes'" />
      </template>
    </div>
  </div>
</template>

<style scoped>
.manage-page {
  gap: var(--fp-space-4);
}

.runtime-missing {
  width: min(100%, 46rem);
  border: 0;
  border-radius: 0;
}

.runtime-missing .card-body {
  padding: var(--fp-space-4);
}

.tab-content {
  min-height: 26rem;
}
</style>
