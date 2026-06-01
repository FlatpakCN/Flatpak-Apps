<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import '@mdui/icons/sync.js';
import '@mdui/icons/check-circle.js';
import '@mdui/icons/wifi-off.js';
import '@mdui/icons/close.js';
import '@mdui/icons/refresh.js';
import '@mdui/icons/download.js';
import '@mdui/icons/delete.js';
import '@mdui/icons/update.js';
import '@mdui/icons/link.js';
import '@mdui/icons/link-off.js';
import '@mdui/icons/play-arrow.js';
import '@mdui/icons/tune.js';
import '@mdui/icons/folder-open.js';
import '@mdui/icons/build.js';
import '@mdui/icons/archive.js';
import '@mdui/icons/schedule.js';
import '@mdui/icons/error.js';
import '@mdui/icons/cancel.js';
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

// ===== 连接状态 =====
const connectionStatus = ref({ checking: true, ok: false, version: '' });
let healthTimer = null;

function getApiBase() {
  return localStorage.getItem('runtime_api_base') || 'http://127.0.0.1:8080';
}

async function checkConnection() {
  try {
    const base = getApiBase();
    const res = await fetch(`${base}/api/health`);
    const body = await res.json();
    if (body.success) {
      connectionStatus.value.ok = true;
      try {
        const verRes = await fetch(`${base}/api/version`);
        const verBody = await verRes.json();
        if (verBody.success) {
          connectionStatus.value.version = verBody.data.version || '';
        }
      } catch {}
    } else {
      connectionStatus.value.ok = false;
    }
  } catch {
    connectionStatus.value.ok = false;
  }
  connectionStatus.value.checking = false;
}

const fabClass = computed(() => {
  if (connectionStatus.value.checking) return 'status-fab checking';
  if (connectionStatus.value.ok) return 'status-fab ok';
  return 'status-fab fail';
});

// ===== 任务队列 =====
const statusDialog = ref(false);
const tasks = ref([]);
const tasksLoading = ref(false);
let tasksPoller = null;

async function fetchTasks() {
  if (!connectionStatus.value.ok) return;
  tasksLoading.value = true;
  try {
    const res = await fetch(`${getApiBase()}/api/tasks?limit=50`);
    const body = await res.json();
    if (body.success) {
      tasks.value = body.data || [];
    }
  } catch {
    // 静默
  } finally {
    tasksLoading.value = false;
  }
}

function openStatusDialog() {
  statusDialog.value = true;
  if (connectionStatus.value.ok) {
    fetchTasks();
    tasksPoller = setInterval(fetchTasks, 3000);
  }
}

function closeStatusDialog() {
  statusDialog.value = false;
  if (tasksPoller) {
    clearInterval(tasksPoller);
    tasksPoller = null;
  }
}

function taskTypeLabel(type) {
  const map = {
    install: '安装',
    remove: '卸载',
    update: '更新',
    'remote-add': '添加仓库',
    'remote-delete': '删除仓库',
    run: '运行',
    override: '权限覆盖',
    'build-init': '初始化构建',
    build: '构建',
    'build-bundle': '打包',
  };
  return map[type] || type;
}

function taskStatusLabel(status) {
  const map = {
    pending: '等待中',
    running: '运行中',
    completed: '已完成',
    failed: '失败',
    cancelled: '已取消',
  };
  return map[status] || status;
}

function taskAppName(task) {
  if (task.request && task.request.app_id) {
    const parts = task.request.app_id.split('.');
    return parts[parts.length - 1];
  }
  return task.task_type;
}

function taskTypeIconName(type) {
  const map = {
    install: 'mdui-icon-download',
    remove: 'mdui-icon-delete',
    update: 'mdui-icon-update',
    'remote-add': 'mdui-icon-link',
    'remote-delete': 'mdui-icon-link-off',
    run: 'mdui-icon-play-arrow',
    override: 'mdui-icon-tune',
    'build-init': 'mdui-icon-folder-open',
    build: 'mdui-icon-build',
    'build-bundle': 'mdui-icon-archive',
  };
  return map[type] || '';
}

function taskStatusIconName(status) {
  const map = {
    pending: 'mdui-icon-schedule',
    running: 'mdui-icon-sync',
    completed: 'mdui-icon-check-circle',
    failed: 'mdui-icon-error',
    cancelled: 'mdui-icon-cancel',
  };
  return map[status] || '';
}

onMounted(() => {
  checkConnection();
  healthTimer = setInterval(checkConnection, 30000);
});

onUnmounted(() => {
  if (healthTimer) clearInterval(healthTimer);
  if (tasksPoller) clearInterval(tasksPoller);
});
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

    <!-- 浮动操作按钮：运行时状态 -->
    <mdui-fab
      :class="fabClass"
      @click="openStatusDialog"
    >
      <mdui-icon-sync v-if="connectionStatus.checking" slot="icon" class="spinning"></mdui-icon-sync>
      <mdui-icon-check-circle v-else-if="connectionStatus.ok" slot="icon"></mdui-icon-check-circle>
      <mdui-icon-wifi-off v-else slot="icon"></mdui-icon-wifi-off>
    </mdui-fab>

    <!-- 运行时状态对话框 -->
    <mdui-dialog
      v-if="statusDialog"
      open
      class="status-dialog"
      @close="closeStatusDialog"
      closeOnEsc
      closeOnOverlayClick
    >
      <mdui-icon-sync slot="icon"></mdui-icon-sync>
      <span slot="headline">运行时状态</span>

      <!-- 连接状态 -->
      <div class="connection-section">
        <div
          class="connection-row"
          :class="connectionStatus.checking ? 'state-checking' : connectionStatus.ok ? 'state-ok' : 'state-fail'"
        >
          <mdui-icon-sync
            v-if="connectionStatus.checking"
            class="connection-icon spinning"
          ></mdui-icon-sync>
          <mdui-icon-check-circle
            v-else-if="connectionStatus.ok"
            class="connection-icon"
          ></mdui-icon-check-circle>
          <mdui-icon-wifi-off
            v-else
            class="connection-icon"
          ></mdui-icon-wifi-off>
          <div class="connection-info">
            <span class="connection-label">
              <template v-if="connectionStatus.checking">正在连接运行时服务...</template>
              <template v-else-if="connectionStatus.ok">运行时服务已连接</template>
              <template v-else>运行时服务未连接</template>
            </span>
            <span v-if="connectionStatus.ok && connectionStatus.version" class="connection-version">
              v{{ connectionStatus.version }}
            </span>
            <span v-if="!connectionStatus.checking && !connectionStatus.ok" class="connection-hint">
              请确保已启动 FlatpakCN 运行时
            </span>
          </div>
          <mdui-button
            v-if="!connectionStatus.checking"
            variant="text"
            size="small"
            @click="checkConnection"
          >
            <mdui-icon-refresh slot="icon"></mdui-icon-refresh>
            刷新
          </mdui-button>
        </div>
      </div>

      <!-- 任务列表 -->
      <div v-if="connectionStatus.ok" class="tasks-section">
        <div class="tasks-header">
          <span class="tasks-title">任务队列</span>
          <span class="tasks-count" v-if="tasks.length">共 {{ tasks.length }} 个</span>
          <mdui-button-icon v-if="tasksLoading" size="small">
            <mdui-icon-sync class="spinning" slot="icon"></mdui-icon-sync>
          </mdui-button-icon>
        </div>

        <div v-if="tasks.length === 0 && !tasksLoading" class="tasks-empty">
          暂无任务
        </div>

        <div v-for="task in tasks" :key="task.id" class="task-item">
          <component :is="taskTypeIconName(task.task_type)" class="task-type-icon"></component>
          <div class="task-body">
            <div class="task-top">
              <span class="task-name">{{ taskAppName(task) }}</span>
              <span class="task-type">{{ taskTypeLabel(task.task_type) }}</span>
              <span class="task-status" :class="'status-' + task.status">
                <component
                  :is="taskStatusIconName(task.status)"
                  class="status-icon"
                  :class="{ spinning: task.status === 'running' }"
                ></component>
                {{ taskStatusLabel(task.status) }}
              </span>
            </div>
            <div v-if="task.status === 'running'" class="task-progress-track">
              <div
                class="task-progress-fill"
                :style="{ width: Math.min(task.progress || 0, 100) + '%' }"
              ></div>
            </div>
            <div class="task-bottom">
              <span class="task-id" :title="task.id">#{{ task.id.slice(0, 8) }}</span>
              <span class="task-time">{{ new Date(task.created_at).toLocaleString('zh-CN') }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 未连接时提示 -->
      <div v-else class="offline-tip">
        <p>连接运行时服务后可查看任务进度</p>
      </div>

      <!-- 底部操作按钮 -->
      <mdui-button slot="action" @click="closeStatusDialog">关闭</mdui-button>
    </mdui-dialog>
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

/* ===== FAB ===== */
.status-fab {
  position: fixed;
  right: 24px;
  bottom: 124px;
  z-index: 100;
}

.status-fab.ok {
  --mdui-fab-color: #4caf50;
}

.status-fab.fail {
  --mdui-fab-color: var(--mdui-color-error, #b3261e);
}

.status-fab.checking {
  --mdui-fab-color: var(--mdui-color-secondary, #625b71);
  animation: fab-pulse 1.5s infinite;
}

@keyframes fab-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(98, 91, 113, 0.4); }
  50% { box-shadow: 0 0 0 12px rgba(98, 91, 113, 0); }
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.spinning {
  animation: spin 1s linear infinite;
}

/* ===== 对话框 ===== */
.status-dialog {
  --mdui-dialog-width: min(520px, calc(100vw - 32px));
  --mdui-dialog-max-height: 80vh;
}

/* 连接状态区域 */
.connection-section {
  padding: 12px 24px;
}

.connection-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 8px;
}

.connection-row {
  transition: background-color 0.25s ease, color 0.25s ease;
}

.connection-row.state-ok {
  background: var(--mdui-color-primary-container, #e7e0ec);
  color: var(--mdui-color-on-primary-container, #4a4458);
}

.connection-row.state-fail {
  background: var(--mdui-color-error-container, #f9dedc);
  color: var(--mdui-color-on-error-container, #410e0b);
}

.connection-row.state-checking {
  background: var(--mdui-color-surface-variant, #e7e0ec);
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.connection-icon {
  font-size: 24px;
  flex-shrink: 0;
}

.connection-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.connection-label {
  font-weight: 500;
}

.connection-icon,
.connection-label,
.connection-version,
.connection-hint {
  transition: opacity 0.2s ease;
}

.connection-version {
  font-size: 0.8rem;
  opacity: 0.7;
}

.connection-hint {
  font-size: 0.8rem;
  opacity: 0.7;
}

/* 任务列表 */
.tasks-section {
  padding: 0 24px 16px;
  max-height: 420px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.tasks-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--mdui-color-outline-variant, #cac4d0);
}

.tasks-title {
  font-weight: 500;
}

.tasks-count {
  font-size: 0.8rem;
  opacity: 0.6;
}

.tasks-empty {
  text-align: center;
  padding: 32px 0;
  opacity: 0.5;
}

.task-item {
  display: flex;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--mdui-color-outline-variant, #cac4d0);
}

.task-item:last-child {
  border-bottom: none;
}

.task-type-icon {
  font-size: 20px;
  margin-top: 2px;
  flex-shrink: 0;
  opacity: 0.7;
}

.task-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.task-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.task-name {
  font-weight: 500;
  font-size: 0.95rem;
}

.task-type {
  font-size: 0.8rem;
  opacity: 0.6;
}

.task-status {
  font-size: 0.8rem;
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.status-icon {
  font-size: 16px;
}

.task-status.status-running {
  color: var(--mdui-color-primary, #6750a4);
}

.task-status.status-completed {
  color: #4caf50;
}

.task-status.status-failed {
  color: var(--mdui-color-error, #b3261e);
}

.task-status.status-pending {
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.task-status.status-cancelled {
  color: var(--mdui-color-on-surface-variant, #49454f);
}

/* 进度条 */
.task-progress-track {
  height: 4px;
  background: var(--mdui-color-surface-variant, #e7e0ec);
  border-radius: 2px;
  overflow: hidden;
}

.task-progress-fill {
  height: 100%;
  background: var(--mdui-color-primary, #6750a4);
  border-radius: 2px;
  transition: width 0.3s ease;
}

.task-bottom {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 0.75rem;
  opacity: 0.5;
}

.task-id {
  font-family: monospace;
}

/* 离线提示 */
.offline-tip {
  padding: 32px 24px;
  text-align: center;
  opacity: 0.6;
}
</style>
