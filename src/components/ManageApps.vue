<script setup>
import { ref, onMounted } from 'vue';
import { snackbar } from '../services/toast.js';
import AppModal from './AppModal.vue';
import AppListSkeleton from './AppListSkeleton.vue';
import {
  fetchInstalledList,
  removeApp,
  submitRemoveTask,
  runApp,
  fetchAppInfo,
} from '../services/runtimeApi.js';
import { fetchAppstreamBatch } from '../composables/useApi.js';
import { resolveUrl } from '../services/config.js';
import { friendlyErrorMessage } from '../services/errorText.js';

// 已安装应用列表
const installedApps = ref([]);
const appstreamMap = ref({}); // app_id -> appstream 详情（含 icon, summary）
const loading = ref(false);

// 操作状态
const operating = ref(false);
const operatingAppId = ref('');

// 确认卸载
const confirmRemove = ref(null); // appKey to confirm

/**
 * 行唯一键：同一应用可能从多个源（origin）安装（如 flathub/fedora 都有 Calculator），
 * 必须用 app_id + origin + installation 区分，避免不同源的行状态同步显示
 */
function appKey(app) {
  return `${app.app_id}@${app.origin || ''}@${app.installation || ''}`;
}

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
  try {
    const data = await fetchInstalledList({ app: true });
    installedApps.value = data.apps ?? [];
    // 批量获取已安装应用的 appstream 详情（图标、简介等）
    const appIds = installedApps.value.map(a => a.app_id).filter(Boolean);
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
    console.error('加载已安装应用列表失败', e);
    snackbar({ message: friendlyErrorMessage(e, '加载应用列表失败'), placement: 'bottom' });
    installedApps.value = [];
  } finally {
    loading.value = false;
  }
}

// ============ 图标解析（参考 AppCard 模式） ============

function appIcon(appId) {
  const icon = appstreamMap.value[appId]?.icon;
  if (!icon) return '';
  return resolveUrl(icon);
}

onMounted(loadApps);

// ============ 卸载应用 ============

function promptRemove(app) {
  confirmRemove.value = appKey(app);
}

function cancelRemove() {
  confirmRemove.value = null;
}

async function doRemove(app) {
  const key = appKey(app);
  operating.value = true;
  operatingAppId.value = key;
  try {
    // 传入所选行的安装范围（user/system），只卸载该范围的那一份，
    // 避免同一应用在 system+user 各装一份时 flatpak 交互提示导致失败
    const result = await submitRemoveTask(app.app_id, false, app.installation);
    confirmRemove.value = null;
    snackbar({
      message: `已提交卸载任务：${result.task_id?.slice(0, 8) || ''}`,
      placement: 'bottom',
    });
    // 1秒后刷新列表（让任务有时间被提交）
    setTimeout(() => loadApps(), 1000);
  } catch (e) {
    console.error('提交卸载任务失败', e);
    snackbar({ message: friendlyErrorMessage(e, '提交卸载任务失败'), placement: 'bottom' });
  } finally {
    operating.value = false;
    operatingAppId.value = '';
  }
}
// ============ 运行应用 ============

async function doRun(app) {
  const key = appKey(app);
  operating.value = true;
  operatingAppId.value = key;
  try {
    await runApp(app.app_id);
  } catch (e) {
    console.error('启动应用失败', e);
    snackbar({ message: friendlyErrorMessage(e, '启动应用失败'), placement: 'bottom' });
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
    console.error('获取应用信息失败', e);
    infoData.value = { app_id: appId, raw_info: friendlyErrorMessage(e, '获取应用信息失败') };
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
  <div class="manage-apps app-page">
    <!-- 已安装应用列表 -->
    <div class="list-header d-flex justify-content-between align-items-center gap-2">
      <h2 class="h5 fw-medium mb-0">已安装的应用 ({{ installedApps.length }})</h2>
      <button type="button" class="btn btn-outline-secondary" @click="loadApps">
        <i
          class="bi bi-arrow-clockwise me-1"
          :class="{ spinning: loading }"
          aria-hidden="true"
        ></i>
        刷新
      </button>
    </div>

    <!-- 加载中：骨架屏占位，保持与列表一致的高度 -->
    <AppListSkeleton v-if="loading" :count="4" />

    <!-- 空状态 -->
    <div v-else-if="installedApps.length === 0" class="empty-state text-center py-5">
      <i class="bi bi-grid-3x3-gap empty-icon d-block mb-2" aria-hidden="true"></i>
      <p class="mb-0">暂无已安装的应用</p>
      <p class="empty-hint mb-0">安装应用后可在此管理</p>
    </div>

    <!-- 应用列表 -->
    <div v-else class="app-list d-flex flex-column gap-2">
      <div v-for="app in installedApps" :key="appKey(app)" class="card app-card">
        <div class="card-body d-flex align-items-start gap-3">
          <!-- 图标是进详情页的站内真实链接 -->
          <router-link
            class="app-icon-wrapper"
            :to="{ name: 'app-detail', params: { appId: app.app_id } }"
          >
            <img
              v-if="appIcon(app.app_id)"
              :src="appIcon(app.app_id)"
              :alt="app.name || app.app_id"
              class="app-icon"
              loading="lazy"
              referrerpolicy="no-referrer"
              @error="$event.target.style.display = 'none'"
            />
            <div v-else class="app-icon-placeholder">
              <i class="bi bi-box-seam" aria-hidden="true"></i>
            </div>
          </router-link>
          <div class="app-info d-flex flex-column flex-grow-1 min-w-0">
            <div class="app-name fw-medium line-clamp-1">{{ app.name || app.app_id }}<span v-if="appstreamMap[app.app_id]?.name && appstreamMap[app.app_id]?.name !== (app.name || app.app_id)" class="localized-name">（{{ appstreamMap[app.app_id].name }}）</span></div>
            <div class="app-id-text text-body-secondary font-monospace text-truncate">{{ app.app_id }}</div>
            <div v-if="appstreamMap[app.app_id]?.summary" class="app-desc text-body-secondary line-clamp-2">{{ appstreamMap[app.app_id].summary }}</div>
            <div class="app-meta d-flex flex-wrap gap-1 mt-1">
              <span v-if="app.version" class="badge fw-normal text-body-secondary bg-body-tertiary">v{{ app.version }}</span>
              <span v-if="app.branch" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ app.branch }}</span>
              <span v-if="app.origin" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ app.origin }}</span>
              <span v-if="app.installation" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ app.installation === 'user' ? '用户' : '系统' }}</span>
            </div>
          </div>
          <div class="app-actions d-flex align-items-center gap-1 flex-shrink-0">
            <!-- 确认卸载状态 -->
            <template v-if="confirmRemove === appKey(app)">
              <button
                type="button"
                class="btn btn-sm btn-outline-secondary"
                @click="cancelRemove"
              >
                取消
              </button>
              <button
                type="button"
                class="btn btn-sm btn-danger"
                :disabled="operating && operatingAppId === appKey(app)"
                @click="doRemove(app)"
              >
                <span
                  v-if="operating && operatingAppId === appKey(app)"
                  class="spinner-border spinner-border-sm me-1"
                  aria-hidden="true"
                ></span>
                确认卸载
              </button>
            </template>
            <template v-else>
              <button
                type="button"
                class="btn btn-link app-icon-btn text-decoration-none"
                title="运行"
                aria-label="运行"
                :disabled="operating"
                @click="doRun(app)"
              >
                <i class="bi bi-play-fill" aria-hidden="true"></i>
              </button>
              <button
                type="button"
                class="btn btn-link app-icon-btn text-decoration-none"
                title="查看信息"
                aria-label="查看信息"
                @click="showInfo(app.app_id)"
              >
                <i class="bi bi-info-circle" aria-hidden="true"></i>
              </button>
              <button
                type="button"
                class="btn btn-link app-icon-btn text-decoration-none text-danger"
                title="卸载"
                aria-label="卸载"
                :disabled="operating"
                @click="promptRemove(app)"
              >
                <i class="bi bi-trash" aria-hidden="true"></i>
              </button>
            </template>
          </div>
        </div>
      </div>
    </div>

    <!-- 应用信息对话框 -->
    <AppModal
      v-model="infoDialog"
      headline="应用信息"
      icon="bi-info-circle"
      size="modal-lg"
      close-on-overlay-click
      close-on-esc
      @close="closeInfo"
    >
      <div v-if="infoLoading" class="text-center py-3">
        <div class="spinner-border text-primary" role="status">
          <span class="visually-hidden">加载中...</span>
        </div>
        <p class="mt-2 mb-0 small text-body-secondary">加载中...</p>
      </div>
      <pre v-else-if="infoData" class="info-pre font-monospace">{{ infoData.raw_info || JSON.stringify(infoData, null, 2) }}</pre>

      <template #footer>
        <button type="button" class="btn btn-primary" @click="closeInfo">关闭</button>
      </template>
    </AppModal>

    <!-- 日志对话框 -->
    <AppModal
      v-model="logDialog"
      :headline="logTitle"
      icon="bi-file-text"
      size="modal-lg"
      close-on-overlay-click
      close-on-esc
      @close="closeLog"
    >
      <pre class="log-pre font-monospace">{{ logContent }}</pre>

      <template #footer>
        <button type="button" class="btn btn-primary" @click="closeLog">关闭</button>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
/* 应用图标（点击图标进入详情，沿用原卡片中图标区可点击的行为） */
.app-icon-wrapper {
  display: block;
  width: 3rem;
  height: 3rem;
  flex-shrink: 0;
  /* 渲染成 <a> 后去掉链接默认样式 */
  text-decoration: none;
  cursor: pointer;
}

.app-icon,
.app-icon-placeholder {
  width: 3rem;
  height: 3rem;
  border-radius: 0.5rem;
  background: var(--bs-secondary-bg);
}

.app-icon {
  object-fit: contain;
}

.app-icon-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--bs-secondary-color);
  font-size: 1.5rem;
}

.min-w-0 {
  min-width: 0;
}

.app-card {
  border-radius: var(--app-radius);
}

/* 文本排版 */
.app-name {
  font-size: 1rem;
}

.localized-name {
  font-size: 0.8125rem;
  font-weight: 400;
  color: var(--bs-secondary-color);
}

.app-id-text {
  font-size: 0.75rem;
}

.app-desc {
  font-size: 0.8125rem;
  line-height: 1.4;
  margin-top: 0.125rem;
}

/* 空状态 */
.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 3rem;
  opacity: 0.4;
}

.empty-hint {
  opacity: 0.7;
}

/* 骨架屏 */
.skeleton-icon {
  width: 3rem;
  height: 3rem;
  flex-shrink: 0;
}

.skeleton-line {
  height: 0.75rem;
}

/* 对话框内容 */
.info-pre,
.log-pre {
  background: var(--bs-secondary-bg);
  padding: 0.75rem;
  border-radius: 0.5rem;
  font-size: 0.75rem;
  max-height: 400px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
}
</style>
