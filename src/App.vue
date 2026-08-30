<script setup>
import '@mdui/icons/explore.js';
import '@mdui/icons/filter-alt.js';
import '@mdui/icons/manage-accounts.js';
import '@mdui/icons/search.js';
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
import '@mdui/icons/visibility.js';
import '@mdui/icons/delete-sweep.js';
import '@mdui/icons/content-copy.js';
import '@mdui/icons/info.js';
import { snackbar } from 'mdui/functions/snackbar.js';
import { useRouter, useRoute } from 'vue-router';
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';

const router = useRouter();
const route = useRoute();

// ===== 非 Linux 系统检测（全局提示一次，本地持久化） =====
const SYSTEM_NOTICE_KEY = 'non_linux_system_notice_dismissed';
const systemNoticeDialog = ref(false);

/**
 * 判断当前是否非 Linux 系统（Windows / macOS / iOS / Android / BSD 等）。
 * 为避免误报：先识别明确的其他系统（Android 的 UA/platform 也含 "Linux"，需先行排除），
 * 其余环境仅当能明确判定为 Linux 时才不提示。
 */
function isNonLinuxSystem() {
  const platform = String(navigator.platform || '').toLowerCase();
  const ua = String(navigator.userAgent || '').toLowerCase();

  // 明确的其他系统：Windows / macOS / iOS / Android
  const explicitOther =
    /win|mac|iphone|ipad|ipod|android/i.test(platform) ||
    /windows|mac os|iphone|ipad|ipod|android/i.test(ua);

  if (explicitOther) return true;

  // 其余情况：能明确判定为 Linux 才不提示
  return !(/linux/i.test(platform) || /linux/i.test(ua));
}

/** 关闭非 Linux 提示并持久化到本地，下次不再弹出 */
function dismissSystemNotice() {
  systemNoticeDialog.value = false;
  try {
    localStorage.setItem(SYSTEM_NOTICE_KEY, '1');
  } catch {
    // 持久化失败（如隐私模式）时忽略，仅在本次会话不重复提示
  }
}

const activeNav = computed(() => {
  if (route.path.startsWith('/filter')) return 'filter';
  if (route.path.startsWith('/search')) return 'search';
  if (route.path === '/') return 'browse';
  if (route.path.startsWith('/manage')) return 'manage';
  return '';
});

function onNavChange(e) {
  const val = e.target.value;
  if (!val) return;
  const currentNav = activeNav.value;
  if (val === currentNav) return;
  if (val === 'filter') {
    router.push('/filter/all');
  } else if (val === 'search') {
    router.push('/search');
  } else if (val === 'manage') {
    router.push('/manage/apps');
  } else {
    router.push('/');
  }
}

const showLoading = ref(false);
const loadingTimer = ref(null);

function startLoading() {
  loadingTimer.value = setTimeout(() => {
    showLoading.value = true;
  }, 200);
}

function stopLoading() {
  if (loadingTimer.value) {
    clearTimeout(loadingTimer.value);
    loadingTimer.value = null;
  }
  showLoading.value = false;
}

onMounted(() => {
  router.beforeEach((_to, _from) => {
    startLoading();
  });
  router.afterEach(() => {
    stopLoading();
  });
  router.onError(() => {
    stopLoading();
  });

  // 非 Linux 系统提示：仅提示一次，本地持久化后不再弹出
  try {
    if (isNonLinuxSystem() && !localStorage.getItem(SYSTEM_NOTICE_KEY)) {
      systemNoticeDialog.value = true;
    }
  } catch {
    // 环境检测或存储不可用时静默跳过
  }
});

onUnmounted(() => {
  stopLoading();
});

// ===== 运行时状态（所有页面可见） =====
const connectionStatus = ref({ checking: true, ok: false, version: '' });
let healthTimer = null;
// 连续失败计数：单次瞬时失败不翻转状态，避免连接状态闪烁
let consecutiveFailures = 0;

function getApiBase() {
  return localStorage.getItem('runtime_api_base') || 'http://127.0.0.1:52013';
}

/**
 * 健康检查
 * @param {object} [options]
 * @param {boolean} [options.immediate] - 手动刷新时立即反馈（不受连续失败阈值限制）
 */
async function checkConnection({ immediate = false } = {}) {
  try {
    const base = getApiBase();
    const res = await fetch(`${base}/api/health`);
    const body = await res.json();
    if (body.success) {
      consecutiveFailures = 0;
      connectionStatus.value.ok = true;
      try {
        const verRes = await fetch(`${base}/api/version`);
        const verBody = await verRes.json();
        if (verBody.success) {
          connectionStatus.value.version = verBody.data.version || '';
        }
      } catch {}
    } else {
      consecutiveFailures += 1;
      if (immediate || consecutiveFailures >= 2) connectionStatus.value.ok = false;
    }
  } catch {
    consecutiveFailures += 1;
    if (immediate || consecutiveFailures >= 2) connectionStatus.value.ok = false;
  }
  connectionStatus.value.checking = false;
}

const fabClass = computed(() => {
  if (connectionStatus.value.checking) return 'status-fab checking';
  if (connectionStatus.value.ok) return 'status-fab ok';
  return 'status-fab fail';
});

// 未安装运行时时展示的一键安装命令
const installCommand = 'curl -fsSL https://cnb.cool/FlatpakCN/Flatpak-Runtime/-/git/raw/master/scripts/install.sh | sudo sh';

async function copyInstallCommand() {
  try {
    await navigator.clipboard.writeText(installCommand);
    snackbar({ message: '安装命令已复制到剪贴板' });
  } catch {
    snackbar({ message: '复制失败，请手动选择命令复制' });
  }
}

/** 命令框聚焦时全选文本，便于一键复制 */
function onFieldFocus(e) {
  const field = e.target;
  const input = field.shadowRoot?.querySelector('input');
  if (input) {
    requestAnimationFrame(() => input.select());
  }
}

// ===== 任务队列 =====
const statusDialog = ref(false);
const tasks = ref([]);
const tasksLoading = ref(false);
let tasksPoller = null;

/**
 * 拉取任务列表
 * @param {boolean} [showSpinner] - 仅首次加载时显示加载动画；周期性轮询静默更新，
 *                                  避免每 3 秒切换 spinner/空态导致对话框闪烁
 */
async function fetchTasks(showSpinner = false) {
  if (!connectionStatus.value.ok) return;
  if (showSpinner) tasksLoading.value = true;
  try {
    const res = await fetch(`${getApiBase()}/api/tasks?limit=50`);
    const body = await res.json();
    if (body.success) {
      tasks.value = body.data || [];
    }
  } catch {
    // 静默
  } finally {
    if (showSpinner) tasksLoading.value = false;
  }
}

function openStatusDialog() {
  statusDialog.value = true;
  if (connectionStatus.value.ok) {
    fetchTasks(true);
    tasksPoller = setInterval(fetchTasks, 3000);
  }
}

/** 清理已结束的任务（Completed / Failed / Cancelled），保留进行中任务 */
async function cleanupTasks() {
  if (!connectionStatus.value.ok) return;
  try {
    const res = await fetch(`${getApiBase()}/api/tasks/cleanup`, {
      method: 'POST',
    });
    const body = await res.json();
    if (body.success) {
      const cleaned = body.data?.cleaned ?? 0;
      snackbar({
        message: cleaned > 0 ? `已清理 ${cleaned} 个已结束任务` : '没有需要清理的任务',
        placement: 'bottom',
      });
    }
  } catch {
    snackbar({ message: '清理任务失败', placement: 'bottom' });
  } finally {
    fetchTasks();
  }
}

/** 取消任务（排队中/运行中均可），成功后刷新列表 */
async function cancelTaskItem(task) {
  if (!connectionStatus.value.ok || !task) return;
  try {
    const res = await fetch(`${getApiBase()}/api/tasks/${encodeURIComponent(task.id)}/cancel`, {
      method: 'POST',
    });
    const body = await res.json();
    if (body.success) {
      snackbar({
        message: body.data?.status === 'cancelled' ? '任务已取消' : '取消成功',
        placement: 'bottom',
      });
    } else {
      snackbar({ message: body.error || '取消失败', placement: 'bottom' });
    }
  } catch {
    snackbar({ message: '取消失败：无法连接运行时服务', placement: 'bottom' });
  } finally {
    fetchTasks();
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
  // 兜底：避免返回空串导致 Vue 创建无效 vnode 的警告
  return map[type] || 'mdui-icon-circle';
}

function taskStatusIconName(status) {
  const map = {
    pending: 'mdui-icon-schedule',
    running: 'mdui-icon-sync',
    completed: 'mdui-icon-check-circle',
    failed: 'mdui-icon-error',
    cancelled: 'mdui-icon-cancel',
  };
  // 兜底：避免返回空串导致 Vue 创建无效 vnode 的警告
  return map[status] || 'mdui-icon-circle';
}

// ===== 实时终端日志（xterm.js 终端模拟器）=====
const terminalOpen = ref(false);
const selectedTask = ref(null);
const terminalEl = ref(null);
let taskWs = null;
let xtermInstance = null;

/** 创建/重建 xterm 终端实例（打开对话框时调用） */
async function ensureTerminal() {
  await nextTick();
  if (!terminalEl.value) return null;
  if (xtermInstance) {
    xtermInstance.dispose();
    xtermInstance = null;
  }
  const term = new Terminal({
    convertEol: true,          // \n 转 \r\n，避免换行异常
    scrollback: 5000,          // 保留足够回滚
    disableStdin: true,        // 只读终端
    cursorBlink: false,
    fontSize: 13,
    theme: { background: '#1e1e1e', foreground: '#d4d4d4' },
    allowProposedApi: false,
  });
  term.open(terminalEl.value);
  xtermInstance = term;
  return term;
}

/** 写入终端并自动滚动到底部 */
function termWrite(text) {
  if (xtermInstance && text) {
    xtermInstance.write(text);
    xtermInstance.scrollToBottom();
  }
}

async function openTaskTerminal(task) {
  if (taskWs) {
    taskWs.close();
    taskWs = null;
  }
  selectedTask.value = task;
  terminalOpen.value = true;
  await ensureTerminal();

  // 已结束的任务：任务列表接口不含 stdout/stderr，需拉取详情接口获取完整日志
  // （status 来自后端小写序列化，此处统一转小写再比较，防御性兼容）
  const st = (task.status || '').toLowerCase();
  if (st !== 'pending' && st !== 'running') {
    try {
      const res = await fetch(`${getApiBase()}/api/tasks/${encodeURIComponent(task.id)}`);
      const body = await res.json();
      const detail = body.data || {};
      const stdout = detail.stdout || '';
      const stderr = detail.stderr || '';
      if (stdout) termWrite(stdout);
      if (stderr) termWrite(`\x1b[31m${stderr}\x1b[0m`); // stderr 红色
      if (!stdout && !stderr) {
        termWrite('（该任务没有日志输出）\r\n');
      }
    } catch (e) {
      termWrite(`[错误] 获取日志失败: ${e.message}\r\n`);
    }
    return;
  }

  const base = getApiBase().replace(/^http/, 'ws');
  const wsUrl = `${base}/api/tasks/${encodeURIComponent(task.id)}/ws`;
  try {
    const ws = new WebSocket(wsUrl);
    taskWs = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'task_state') {
          termWrite(`\x1b[36m[状态] ${taskStatusLabel(msg.data.status)} (${msg.data.progress || 0}%)\x1b[0m\r\n`);
          // 打开日志时任务可能已运行一段时间：初始消息携带历史 stdout/stderr
          const initStdout = msg.data.stdout || '';
          const initStderr = msg.data.stderr || '';
          if (initStdout) termWrite(initStdout);
          if (initStderr) termWrite(`\x1b[31m${initStderr}\x1b[0m`);
        } else if (msg.type === 'task_update') {
          // 原始输出流（含 \r 进度条、ANSI），原样写入，xterm 原生渲染
          if (msg.data.message) termWrite(msg.data.message);
        } else if (msg.type === 'task_final') {
          const finalStdout = msg.data.stdout || '';
          const finalStderr = msg.data.stderr || '';
          if (finalStdout) termWrite(finalStdout);
          if (finalStderr) termWrite(`\x1b[31m${finalStderr}\x1b[0m`);
          const statusLabel = taskStatusLabel(msg.data.status);
          const exitInfo = msg.data.exit_code !== null ? ` (exit=${msg.data.exit_code})` : '';
          termWrite(`\x1b[36m[完成] ${statusLabel}${exitInfo}\x1b[0m\r\n`);
          // 任务结束后自动关闭 WebSocket
          setTimeout(() => {
            if (taskWs === ws) {
              ws.close();
              taskWs = null;
              // 刷新任务列表
              fetchTasks();
            }
          }, 1000);
        }
      } catch (e) {
        termWrite(`[解析错误] ${e.message}\r\n`);
      }
    };

    ws.onerror = () => {
      termWrite('\x1b[31m[错误] WebSocket 连接失败\x1b[0m\r\n');
    };

    ws.onclose = () => {
      if (taskWs === ws) taskWs = null;
    };
  } catch (e) {
    termWrite(`[错误] 连接失败: ${e.message}\r\n`);
  }
}

/** 手动停止实时日志（保留已显示内容） */
function stopRealtimeLog() {
  if (taskWs) {
    taskWs.close();
    taskWs = null;
  }
}

function closeTerminal() {
  terminalOpen.value = false;
  if (taskWs) {
    taskWs.close();
    taskWs = null;
  }
  // 延迟销毁终端实例，避免动画期间报错
  setTimeout(() => {
    if (!terminalOpen.value) {
      if (xtermInstance) {
        xtermInstance.dispose();
        xtermInstance = null;
      }
      selectedTask.value = null;
    }
  }, 500);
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
  <div class="app-layout">
    <main class="main-content">
      <router-view />
    </main>

    <!-- 浮动操作按钮：运行时状态（所有页面可见） -->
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
            class="connection-refresh-btn"
            @click="checkConnection({ immediate: true })"
          >
            <mdui-icon-refresh slot="icon"></mdui-icon-refresh>
            刷新
          </mdui-button>
        </div>
      </div>

      <!-- 未安装运行时时的一键安装提示 -->
      <div
        v-if="!connectionStatus.checking && !connectionStatus.ok"
        class="install-section"
      >
        <p class="install-title">尚未安装 FlatpakCN 运行时？</p>
        <p class="install-desc">在终端执行以下命令即可一键安装并开机自启：</p>
        <mdui-text-field
          class="install-cmd"
          :value="installCommand"
          label="安装"
          readonly
          variant="outlined"
          autocomplete="off"
          @focus="onFieldFocus($event)"
        >
          <mdui-button-icon slot="end-icon" @click.stop="copyInstallCommand">
            <mdui-icon-content-copy></mdui-icon-content-copy>
          </mdui-button-icon>
        </mdui-text-field>
      </div>

      <!-- 任务列表 -->
      <div v-if="connectionStatus.ok" class="tasks-section">
        <div class="tasks-header">
          <span class="tasks-title">任务队列</span>
          <span class="tasks-count" v-if="tasks.length">共 {{ tasks.length }} 个</span>
          <mdui-button-icon v-if="tasksLoading" size="small">
            <mdui-icon-sync class="spinning" slot="icon"></mdui-icon-sync>
          </mdui-button-icon>
          <mdui-button
            v-if="tasks.length > 0"
            class="tasks-clean-btn"
            variant="text"
            size="small"
            color="error"
            @click="cleanupTasks"
          >
            <mdui-icon-delete-sweep slot="icon"></mdui-icon-delete-sweep>
            清理
          </mdui-button>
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
              <!-- 取消按钮：仅对排队中/运行中的任务显示 -->
              <mdui-button
                v-if="task.status === 'pending' || task.status === 'running'"
                variant="text"
                size="small"
                class="cancel-task-btn"
                @click="cancelTaskItem(task)"
              >
                <mdui-icon-cancel slot="icon"></mdui-icon-cancel>
                取消
              </mdui-button>
              <mdui-button
                variant="text"
                size="small"
                class="view-log-btn"
                @click="openTaskTerminal(task)"
              >
                <mdui-icon-visibility slot="icon"></mdui-icon-visibility>
                日志
              </mdui-button>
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

    <!-- 非 Linux 系统提示对话框（仅提示一次） -->
    <mdui-dialog
      v-if="systemNoticeDialog"
      open
      class="system-notice-dialog"
      @close="dismissSystemNotice"
      closeOnEsc
      closeOnOverlayClick
    >
      <mdui-icon-info slot="icon"></mdui-icon-info>
      <span slot="headline">当前系统不受支持</span>

      <div class="system-notice-body">
        <p>
          检测到当前系统不是 Linux。Flatpak 应用商店与 FlatpakCN 运行时仅在
          Linux 系统上可用，应用安装、卸载与管理等功能可能无法正常工作。
        </p>
      </div>

      <mdui-button slot="action" @click="dismissSystemNotice">知道了</mdui-button>
    </mdui-dialog>

    <!-- 实时终端日志对话框 -->
    <mdui-dialog
      v-if="terminalOpen"
      open
      class="terminal-dialog"
      @close="closeTerminal"
      closeOnEsc
      closeOnOverlayClick
    >
      <mdui-icon-visibility slot="icon"></mdui-icon-visibility>
      <span slot="headline">
        任务日志
        <span v-if="selectedTask" class="terminal-task-id">
          #{{ selectedTask.id?.slice(0, 8) || '' }} {{ taskAppName(selectedTask) }}
        </span>
      </span>

      <div
        class="terminal-view"
        ref="terminalEl"
      ></div>

      <mdui-button slot="action" @click="closeTerminal">关闭</mdui-button>
    </mdui-dialog>

    <!-- 页面切换加载动画 -->
    <Transition name="loading-fade">
      <div v-if="showLoading" class="loading-overlay">
        <mdui-circular-progress></mdui-circular-progress>
      </div>
    </Transition>

    <mdui-navigation-bar
      :value="activeNav"
      @change="onNavChange"
      label-visibility="labeled"
    >
      <mdui-navigation-bar-item value="browse">
        <mdui-icon-explore slot="icon"></mdui-icon-explore>
        浏览
      </mdui-navigation-bar-item>
      <mdui-navigation-bar-item value="filter">
        <mdui-icon-filter-alt slot="icon"></mdui-icon-filter-alt>
        筛选
      </mdui-navigation-bar-item>
      <mdui-navigation-bar-item value="search">
        <mdui-icon-search slot="icon"></mdui-icon-search>
        搜索
      </mdui-navigation-bar-item>
      <mdui-navigation-bar-item value="manage">
        <mdui-icon-manage-accounts slot="icon"></mdui-icon-manage-accounts>
        管理
      </mdui-navigation-bar-item>
    </mdui-navigation-bar>
  </div>
</template>

<style scoped>
* {
  box-sizing: border-box;
}

.app-layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.main-content {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

/* 浮动操作按钮 */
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

/* 对话框 */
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

/* 一键安装提示 */
.install-section {
  margin-top: 12px;
  padding: 16px;
  border-radius: 12px;
  background: var(--mdui-color-surface-container-high);
}

.install-title {
  margin: 0 0 4px;
  font-size: 0.9rem;
  font-weight: 500;
}

.install-desc {
  margin: 0 0 12px;
  font-size: 0.8rem;
  color: var(--mdui-color-on-surface-variant);
}

.install-cmd {
  width: 100%;
  font-family: 'Fira Code', 'Cascadia Code', 'JetBrains Mono', monospace;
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

/* 清理按钮靠右 */
.tasks-clean-btn {
  margin-left: auto;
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

/* 页面切换加载动画 */
.loading-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.3);
  z-index: 9999;
}

.loading-fade-enter-active,
.loading-fade-leave-active {
  transition: opacity 0.2s ease;
}

.loading-fade-enter-from,
.loading-fade-leave-to {
  opacity: 0;
}

/* 取消任务按钮（红色调） */
.cancel-task-btn {
  color: var(--mdui-color-error);
}

/* 查看日志按钮 */
.view-log-btn {
  --mdui-button-text-color: var(--mdui-color-primary, #6750a4);
  font-size: 0.8rem;
  margin-left: auto;
}

/* 终端日志对话框 */
.terminal-dialog {
  --mdui-dialog-width: min(640px, calc(100vw - 32px));
  --mdui-dialog-max-height: 80vh;
}

/* 非 Linux 系统提示对话框 */
.system-notice-dialog {
  --mdui-dialog-width: min(420px, calc(100vw - 32px));
}

.system-notice-body p {
  margin: 0;
  line-height: 1.6;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.terminal-task-id {
  font-size: 0.8rem;
  opacity: 0.6;
  font-weight: normal;
  margin-left: 8px;
}

.terminal-view {
  background: #1e1e1e;
  border-radius: 8px;
  /* 固定高度，不随内容变化 */
  height: 420px;
  overflow: hidden;
  padding: 8px;
}

/* xterm 终端全宽渲染 */
.terminal-view .xterm {
  height: 100%;
}

.terminal-view .xterm .xterm-viewport {
  background: #1e1e1e;
}

/* ===== 移动端适配 ===== */
@media (max-width: 600px) {
  /* 状态对话框：窄屏下占满可用宽度，给内容留出更多空间 */
  .status-dialog {
    --mdui-dialog-width: calc(100vw - 16px);
    --mdui-dialog-max-height: 90vh;
  }

  /* 连接状态区：图标与文本上下堆叠，不再同一行 */
  .connection-section {
    padding: 8px 12px;
  }

  .connection-row {
    flex-direction: column;
    align-items: center;
    text-align: center;
    row-gap: 6px;
    padding: 12px;
  }

  .connection-info {
    flex: none;
    width: 100%;
    min-width: 0;
  }

  .connection-label {
    line-height: 1.4;
  }

  /* 刷新按钮在堆叠布局中水平居中 */
  .connection-refresh-btn {
    align-self: center;
  }

  /* 任务列表：缩窄留白 */
  .tasks-section {
    padding: 0 12px 12px;
  }

  /* 任务底部行（ID/时间/操作按钮）窄屏自动换行，避免溢出 */
  .task-bottom {
    flex-wrap: wrap;
    row-gap: 4px;
  }
}
</style>
