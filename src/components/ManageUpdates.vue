<script setup>
import { ref, onMounted } from 'vue';
import '@mdui/icons/update.js';
import '@mdui/icons/update-disabled.js';
import { fetchInstalledList, updateApps } from '../services/runtimeApi.js';

const installedApps = ref([]);
const updatingAll = ref(false);
const updatingIds = ref(new Set());
const logDialog = ref(false);
const logTitle = ref('');
const logContent = ref('');
const error = ref('');

async function loadApps() {
  try {
    const data = await fetchInstalledList({ app: true });
    installedApps.value = data.apps ?? [];
  } catch (e) {
    error.value = e.message || '加载应用列表失败';
  }
}

onMounted(loadApps);

function showLog(title, content) {
  logTitle.value = title;
  logContent.value = content;
  logDialog.value = true;
}

function closeLog() {
  logDialog.value = false;
}

async function doUpdateAll() {
  updatingAll.value = true;
  error.value = '';
  try {
    const result = await updateApps([]);
    showLog('更新全部', result.stdout || '所有应用已更新');
    await loadApps();
  } catch (e) {
    error.value = e.message || '更新失败';
  } finally {
    updatingAll.value = false;
  }
}

async function doUpdateOne(appId) {
  updatingIds.value.add(appId);
  error.value = '';
  try {
    const result = await updateApps([appId]);
    showLog(`更新 ${appId}`, result.stdout || '更新完成');
    await loadApps();
  } catch (e) {
    error.value = e.message || `更新 ${appId} 失败`;
  } finally {
    updatingIds.value.delete(appId);
  }
}
</script>

<template>
  <div class="manage-updates">
    <!-- 操作栏 -->
    <div class="updates-header">
      <h2>应用更新</h2>
      <mdui-button
        variant="tonal"
        :loading="updatingAll"
        :disabled="installedApps.length === 0"
        @click="doUpdateAll"
      >
        <mdui-icon-update slot="icon"></mdui-icon-update>
        更新全部
      </mdui-button>
    </div>

    <!-- 错误提示 -->
    <mdui-card v-if="error" variant="elevated" class="error-card">
      <p>{{ error }}</p>
    </mdui-card>

    <!-- 空状态 -->
    <div v-if="installedApps.length === 0" class="empty-state">
      <mdui-icon-update-disabled class="empty-icon"></mdui-icon-update-disabled>
      <p>暂无已安装的应用</p>
      <p class="empty-hint">安装应用后可在此处检查更新</p>
    </div>

    <!-- 已安装应用列表（可逐个更新） -->
    <div v-else class="app-list">
      <div class="list-info">
        已安装 {{ installedApps.length }} 个应用，点击单个应用可单独更新
      </div>
      <mdui-card
        v-for="app in installedApps"
        :key="app.app_id"
        variant="elevated"
        class="app-card"
      >
        <div class="app-card-content">
          <div class="app-info">
            <div class="app-name">{{ app.name || app.app_id }}</div>
            <div class="app-id-text">{{ app.app_id }}</div>
            <div class="app-meta">
              <span v-if="app.version" class="meta-tag">v{{ app.version }}</span>
              <span v-if="app.branch" class="meta-tag">{{ app.branch }}</span>
              <span v-if="app.origin" class="meta-tag">{{ app.origin }}</span>
            </div>
          </div>
          <mdui-button
            variant="outlined"
            :loading="updatingIds.has(app.app_id)"
            @click="doUpdateOne(app.app_id)"
          >
            <mdui-icon-update slot="icon"></mdui-icon-update>
            更新
          </mdui-button>
        </div>
      </mdui-card>
    </div>

    <!-- 日志对话框 -->
    <mdui-dialog v-if="logDialog" open @close="closeLog">
      <div class="dialog-content">
        <h3>{{ logTitle }}</h3>
        <pre class="log-pre">{{ logContent }}</pre>
      </div>
      <div class="dialog-actions">
        <mdui-button @click="closeLog">关闭</mdui-button>
      </div>
    </mdui-dialog>
  </div>
</template>

<style scoped>
.manage-updates {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.updates-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.updates-header h2 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 500;
}

.list-info {
  font-size: 0.85rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.error-card {
  padding: 12px 16px;
  background: var(--mdui-color-error-container, #f9dedc);
}

.error-card p {
  margin: 0;
  color: var(--mdui-color-on-error-container, #410e0b);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 0;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.empty-icon {
  font-size: 48px;
  opacity: 0.4;
}

.empty-hint {
  font-size: 0.85rem;
  opacity: 0.7;
}

.app-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.app-card {
  padding: 16px;
}

.app-card-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.app-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.app-name {
  font-size: 1rem;
  font-weight: 500;
}

.app-id-text {
  font-size: 0.75rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  font-family: monospace;
}

.app-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.meta-tag {
  font-size: 0.7rem;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--mdui-color-surface-container-high, #ece6f0);
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.dialog-content {
  padding: 16px;
}

.dialog-content h3 {
  margin: 0 0 12px;
  font-size: 1.125rem;
  font-weight: 500;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 8px 16px 16px;
}

.log-pre {
  background: var(--mdui-color-surface-container-highest, #e6e0e9);
  padding: 12px;
  border-radius: 8px;
  font-size: 0.75rem;
  max-height: 400px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
}
</style>
