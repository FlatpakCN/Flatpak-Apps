<script setup>
import { snackbar } from '../services/toast.js';
import { useRouter, useRoute } from 'vue-router';
import { ref, computed, onMounted, onUnmounted, nextTick, provide, watch } from 'vue';
import AppModal from '../components/AppModal.vue';
import AppFooter from '../components/AppFooter.vue';
import CodeInput from '../components/CodeInput.vue';
import TermView from '../components/TermView.vue';
import { authState, refreshAuth } from '../services/jumbotron.js';
import NotifPanel from '../components/NotifPanel.vue';
import NotifList from '../components/NotifList.vue';
import {
  unreadCount,
  fetchUnreadCount,
  fetchNotifications,
  markNotificationsRead,
} from '../services/notifications.js';
import {
  RUNTIME_INSTALL_COMMAND,
  RUNTIME_REPO_URL,
  RUNTIME_RELEASES_URL,
  checkRuntime,
  startRuntimePolling,
  stopRuntimePolling,
  useRuntimeStatus,
} from '../services/runtimeStatus.js';
import {
  cleanupFinishedTasks,
  fetchTasks as fetchTaskList,
  cancelTask as cancelRuntimeTask,
  fetchTaskDetail,
  fetchInstalledList,
} from '../services/runtimeApi.js';
import {
  authState as runtimeAuthState,
  buildRuntimeWsUrl,
  RUNTIME_CREDENTIALS_ROUTE,
} from '../services/runtimeAuth.js';
import { friendlyErrorMessage } from '../services/errorText.js';
import ToastHost from '../components/ToastHost.vue';
import DialogHost from '../components/DialogHost.vue';
import GlobalSearch from '../components/GlobalSearch.vue';
import SiteNotice from '../components/SiteNotice.vue';
import { setTheme } from '../services/config.js';
import { useDarkMode } from '../composables/useDarkMode.js';
import AppIcon from '../components/AppIcon.vue';
import {
  checkRuntimeVersion,
  runtimeVersionState,
  runtimeUpdateAvailable,
  LATEST_RUNTIME_VERSION,
  MIN_RUNTIME_VERSION,
} from '../services/runtimeVersion.js';

/** 版本过旧横幅的会话内关闭（不持久化：下次启动仍提醒） */
const versionWarningDismissed = ref(false);
const showVersionWarning = computed(
  () => runtimeVersionState.value.status === 'outdated' && !versionWarningDismissed.value,
);

function dismissVersionWarning() {
  versionWarningDismissed.value = true;
}

// ===== Cookie 隐私提示（首次访问显示，同意后本地记住不再弹出；政策页在主站） =====
const COOKIE_NOTICE_KEY = 'cookie_notice_dismissed';
// 同步写入 .flatpak.cn 父域 Cookie：主站与应用商店共享，站点重建后也不会重新弹出
const COOKIE_NOTICE_COOKIE = 'flatpak_cookie_notice';

function hasNoticeCookie() {
  return document.cookie.split('; ').includes(`${COOKIE_NOTICE_COOKIE}=1`);
}

function persistNoticeDismissed() {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  const domain = /(^|\.)flatpak\.cn$/.test(location.hostname) ? '; Domain=.flatpak.cn' : '';
  document.cookie = `${COOKIE_NOTICE_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax${domain}${secure}`;
}

function hasCookieNoticeDismissed() {
  try {
    if (localStorage.getItem(COOKIE_NOTICE_KEY)) {
      // 把旧版本仅存在 localStorage 的确认状态迁移到父域 Cookie
      persistNoticeDismissed();
      return true;
    }
  } catch {
    // 存储不可用（如隐私模式）时继续看 Cookie
  }
  return hasNoticeCookie();
}

// 仅客户端读取 Cookie/localStorage，避免 SSR 期间访问浏览器对象与 hydration 不一致
const cookieNoticeDismissed = ref(true);

function dismissCookieNotice() {
  cookieNoticeDismissed.value = true;
  try {
    localStorage.setItem(COOKIE_NOTICE_KEY, '1');
  } catch {
    // 忽略持久化失败，仅本次会话不再提示
  }
  try {
    persistNoticeDismissed();
  } catch {
    // 忽略 Cookie 写入失败
  }
}

const router = useRouter();
const route = useRoute();
const mainContent = ref(null);

// ===== 通知（已登录显示；Apps 站未引入 Bootstrap JS，下拉面板手动实现） =====
// 桌面端：顶栏铃铛下拉；移动端：右下角多功能 FAB（任务 / 通知），通知为右侧抽屉
const notifOpen = ref(false);
const notifWrap = ref(null);
const fabMenuOpen = ref(false);
const notifDrawerOpen = ref(false);
const fabWrap = ref(null);
const NOTIF_POLL_INTERVAL_MS = 3 * 60 * 1000;
let notifTimer = null;
let lastNotifRefresh = 0;

function toggleNotif() {
  notifOpen.value = !notifOpen.value;
  if (notifOpen.value) refreshNotifPanel();
}

/** 点击面板外部时关闭（原生监听，配合 ref 判断归属） */
function onDocClick(e) {
  const inDesktop = notifWrap.value && notifWrap.value.contains(e.target);
  const inFab = fabWrap.value && fabWrap.value.contains(e.target);
  if (notifOpen.value && !inDesktop) notifOpen.value = false;
  if (!inFab) {
    fabMenuOpen.value = false;
  }
}

/** 移动端浮动按钮：已登录展开多功能菜单（任务 / 通知）；未登录直达任务列表抽屉 */
function toggleFabMenu() {
  if (!authState.value.authenticated) {
    openStatusDialog();
    return;
  }
  fabMenuOpen.value = !fabMenuOpen.value;
}

/** 移动端菜单项：任务（打开服务状态抽屉，含任务队列与连接状态） */
function openMobileTask() {
  fabMenuOpen.value = false;
  openStatusDialog();
}

/** 移动端菜单项：通知（右侧抽屉，与任务列表抽屉同款交互，铃铛带未读角标） */
function openMobileNotif() {
  fabMenuOpen.value = false;
  notifDrawerOpen.value = true;
  refreshNotifPanel();
}

function closeNotifDrawer() {
  notifDrawerOpen.value = false;
}

function markAllRead() {
  markNotificationsRead({ all: true });
}

function scheduleNotifPolling() {
  stopNotifPolling();
  if (!authState.value.authenticated || document.visibilityState !== 'visible') return;
  const delay = lastNotifRefresh ? Math.max(0, lastNotifRefresh + NOTIF_POLL_INTERVAL_MS - Date.now()) : 0;
  notifTimer = setTimeout(() => {
    if (document.visibilityState !== 'visible' || !authState.value.authenticated) return;
    lastNotifRefresh = Date.now();
    fetchUnreadCount();
    scheduleNotifPolling();
  }, delay);
}

function stopNotifPolling() {
  clearTimeout(notifTimer);
  notifTimer = null;
}

function refreshNotifPanel() {
  lastNotifRefresh = Date.now();
  scheduleNotifPolling();
  fetchNotifications();
}

watch(
  () => authState.value.authenticated ? authState.value.user?.id : null,
  (userId) => {
    lastNotifRefresh = 0;
    if (userId != null) scheduleNotifPolling();
    else {
      stopNotifPolling();
      notifOpen.value = false;
      fabMenuOpen.value = false;
      notifDrawerOpen.value = false;
    }
  },
  { immediate: true }
);

function syncVisibleSession() {
  if (document.visibilityState === 'visible') refreshAuth();
}

function syncVisibility() {
  syncVisibleSession();
  scheduleNotifPolling();
}

onMounted(() => {
  document.addEventListener('click', onDocClick);
  document.addEventListener('visibilitychange', syncVisibility);
  window.addEventListener('focus', syncVisibleSession);
});
onUnmounted(() => {
  document.removeEventListener('click', onDocClick);
  document.removeEventListener('visibilitychange', syncVisibility);
  window.removeEventListener('focus', syncVisibleSession);
  stopNotifPolling();
});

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

const navItems = [
  { value: 'browse', label: '首页', icon: 'bi-house', to: '/' },
  { value: 'filter', label: '分类', icon: 'bi-grid', to: '/filter/all' },
  { value: 'search', label: '搜索', icon: 'bi-search', to: '/search' },
  { value: 'collections', label: '应用集', icon: 'bi-collection', to: '/collections' },
  { value: 'me', label: '我的', icon: 'bi-person', to: '/me' },
  { value: 'manage', label: '管理', icon: 'bi-gear', to: '/manage/apps' },
];
const desktopNavItems = navItems.filter(item => item.value !== 'search');
const { isDark } = useDarkMode();
const globalSearch = ref(null);
const searchShortcut = ref('Ctrl K');

const activeNav = computed(() => {
  if (route.name === 'user-collection') return 'collections';
  return route.name;
});

const showLoading = ref(false);
const loadingGuards = [];
let loadingTimer;
let loadingRoute;

function startLoading(to) {
  clearTimeout(loadingTimer);
  loadingRoute = to;
  loadingTimer = setTimeout(() => {
    showLoading.value = true;
  }, 200);
}

function stopLoading(to = loadingRoute) {
  if (to !== loadingRoute) return;
  clearTimeout(loadingTimer);
  loadingRoute = undefined;
  showLoading.value = false;
}

// 站内跨页面时同步账号，翻页和筛选无需重新检查。
watch(() => route.path, () => refreshAuth());

onMounted(() => {
  refreshAuth();
  if ('auth_error' in route.query) {
    const query = { ...route.query };
    delete query.auth_error;
    router.replace({ path: route.path, query, hash: route.hash });
    snackbar({ message: '登录未完成，请重新从 FlatpakCN 发起登录', placement: 'bottom' });
  }
  if (/Mac|iPhone|iPad/.test(navigator.platform)) searchShortcut.value = '⌘ K';
  cookieNoticeDismissed.value = hasCookieNoticeDismissed();
  loadingGuards.push(
    router.beforeEach(startLoading),
    router.afterEach(to => stopLoading(to)),
    router.onError((_error, to) => stopLoading(to)),
  );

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
  loadingGuards.forEach(remove => remove());
  stopLoading();
});

// ===== 运行时状态（共享状态，见 services/runtimeStatus.js）=====
const connectionStatus = useRuntimeStatus();
const checkConnection = checkRuntime;

/** 服务在线但凭证缺失/失效：本地接口全部会被 401 拒绝 */
const authIssue = computed(
  () =>
    connectionStatus.value.ok &&
    (runtimeAuthState.status === 'missing' || runtimeAuthState.status === 'invalid'),
);

const serviceState = computed(() => {
  if (connectionStatus.value.checking) return 'pending';
  if (authIssue.value || runtimeVersionState.value.status === 'outdated') return 'attention';
  return connectionStatus.value.ok ? 'online' : 'offline';
});

const installedAppIds = ref(new Set());
provide('installedAppIds', installedAppIds);

watch(
  [() => connectionStatus.value.ok, () => runtimeAuthState.status, () => route.name],
  async ([online, auth, page], _previous, onCleanup) => {
    if (!online || auth === 'missing' || auth === 'invalid') {
      installedAppIds.value = new Set();
      return;
    }
    if (page === 'manage' || page === 'not-found') return;

    let current = true;
    onCleanup(() => { current = false; });
    try {
      const { apps = [] } = await fetchInstalledList({ app: true });
      if (current) installedAppIds.value = new Set(apps.map(app => app.app_id));
    } catch {
      if (current) installedAppIds.value = new Set();
    }
  },
  { immediate: true },
);

const statusIconName = computed(() => {
  if (connectionStatus.value.checking) return 'bi-arrow-repeat';
  if (authIssue.value) return 'bi-key-fill';
  if (runtimeVersionState.value.status === 'outdated') return 'bi-exclamation-triangle-fill';
  return connectionStatus.value.ok ? 'bi-check-circle-fill' : 'bi-wifi-off';
});

/** 悬停提示用的完整描述 */
const statusText = computed(() => {
  if (connectionStatus.value.checking) return '正在连接 FlatpakCN 服务...';
  if (authIssue.value) {
    return runtimeAuthState.status === 'invalid'
      ? 'FlatpakCN 服务访问凭证无效，点击重新配置'
      : 'FlatpakCN 服务需要访问凭证，点击查看配置方式';
  }
  if (
    runtimeVersionState.value.status === 'outdated' &&
    connectionStatus.value.ok
  ) {
    return `FlatpakCN 服务版本过旧（${runtimeVersionState.value.version}，需要 ≥ ${MIN_RUNTIME_VERSION}），点击查看详情`;
  }
  if (connectionStatus.value.ok && runtimeUpdateAvailable.value) {
    return `FlatpakCN 服务有新版本（v${LATEST_RUNTIME_VERSION}），点击查看详情`;
  }
  return connectionStatus.value.ok ? 'FlatpakCN 服务已连接' : 'FlatpakCN 服务未连接，点击查看安装方式';
});

/** 按钮上的短文案 */
const statusLabel = computed(() => {
  if (connectionStatus.value.checking) return '连接中';
  if (authIssue.value) return '需凭证';
  if (
    connectionStatus.value.ok &&
    runtimeVersionState.value.status === 'outdated'
  ) {
    return '版本过旧';
  }
  return connectionStatus.value.ok ? '已连接' : '未连接';
});

// 未安装运行时时展示的一键安装命令
const installCommand = RUNTIME_INSTALL_COMMAND;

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
    const data = await fetchTaskList(50);
    tasks.value = Array.isArray(data) ? data : (data.tasks ?? []);
  } catch {
    // 静默（凭证缺失时由全局状态提示）
  } finally {
    if (showSpinner) tasksLoading.value = false;
  }
}

function startTasksPoller() {
  if (tasksPoller) return;
  fetchTasks(true);
  tasksPoller = setInterval(fetchTasks, 3000);
}

function stopTasksPoller() {
  if (tasksPoller) {
    clearInterval(tasksPoller);
    tasksPoller = null;
  }
}

watch(
  [statusDialog, () => connectionStatus.value.ok],
  ([open, ok]) => {
    if (open && ok) startTasksPoller();
    else stopTasksPoller();
  },
);

function openStatusDialog() {
  statusDialog.value = true;
}

/** 清理已结束的任务（Completed / Failed / Cancelled），保留进行中任务 */
async function cleanupTasks() {
  if (!connectionStatus.value.ok) return;
  try {
    const data = await cleanupFinishedTasks();
    const cleaned = data?.cleaned ?? 0;
    snackbar({
      message: cleaned > 0 ? `已清理 ${cleaned} 个已结束任务` : '没有需要清理的任务',
      placement: 'bottom',
    });
  } catch (e) {
    snackbar({ message: friendlyErrorMessage(e, '清理任务失败'), placement: 'bottom' });
  } finally {
    fetchTasks();
  }
}

/** 取消任务（排队中/运行中均可），成功后刷新列表 */
async function cancelTaskItem(task) {
  if (!connectionStatus.value.ok || !task) return;
  try {
    const data = await cancelRuntimeTask(task.id);
    snackbar({
      message: data?.status === 'cancelled' ? '任务已取消' : '取消成功',
      placement: 'bottom',
    });
  } catch (e) {
    snackbar({ message: friendlyErrorMessage(e, '取消任务失败'), placement: 'bottom' });
  } finally {
    fetchTasks();
  }
}

function closeStatusDialog() {
  statusDialog.value = false;
  stopTasksPoller();
  // 日志面板吸附在任务抽屉之上，抽屉关闭时跟随关闭并断开实时日志
  closeTerminal();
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
    install: 'bi-download',
    remove: 'bi-trash',
    update: 'bi-arrow-up-circle',
    'remote-add': 'bi-link-45deg',
    'remote-delete': 'bi-link-45deg',
    run: 'bi-play-fill',
    override: 'bi-sliders',
    'build-init': 'bi-folder2-open',
    build: 'bi-hammer',
    'build-bundle': 'bi-archive',
  };
  // 兜底：避免返回空串导致 Vue 创建无效 vnode 的警告
  return map[type] || 'bi-circle';
}

function taskStatusIconName(status) {
  const map = {
    pending: 'bi-clock',
    running: 'bi-arrow-repeat',
    completed: 'bi-check-circle',
    failed: 'bi-exclamation-circle',
    cancelled: 'bi-x-circle',
  };
  // 兜底：避免返回空串导致 Vue 创建无效 vnode 的警告
  return map[status] || 'bi-circle';
}

/** 任务状态对应的文字色 */
function taskStatusColor(status) {
  const map = {
    pending: 'secondary',
    running: 'primary',
    completed: 'success',
    failed: 'danger',
    cancelled: 'secondary',
  };
  return map[status] || 'secondary';
}

// ===== 实时终端日志（原生轻量终端视图 TermView，替代 xterm.js）=====
const terminalOpen = ref(false);
const selectedTask = ref(null);
const termView = ref(null);
let taskWs = null;

/** 写入终端（ANSI 着色、\r 进度条覆写、自动滚动由 TermView 内部处理） */
function termWrite(text) {
  termView.value?.write(text);
}

async function openTaskTerminal(task) {
  if (taskWs) {
    taskWs.close();
    taskWs = null;
  }
  selectedTask.value = task;
  terminalOpen.value = true;
  // 等模态框内容挂载后清空上一个任务的日志
  await nextTick();
  termView.value?.clear();

  // 已结束的任务：任务列表接口不含 stdout/stderr，需拉取详情接口获取完整日志
  // （status 来自后端小写序列化，此处统一转小写再比较，防御性兼容）
  const st = (task.status || '').toLowerCase();
  if (st !== 'pending' && st !== 'running') {
    try {
      const detail = (await fetchTaskDetail(task.id)) || {};
      const stdout = detail.stdout || '';
      const stderr = detail.stderr || '';
      if (stdout) termWrite(stdout);
      if (stderr) termWrite(`\x1b[31m${stderr}\x1b[0m`); // stderr 红色
      if (!stdout && !stderr) {
        termWrite('（该任务没有日志输出）\r\n');
      }
    } catch (e) {
      termWrite(`[错误] 获取日志失败: ${friendlyErrorMessage(e, '获取日志失败')}\r\n`);
    }
    return;
  }

  if (authIssue.value) {
    termWrite('\x1b[31m[错误] 需要访问凭证：请到「设置 → 访问凭证」填写 FlatpakCN 服务凭证后再查看实时日志\x1b[0m\r\n');
    return;
  }

  const wsUrl = buildRuntimeWsUrl(`/api/tasks/${encodeURIComponent(task.id)}/ws`);
  // 本次会话已展示的输出字节数（task_state 历史 + task_update 增量），
  // task_final 携带的是完整 stdout/stderr，只补结尾增量，避免整段日志重复输出
  let shownLen = 0;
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
          shownLen += initStdout.length + initStderr.length;
        } else if (msg.type === 'task_update') {
          // 原始输出流（含 \r 进度条、ANSI），原样写入，TermView 原生渲染
          if (msg.data.message) {
            termWrite(msg.data.message);
            shownLen += msg.data.message.length;
          }
        } else if (msg.type === 'task_final') {
          const finalStdout = msg.data.stdout || '';
          const finalStderr = msg.data.stderr || '';
          const stdoutDelta = finalStdout.length > shownLen ? finalStdout.slice(shownLen) : '';
          if (stdoutDelta) termWrite(stdoutDelta);
          const stderrDelta = finalStderr.length > shownLen ? finalStderr.slice(shownLen) : '';
          if (stderrDelta) termWrite(`\x1b[31m${stderrDelta}\x1b[0m`);
          const finalStatusLabel = taskStatusLabel(msg.data.status);
          const exitInfo = msg.data.exit_code !== null ? ` (exit=${msg.data.exit_code})` : '';
          termWrite(`\x1b[36m[完成] ${finalStatusLabel}${exitInfo}\x1b[0m\r\n`);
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
  selectedTask.value = null;
}

onMounted(() => {
  startRuntimePolling();
  // 运行时版本检测：低于最低兼容版本时全局横幅提示更新
  checkRuntimeVersion();
});

onUnmounted(() => {
  stopRuntimePolling();
  if (tasksPoller) clearInterval(tasksPoller);
});
</script>

<template>
  <div class="app-layout d-flex flex-column">
    <a href="#main-content" class="visually-hidden-focusable skip-link" @click.prevent="mainContent?.focus({ preventScroll: true })">跳到页面内容</a>
    <header class="fp-navbar app-navbar d-none md:d-block">
      <div class="fp-shell app-navbar__inner">
        <RouterLink class="app-navbar__brand fp-focus" to="/" aria-label="Flatpak Apps 首页">
          <span class="app-navbar__brand-box" aria-hidden="true"><span class="fp-brand-mark"></span></span>
          <span>Flatpak Apps<small>Linux 应用商店</small></span>
        </RouterLink>

        <nav class="app-navbar__nav d-none md:d-flex" aria-label="应用商店导航">
          <RouterLink
            v-for="item in desktopNavItems"
            :key="item.value"
            class="app-navbar__link fp-focus"
            :class="{ 'is-active': activeNav === item.value }"
            :aria-current="activeNav === item.value ? 'page' : undefined"
            :to="item.to"
          >{{ item.label }}</RouterLink>
        </nav>

        <div class="app-navbar__actions">
          <div class="app-navbar__search d-none md:d-flex" :class="{ 'is-active': activeNav === 'search' }">
            <RouterLink to="/search" class="app-navbar__search-link fp-focus" aria-label="搜索应用">
              <AppIcon name="search" aria-hidden="true" />
              <span>搜索应用</span>
            </RouterLink>
            <button
              type="button"
              class="fp-key fp-focus app-navbar__shortcut"
              aria-label="打开快速搜索"
              aria-haspopup="dialog"
              @click="globalSearch?.show()"
            >{{ searchShortcut }}</button>
          </div>
          <button
            type="button"
            class="fp-icon-control fp-focus md:d-none"
            aria-label="打开快速搜索"
            aria-haspopup="dialog"
            @click="globalSearch?.show()"
          ><AppIcon name="search" aria-hidden="true" /></button>


          <div v-if="authState.authenticated && authState.user" ref="notifWrap" class="position-relative d-none md:d-block">
            <button
              type="button"
              class="fp-icon-control fp-focus app-navbar__bell position-relative"
              aria-label="通知"
              :aria-expanded="notifOpen"
              @click="toggleNotif"
            >
              <AppIcon name="bell" aria-hidden="true" />
              <span v-if="unreadCount > 0 && !notifOpen" class="badge rounded-pill bg-danger notif-badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
            </button>
            <NotifPanel v-if="notifOpen" class="notif-dropdown" @navigate="notifOpen = false" />
          </div>

          <button
            type="button"
            class="fp-icon-control fp-focus app-navbar__theme"
            :aria-label="isDark ? '切换为浅色主题' : '切换为深色主题'"
            :title="isDark ? '切换为浅色主题' : '切换为深色主题'"
            @click="setTheme(isDark ? 'light' : 'dark')"
          >
            <AppIcon :name="isDark ? 'bi-sun' : 'bi-moon-stars'" />
          </button>

          <button
            type="button"
            class="fp-key-button fp-focus app-navbar__service"
            :data-state="serviceState"
            :title="statusText"
            :aria-label="statusText"
            @click="openStatusDialog"
          >
            <AppIcon :name="statusIconName" :class="{ spinning: connectionStatus.checking }" />
            <span>{{ statusLabel }}</span>
          </button>
        </div>
      </div>
    </header>

    <main id="main-content" ref="mainContent" class="main-content flex-grow-1 overflow-auto" tabindex="-1">
      <SiteNotice :defer-popup="systemNoticeDialog" />
      <!-- 运行时版本过旧：全局提示更新（不阻断使用，旧版功能照常） -->
      <div
        v-if="showVersionWarning"
        class="alert theme-warning rounded-0 mb-0 d-flex align-items-center justify-content-center gap-2 py-2 small"
        role="alert"
      >
        <AppIcon name="exclamation-triangle-fill" aria-hidden="true" />
        <span>
          检测到 FlatpakCN 服务版本
          <strong>{{ runtimeVersionState.version || '未知' }}</strong>
          过旧（需要 ≥ {{ MIN_RUNTIME_VERSION }}），缺少安装范围与提权能力，部分功能不可用。
        </span>
        <a
          href="https://cnb.cool/FlatpakCN/Flatpakcn-service"
          target="_blank"
          rel="noopener"
          class="alert-link text-nowrap"
        >更新服务</a>
        <button
          type="button"
          class="btn-close"
          aria-label="关闭提示"
          @click="dismissVersionWarning"
        ></button>
      </div>
      <div class="app-content fp-shell" :class="{ 'app-content--floating-clearance': route.name !== 'browse' }">
        <!-- 页面内容（Nuxt 布局插槽） -->
        <slot />
      </div>
      <!-- 页脚：移动端只在首页显示，其余页面隐藏（PC 端始终显示） -->
      <AppFooter :class="{ 'd-none md:d-block': route.name !== 'browse' }" />
    </main>

    <!-- 移动端底部导航（与顶部导航同一套配色） -->
    <nav class="navbar fp-navbar app-bottom-nav fixed-bottom md:d-none p-0" aria-label="应用商店导航">
      <div class="d-flex w-100 h-100 gap-1 px-1">
        <router-link
          v-for="item in navItems"
          :key="item.value"
          class="app-bottom-nav__item d-flex flex-column align-items-center justify-content-center flex-fill text-decoration-none gap-1 fp-focus"
          :class="{ active: activeNav === item.value }"
          :aria-current="activeNav === item.value ? 'page' : undefined"
          :to="item.to"
        >
          <AppIcon :name="item.icon" class="fs-md" />
          <span class="app-bottom-nav__label">{{ item.label }}</span>
        </router-link>
      </div>
    </nav>

    <!-- 移动端浮动按钮（右下角，与分页组件同款 lattice 样式且水平对齐，独立悬浮）：
         已登录点击弹出「任务 / 通知」菜单，未登录点击直达任务侧边栏抽屉 -->
    <div ref="fabWrap" class="md:d-none">
      <!-- 向上弹出菜单 -->
      <div v-if="fabMenuOpen" class="fab-menu fp-lattice">
        <button type="button" class="fab-action fp-focus" @click="openMobileTask">
          <AppIcon name="list-task" aria-hidden="true" />
          <span>任务</span>
        </button>
        <button type="button" class="fab-action fp-focus" @click="openMobileNotif">
          <span class="fab-action__icon position-relative">
            <AppIcon name="bell" aria-hidden="true" />
            <span v-if="unreadCount > 0" class="badge rounded-pill bg-danger fab-notif-badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
          </span>
          <span>通知</span>
        </button>
      </div>

      <!-- FAB 主按钮：已登录展开时 + 旋转为 ×，未登录时打开任务侧边栏 -->
      <button
        type="button"
        class="fp-lattice fp-focus status-fab"
        :class="{ 'is-open': fabMenuOpen }"
        :aria-label="authState.authenticated ? '快捷菜单' : '任务列表'"
        :aria-expanded="authState.authenticated ? fabMenuOpen : undefined"
        @click="toggleFabMenu"
      >
        <AppIcon name="plus-lg" v-if="authState.authenticated" class="fab-icon" aria-hidden="true" />
        <AppIcon name="list-task" v-else aria-hidden="true" />
      </button>
    </div>

    <!-- 服务状态右侧抽屉（替代模态框，更清晰） -->
    <div
      class="status-drawer"
      :class="{ open: statusDialog }"
      role="dialog"
      aria-modal="true"
      aria-label="服务状态"
    >
      <!-- 抽屉头部 -->
      <div class="status-drawer__header d-flex align-items-center gap-2">
        <AppIcon name="hdd-stack" aria-hidden="true" />
        <span class="fw-semibold">服务状态</span>
        <button
          type="button"
          class="btn-close ms-auto"
          aria-label="关闭"
          @click="closeStatusDialog"
        ></button>
      </div>

      <!-- 抽屉内容（滚动区） -->
      <div class="status-drawer__body">
      <!-- 连接状态 -->
      <div
        class="connection-row rounded-3 p-3 d-flex align-items-center gap-3"
        :class="connectionStatus.checking ? 'state-checking' : connectionStatus.ok ? 'state-ok' : 'state-fail'"
      >
        <AppIcon
          :name="statusIconName"
          class="fs-lg"
          :class="{ spinning: connectionStatus.checking }"
        />
        <div class="flex-grow-1 min-w-0">
          <div class="fw-medium">
            <template v-if="connectionStatus.checking">正在连接 FlatpakCN 服务...</template>
            <template v-else-if="connectionStatus.ok">FlatpakCN 服务已连接</template>
            <template v-else>FlatpakCN 服务未连接</template>
          </div>
          <div v-if="connectionStatus.ok && connectionStatus.version" class="small opacity-75">
            v{{ connectionStatus.version }}
          </div>
          <div v-if="!connectionStatus.checking && !connectionStatus.ok" class="small opacity-75">
            {{ connectionStatus.blocked ? '浏览器已拦截本地网络请求' : '请确保已启动 FlatpakCN 服务' }}
          </div>
        </div>
        <button
          v-if="!connectionStatus.checking"
          type="button"
          class="btn btn-sm btn-outline theme-secondary flex-shrink-0"
          @click="checkConnection({ immediate: true })"
        >
          <AppIcon name="arrow-clockwise" class="me-1" aria-hidden="true" />
          刷新
        </button>
      </div>

      <!-- 服务有新版本：非阻断提示，附 Release 页面入口 -->
      <div
        v-if="connectionStatus.ok && runtimeUpdateAvailable"
        class="mt-3 px-1 small fg-2"
      >
        <AppIcon name="arrow-up-circle" class="me-1 fg-info" aria-hidden="true" />
        服务有新版本 <strong>v{{ LATEST_RUNTIME_VERSION }}</strong> 可用，
        <a :href="RUNTIME_RELEASES_URL" target="_blank" rel="noopener">查看更新</a>
      </div>

      <!-- 未安装运行时的一键安装提示；被浏览器拦截本地网络时改为授权引导 -->
      <div v-if="!connectionStatus.checking && !connectionStatus.ok" class="mt-3 p-3 rounded-3 bg-2">
        <template v-if="connectionStatus.blocked">
          <p class="fw-medium mb-1">浏览器已拦截本地网络请求</p>
          <p class="small fg-2 mb-2">
            本站需要访问您电脑上的 FlatpakCN 服务（127.0.0.1），浏览器要求先获得授权：
            点击地址栏左侧的站点设置，将「本地网络访问」权限设为「允许」，然后点击右上角刷新重连。
          </p>
        </template>
        <template v-else>
          <p class="fw-medium mb-1">
            尚未安装
            <a :href="RUNTIME_REPO_URL" target="_blank" rel="noopener">FlatpakCN 服务</a>？
          </p>
          <p class="small fg-2 mb-2">在终端执行以下命令即可一键安装并开机自启：</p>
          <CodeInput :code="installCommand" label="安装命令" />
          <p class="small fg-2 mb-0 mt-2">
            FlatpakCN 服务为开源软件，仅在本地监听，不会上传您的个人数据。
          </p>
        </template>
      </div>

      <!-- 服务在线但凭证缺失/失效：功能接口全部 401 -->
      <div v-if="authIssue" class="mt-3 p-3 rounded-3 bg-subtle-warning">
        <p class="fw-medium mb-1">
          <AppIcon name="key-fill" class="me-1" aria-hidden="true" />
          {{ runtimeAuthState.status === 'invalid' ? '访问凭证无效' : '需要访问凭证' }}
        </p>
        <p class="small fg-2 mb-2">
          FlatpakCN 服务已启用访问认证。在终端执行
          <code>sudo cat /var/lib/flatpakcn/token</code>
          获取凭证，然后到设置页保存。
        </p>
        <router-link
          class="btn btn-sm btn-solid theme-primary"
          :to="RUNTIME_CREDENTIALS_ROUTE"
          @click="closeStatusDialog"
        >
          前往设置
        </router-link>
      </div>

      <!-- 任务列表（超出抽屉可视高度时内部滚动） -->
      <div v-if="connectionStatus.ok && !authIssue" class="mt-3 task-queue-scroll">
        <div class="d-flex align-items-center gap-2 border-top pt-3 mb-2">
          <span class="fw-medium">任务队列</span>
          <span v-if="tasks.length" class="small fg-2">共 {{ tasks.length }} 个</span>
          <span v-if="tasksLoading" class="spinner-border spinner-sm fg-primary" role="status">
            <span class="visually-hidden">加载中...</span>
          </span>
          <button
            v-if="tasks.length > 0"
            type="button"
            class="btn btn-sm btn-link fg-danger text-decoration-none ms-auto"
            @click="cleanupTasks"
          >
            <AppIcon name="trash3" class="me-1" aria-hidden="true" />
            清理
          </button>
        </div>

        <div v-if="tasks.length === 0 && !tasksLoading" class="text-center fg-2 py-4">
          暂无任务
        </div>

        <div
          v-for="task in tasks"
          :key="task.id"
          class="d-flex gap-3 py-2 border-bottom"
        >
          <AppIcon
            :name="taskTypeIconName(task.task_type)"
            class="fs-md opacity-75 mt-1"
          />
          <div class="flex-grow-1 min-w-0 d-flex flex-column gap-1">
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <span class="fw-medium">{{ taskAppName(task) }}</span>
              <span class="small fg-2">{{ taskTypeLabel(task.task_type) }}</span>
              <span
                class="small ms-auto d-flex align-items-center gap-1"
                :class="'text-' + taskStatusColor(task.status)"
              >
                <AppIcon
                  :name="taskStatusIconName(task.status)"
                  :class="{ spinning: task.status === 'running' }"
                />
                {{ taskStatusLabel(task.status) }}
              </span>
            </div>

            <div v-if="task.status === 'running'" class="progress" style="height: 4px">
              <div
                class="progress-bar"
                :style="{ width: Math.min(task.progress || 0, 100) + '%' }"
              ></div>
            </div>

            <div class="d-flex align-items-center gap-3 small fg-2">
              <span class="font-monospace" :title="task.id">#{{ task.id.slice(0, 8) }}</span>
              <span>{{ new Date(task.created_at).toLocaleString('zh-CN') }}</span>
              <button
                v-if="task.status === 'pending' || task.status === 'running'"
                type="button"
                class="btn btn-sm btn-link fg-danger text-decoration-none p-0"
                @click="cancelTaskItem(task)"
              >
                取消
              </button>
              <button
                type="button"
                class="btn btn-sm btn-link text-decoration-none p-0 ms-auto"
                @click="openTaskTerminal(task)"
              >
                <AppIcon name="eye" class="me-1" aria-hidden="true" />
                日志
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 未连接时提示 -->
      <div v-else-if="connectionStatus.ok" class="text-center fg-2 py-4">
        <p class="mb-0">配置访问凭证后可查看任务进度</p>
      </div>
      <div v-else class="text-center fg-2 py-4">
        <p class="mb-0">连接 FlatpakCN 服务后可查看任务进度</p>
      </div>
      </div>
    </div>

    <!-- 抽屉遮罩（淡入淡出） -->
    <Transition name="drawer-fade">
      <div
        v-if="statusDialog"
        class="status-drawer__backdrop"
        @click="closeStatusDialog"
      ></div>
    </Transition>

    <!-- 通知右侧抽屉（移动端，与任务列表抽屉同款交互） -->
    <div
      class="status-drawer"
      :class="{ open: notifDrawerOpen }"
      role="dialog"
      aria-modal="true"
      aria-label="通知"
    >
      <!-- 抽屉头部 -->
      <div class="status-drawer__header d-flex align-items-center gap-2">
        <AppIcon name="bell" aria-hidden="true" />
        <span class="fw-semibold">通知</span>
        <div class="ms-auto d-flex align-items-center gap-3">
          <button
            v-if="unreadCount > 0"
            type="button"
            class="btn btn-sm btn-link text-decoration-none p-0"
            @click="markAllRead"
          >全部已读</button>
          <button
            type="button"
            class="btn-close"
            aria-label="关闭"
            @click="closeNotifDrawer"
          ></button>
        </div>
      </div>

      <!-- 抽屉内容（滚动区） -->
      <div class="status-drawer__body notif-drawer-body">
        <NotifList @navigate="closeNotifDrawer" />
      </div>
    </div>

    <!-- 通知抽屉遮罩（淡入淡出） -->
    <Transition name="drawer-fade">
      <div
        v-if="notifDrawerOpen"
        class="status-drawer__backdrop"
        @click="closeNotifDrawer"
      ></div>
    </Transition>

    <!-- 非 Linux 系统提示对话框（仅提示一次） -->
    <AppModal
      v-model="systemNoticeDialog"
      headline="当前系统不受支持"
      icon="bi-info-circle"
      size="dialog-sm"
      @close="dismissSystemNotice"
    >
      <p class="mb-0 fg-2 system-notice-text">
        检测到当前系统不是 Linux。Flatpak 应用商店与 FlatpakCN 服务仅在
        Linux 系统上可用，应用安装、卸载与管理等功能可能无法正常工作。
      </p>

      <template #footer>
        <button type="button" class="btn btn-solid theme-primary" @click="dismissSystemNotice">知道了</button>
      </template>
    </AppModal>

    <!-- Cookie 隐私提示条（Bootstrap Alert，首次访问显示，政策页在主站） -->
    <div v-if="!cookieNoticeDismissed" class="alert theme-primary cookie-notice" role="alert">
      <div class="d-flex flex-wrap align-items-center gap-2">
        <span class="small">
          <AppIcon name="cookie" class="me-1" aria-hidden="true" />我们使用 Cookie 与本地存储保持登录状态并改善浏览体验。
          继续访问即表示同意<a href="https://flatpak.cn/privacy" target="_blank" rel="noopener" class="alert-link text-decoration-none">隐私政策</a>。
        </span>
        <button type="button" class="btn-close flex-shrink-0 ms-auto" aria-label="关闭" @click="dismissCookieNotice"></button>
      </div>
    </div>

    <!-- 实时日志面板：从状态抽屉底部滑出（点击任务「日志」时展开） -->
    <div class="task-log-panel" :class="{ open: terminalOpen }" role="region" aria-label="任务日志">
      <div class="d-flex align-items-center gap-2 px-3 py-2 border-bottom flex-shrink-0">
        <AppIcon name="terminal" aria-hidden="true" />
        <span class="fw-semibold">任务日志</span>
        <span v-if="selectedTask" class="small fg-2 text-truncate">
          #{{ selectedTask.id?.slice(0, 8) || '' }} {{ taskAppName(selectedTask) }}
        </span>
        <button
          type="button"
          class="btn-close ms-auto flex-shrink-0"
          aria-label="关闭日志"
          @click="closeTerminal"
        ></button>
      </div>
      <TermView ref="termView" class="task-log-term" />
    </div>

    <!-- 全局轻提示与对话框 -->
    <ToastHost />
    <DialogHost />
    <!-- 全局搜索浮层（Ctrl/⌘+K 或 / 唤起） -->
    <GlobalSearch ref="globalSearch" />

    <!-- 页面切换加载遮罩（无过渡动画，直接出现/消失） -->
    <div v-if="showLoading" class="loading-overlay">
      <div class="spinner-border fg-secondary" role="status">
        <span class="visually-hidden">加载中...</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.min-w-0 {
  min-width: 0;
}

.app-content {
  position: relative;
  min-height: 100%;
  padding-block: clamp(1.75rem, 3.3vw, 3rem) var(--fp-section-gap);
}

/* 移动端隐藏页脚的页面：底部为悬浮的分页组件与右下角按钮留出空间，最后一行内容不被遮挡 */
@media (max-width: 767.98px) {
  .app-content--floating-clearance {
    padding-bottom: calc(var(--app-bottom-nav-height) + 1rem + 3rem + 1rem);
  }
}

.app-layout {
  height: 100vh;
  height: 100dvh;
  --fp-logo: url('/logo-white.svg');
}

.skip-link {
  position: absolute;
  left: var(--fp-gutter);
  top: var(--fp-space-1);
  z-index: 1090;
  padding: var(--fp-space-1) var(--fp-space-3);
  color: var(--fp-ink);
  background: var(--fp-surface);
  border: 1px solid var(--fp-rule);
}

.app-navbar {
  position: relative;
  z-index: 3;
}

.app-navbar__inner {
  min-height: var(--fp-nav-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: clamp(0.5rem, 2vw, 2rem);
}

.app-navbar__brand {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 0.65rem;
  color: var(--fp-ink);
  text-decoration: none;
  font-size: 1.125rem;
  font-weight: 750;
  letter-spacing: -0.035em;
  line-height: 1.12;
}

.app-navbar__brand small {
  display: block;
  margin-top: 0.25rem;
  color: var(--fp-muted);
  font-size: 0.6875rem;
  font-weight: 500;
  letter-spacing: 0.04em;
}

.app-navbar__brand-box {
  width: 2.375rem;
  height: 2.375rem;
  display: grid;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--fp-brand) 78%, #302822);
  border-radius: 5px;
  background: var(--fp-brand);
  box-shadow: inset 0 1px #ffffff34;
}

.app-navbar__brand-box .fp-brand-mark {
  background: #fff6e5;
  width: 1.625rem;
  height: 1.625rem;
}

.app-navbar__nav {
  align-self: stretch;
  align-items: stretch;
  gap: clamp(0.125rem, 1vw, 1rem);
}

.app-navbar__link {
  position: relative;
  display: grid;
  place-items: center;
  padding-inline: clamp(0.375rem, 0.9vw, 0.875rem);
  color: var(--fp-muted);
  text-decoration: none;
  white-space: nowrap;
  font-size: 0.875rem;
}

.app-navbar__link:is(:hover, .is-active) {
  color: var(--fp-ink);
}

.app-navbar__link.is-active {
  font-weight: 670;
}

.app-navbar__link.is-active::after {
  content: '';
  position: absolute;
  height: 2px;
  inset: auto 0 -1px;
  background: var(--fp-accent);
}

.app-navbar__actions {
  display: flex;
  align-items: center;
  gap: var(--fp-space-1);
}

.app-navbar__search {
  align-items: center;
  width: clamp(7rem, 16vw, 15rem);
  min-height: 2.25rem;
  border: 1px solid var(--fp-rule);
  border-radius: var(--fp-control-radius);
  background: var(--fp-surface);
  box-shadow: inset 0 1px 2px color-mix(in srgb, var(--fp-ink) 7%, transparent);
}

.app-navbar__search:is(:hover, .is-active, :focus-within) {
  border-color: var(--fp-accent);
}

.app-navbar__search-link {
  flex: 1;
  align-self: stretch;
  display: inline-flex;
  align-items: center;
  gap: var(--fp-space-1);
  padding-inline: 0.625rem 0.25rem;
  color: var(--fp-muted);
  text-decoration: none;
  font-size: 0.8125rem;
  white-space: nowrap;
}

.app-navbar__search-link:focus-visible {
  outline-offset: -2px;
}

.app-navbar__shortcut {
  flex: none;
  margin-inline: 0.125rem 0.625rem;
}

.app-navbar__shortcut:hover {
  background: var(--fp-tint);
}

.app-navbar__service {
  white-space: nowrap;
  color: var(--fp-muted);
  font-size: 0.75rem;
}

.app-navbar__service[data-state="attention"] .app-icon { color: var(--fp-warning); }
.app-navbar__service[data-state="online"] .app-icon { color: var(--fp-success); }
.app-navbar__service[data-state="offline"] .app-icon { color: var(--fp-danger); }

@media (max-width: 1099.98px) {
  .app-navbar__shortcut {
    display: none;
  }
}

@media (max-width: 899.98px) {
  .app-navbar__service {
    width: 2.25rem;
    padding-inline: 0;
  }

  .app-navbar__service span {
    display: none;
  }
}

@media (max-width: 767.98px) {
  .app-navbar__inner {
    min-height: 3.75rem;
  }

  .app-navbar__brand {
    font-size: 1rem;
  }

  .app-navbar__brand-box {
    width: 2.125rem;
    height: 2.125rem;
  }

  .app-navbar__actions {
    gap: 0.375rem;
  }


}

.notif-badge {
  position: absolute;
  top: -4px;
  right: -6px;
  font-size: 0.6rem;
  padding: 0.15rem 0.3rem;
  line-height: 1.2;
}

/* 通知面板定位：桌面顶栏下拉（面板基础样式在 NotifPanel 组件内） */
.notif-dropdown {
  position: absolute;
  right: 0;
  top: calc(100% + 0.5rem);
  z-index: 1050;
}

/* 通知抽屉：内容区不留白，通知项通栏显示；列表不限高，由抽屉内容区统一滚动 */
.notif-drawer-body {
  padding: 0;
}
.notif-drawer-body :deep(.notif-list) {
  max-height: none;
}

.app-bottom-nav {
  min-height: 0;
  height: calc(var(--app-bottom-nav-height) + env(safe-area-inset-bottom, 0px));
  padding-bottom: env(safe-area-inset-bottom, 0px) !important;
  border-top: 1px solid var(--fp-border);
  border-bottom: 0;
}

.app-bottom-nav__item {
  position: relative;
  color: var(--fp-muted);
}

.app-bottom-nav__item:hover,
.app-bottom-nav__item:active,
.app-bottom-nav__item.active {
  color: var(--fp-accent);
  background: var(--fp-tint);
}

.app-bottom-nav__item.active {
  font-weight: 600;
}

.app-bottom-nav__item.active::before {
  content: '';
  position: absolute;
  inset: 0 calc(50% - 1rem) auto;
  height: 2px;
  background: var(--fp-accent);
}

.app-bottom-nav__item:focus-visible {
  outline-offset: -2px;
}

.app-bottom-nav__label {
  font-size: 0.7rem;
  line-height: 1;
}

/* 浮动多功能按钮（移动端，位于底部导航之上，与分页组件同款 lattice 样式且水平平行）：
   已登录点击弹出「任务 / 通知」菜单，未登录直达任务侧边栏抽屉 */
.status-fab {
  position: fixed;
  right: var(--fp-gutter);
  bottom: calc(var(--app-bottom-nav-height) + 1rem);
  z-index: 1038;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 3rem;
  min-height: 2.625rem;
  padding: 0.4rem 0.875rem;
  border: 0;
  color: var(--fp-ink);
  font-size: 0.875rem;
  line-height: 1.35;
  --fp-cell-line: var(--fp-rule);
  box-shadow: 0 4px 14px color-mix(in srgb, var(--fp-ink) 18%, transparent);
  transition: background-color var(--fp-motion);
  -webkit-tap-highlight-color: transparent;
}
.status-fab .app-icon {
  color: var(--fp-accent);
  font-size: 1rem;
}
@media (hover: hover) {
  .status-fab:hover {
    background: var(--fp-tint);
  }
}
.status-fab:active,
.status-fab.is-open {
  background: var(--fp-tint);
}
.status-fab:focus-visible {
  outline-offset: -2px;
}
.status-fab .fab-icon {
  transition: transform 0.2s ease;
}
.status-fab.is-open .fab-icon {
  transform: rotate(135deg);
}

/* FAB 向上弹出菜单：同款 lattice 竖向菜单，与主按钮独立 */
.fab-menu {
  position: fixed;
  right: var(--fp-gutter);
  bottom: calc(var(--app-bottom-nav-height) + 1rem + 2.625rem + 2 * var(--fp-overhang) + 0.5rem);
  z-index: 1038;
  display: flex;
  flex-direction: column;
  width: max-content;
  --fp-cell-line: var(--fp-rule);
  box-shadow: 0 4px 14px color-mix(in srgb, var(--fp-ink) 18%, transparent);
  animation: fabMenuIn 0.15s ease;
}

.fab-action {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--fp-space-2);
  min-height: 2.625rem;
  padding: 0.4rem 0.875rem;
  border: 0;
  background: transparent;
  color: var(--fp-ink);
  font-size: 0.875rem;
  line-height: 1.35;
  white-space: nowrap;
  transition: background-color var(--fp-motion);
  -webkit-tap-highlight-color: transparent;
}
.fab-action + .fab-action {
  border-top: 1px solid var(--fp-guide);
}
.fab-action .app-icon {
  color: var(--fp-accent);
  font-size: 1rem;
}
@media (hover: hover) {
  .fab-action:hover {
    background: var(--fp-tint);
  }
}
.fab-action:active {
  background: var(--fp-tint);
}
.fab-action:focus-visible {
  outline-offset: -2px;
}
.fab-action__icon {
  display: inline-flex;
  align-items: center;
  line-height: 1;
}
.fab-action__icon .badge {
  position: absolute;
  top: -0.45rem;
  right: -0.55rem;
  font-size: 0.6rem;
  padding: 0.15rem 0.3rem;
  line-height: 1.2;
}

@keyframes fabMenuIn {
  from {
    opacity: 0;
    transform: translateY(0.4rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 连接状态区域 */
.connection-row {
}

.connection-row.state-ok {
  background: var(--bs-success-bg-subtle);
  color: var(--bs-success-text-emphasis);
}

.connection-row.state-fail {
  background: var(--bs-danger-bg-subtle);
  color: var(--bs-danger-text-emphasis);
}

.connection-row.state-checking {
  background: var(--bs-bg-2);
  color: var(--bs-fg-2);
}

.system-notice-text {
  line-height: 1.6;
}

/* Cookie 隐私提示条：Bootstrap Alert 底部悬浮（alert 语义变量自动适配深色模式）；
   移动端抬高避开底部导航，z-index 低于抽屉(1045)/模态框(1055) */
.cookie-notice {
  position: fixed;
  left: 0.75rem;
  right: 0.75rem;
  bottom: 0.75rem;
  z-index: 1035;
  color: var(--fp-ink);
  background: var(--fp-surface);
  border-color: var(--fp-rule);
  box-shadow: var(--fp-sheet-shadow);
}

@media (min-width: 768px) {
  /* 桌面端只占右侧一半宽度 */
  .cookie-notice {
    left: auto;
    width: 50%;
  }
}

@media (max-width: 767.98px) {
  /* 移动端放到顶部：底部有底栏导航与浮动按钮（FAB），会遮住提示条的关闭按钮 */
  .cookie-notice {
    top: calc(0.5rem + env(safe-area-inset-top, 0px));
    bottom: auto;
    left: 0.5rem;
    right: 0.5rem;
  }
}

/* 任务日志面板：吸附在状态抽屉（26rem，最大 92vw）内底部，打开时向上滑出 */
.task-log-panel {
  position: fixed;
  right: 0;
  bottom: 0;
  width: 26rem;
  max-width: 92vw;
  height: min(45vh, 20rem);
  background: var(--bs-bg-body);
  box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.18);
  border-top: 1px solid var(--bs-border-color);
  display: flex;
  flex-direction: column;
  z-index: 1050; /* 高于抽屉(1045)，日志面板覆盖在抽屉之上 */
  transform: translateY(100%);
  visibility: hidden;
  transition: transform 0.25s ease, visibility 0.25s;
}

.task-log-panel.open {
  transform: translateY(0);
  visibility: visible;
}

.task-log-term {
  flex: 1 1 auto;
  min-height: 0;
}

@media (max-width: 575.98px) {
  /* 手机端抽屉为全屏，日志面板同样全屏覆盖 */
  .task-log-panel {
    width: 100vw;
    max-width: 100vw;
    height: 100vh;
    height: 100dvh;
  }
}

/* 任务队列：超出抽屉高度时内部滚动，不撑破抽屉布局 */
.task-queue-scroll {
  max-height: calc(100dvh - 220px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
</style>

