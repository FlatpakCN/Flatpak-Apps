<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { snackbar } from '../services/toast.js';
import AppModal from './AppModal.vue';
import RuntimeErrorMessage from './RuntimeErrorMessage.vue';
import AppListSkeleton from './AppListSkeleton.vue';
import PermissionPanel from './PermissionPanel.vue';
import {
  fetchInstalledList,
  fetchAllRemotes,
  fetchUserData,
  deleteUserData,
  submitRemoveTask,
  submitInstallTask,
  submitUpdateTask,
  fetchUpdates,
  runApp,
  fetchAppInfo,
  verifyElevation,
} from '../services/runtimeApi.js';
import { fetchAppSummaries } from '../services/api.js';
import { installedKey, installedRef, isFlatParkRemote, matchingInstance } from '../services/appInstall.js';
import { loadInstalledInstances, waitForTask } from '../composables/useTaskMonitor.js';
import { resolveUrl } from '../services/config.js';
import { friendlyErrorMessage } from '../services/errorText.js';
import { rankInstallSources, remoteScope } from '../services/flathubSource.js';
import { exactAppRefsSupported, flatpakrefSupported, runtimeVersionState } from '../services/runtimeVersion.js';
import AppIcon from './AppIcon.vue';

// 已安装应用列表
const installedApps = ref([]);
const appstreamMap = ref({}); // app_id -> 应用摘要
const userDataMap = ref({}); // app_id -> 用户数据占用字节数
const loading = ref(true);

// 操作状态
const operating = ref(false);
const operatingAppId = ref('');

// 确认卸载
const confirmRemove = ref(null); // appKey to confirm

const appKey = installedKey;
const manageAbort = new AbortController();

const elevationOpen = ref(false);
const elevationPassword = ref('');
const elevationError = ref('');
const elevationChecking = ref(false);
let resolveElevation;

function finishElevation(password = null) {
  elevationOpen.value = false;
  elevationPassword.value = '';
  resolveElevation?.(password);
  resolveElevation = undefined;
}

function requestElevation(system) {
  if (!system || runtimeVersionState.value.privileged) return Promise.resolve(undefined);
  if (resolveElevation) return Promise.resolve(null);
  elevationError.value = '';
  elevationOpen.value = true;
  return new Promise(resolve => { resolveElevation = resolve; });
}

async function confirmElevation() {
  if (!elevationPassword.value || elevationChecking.value) return;
  const password = elevationPassword.value;
  elevationChecking.value = true;
  elevationError.value = '';
  try {
    await verifyElevation(password);
    finishElevation(password);
  } catch (error) {
    elevationError.value = friendlyErrorMessage(error, '无法验证本机密码');
  } finally {
    elevationChecking.value = false;
  }
}

function managedTarget(app, crossScope = false) {
  const installation = ['user', 'system'].includes(app.installation) ? app.installation : undefined;
  const targetRef = exactAppRefsSupported.value && installation ? installedRef(app) : undefined;
  const peers = app.is_runtime ? runtimes.value : installedApps.value;
  if (!targetRef && peers.some(item => item.app_id === app.app_id && appKey(item) !== appKey(app) &&
      (crossScope || !installation || item.installation === installation))) {
    throw new Error('发现多个安装实例，请升级 FlatpakCN 服务后选择具体实例。');
  }
  return { installation, target_ref: targetRef };
}

// 应用设置对话框（信息 / 权限 / 数据 三个标签页）
const settingsDialog = ref(false);
const settingsApp = ref(null);
/** 当前激活的标签页：info | perm | data */
const settingsTab = ref('info');
const infoData = ref(null);
const infoLoading = ref(false);

function openSettings(app) {
  settingsApp.value = app;
  settingsTab.value = 'info';
  infoData.value = null;
  clearDataArmed.value = null;
  settingsDialog.value = true;
  // 信息页数据按需加载（权限页由 PermissionPanel 自加载，数据页读 userDataMap）
  loadAppInfo(app);
}

async function loadAppInfo(app) {
  const appId = app.app_id;
  infoLoading.value = true;
  try {
    // 按该行实际安装范围查询：用户级独装的应用不能用系统级去查（会报未安装）
    const target = managedTarget(app);
    infoData.value = await fetchAppInfo(appId, target.installation, target.target_ref);
  } catch (e) {
    if (e?.code === 404) {
      // 未安装属于可预期的状态（列表过期/已在别处卸载），不作为致命错误
      infoData.value = { app_id: appId, raw_info: '该应用当前未安装（可能已被卸载），请刷新列表后重试。' };
    } else {
      console.error('获取应用信息失败', e);
      infoData.value = { app_id: appId, raw_info: friendlyErrorMessage(e, '获取应用信息失败') };
    }
  } finally {
    infoLoading.value = false;
  }
}

// ============ 信息页解析 ============
/**
 * 将 `flatpak info` 文本解析为键值对列表。
 * 格式规律：首个非空行为标题；其余行均为「标签： 值」，值可能为空或换行续写。
 * 解析不出键值对（如错误信息）时返回 null，由调用方回退为原文展示。
 */
const infoRows = computed(() => {
  const raw = infoData.value?.raw_info;
  if (!raw) return null;
  const lines = raw.split('\n');
  const rows = [];
  let titleSkipped = false;
  for (const line of lines) {
    if (!line.trim()) continue;
    // 匹配「标签： 值」/「Label: value」（标签与冒号间可有缩进）
    const m = line.match(/^\s*([^:：]{1,40})[：:]\s?(.*)$/);
    if (m && m[2] !== undefined) {
      // 普通行：新键值对（值为空也保留，如 SDK）
      rows.push({ label: m[1].trim(), value: m[2].trim() });
    } else if (rows.length && line.startsWith(' ')) {
      // 无冒号的缩进行：视为上一项的续写内容
      rows[rows.length - 1].value += '\n' + line.trim();
    } else if (!titleSkipped) {
      // 首个非键值行为应用标题，跳过
      titleSkipped = true;
    } else {
      return null; // 结构不符，回退原文
    }
  }
  return rows.length ? rows : null;
});

/** 标题行（首个非键值行），如 "Flatseal - Manage Flatpak permissions" */
const infoTitle = computed(() => {
  const raw = infoData.value?.raw_info;
  if (!raw || !infoRows.value) return '';
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s*[^:：]{1,40}[：:]\s?/.test(line)) return line.trim();
  }
  return '';
});

/** 提交/上级等哈希类信息用等宽字体展示 */
function isCommitInfo(row) {
  return ['提交', '上级', 'Commit', 'Parent'].includes(row.label);
}

// ============ 清除用户数据（设置 → 数据页） ============
/** 处于「确认清除」状态的 app_id（null 表示未进入确认态） */
const clearDataArmed = ref(null);
const clearingData = ref(false);

async function doClearData(app) {
  if (clearingData.value) return;
  clearingData.value = true;
  try {
    await deleteUserData(app.app_id);
    delete userDataMap.value[app.app_id];
    clearDataArmed.value = null;
    snackbar({ message: `已清除 ${app.app_id} 的用户数据`, placement: 'bottom' });
  } catch (e) {
    console.error('清除用户数据失败', e);
    snackbar({ message: friendlyErrorMessage(e, '清除用户数据失败'), placement: 'bottom' });
  } finally {
    clearingData.value = false;
  }
}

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
    // 运行时列表（惰性展示用，随列表一起刷新）
    try {
      const rdata = await fetchInstalledList({ runtime: true });
      runtimes.value = rdata.apps ?? [];
    } catch {
      runtimes.value = [];
    }
    // 用户数据占用（孤儿判断与卡片徽章）
    try {
      const data = await fetchUserData();
      const map = {};
      for (const e of data.entries ?? []) map[e.app_id] = e.size_bytes;
      userDataMap.value = map;
    } catch {
      userDataMap.value = {};
    }
    const summaries = await fetchAppSummaries(installedApps.value.map(app => app.app_id)).catch(() => []);
    appstreamMap.value = Object.fromEntries(summaries.map(app => [app.id, app]));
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

onMounted(() => {
  loadApps();
  maybeAutoCheckUpdates();
});

onUnmounted(() => {
  manageAbort.abort();
  finishElevation();
});

// ============ 卸载应用 ============

function promptRemove(app) {
  confirmRemove.value = appKey(app);
}

function cancelRemove() {
  confirmRemove.value = null;
}

async function removeInstance(app, password, removeData) {
  const target = managedTarget(app);
  const result = await submitRemoveTask(app.app_id, false, target.installation, password, target.target_ref);
  await waitForTask(result.task_id, manageAbort.signal);
  if (app.is_runtime) return;
  const remaining = await loadInstalledInstances(app.app_id);
  if (remaining.some(item => matchingInstance(item, target))) throw new Error('所选安装实例仍然存在');
  if (removeData && userDataMap.value[app.app_id]) {
    if (remaining.length === 0) await deleteUserData(app.app_id);
    else snackbar({ message: `${app.app_id} 还有其他安装实例，已保留共享用户数据`, placement: 'bottom' });
  }
}

async function doRemove(app, removeData = false) {
  operating.value = true;
  operatingAppId.value = appKey(app);
  try {
    const password = await requestElevation(app.installation === 'system');
    if (password === null) return;
    await removeInstance(app, password, removeData);
    confirmRemove.value = null;
    snackbar({ message: `已卸载 ${app.app_id}`, placement: 'bottom' });
  } catch (error) {
    snackbar({ message: friendlyErrorMessage(error, '卸载或清理数据失败'), placement: 'bottom' });
  } finally {
    await loadApps();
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
    await runApp(app.app_id, [], managedTarget(app, true));
  } catch (e) {
    console.error('启动应用失败', e);
    snackbar({ message: friendlyErrorMessage(e, '启动应用失败'), placement: 'bottom' });
  } finally {
    operating.value = false;
    operatingAppId.value = '';
  }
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

// ============ 搜索与范围筛选（纯前端过滤） ============
const searchQuery = ref('');
/** 'all' | 'user' | 'system' */
const scopeFilter = ref('all');

/** 页面模式：apps 应用 / runtimes 运行时 */
const pageMode = ref('apps');
/** 运行时列表（runtime 模式） */
const runtimes = ref([]);

/** 通用过滤：应用按 name/app_id，运行时按 ref */
const filteredList = computed(() => {
  const list = pageMode.value === 'apps' ? installedApps.value : runtimes.value;
  const kw = searchQuery.value.trim().toLowerCase();
  return list.filter((item) => {
    if (scopeFilter.value !== 'all' && (item.installation || 'system') !== scopeFilter.value) {
      return false;
    }
    if (!kw) return true;
    const name = (item.name || '').toLowerCase();
    const id = (item.app_id || '').toLowerCase();
    return name.includes(kw) || id.includes(kw);
  });
});

/** 切换应用/运行时模式（运行时列表惰性加载） */
async function switchMode(mode) {
  if (pageMode.value === mode) return;
  pageMode.value = mode;
  if (mode === 'runtimes' && runtimes.value.length === 0 && !loading.value) {
    await loadApps();
  }
}

/** 字节数 → 人类可读 */
function humanSize(bytes) {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

/** 孤儿数据：有数据目录但应用已卸载 */
const orphanData = computed(() =>
  Object.entries(userDataMap.value)
    .filter(([appId]) => !installedApps.value.some((a) => a.app_id === appId))
    .map(([appId, size]) => ({ app_id: appId, size_bytes: size })),
);

async function removeOrphanData(appId) {
  try {
    await deleteUserData(appId);
    delete userDataMap.value[appId];
    snackbar({ message: `已清理 ${appId} 的残留数据`, placement: 'bottom' });
  } catch (e) {
    snackbar({ message: friendlyErrorMessage(e, '清理残留数据失败'), placement: 'bottom' });
  }
}

// ============ 批量卸载 ============
const batchMode = ref(false);
const batchSelected = ref({}); // appKey -> app
const batchDeleting = ref(false);
const batchRemoveData = ref(false);

const batchSelectedList = computed(() => Object.values(batchSelected.value));

/** 全选状态：当前筛选列表是否全部选中（含半选态用于 indeterminate） */
const allFilteredSelected = computed(
  () => filteredList.value.length > 0 && filteredList.value.every((app) => batchSelected.value[appKey(app)]),
);
const someFilteredSelected = computed(
  () => filteredList.value.some((app) => batchSelected.value[appKey(app)]),
);

/** 全选/取消全选当前筛选后的应用列表 */
function toggleSelectAll() {
  if (allFilteredSelected.value) {
    batchSelected.value = {};
  } else {
    const next = {};
    for (const app of filteredList.value) next[appKey(app)] = app;
    batchSelected.value = next;
  }
}

function toggleBatchSelected(app) {
  const key = appKey(app);
  if (batchSelected.value[key]) delete batchSelected.value[key];
  else batchSelected.value[key] = app;
}

function toggleBatchMode() {
  batchMode.value = !batchMode.value;
  batchSelected.value = {};
}

/** 批量卸载：逐个提交卸载任务（按各自安装范围），可选同时清理用户数据 */
async function doBatchRemove() {
  if (batchDeleting.value || batchSelectedList.value.length === 0) return;
  batchDeleting.value = true;
  const list = batchSelectedList.value;
  let ok = 0;
  try {
    const password = await requestElevation(list.some(app => app.installation === 'system'));
    if (password === null) return;
    for (const app of list) {
      if (manageAbort.signal.aborted) return;
      try {
        await removeInstance(app, app.installation === 'system' ? password : undefined, batchRemoveData.value);
        ok += 1;
      } catch (error) {
        console.error(`卸载 ${app.app_id} 失败`, error);
      }
    }
    batchMode.value = false;
    batchSelected.value = {};
    snackbar({ message: `已卸载 ${ok}/${list.length} 个安装实例`, placement: 'bottom' });
    await loadApps();
  } finally {
    batchDeleting.value = false;
  }
}

// ============ 更新管理 ============
const checkingUpdates = ref(false);
/** 检查结果：[{ app_id, branch, origin }] */
const updates = ref([]);
/** 是否已执行过检查（区分「未检查」与「没有更新」） */
const updatesChecked = ref(false);
/** 没有更新时的提示模态框 */
const noUpdatesDialog = ref(false);
const UPDATES_CHECK_INTERVAL = 24 * 60 * 60 * 1000;
const LAST_CHECK_KEY = 'last_update_check_at';
const updating = ref(false);
const updateProgress = ref(0);

/** 检查可更新的应用（remote-ls 较慢，手动触发；超 24h 自动静默检查一次）。
 *  手动点击时若与自动检查重叠：等待自动检查结束后自动补一次完整手动检查，
 *  保证用户点击必有结果反馈 */
async function checkUpdates(silent = false) {
  if (updating.value) return;
  if (checkingUpdates.value) {
    if (!silent) {
      snackbar({ message: '正在检查中，请稍候…', placement: 'bottom' });
    }
    return;
  }
  checkingUpdates.value = true;
  // 看门狗：极端情况下请求悬挂导致状态卡死时，150s 后强制复位按钮
  const watchdog = setTimeout(() => {
    if (checkingUpdates.value) {
      checkingUpdates.value = false;
      if (!silent) snackbar({ message: '检查更新超时，请稍后重试', placement: 'bottom' });
    }
  }, 150000);
  // 无论成败都记录时间戳：失败也限频（否则网络抖动时每次进页面都静默重试，
  // 期间按钮长时间处于禁用态，看起来像「没反应」）
  try {
    localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
  } catch { /* 忽略存储失败 */ }
  try {
    updates.value = await fetchUpdates();
    updatesChecked.value = true;
    // 没有可更新应用时用模态框明确告知结果（自动检查不弹框打扰）
    if (updates.value.length === 0 && !silent) {
      noUpdatesDialog.value = true;
    }
  } catch (e) {
    console.error('检查更新失败', e);
    // 自动静默检查失败不打扰（网络抖动常见）
    if (!silent) {
      snackbar({ message: friendlyErrorMessage(e, '检查更新失败'), placement: 'bottom' });
    }
  } finally {
    clearTimeout(watchdog);
    checkingUpdates.value = false;
  }
}

/** 距上次检查超过 24h 且从未在本页检查过时，自动检查一次 */
function maybeAutoCheckUpdates() {
  try {
    const last = Number(localStorage.getItem(LAST_CHECK_KEY) || 0);
    if (!last || Date.now() - last > UPDATES_CHECK_INTERVAL) {
      checkUpdates(true);
    }
  } catch { /* 存储不可用时跳过 */ }
}

async function startUpdate(entries) {
  if (updating.value || !entries.length) return;
  updating.value = true;
  updateProgress.value = 0;
  try {
    const groups = new Map();
    for (const entry of entries) {
      const target = managedTarget(entry);
      const scope = target.installation;
      if (!groups.has(scope)) groups.set(scope, []);
      groups.get(scope).push(target.target_ref || entry.app_id);
    }
    const password = await requestElevation(groups.has('system'));
    if (password === null) return;
    let done = 0;
    for (const [installation, targets] of groups) {
      if (manageAbort.signal.aborted) return;
      const { task_id: taskId } = await submitUpdateTask(targets, { installation, password: installation === 'system' ? password : undefined });
      await waitForTask(taskId, manageAbort.signal, {
        set progress(value) { updateProgress.value = Math.round((done * 100 + value) / groups.size); },
      });
      done++;
    }
    snackbar({ message: '更新完成', placement: 'bottom' });
    updates.value = [];
    updatesChecked.value = false;
  } catch (error) {
    if (manageAbort.signal.aborted) return;
    snackbar({ message: friendlyErrorMessage(error, '更新未完成'), placement: 'bottom' });
    const log = [error.detail?.stdout, error.detail?.stderr].filter(Boolean).join('\n');
    if (log) showLog('更新日志', log);
  } finally {
    updating.value = false;
    updateProgress.value = 0;
    await loadApps();
  }
}

// ============ 应用列表导出 / 导入（换机迁移） ============
const importInputRef = ref(null);

/** 全选复选框的半选态：部分选中时显示横线（indeterminate 无法用属性绑定，需手动同步 DOM） */
const batchSelectAllRef = ref(null);
watch(someFilteredSelected, (some) => {
  if (batchSelectAllRef.value) batchSelectAllRef.value.indeterminate = some && !allFilteredSelected.value;
});
const importDialog = ref(null);
const importing = ref(false);
const importProgress = ref({ done: 0, total: 0 });

/** 导出安装实例及实际来源，旧清单默认仍按 Flathub 恢复。 */
async function exportApps() {
  const { remotes = [] } = await fetchAllRemotes().catch(() => ({}));
  const data = {
    version: 2,
    exported_at: new Date().toISOString(),
    apps: installedApps.value.map(app => {
      const remote = remotes.find(item => item.name === app.origin && remoteScope(item) === app.installation);
      return {
        app_id: app.app_id,
        installation: app.installation || 'system',
        origin: app.origin || undefined,
        source: isFlatParkRemote(remote) || app.origin === 'flatpark' ? 'flatpark' : undefined,
        branch: app.branch || undefined,
        arch: app.arch || undefined,
      };
    }),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `flatpak-apps-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function triggerImport() {
  importInputRef.value?.click();
}

function onImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      const apps = Array.isArray(parsed?.apps)
        ? parsed.apps.filter(app => typeof app?.app_id === 'string' && /^[\w][\w.+-]{0,254}$/.test(app.app_id))
        : [];
      if (!apps.length) {
        snackbar({ message: '导入文件中没有有效的应用列表', placement: 'bottom' });
        return;
      }
      await prepareImport(apps);
    } catch {
      snackbar({ message: '导入文件格式错误', placement: 'bottom' });
    }
  };
  reader.readAsText(file);
}

async function prepareImport(apps) {
  let remotes;
  try {
    remotes = rankInstallSources((await fetchAllRemotes()).remotes || []);
  } catch {
    snackbar({ message: '无法读取本机远程仓库，请先确认 FlatpakCN 服务已连接', placement: 'bottom' });
    return;
  }
  const resolved = [];
  const skipped = [];
  let changedCount = 0;
  for (const app of apps) {
    const original = app.installation === 'user' ? 'user' : 'system';
    const origin = typeof app.origin === 'string' && app.origin ? app.origin : 'flathub';
    const fromFlatPark = app.source === 'flatpark' || origin === 'flatpark';
    const branch = typeof app.branch === 'string' && /^[A-Za-z0-9_][\w.+-]*$/.test(app.branch) ? app.branch : undefined;
    const arch = typeof app.arch === 'string' && /^[A-Za-z0-9_][\w-]*$/.test(app.arch) ? app.arch : undefined;
    if (fromFlatPark && flatpakrefSupported.value && (!branch || branch === 'stable')) {
      resolved.push({ app_id: app.app_id, installation: original, flatpakref_source: 'flatpark', branch, arch });
      continue;
    }
    const matches = remotes.filter(remote => fromFlatPark ? isFlatParkRemote(remote) : remote.name === origin);
    const remote = matches.find(item => item.scope === original) || matches[0];
    if (!remote) {
      skipped.push({ id: app.app_id, origin: fromFlatPark ? 'FlatPark' : origin });
      continue;
    }
    if (remote.scope !== original) changedCount++;
    resolved.push({ app_id: app.app_id, remote: remote.name, installation: remote.scope, branch, arch });
  }
  importDialog.value = { apps: resolved, changedCount, skipped };
}

async function doImport() {
  if (!importDialog.value?.apps.length || importing.value) return;
  importing.value = true;
  const apps = importDialog.value.apps;
  importProgress.value = { done: 0, total: apps.length };
  let ok = 0;
  try {
    const password = await requestElevation(apps.some(app => app.installation === 'system'));
    if (password === null) return;
    for (const app of apps) {
      if (manageAbort.signal.aborted) return;
      try {
        await submitInstallTask({ ...app, non_interactive: true, password: app.installation === 'system' ? password : undefined });
        ok++;
      } catch (error) {
        console.error(`提交 ${app.app_id} 安装任务失败`, error);
      } finally {
        importProgress.value.done++;
      }
    }
    importDialog.value = null;
    snackbar({ message: `已提交 ${ok}/${apps.length} 个安装任务`, placement: 'bottom' });
  } finally {
    importing.value = false;
  }
}
</script>

<template>
  <div class="manage-apps app-page">
    <!-- 列表头部：模式切换 + 操作按钮 -->
    <div class="list-header d-flex justify-content-between align-items-center gap-2 flex-wrap">
      <div class="d-flex align-items-center gap-3">
        <h2 class="h5 fw-medium mb-0">
          {{ pageMode === 'apps' ? '已安装的应用' : '运行时' }}
          <span v-if="loading" class="app-skeleton catalog-count-skeleton" aria-hidden="true"></span>
          <template v-else-if="searchQuery.trim() || scopeFilter !== 'all'">
            ({{ filteredList.length }}/{{ pageMode === 'apps' ? installedApps.length : runtimes.length }})
          </template>
          <template v-else>({{ pageMode === 'apps' ? installedApps.length : runtimes.length }})</template>
        </h2>
      </div>
      <div class="manage-toolbar" role="group" aria-label="应用管理操作">
        <template v-if="pageMode === 'apps'">
          <button
            type="button"
            class="btn btn-sm btn-primary fp-focus"
            :disabled="batchMode || checkingUpdates || updating"
            @click="checkUpdates()"
          >
            <AppIcon
              name="arrow-down-up-circle"
              :class="{ spinning: checkingUpdates }"
            />
            {{ checkingUpdates ? '检查中…' : '检查更新' }}
          </button>
          <div class="btn-group" role="group" aria-label="应用列表迁移">
            <button
              type="button"
              class="btn btn-sm btn-outline-secondary fp-focus"
              title="导出已安装应用列表（JSON）"
              :disabled="batchMode || installedApps.length === 0"
              @click="exportApps"
            >
              <AppIcon name="box-arrow-up" aria-hidden="true" />
              导出
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-secondary fp-focus"
              title="从 JSON 文件导入并安装应用"
              :disabled="batchMode"
              @click="triggerImport"
            >
              <AppIcon name="box-arrow-in-down" aria-hidden="true" />
              导入
            </button>
          </div>
          <input
            ref="importInputRef"
            type="file"
            accept="application/json,.json"
            class="d-none"
            @change="onImportFile"
          />
          <button
            type="button"
            class="btn btn-sm btn-outline-secondary fp-focus"
            :class="{ active: batchMode }"
            :aria-pressed="batchMode"
            title="批量勾选后一键卸载"
            @click="toggleBatchMode"
          >
            <AppIcon name="check2-square" aria-hidden="true" />
            批量
          </button>
        </template>
        <button type="button" class="btn btn-sm btn-outline-secondary fp-focus" :disabled="batchMode" @click="loadApps">
          <AppIcon
            name="arrow-clockwise"
            :class="{ spinning: loading }"
          />
          刷新
        </button>
      </div>
    </div>

    <!-- 搜索与范围筛选（模式 tabs 独立成行，随宽度自动换行） -->
    <div class="d-flex gap-2 flex-wrap align-items-center">
      <ul class="nav nav-pills manage-scope-tabs">
        <li class="nav-item">
          <button
            type="button"
            class="nav-link"
            :class="{ active: pageMode === 'apps' }"
            @click="switchMode('apps')"
          >应用</button>
        </li>
        <li class="nav-item">
          <button
            type="button"
            class="nav-link"
            :class="{ active: pageMode === 'runtimes' }"
            @click="switchMode('runtimes')"
          >运行时</button>
        </li>
      </ul>
      <div class="input-group manage-search">
        <span class="input-group-text"><AppIcon name="search" aria-hidden="true" /></span>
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
          <AppIcon name="x-lg" aria-hidden="true" />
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

    <!-- 批量操作栏 -->
    <div
      v-if="batchMode && pageMode === 'apps'"
      class="card border-primary-subtle"
    >
      <div class="card-body d-flex flex-wrap align-items-center gap-3 py-2">
        <div class="form-check mb-0">
          <input
            id="batch-select-all"
            ref="batchSelectAllRef"
            type="checkbox"
            class="form-check-input"
            :checked="allFilteredSelected"
            :aria-label="allFilteredSelected ? '取消全选' : '全选当前列表'"
            @change="toggleSelectAll"
          />
          <label class="form-check-label small fw-medium" for="batch-select-all">全选</label>
        </div>
        <span class="fw-medium">
          已选 {{ batchSelectedList.length }} 个应用
        </span>
        <div class="form-check mb-0">
          <input
            id="batch-remove-data"
            v-model="batchRemoveData"
            type="checkbox"
            class="form-check-input"
          />
          <label class="form-check-label small" for="batch-remove-data">同时删除用户数据</label>
        </div>
        <div class="btn-group ms-auto">
          <button type="button" class="btn btn-sm btn-secondary" @click="toggleBatchMode">
            退出批量
          </button>
          <button
            type="button"
            class="btn btn-sm btn-danger"
            :disabled="batchDeleting || batchSelectedList.length === 0"
            @click="doBatchRemove"
          >
            <span v-if="batchDeleting" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
            卸载所选（{{ batchSelectedList.length }}）
          </button>
        </div>
      </div>
    </div>

    <!-- 更新卡片：检查到可更新应用时显示（仅应用模式） -->
    <div v-if="pageMode === 'apps' && updatesChecked && updates.length > 0" class="card border-primary-subtle">
      <div class="card-body d-flex flex-column gap-2">
        <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">
          <span class="fw-medium">
            <AppIcon name="arrow-down-up-circle" class="text-primary me-1" aria-hidden="true" />
            {{ updates.length }} 个应用有更新
          </span>
          <button
            type="button"
            class="btn btn-sm btn-primary"
            :disabled="updating"
            @click="startUpdate(updates)"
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
            :key="appKey(u)"
            type="button"
            class="btn btn-sm btn-outline-secondary"
            :disabled="updating"
            :title="`更新 ${u.app_id}`"
            @click="startUpdate([u])"
          >
            {{ u.app_id }}<template v-if="u.installation"> · {{ u.installation === 'system' ? '系统级' : '用户级' }}</template>
          </button>
        </div>
      </div>
    </div>
    <!-- 孤儿数据：应用已卸载但数据还在 -->
    <div
      v-if="pageMode === 'apps' && orphanData.length > 0"
      class="card border-warning-subtle"
    >
      <div class="card-body d-flex flex-column gap-2">
        <span class="fw-medium">
          <AppIcon name="eraser" class="text-warning-emphasis me-1" aria-hidden="true" />
          发现 {{ orphanData.length }} 个已卸载应用的残留数据
        </span>
        <div class="d-flex flex-wrap gap-2">
          <span
            v-for="o in orphanData"
            :key="o.app_id"
            class="btn btn-sm btn-outline-secondary"
            role="button"
            :title="`点击清理 ${o.app_id} 的残留数据（${humanSize(o.size_bytes)}）`"
            @click="removeOrphanData(o.app_id)"
          >
            {{ o.app_id }}（{{ humanSize(o.size_bytes) }}）✕
          </span>
        </div>
      </div>
    </div>

    <!-- 加载中：骨架屏占位，保持与列表一致的高度 -->
    <AppListSkeleton
      v-if="loading"
      class="app-list fp-lattice"
      :kind="pageMode"
      :selecting="batchMode && pageMode === 'apps'"
      :count="Math.min(filteredList.length || 4, 4)"
    />

    <!-- 空状态（区分「没有安装」与「筛选无结果」） -->
    <div
      v-else-if="filteredList.length === 0 && (pageMode === 'apps' ? installedApps.length : runtimes.length) > 0"
      class="empty-state fp-empty fp-lattice"
    >
      <AppIcon name="funnel" class="empty-icon d-block mb-2" aria-hidden="true" />
      <p class="mb-0">没有符合筛选条件的应用</p>
    </div>
    <div v-else-if="filteredList.length === 0" class="empty-state fp-empty fp-lattice">
      <AppIcon name="grid-3x3-gap" class="empty-icon d-block mb-2" aria-hidden="true" />
      <p class="mb-0">{{ pageMode === 'apps' ? '暂无已安装的应用' : '暂无已安装的运行时' }}</p>
    </div>

    <!-- 应用列表 -->
    <div v-else-if="pageMode === 'apps'" class="app-list d-flex flex-column fp-lattice">
      <div
        v-for="app in filteredList"
        :key="appKey(app)"
        class="card app-card"
        :class="{ 'app-card--selectable': batchMode, 'app-card--selected': batchMode && batchSelected[appKey(app)] }"
        :role="batchMode ? 'checkbox' : undefined"
        :aria-checked="batchMode ? !!batchSelected[appKey(app)] : undefined"
        :tabindex="batchMode ? 0 : undefined"
        @click="batchMode && toggleBatchSelected(app)"
        @keydown.space.self.prevent="batchMode && toggleBatchSelected(app)"
      >
        <div class="card-body d-flex align-items-center gap-3">
          <!-- 批量模式下的勾选框 -->
          <input
            v-if="batchMode"
            type="checkbox"
            class="form-check-input mt-0 me-1 flex-shrink-0"
            :checked="!!batchSelected[appKey(app)]"
            :aria-label="`选择 ${app.app_id}`"
            @change.stop="toggleBatchSelected(app)"
            @click.stop
          />
          <!-- 图标是进详情页的站内真实链接（批量模式下点击等同勾选，阻止跳转） -->
          <component
            :is="batchMode ? 'span' : 'RouterLink'"
            class="app-icon-wrapper"
            :to="batchMode ? undefined : { name: 'app-detail', params: { appId: app.app_id } }"
          >
            <img
              v-if="appIcon(app.app_id)"
              :src="appIcon(app.app_id)"
              :alt="app.name || app.app_id"
              class="app-logo"
              loading="lazy"
              @error="$event.target.style.display = 'none'"
            />
            <div v-else class="app-icon-placeholder">
              <AppIcon name="box-seam" aria-hidden="true" />
            </div>
          </component>
          <div class="app-info d-flex flex-column flex-grow-1 min-w-0">
            <div class="app-name fw-medium line-clamp-1">{{ app.name || app.app_id }}<span v-if="appstreamMap[app.app_id]?.name && appstreamMap[app.app_id]?.name !== (app.name || app.app_id)" class="localized-name">（{{ appstreamMap[app.app_id].name }}）</span></div>
            <div class="app-id-text text-body-secondary font-monospace text-truncate">{{ app.app_id }}</div>
            <div v-if="appstreamMap[app.app_id]?.summary" class="app-desc text-body-secondary line-clamp-2">{{ appstreamMap[app.app_id].summary }}</div>
            <div class="app-meta d-flex flex-wrap gap-1 mt-1">
              <span v-if="app.version" class="badge fw-normal text-body-secondary bg-body-tertiary">v{{ app.version }}</span>
              <span v-if="app.branch" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ app.branch }}</span>
              <span v-if="app.origin" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ app.origin }}</span>
              <span v-if="app.installation" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ app.installation === 'user' ? '用户' : '系统' }}</span>
              <span v-if="app.size" class="badge fw-normal text-body-secondary bg-body-tertiary" title="安装占用"><AppIcon name="hdd" class="me-1" aria-hidden="true" />{{ app.size }}</span>
              <span v-if="userDataMap[app.app_id]" class="badge fw-normal text-body-secondary bg-body-tertiary" title="用户数据占用"><AppIcon name="database" class="me-1" aria-hidden="true" />数据 {{ humanSize(userDataMap[app.app_id]) }}</span>
            </div>
          </div>
          <!-- 批量模式下隐藏操作按钮，避免与勾选框冲突 -->
          <div v-if="!batchMode" class="app-actions d-flex align-items-center flex-shrink-0">
            <!-- 确认卸载：统一危险色按钮组（取消置于最右，避免连点误触） -->
            <div v-if="confirmRemove === appKey(app)" class="btn-group">
              <button
                type="button"
                class="btn btn-danger app-action-btn"
                :disabled="operating && operatingAppId === appKey(app)"
                @click="doRemove(app)"
              >
                <span
                  v-if="operating && operatingAppId === appKey(app)"
                  class="spinner-border spinner-border-sm me-1"
                  aria-hidden="true"
                ></span>
                <AppIcon name="trash" v-else class="me-1" aria-hidden="true" />卸载
              </button>
              <button
                v-if="userDataMap[app.app_id]"
                type="button"
                class="btn btn-danger app-action-btn"
                title="卸载应用并清理其用户数据"
                :disabled="operating && operatingAppId === appKey(app)"
                @click="doRemove(app, true)"
              >
                <AppIcon name="eraser" class="me-1" aria-hidden="true" />卸载并删数据
              </button>
              <button type="button" class="btn btn-secondary app-action-btn" @click="cancelRemove">
                <AppIcon name="x-lg" class="me-1" aria-hidden="true" />取消
              </button>
            </div>
            <!-- 操作按钮组：统一主题色 -->
            <div v-else class="btn-group">
              <button
                type="button"
                class="btn btn-success app-action-btn"
                title="运行"
                :disabled="operating"
                @click="doRun(app)"
              >
                <AppIcon name="play-fill" class="me-1" aria-hidden="true" />运行
              </button>
              <button
                type="button"
                class="btn btn-secondary app-action-btn"
                title="应用设置（信息 / 权限 / 数据）"
                @click="openSettings(app)"
              >
                <AppIcon name="gear" class="me-1" aria-hidden="true" />设置
              </button>
              <button
                type="button"
                class="btn btn-danger app-action-btn"
                title="卸载"
                :disabled="operating"
                @click="promptRemove(app)"
              >
                <AppIcon name="trash" class="me-1" aria-hidden="true" />卸载
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 运行时列表（runtime 模式）：轻量卡片，仅提供查看与卸载 -->
    <div v-else-if="pageMode === 'runtimes'" class="app-list d-flex flex-column fp-lattice">
      <div v-for="rt in filteredList" :key="appKey(rt)" class="card app-card">
        <div class="card-body d-flex align-items-center gap-3">
          <div class="app-icon-placeholder">
            <AppIcon name="layers" aria-hidden="true" />
          </div>
          <div class="app-info d-flex flex-column flex-grow-1 min-w-0">
            <div class="app-name fw-medium line-clamp-1">{{ rt.name || rt.app_id }}</div>
            <div class="app-id-text text-body-secondary font-monospace text-truncate">{{ rt.app_id }}</div>
            <div class="app-meta d-flex flex-wrap gap-1 mt-1">
              <span v-if="rt.branch" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ rt.branch }}</span>
              <span v-if="rt.origin" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ rt.origin }}</span>
              <span v-if="rt.installation" class="badge fw-normal text-body-secondary bg-body-tertiary">{{ rt.installation === 'user' ? '用户' : '系统' }}</span>
              <span v-if="rt.size" class="badge fw-normal text-body-secondary bg-body-tertiary" title="安装占用"><AppIcon name="hdd" class="me-1" aria-hidden="true" />{{ rt.size }}</span>
            </div>
          </div>
          <div class="app-actions d-flex align-items-center flex-shrink-0">
            <div v-if="confirmRemove === appKey(rt)" class="btn-group">
              <button
                type="button"
                class="btn btn-danger app-action-btn"
                :disabled="operating && operatingAppId === appKey(rt)"
                @click="doRemove(rt)"
              >
                <span
                  v-if="operating && operatingAppId === appKey(rt)"
                  class="spinner-border spinner-border-sm me-1"
                  aria-hidden="true"
                ></span>
                <AppIcon name="trash" v-else class="me-1" aria-hidden="true" />卸载
              </button>
              <button type="button" class="btn btn-secondary app-action-btn" @click="cancelRemove">
                <AppIcon name="x-lg" class="me-1" aria-hidden="true" />取消
              </button>
            </div>
            <button
              v-else
              type="button"
              class="btn btn-danger app-action-btn"
              title="卸载运行时"
              :disabled="operating"
              @click="promptRemove(rt)"
            >
              <AppIcon name="trash" class="me-1" aria-hidden="true" />卸载
            </button>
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
        <AppIcon name="check-circle-fill" class="text-success fs-4" aria-hidden="true" />
        所有应用均为最新
      </p>

      <template #footer>
        <button type="button" class="btn btn-primary" @click="noUpdatesDialog = false">
          知道了
        </button>
      </template>
    </AppModal>

    <!-- 导入确认对话框 -->
    <AppModal
      :model-value="!!importDialog"
      headline="导入并安装应用"
      icon="bi-box-arrow-in-down"
      size="modal-sm"
      @close="importDialog = null"
    >
      <template v-if="importDialog">
        <p class="text-body-secondary small">
          将按记录的来源安装 {{ importDialog.apps.length }} 个应用。任务进度可在状态按钮中查看。
        </p>
        <p v-if="importDialog.changedCount" class="text-body-secondary small">
          其中 {{ importDialog.changedCount }} 个应用的原安装范围在本机不存在，
          将改用同一来源在本机可用的安装范围。
        </p>
        <div v-if="importDialog.skipped.length" class="text-body-secondary small mb-2">
          <div>缺少来源，跳过 {{ importDialog.skipped.length }} 个应用：</div>
          <ul class="mb-0"><li v-for="(app, index) in importDialog.skipped" :key="index">{{ app.id }}（{{ app.origin }}）</li></ul>
        </div>
        <div v-if="importing" class="progress" style="height: 6px;">
          <div
            class="progress-bar progress-bar-striped progress-bar-animated"
            :style="{ width: `${Math.round((importProgress.done / importProgress.total) * 100)}%` }"
            role="progressbar"
            :aria-valuenow="importProgress.done"
            aria-valuemin="0"
            :aria-valuemax="importProgress.total"
          ></div>
        </div>
        <p v-if="importing" class="small text-body-secondary mb-0">
          提交中 {{ importProgress.done }}/{{ importProgress.total }}
        </p>
      </template>

      <template #footer>
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="importing"
          @click="importDialog = null"
        >
          取消
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="importing || !importDialog?.apps.length"
          @click="doImport"
        >
          <span v-if="importing" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
          开始安装
        </button>
      </template>
    </AppModal>

    <AppModal :model-value="elevationOpen" headline="验证系统级操作" size="modal-sm"
      @update:model-value="value => !value && !elevationChecking && finishElevation()">
      <label class="form-label" for="manage-elevation-password">本机用户密码</label>
      <input id="manage-elevation-password" v-model="elevationPassword" type="password" class="form-control"
        autocomplete="current-password" :disabled="elevationChecking" @keyup.enter="confirmElevation" />
      <p v-if="elevationError" class="text-danger small mt-2 mb-0" role="alert">{{ elevationError }}</p>
      <template #footer>
        <button type="button" class="btn btn-outline-secondary" :disabled="elevationChecking" @click="finishElevation()">取消</button>
        <button type="button" class="btn btn-primary" :disabled="elevationChecking || !elevationPassword" @click="confirmElevation">验证</button>
      </template>
    </AppModal>

    <!-- 应用设置对话框：信息 / 权限 / 数据 三个标签页（固定高度，tabs 固定顶部，内容区独立滚动） -->
    <AppModal
      v-model="settingsDialog"
      :headline="`应用设置：${settingsApp?.name || settingsApp?.app_id || ''}`"
      icon="bi-gear"
      size="modal-lg"
      dialog-class="settings-dialog"
      close-on-overlay-click
      close-on-esc
    >
      <template v-if="settingsApp">
        <ul class="nav nav-tabs mb-3" role="tablist">
          <li class="nav-item" role="presentation">
            <button
              type="button"
              class="nav-link"
              :class="{ active: settingsTab === 'info' }"
              role="tab"
              :aria-selected="settingsTab === 'info'"
              @click="settingsTab = 'info'"
            >
              <AppIcon name="info-circle" class="me-1" aria-hidden="true" />信息
            </button>
          </li>
          <li class="nav-item" role="presentation">
            <button
              type="button"
              class="nav-link"
              :class="{ active: settingsTab === 'perm' }"
              role="tab"
              :aria-selected="settingsTab === 'perm'"
              @click="settingsTab = 'perm'"
            >
              <AppIcon name="shield-lock" class="me-1" aria-hidden="true" />权限
            </button>
          </li>
          <li class="nav-item" role="presentation">
            <button
              type="button"
              class="nav-link"
              :class="{ active: settingsTab === 'data' }"
              role="tab"
              :aria-selected="settingsTab === 'data'"
              @click="settingsTab = 'data'"
            >
              <AppIcon name="database" class="me-1" aria-hidden="true" />数据
            </button>
          </li>
        </ul>

        <!-- 只渲染当前标签页：切走即卸载，切回再按需加载。
             settings-pane 是独立滚动区（tabs 固定在上方不随之滚动） -->
        <div class="tab-content settings-pane">
          <!-- 信息 -->
          <div v-if="settingsTab === 'info'" class="tab-pane show active" role="tabpanel">
            <div v-if="infoLoading" class="text-center py-3">
              <div class="spinner-border text-primary" role="status">
                <span class="visually-hidden">加载中...</span>
              </div>
              <p class="mt-2 mb-0 small text-body-secondary">加载中...</p>
            </div>
            <!-- 信息有规律时解析为键值表格；否则（如错误信息）回退原文展示 -->
            <template v-else-if="infoRows">
              <h6 v-if="infoTitle" class="mb-2">{{ infoTitle }}</h6>
              <ul class="list-group list-group-flush settings-info-list">
                <li v-for="(row, i) in infoRows" :key="i" class="list-group-item d-flex px-0">
                  <span class="text-body-secondary settings-info-label">{{ row.label }}</span>
                  <span class="text-break ms-3" :class="{ 'font-monospace small': isCommitInfo(row) }">{{ row.value }}</span>
                </li>
              </ul>
            </template>
            <pre v-else-if="infoData" class="info-pre settings-info-pre font-monospace"><RuntimeErrorMessage
              :message="infoData.raw_info || JSON.stringify(infoData, null, 2)"
              @navigate="settingsDialog = false"
            /></pre>
          </div>

          <!-- 权限 -->
          <div v-else-if="settingsTab === 'perm'" class="tab-pane show active" role="tabpanel">
            <PermissionPanel :app-id="settingsApp.app_id" :scope="settingsApp.installation || 'system'" />
          </div>

          <!-- 数据 -->
          <div v-else class="tab-pane show active" role="tabpanel">
            <div class="d-flex flex-column gap-3">
              <div class="d-flex align-items-center gap-2">
                <AppIcon name="database" class="fs-4 text-body-secondary" aria-hidden="true" />
                <div class="min-w-0">
                  <div class="font-monospace small text-truncate">{{ settingsApp.app_id }}</div>
                  <div class="small text-body-secondary">
                    {{ userDataMap[settingsApp.app_id] ? `当前占用 ${humanSize(userDataMap[settingsApp.app_id])}` : '暂无用户数据' }}
                  </div>
                </div>
              </div>

              <div class="alert alert-warning mb-0 small d-flex gap-2" role="alert">
                <AppIcon name="exclamation-triangle" class="flex-shrink-0" aria-hidden="true" />
                <span>清除将删除该应用的全部本地数据（配置、缓存等，位于 <span class="font-monospace">~/.var/app/{{ settingsApp.app_id }}</span>），操作不可恢复；应用本身不会被卸载。</span>
              </div>

              <!-- 二次确认：与行内卸载确认同款按钮组，取消置于最右避免连点误触 -->
              <div v-if="clearDataArmed" class="btn-group align-self-start" role="group" aria-label="确认清除数据">
                <button
                  type="button"
                  class="btn btn-danger"
                  :disabled="clearingData"
                  @click="doClearData(settingsApp)"
                >
                  <span v-if="clearingData" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                  确认清除
                </button>
                <button
                  type="button"
                  class="btn btn-secondary"
                  :disabled="clearingData"
                  @click="clearDataArmed = null"
                >
                  <AppIcon name="x-lg" class="me-1" aria-hidden="true" />取消
                </button>
              </div>
              <button
                v-else
                type="button"
                class="btn btn-outline-danger align-self-start"
                :disabled="!userDataMap[settingsApp.app_id]"
                @click="clearDataArmed = settingsApp.app_id"
              >
                <AppIcon name="eraser" class="me-1" aria-hidden="true" />清除数据
              </button>
            </div>
          </div>
        </div>
      </template>

      <template #footer>
        <button type="button" class="btn btn-primary" @click="settingsDialog = false">关闭</button>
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

.app-logo,
.app-icon-placeholder {
  width: 3rem;
  height: 3rem;
  border-radius: 0.5rem;
  background: var(--bs-secondary-bg);
}

.app-logo {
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
  border-radius: 0;
}

/* 批量模式：卡片可点击选择，选中时描边高亮 */
.app-card--selectable {
  cursor: pointer;
  user-select: none;
  transition: box-shadow 0.15s ease, border-color 0.15s ease;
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

/* 设置弹窗的信息 List group：标签列固定宽度不换行，去掉 item 自身边距与右侧边框 */
.settings-info-list .settings-info-label {
  flex: 0 0 8rem;
  white-space: nowrap;
}
.settings-info-list .list-group-item + .list-group-item {
  border-top-width: 1px;
}

/* 解析失败时的原文回退展示：去掉共享样式的背景/圆角/内边距，不设内部滚动上限 */
.settings-info-pre {
  background: transparent;
  padding: 0;
  border-radius: 0;
  max-height: none;
  overflow: visible;
}

/* 卸载确认按钮：与操作按钮组（app-icon-btn 2.25rem）同高，带图标与文字 */
.app-action-btn {
  display: inline-flex;
  align-items: center;
  height: 2.25rem;
  padding: 0 0.625rem;
}

/* 列表卡片：对齐 AppCard 观感（无边框、圆角、常驻阴影） */
.app-list .card,
.app-list :deep(.card) {
  border: 0;
  border-radius: 0;
  border-block-end: 1px solid var(--fp-border);
  box-shadow: none;
}

/* 批量选择沿用目录筛选的选中底色。 */
.app-list .card.app-card--selected {
  background: var(--fp-selection);
  box-shadow: inset 2px 0 var(--fp-accent);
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

/* 移动端：操作按钮组换行到卡片底部独占一行，logo 与文字信息保持同一行 */
@media (max-width: 767.98px) {
  /* 列表头部：宽度不足时标题独占一行（保持居左），操作按钮整体换到下一行铺满 */
  .list-header {
    flex-direction: column;
  }

  /* Bootstrap 的 align-items-center 带 !important，标题行需显式占满才能居左 */
  .list-header > div:first-child {
    width: 100%;
  }

  .list-header .manage-toolbar {
    width: 100%;
  }

  .list-header .btn-group .btn {
    flex: 1 1 0%;
    min-width: 0;
    padding-inline: 0.375rem;
    font-size: 0.8125rem;
  }

  .list-header .btn-group .btn .app-icon {
    margin-inline-end: 0 !important;
  }

  .app-list .card .card-body {
    flex-wrap: wrap;
  }

  /* flex-basis 归零：文本区始终留在首行收缩，只有按钮组换行 */
  .app-list .card .app-info {
    flex: 1 1 0%;
  }

  /* 摘要不换行，超出省略 */
  .app-list .card .app-desc {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    display: block;
    -webkit-line-clamp: unset;
    -webkit-box-orient: unset;
  }

  .app-list .card .app-actions {
    width: 100%;
    justify-content: center;
  }
}
</style>

<style>
/* 应用设置弹窗（Teleport 到 body，AppModal 的节点需全局样式命中）：
   固定高度（不超过屏幕）；弹窗体纵向 flex，标签页固定在顶部不随内容滚动，
   标签页内容（.settings-pane）作为独立滚动区。 */
.app-modal .modal-dialog.settings-dialog .modal-content {
  height: min(80vh, 40rem);
}

.app-modal .modal-dialog.settings-dialog .modal-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.app-modal .modal-dialog.settings-dialog .tab-content.settings-pane {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  /* 右侧留白，避免内容（如权限页的重置按钮）贴到滚动条上被遮挡 */
  padding-right: 0.25rem;
}
</style>
