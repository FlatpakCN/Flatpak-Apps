<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import '@mdui/icons/play-arrow.js';
import '@mdui/icons/delete.js';
import '@mdui/icons/info.js';
import '@mdui/icons/refresh.js';
import {
  fetchInstalledList,
  removeApp,
  runApp,
  fetchAppInfo,
} from '../services/runtimeApi.js';

const router = useRouter();

// 已安装应用列表
const installedApps = ref([]);
const loading = ref(false);
const error = ref('');

// 操作状态
const operating = ref(false);
const operatingAppId = ref('');

// 确认卸载
const confirmRemove = ref(null); // app_id to confirm

// 应用信息对话框
const infoDialog = ref(null);
const infoData = ref(null);
const infoLoading = ref(false);

// 日志对话框
const logDialog = ref(null);
const logContent = ref('');
const logTitle = ref('');

// ============ 加载已安装应用 ============

async function loadApps() {
  loading.value = true;
  error.value = '';
  try {
    const data = await fetchInstalledList({ app: true });
    installedApps.value = data.apps ?? [];
  } catch (e) {
    error.value = e.message || '加载应用列表失败';
    installedApps.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(loadApps);

// ============ 卸载应用 ============

function promptRemove(app) {
  confirmRemove.value = app.app_id;
}

function cancelRemove() {
  confirmRemove.value = null;
}

async function doRemove(appId) {
  operating.value = true;
  operatingAppId.value = appId;
  error.value = '';
  try {
    const result = await removeApp(appId);
    await loadApps();
    showLog('卸载完成', result.stdout || '卸载成功');
  } catch (e) {
    error.value = e.message || '卸载失败';
  } finally {
    operating.value = false;
    operatingAppId.value = '';
    confirmRemove.value = null;
  }
}

// ============ 运行应用 ============

async function doRun(appId) {
  operating.value = true;
  operatingAppId.value = appId;
  try {
    await runApp(appId);
  } catch (e) {
    error.value = e.message || '启动应用失败';
  } finally {
    operating.value = false;
    operatingAppId.value = '';
  }
}

// ============ 查看信息 ============

async function showInfo(appId) {
  infoLoading.value = true;
  infoDialog.value = true;
  infoData.value = null;
  try {
    const data = await fetchAppInfo(appId);
    infoData.value = data;
  } catch (e) {
    infoData.value = { app_id: appId, raw_info: '获取信息失败: ' + e.message };
  } finally {
    infoLoading.value = false;
  }
}

function closeInfo() {
  infoDialog.value = false;
  infoData.value = null;
}

// ============ 日志显示 ============

function showLog(title, content) {
  logTitle.value = title;
  logContent.value = content;
  logDialog.value = true;
}

function closeLog() {
  logDialog.value = false;
}
</script>

<template>
  <div class="manage-apps">
    <!-- 已安装应用列表 -->
    <div class="list-header">
      <h2>已安装的应用 ({{ installedApps.length }})</h2>
      <mdui-button variant="outlined" @click="loadApps">
        <mdui-icon-refresh slot="icon"></mdui-icon-refresh>
        刷新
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

    <!-- 空状态 -->
    <div v-else-if="installedApps.length === 0" class="empty-state">
      <mdui-icon-apps-outage style="font-size: 48px; opacity: 0.4"></mdui-icon-apps-outage>
      <p>暂无已安装的应用</p>
      <p class="empty-hint">安装应用后可在此管理</p>
    </div>

    <!-- 应用列表 -->
    <div v-else class="app-list">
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
              <span v-if="app.installation" class="meta-tag">{{ app.installation === 'user' ? '用户' : '系统' }}</span>
            </div>
          </div>
          <div class="app-actions">
            <!-- 确认卸载状态 -->
            <template v-if="confirmRemove === app.app_id">
              <mdui-button
                variant="tonal"
                @click="cancelRemove"
              >
                取消
              </mdui-button>
              <mdui-button
                variant="tonal"
                color="error"
                :loading="operating && operatingAppId === app.app_id"
                @click="doRemove(app.app_id)"
              >
                确认卸载
              </mdui-button>
            </template>
            <template v-else>
              <mdui-button
                variant="text"
                title="运行"
                :disabled="operating"
                @click="doRun(app.app_id)"
              >
                <mdui-icon-play-arrow slot="icon"></mdui-icon-play-arrow>
              </mdui-button>
              <mdui-button
                variant="text"
                title="查看信息"
                @click="showInfo(app.app_id)"
              >
                <mdui-icon-info slot="icon"></mdui-icon-info>
              </mdui-button>
              <mdui-button
                variant="text"
                color="error"
                title="卸载"
                :disabled="operating"
                @click="promptRemove(app)"
              >
                <mdui-icon-delete slot="icon"></mdui-icon-delete>
              </mdui-button>
            </template>
          </div>
        </div>
      </mdui-card>
    </div>

    <!-- 应用信息对话框 -->
    <mdui-dialog
      :open="infoDialog"
      @close="closeInfo"
      @closed="infoDialog = false"
      closeOnEsc
      closeOnOverlayClick
    >
      <mdui-icon-info slot="icon"></mdui-icon-info>
      <span slot="headline">应用信息</span>

      <div v-if="infoLoading" style="padding: 16px 0; text-align: center;">
        <mdui-circular-progress></mdui-circular-progress>
        <p style="margin: 8px 0 0; color: var(--mdui-color-on-surface-variant);">加载中...</p>
      </div>
      <pre v-else-if="infoData" class="info-pre">{{ infoData.raw_info || JSON.stringify(infoData, null, 2) }}</pre>

      <mdui-button slot="action" @click="closeInfo">关闭</mdui-button>
    </mdui-dialog>

    <!-- 日志对话框 -->
    <mdui-dialog
      :open="logDialog"
      @close="closeLog"
      @closed="logDialog = false"
      closeOnEsc
      closeOnOverlayClick
    >
      <mdui-icon-article slot="icon"></mdui-icon-article>
      <span slot="headline">{{ logTitle }}</span>

      <pre class="log-pre">{{ logContent }}</pre>

      <mdui-button slot="action" @click="closeLog">关闭</mdui-button>
    </mdui-dialog>
  </div>
</template>

<style scoped>
.manage-apps {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 列表头部 */
.list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.list-header h2 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 500;
}

/* 加载 */
.loading-state {
  padding: 16px 0;
}

/* 空状态 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48px 24px;
  gap: 8px;
}

.empty-state p {
  margin: 0;
  color: var(--mdui-color-on-surface-variant, #49454f);
  font-size: 14px;
  text-align: center;
}

.empty-hint {
  opacity: 0.7;
}

/* 应用卡片 */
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
  align-items: flex-start;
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

.app-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

/* 错误 */
.error-card {
  padding: 12px 16px;
  background: var(--mdui-color-error-container, #f9dedc);
}

.error-card p {
  margin: 0;
  color: var(--mdui-color-on-error-container, #410e0b);
}

/* 对话框内容 */
.info-pre,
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
