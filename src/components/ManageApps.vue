<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { snackbar } from '../services/toast.js';
import AppModal from './AppModal.vue';
import AppListSkeleton from './AppListSkeleton.vue';
import {
  fetchInstalledList,
  removeApp,
  submitRemoveTask,
  submitUpdateTask,
  fetchTaskDetail,
  fetchUpdates,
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

onUnmounted(() => {
  // 离开页面停止更新任务轮询（任务本身在后端继续执行）
  if (updatePoller) clearInterval(updatePoller);
});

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

// ============ 克隆多开 ============
/** 克隆对话框目标应用 */
const cloneDialog = ref(null);
const cloneCopyData = ref(false);
const cloneStarting = ref(false);

function openCloneDialog(app) {
  cloneCopyData.value = false;
  cloneDialog.value = app;
}

async function doClone() {
  if (!cloneDialog.value || cloneStarting.value) return;
  cloneStarting.value = true;
  try {
    const result = await runApp(cloneDialog.value.app_id, [], {
      clone: true,
      copy_data: cloneCopyData.value,
    });
    snackbar({
      message: `克隆实例已启动${result.pid ? `（PID ${result.pid}）` : ''}`,
      placement: 'bottom',
    });
    cloneDialog.value = null;
  } catch (e) {
    console.error('克隆启动失败', e);
    snackbar({ message: friendlyErrorMessage(e, '克隆启动失败'), placement: 'bottom' });
  } finally {
    cloneStarting.value = false;
  }
}

// ============ 搜索与范围筛选（纯前端过滤） ============
const searchQuery = ref('');
/** 'all' | 'user' | 'system' */
const scopeFilter = ref('all');

const filteredApps = computed(() => {
  const kw = searchQuery.value.trim().toLowerCase();
  return installedApps.value.filter((app) => {
    if (scopeFilter.value !== 'all' && (app.installation || 'system') !== scopeFilter.value) {
      return false;
    }
    if (!kw) return true;
    const name = (app.name || '').toLowerCase();
    const appId = (app.app_id || '').toLowerCase();
    return name.includes(kw) || appId.includes(kw);
  });
});

// ============ 更新管理 ============
const checkingUpdates = ref(false);
/** 检查结果：[{ app_id, branch, origin }] */
const updates = ref([]);
/** 是否已执行过检查（区分「未检查」与「没有更新」） */
const updatesChecked = ref(false);
/** 没有更新时的提示模态框 */
const noUpdatesDialog = ref(false);
const updating = ref(false);
const updateProgress = ref(0);
let updatePoller = null;

/** 检查可更新的应用（remote-ls 较慢，手动触发） */
async function checkUpdates() {
  if (checkingUpdates.value || updating.value) return;
  checkingUpdates.value = true;
  try {
    updates.value = await fetchUpdates();
    updatesChecked.value = true;
    // 没有可更新应用时用模态框明确告知结果
    if (updates.value.length === 0) {
      noUpdatesDialog.value = true;
    }
  } catch (e) {
    console.error('检查更新失败', e);
    snackbar({ message: friendlyErrorMessage(e, '检查更新失败'), placement: 'bottom' });
  } finally {
    checkingUpdates.value = false;
  }
}

/** 轮询更新任务直到结束，结束后刷新列表与更新状态 */
function pollUpdateTask(taskId) {
  updatePoller = setInterval(async () => {
    try {
      const d = await fetchTaskDetail(taskId);
      updateProgress.value = d.progress || 0;
      if (['completed', 'failed', 'cancelled'].includes((d.status || '').toLowerCase())) {
        clearInterval(updatePoller);
        updatePoller = null;
        updating.value = false;
        updateProgress.value = 0;
        if (d.status === 'completed') {
          snackbar({ message: '更新完成', placement: 'bottom' });
        } else {
          snackbar({ message: '更新未完成', placement: 'bottom' });
          // 失败时展示任务输出，便于排查
          const log = [d.stdout, d.stderr].filter(Boolean).join('\n');
          if (log) showLog('更新日志', log);
        }
        updates.value = [];
        updatesChecked.value = false;
        await loadApps();
      }
    } catch {
      // 单次轮询失败忽略，下个周期重试
    }
  }, 2000);
}

/** 提交更新任务：appIds 为空数组表示更新全部 */
async function startUpdate(appIds) {
  if (updating.value) return;
  updating.value = true;
  updateProgress.value = 0;
  try {
    const result = await submitUpdateTask(appIds);
    if (result.task_id) pollUpdateTask(result.task_id);
  } catch (e) {
    updating.value = false;
    updateProgress.value = 0;
    console.error('提交更新任务失败', e);
    snackbar({ message: friendlyErrorMessage(e, '提交更新任务失败'), placement: 'bottom' });
  }
}
</script>

<template>
  <div class="manage-apps app-page">
    <!-- 已安装应用列表 -->
    <div class="list-header d-flex justify-content-between align-items-center gap-2 flex-wrap">
      <h2 class="h5 fw-medium mb-0">
        已安装的应用
        <template v-if="searchQuery.trim() || scopeFilter !== 'all'">
          ({{ filteredApps.length }}/{{ installedApps.length }})
        </template>
        <template v-else>({{ installedApps.length }})</template>
      </h2>
      <div class="d-flex gap-2 flex-wrap">
        <button
          type="button"
          class="btn btn-outline-primary"
          :disabled="checkingUpdates || updating"
          @click="checkUpdates"
        >
          <i
            class="bi bi-arrow-down-up-circle me-1"
            :class="{ spinning: checkingUpdates }"
            aria-hidden="true"
          ></i>
          {{ checkingUpdates ? '检查中…' : '检查更新' }}
        </button>
        <button type="button" class="btn btn-outline-secondary" @click="loadApps">
          <i
            class="bi bi-arrow-clockwise me-1"
            :class="{ spinning: loading }"
            aria-hidden="true"
          ></i>
          刷新
        </button>
      </div>
    </div>

    <!-- 搜索与范围筛选 -->
    <div class="d-flex gap-2 flex-wrap align-items-center">
      <div class="input-group manage-search">
        <span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span>
        <input
          v-model="searchQuery"
          type="text"
          class="form-control"
          placeholder="搜索名称或应用 ID…"
          aria-label="搜索已安装应用"
        />
        <button
          v-if="searchQuery"
          type="button"
          class="btn app-icon-btn"
          aria-label="清除搜索"
          @click="searchQuery = ''"
        >
          <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
      </div>
      <ul class="nav nav-pills gap-1 manage-scope-tabs">
        <li class="nav-item">
          <button
            type="button"
            class="nav-link"
            :class="{ active: scopeFilter === 'all' }"
            @click="scopeFilter = 'all'"
          >全部</button>
        </li>
        <li class="nav-item">
          <button
            type="button"
            class="nav-link"
            :class="{ active: scopeFilter === 'user' }"
            @click="scopeFilter = 'user'"
          >用户级</button>
        </li>
        <li class="nav-item">
          <button
            type="button"
            class="nav-link"
            :class="{ active: scopeFilter === 'system' }"
            @click="scopeFilter = 'system'"
          >系统级</button>
        </li>
      </ul>
    </div>

    <!-- 更新卡片：检查到可更新应用时显示 -->
    <div v-if="updatesChecked && updates.length > 0" class="card border-primary-subtle">
      <div class="card-body d-flex flex-column gap-2">
        <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">
          <span class="fw-medium">
            <i class="bi bi-arrow-down-up-circle text-primary me-1" aria-hidden="true"></i>
            {{ updates.length }} 个应用有更新
          </span>
          <button
            type="button"
            class="btn btn-sm btn-primary"
            :disabled="updating"
            @click="startUpdate([])"
          >
            <span v-if="updating" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
            全部更新
          </button>
        </div>
        <div v-if="updating" class="progress" style="height: 6px;">
          <div
            class="progress-bar progress-bar-striped progress-bar-animated"
            :style="{ width: `${updateProgress}%` }"
            role="progressbar"
            :aria-valuenow="updateProgress"
            aria-valuemin="0"
            aria-valuemax="100"
          ></div>
        </div>
        <div class="d-flex flex-wrap gap-2">
          <button
            v-for="u in updates"
            :key="`${u.app_id}:${u.branch}`"
            type="button"
            class="btn btn-sm btn-outline-secondary rounded-pill"
            :disabled="updating"
            :title="`更新 ${u.app_id}`"
            @click="startUpdate([u.app_id])"
          >
            {{ u.app_id }}
          </button>
        </div>
      </div>
    </div>
    <!-- 加载中：骨架屏占位，保持与列表一致的高度 -->
    <AppListSkeleton v-if="loading" :count="4" />

    <!-- 空状态（区分「没有安装」与「筛选无结果」） -->
    <div
      v-else-if="filteredApps.length === 0 && installedApps.length > 0"
      class="empty-state text-center py-5"
    >
      <i class="bi bi-funnel empty-icon d-block mb-2" aria-hidden="true"></i>
      <p class="mb-0">没有符合筛选条件的应用</p>
    </div>
    <div v-else-if="filteredApps.length === 0" class="empty-state text-center py-5">
      <i class="bi bi-grid-3x3-gap empty-icon d-block mb-2" aria-hidden="true"></i>
      <p class="mb-0">暂无已安装的应用</p>
      <p class="empty-hint mb-0">安装应用后可在此管理</p>
    </div>

    <!-- 应用列表 -->
    <div v-else class="app-list d-flex flex-column gap-2">
      <div v-for="app in filteredApps" :key="appKey(app)" class="card app-card">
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
                title="克隆多开"
                aria-label="克隆多开"
                :disabled="operating"
                @click="openCloneDialog(app)"
              >
                <i class="bi bi-collection-play" aria-hidden="true"></i>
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

    <!-- 没有更新：模态框提示 -->
    <AppModal
      v-model="noUpdatesDialog"
      headline="检查结果"
      icon="bi-check-circle"
      size="modal-sm"
    >
      <p class="mb-0 d-flex align-items-center gap-2">
        <i class="bi bi-check-circle-fill text-success fs-4" aria-hidden="true"></i>
        所有应用均为最新
      </p>

      <template #footer>
        <button type="button" class="btn btn-primary" @click="noUpdatesDialog = false">
          知道了
        </button>
      </template>
    </AppModal>

    <!-- 克隆多开对话框 -->
    <AppModal
      :model-value="!!cloneDialog"
      :headline="`克隆多开：${cloneDialog?.name || cloneDialog?.app_id || ''}`"
      icon="bi-collection-play"
      size="modal-sm"
      @close="cloneDialog = null"
    >
      <template v-if="cloneDialog">
        <p class="text-body-secondary small mb-2">
          以独立环境启动该应用的第二个实例（多开/双开）：独立的数据目录、独立的 D-Bus 实例名，
          可同时登录不同账号。首次启动如同全新安装。
        </p>
        <div class="form-check">
          <input
            id="clone-copy-data"
            v-model="cloneCopyData"
            type="checkbox"
            class="form-check-input"
          />
          <label class="form-check-label small" for="clone-copy-data">
            复制现有应用数据（登录状态、配置；数据量大时启动前需要等待复制）
          </label>
        </div>
        <p class="form-text mb-0">
          克隆数据保存在 ~/.flatpak-clones/{{ cloneDialog.app_id }}/ 下，删除对应目录即可重置。
        </p>
      </template>

      <template #footer>
        <button type="button" class="btn btn-outline-secondary" @click="cloneDialog = null">
          取消
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="cloneStarting"
          @click="doClone"
        >
          <span v-if="cloneStarting" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
          启动克隆
        </button>
      </template>
    </AppModal>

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

/* 搜索框与范围筛选 tab：与列表头部协调的紧凑尺寸 */
.manage-search {
  max-width: 20rem;
  flex: 1 1 12rem;
}

.manage-scope-tabs {
  margin-bottom: 0;
}

.manage-scope-tabs .nav-link {
  padding: 0.25rem 0.75rem;
  font-size: 0.875rem;
}
</style>
