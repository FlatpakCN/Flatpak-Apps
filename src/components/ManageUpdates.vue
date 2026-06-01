<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { snackbar } from 'mdui/functions/snackbar.js';
import '@mdui/icons/update.js';
import '@mdui/icons/update-disabled.js';
import { fetchInstalledList, fetchUpdates, submitUpdateTask } from '../services/runtimeApi.js';
import { fetchAppstreamBatch } from '../composables/useApi.js';
import { resolveUrl } from '../services/config.js';

const router = useRouter();

const updatableApps = ref([]);
const appstreamMap = ref({});
const loading = ref(false);
const error = ref('');
const updatingAll = ref(false);
const updatingIds = ref(new Set());
const logDialog = ref(false);
const logTitle = ref('');
const logContent = ref('');

async function loadApps() {
  loading.value = true;
  error.value = '';
  try {
    // 1. 获取有更新的应用 ID 列表
    const updates = await fetchUpdates();
    const updatableIds = new Set(updates.map(u => u.app_id));

    // 2. 获取已安装应用详情
    const data = await fetchInstalledList({ app: true });
    const allInstalled = data.apps ?? [];

    // 3. 只保留有更新的应用
    updatableApps.value = allInstalled.filter(app => updatableIds.has(app.app_id));

    // 4. 批量获取 appstream 详情（图标、简介等）
    const appIds = updatableApps.value.map(a => a.app_id).filter(Boolean);
    if (appIds.length > 0) {
      const batch = await fetchAppstreamBatch(appIds, 'zh');
      const map = {};
      batch.forEach(item => {
        if (item) {
          const key = item.app_id || item.id;
          if (key) map[key] = item;
        }
      });
      appstreamMap.value = map;
    }
  } catch (e) {
    error.value = e.message || '检查更新失败';
    updatableApps.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(loadApps);

function appIcon(appId) {
  const icon = appstreamMap.value[appId]?.icon;
  if (!icon) return '';
  return resolveUrl(icon);
}

function goToDetail(appId) {
  router.push({ name: 'app-detail', params: { appId } });
}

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
    const result = await submitUpdateTask([]);
    snackbar({
      message: `已提交全部更新任务：${result.task_id?.slice(0, 8) || ''}`,
      placement: 'bottom',
    });
    // 立即刷新列表（任务异步执行）
    await loadApps();
  } catch (e) {
    error.value = e.message || '提交更新任务失败';
  } finally {
    updatingAll.value = false;
  }
}

async function doUpdateOne(appId) {
  updatingIds.value.add(appId);
  error.value = '';
  try {
    const result = await submitUpdateTask([appId]);
    snackbar({
      message: `已提交更新任务：${result.task_id?.slice(0, 8) || ''}`,
      placement: 'bottom',
    });
    await loadApps();
  } catch (e) {
    error.value = e.message || `提交更新 ${appId} 任务失败`;
  } finally {
    updatingIds.value.delete(appId);
  }
}
</script>

<template>
  <div class="manage-updates">
    <!-- 操作栏 -->
    <div class="updates-header">
      <h2>待更新应用 ({{ updatableApps.length }})</h2>
      <mdui-button
        variant="tonal"
        :loading="updatingAll"
        :disabled="updatableApps.length === 0"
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

    <!-- 加载中 -->
    <div v-if="loading" class="loading-state">
      <mdui-linear-progress></mdui-linear-progress>
    </div>

    <!-- 空状态 — 无待更新应用 -->
    <div v-else-if="updatableApps.length === 0" class="empty-state">
      <mdui-icon-update-disabled class="empty-icon"></mdui-icon-update-disabled>
      <p>所有应用已是最新</p>
      <p class="empty-hint">暂无待更新的应用</p>
    </div>

    <!-- 待更新应用列表 -->
    <div v-else class="app-list">
      <div class="list-info">
        有 {{ updatableApps.length }} 个应用可以更新，点击单个应用可单独更新
      </div>
      <mdui-card
        v-for="app in updatableApps"
        :key="app.app_id"
        variant="elevated"
        class="app-card"
        clickable
      >
        <div class="app-card-content">
          <div class="app-icon-wrapper" @click="goToDetail(app.app_id)" style="cursor: pointer">
            <img
              v-if="appIcon(app.app_id)"
              :src="appIcon(app.app_id)"
              :alt="app.name || app.app_id"
              class="app-icon"
              loading="lazy"
              referrerpolicy="no-referrer"
              @error="$event.target.style.display = 'none'"
            />
            <div v-else class="app-icon-placeholder"></div>
          </div>
          <div class="app-info">
            <div class="app-name">{{ app.name || app.app_id }}<span v-if="appstreamMap[app.app_id]?.name && appstreamMap[app.app_id]?.name !== (app.name || app.app_id)" class="localized-name">（{{ appstreamMap[app.app_id].name }}）</span></div>
            <div class="app-id-text">{{ app.app_id }}</div>
            <div v-if="appstreamMap[app.app_id]?.summary" class="app-desc">{{ appstreamMap[app.app_id].summary }}</div>
            <div class="app-meta">
              <span v-if="app.version" class="meta-tag">v{{ app.version }}</span>
              <span v-if="app.branch" class="meta-tag">{{ app.branch }}</span>
              <span v-if="app.origin" class="meta-tag">{{ app.origin }}</span>
              <span v-if="app.installation" class="meta-tag">{{ app.installation }}</span>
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

.loading-state {
  padding: 8px 0;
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
  align-items: center;
  gap: 12px;
}

.app-icon-wrapper {
  flex-shrink: 0;
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.app-icon {
  width: 48px;
  height: 48px;
  object-fit: contain;
  border-radius: 12px;
}

.app-icon-placeholder {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  background: var(--mdui-color-surface-container-high, #ece6f0);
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
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.localized-name {
  font-weight: 400;
  font-size: 0.85rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  margin-left: 2px;
}

.app-id-text {
  font-size: 0.75rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  font-family: monospace;
}

.app-desc {
  font-size: 0.8rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
