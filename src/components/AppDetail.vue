<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { snackbar } from '../services/toast.js';
import { alert } from '../services/dialog.js';
import { useAppstream } from '../composables/useApi.js';
import { resolveUrl } from '../services/config.js';
import { fetchHealth, fetchInstalledList, fetchRemotes, fetchVersion, runApp, verifyElevation, fetchRunningApps, killApp } from '../services/runtimeApi.js';
import { fetchCollection, fetchSearch, fetchAppCollectionsForApp, fetchRankedApps, fetchBuilderApps, builderIconUrl } from '../services/api.js';
import { isAppFavorite, toggleAppFavorite } from '../services/userFavorites.js';
import QRCode from 'qrcode';
import { authState, signIn } from '../services/logto.js';
import {
  fetchUserCollections,
  createUserCollection,
  addAppToUserCollection,
  removeAppFromUserCollection,
} from '../services/api.js';
import { useTaskMonitor } from '../composables/useTaskMonitor.js';
import { RUNTIME_INSTALL_COMMAND, RUNTIME_REPO_URL } from '../services/runtimeStatus.js';
import { runtimeVersionState, installSupported, applyRuntimeVersion, MIN_INSTALL_VERSION } from '../services/runtimeVersion.js';
import DOMPurify from 'dompurify';

// 应用描述/版本说明是原始 HTML（Flathub 上游 + 后台本地化），v-html 渲染前必须净化（存储型 XSS 面）
function sanitizeHtml(html) {
  return DOMPurify.sanitize(html || '', { USE_PROFILES: { html: true } });
}
import { isLocalNetworkBlocked } from '../services/errorText.js';
import AppModal from './AppModal.vue';
import AppCard from './AppCard.vue';
import AppSetCard from './AppSetCard.vue';
import AppListSkeleton from './AppListSkeleton.vue';
import CodeInput from './CodeInput.vue';
import Carousel from './Carousel.vue';
import Comments from './Comments.vue';

const router = useRouter();
const route = useRoute();
const {
  data: app, loading, error, errorStatus, fetchDetail
} = useAppstream();
const commandDialogOpen = ref(false);

const appId = computed(() => route.params.appId);

// ===== 收藏 / 分享 =====
const isFav = computed(() => !!appId.value && isAppFavorite(appId.value));

function onToggleFavorite() {
  toggleAppFavorite({
    id: appId.value,
    // 自建应用兜底视图（app 为空）用自建应用信息兜底
    name: app.value?.name || builderApp.value?.name || '',
    summary: app.value?.summary || (builderApp.value ? '本站自建应用' : ''),
    icon: app.value?.icon || builderIcon.value || '',
  });
}

const shareOpen = ref(false);
const shareUrl = ref('');
const qrDataUrl = ref('');
const qrLoading = ref(false);

async function openShare() {
  shareUrl.value = window.location.href;
  shareOpen.value = true;
  qrLoading.value = true;
  try {
    qrDataUrl.value = await QRCode.toDataURL(shareUrl.value, { margin: 1, width: 220 });
  } catch {
    qrDataUrl.value = '';
  } finally {
    qrLoading.value = false;
  }
}

async function copyShareUrl() {
  try {
    await navigator.clipboard.writeText(shareUrl.value);
    snackbar({ message: '链接已复制', placement: 'bottom' });
  } catch {
    snackbar({ message: '复制失败，请手动选择复制', placement: 'bottom' });
  }
}

// ===== 应用集弹窗 =====
const collectionDialogOpen = ref(false);
const myCollections = ref([]);
const collectionsLoading = ref(false);
const collectionsError = ref('');
const newCollectionName = ref('');
const creatingCollection = ref(false);

async function openCollectionDialog() {
  collectionDialogOpen.value = true;
  if (authState.value.ready && authState.value.authenticated) {
    await loadMyCollections();
  }
}

/** 拉取我的应用集，附带当前应用是否已在各应用集中 */
async function loadMyCollections() {
  collectionsLoading.value = true;
  collectionsError.value = '';
  try {
    const data = await fetchUserCollections(appId.value);
    myCollections.value = data.list || [];
  } catch (e) {
    collectionsError.value = e.message || '加载应用集失败';
  } finally {
    collectionsLoading.value = false;
  }
}

/** 勾选 / 取消勾选某个应用集（加入或移除当前应用） */
async function toggleCollectionApp(collection) {
  try {
    if (collection.containsApp) {
      await removeAppFromUserCollection(collection.id, appId.value);
      collection.containsApp = false;
      collection.appCount = Math.max(0, (collection.appCount || 0) - 1);
      snackbar({ message: `已从「${collection.name}」移除`, placement: 'bottom' });
    } else {
      await addAppToUserCollection(collection.id, appId.value);
      collection.containsApp = true;
      collection.appCount = (collection.appCount || 0) + 1;
      snackbar({ message: `已加入「${collection.name}」`, placement: 'bottom' });
    }
  } catch (e) {
    snackbar({ message: e.message || '操作失败', placement: 'bottom' });
  }
}

async function onCreateCollection() {
  const name = newCollectionName.value.trim();
  if (!name) return;
  creatingCollection.value = true;
  try {
    const created = await createUserCollection(name);
    myCollections.value.unshift({ ...created, containsApp: false });
    newCollectionName.value = '';
    snackbar({ message: `已创建应用集「${created.name}」`, placement: 'bottom' });
  } catch (e) {
    snackbar({ message: e.message || '创建失败', placement: 'bottom' });
  } finally {
    creatingCollection.value = false;
  }
}

function loginForCollections() {
  signIn();
}

/** 是否为「应用不存在」的 404（区别于网络/服务器错误） */
const isNotFound = computed(() => errorStatus.value === 404);

// ===== 自建应用（构建流水线产出；未收录的应用不在公共目录，404 时用它兜底展示）=====
/** 当前 appId 对应的自建应用信息（在公共目录中则也有值，用于安装方式调整） */
const builderApp = ref(null);
/** 详情 404 后等待自建应用列表确认期间保持骨架屏，避免先闪 404 再闪详情 */
const builderChecking = ref(false);

/** 拉取自建应用列表并匹配当前 appId；与详情并行、互不阻塞，过期结果直接丢弃 */
async function loadBuilderApp() {
  const id = appId.value;
  try {
    const list = await fetchBuilderApps();
    if (id !== appId.value) return;
    builderApp.value = list.find((b) => b.app_id === id) || null;
  } catch (e) {
    // 列表接口失败不阻塞详情：当作非自建应用处理
    if (id === appId.value) builderApp.value = null;
  }
}

/** 自建应用兜底视图的展示字段 */
const builderIcon = computed(() => (builderApp.value ? builderIconUrl(builderApp.value) : ''));
const builderIconOk = ref(true);
const builderBuiltDate = computed(() => {
  const t = builderApp.value?.built_at;
  if (!t) return '';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('zh-CN');
});

/** 已确认存在的自建应用截图（接口固定返回 3 张地址，用 Image 探测过滤掉不存在的） */
const builderShots = ref([]);
const builderShotsLoading = ref(false);

async function probeBuilderShots() {
  const urls = builderApp.value?.screenshots || [];
  if (urls.length === 0) return;
  builderShotsLoading.value = true;
  try {
    const results = await Promise.all(urls.map((src) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(src);
      img.onerror = () => resolve(null);
      img.src = src;
    })));
    builderShots.value = results.filter(Boolean);
  } finally {
    builderShotsLoading.value = false;
  }
}

/** 自建应用截图 → Carousel gallery 模式的 slides 结构 */
const builderShotSlides = computed(() =>
  builderShots.value.map((src) => ({ sizes: [{ src, scale: '1x', width: '1280', height: '720' }] }))
);

/** 404 页操作：用 app ID 作关键词去搜索，或返回首页 */
function goSearch() {
  router.push({ path: '/search', query: { keyword: appId.value, page: 1 } });
}
function goHome() {
  router.push('/');
}
const connectionOk = ref(false);
const isInstalled = ref(false);
/** 连接失败是否因浏览器拦截本地网络请求（Chrome LNA 权限被拒），用于展示授权引导 */
const runtimeBlocked = ref(false);
/** 已安装应用所在的安装范围（"user"|"system"|""），卸载时携带以定位正确的安装 */
const installedInstallation = ref('');
const remotes = ref([]);

// ===== 安装来源与系统级提权 =====
/** 运行时服务是否以 root 运行（决定系统级安装是否需要提权密码） */
const runtimePrivileged = ref(false);
/** 选中的源键："名称|范围"——安装范围跟随所选源 */
const selectedRemoteKey = ref('');
/** 可选项：同名源可能同时存在于 system 与 user，各自是一个选项 */
const remoteOptions = computed(() =>
  remotes.value.map((r) => {
    const scope = r.options?.includes('system') ? 'system' : 'user';
    return {
      key: `${r.name}|${scope}`,
      name: r.name,
      scope,
      label: `${r.name}（${scope === 'system' ? '系统级' : '用户级'}）`,
    };
  }),
);
const selectedScope = computed(() => selectedRemoteKey.value.split('|').pop() || 'user');
/** 所选源的名称（安装命令的 remote 参数） */
const selectedRemoteName = computed(() => selectedRemoteKey.value.split('|')[0] || '');

// 打开安装弹窗时选默认源：自建应用优先 flatpak-cn 源（应用只发布在本站构建仓库，
// 官方 flathub 源里没有），否则优先系统级 flathub，再否则第一项
function pickDefaultRemote() {
  if (remoteOptions.value.length === 0) {
    selectedRemoteKey.value = '';
    return;
  }
  const candidates = builderApp.value
    ? ['flatpak-cn|system', 'flatpak-cn|user', 'flathub|system']
    : ['flathub|system'];
  for (const key of candidates) {
    const found = remoteOptions.value.find((o) => o.key === key);
    if (found) {
      selectedRemoteKey.value = found.key;
      return;
    }
  }
  selectedRemoteKey.value = remoteOptions.value[0].key;
}
/** 安装配置弹窗：step = config（选源与范围）| password（系统级提权密码） */
const installDialogOpen = ref(false);
const installStep = ref('config');
/** 系统级卸载的提权密码弹窗（独立于安装弹窗） */
const removePwdDialogOpen = ref(false);
const pwdValue = ref('');
const pwdError = ref('');
const pwdVerifying = ref(false);
const pwdInputRef = ref(null);

/** 打开安装弹窗：重置到配置步骤 */
function openInstallDialog() {
  pwdValue.value = '';
  pwdError.value = '';
  installStep.value = 'config';
  if (!remoteOptions.value.some((o) => o.key === selectedRemoteKey.value)) {
    pickDefaultRemote();
  }
  installDialogOpen.value = true;
}

watch(installStep, (step) => {
  if (step === 'password') nextTick(() => pwdInputRef.value?.focus());
});

// 全局任务监视器（模块级状态，切换页面不丢失）
const { getReactiveState, startInstall, startRemove, resumeRunningTasks } = useTaskMonitor();
const taskState = computed(() => getReactiveState(appId.value));

// 安装/卸载按钮文案：任务进行中时同步显示状态与进度
const installLabel = computed(() => {
  if (!taskState.value.running) return isInstalled.value ? '卸载' : '安装';
  return isInstalled.value
    ? `卸载中 ${taskState.value.progress || ''}%`
    : `安装中 ${taskState.value.progress || ''}%`;
});

// 自建应用从本站 flatpak-cn 源安装（Flathub 官方源里没有），普通应用从 flathub 源安装
const installCommand = computed(() =>
  builderApp.value
    ? `flatpak install flatpak-cn ${appId.value}`
    : `flatpak install flathub ${appId.value}`,
);

/** 自建应用首次安装前需添加 flatpak-cn 软件源（导入公钥 + remote-add，幂等可重复执行）。
 *  用 && 连接成单行：两行命令复制到终端会因换行被拆开执行/粘贴异常，单行可直接粘贴运行；
 *  wget 失败（如断网）时不会执行 remote-add */
const builderRemoteSetup = computed(() =>
  [
    'wget -O /tmp/flatpak-cn.asc https://dl.flatpak.cn/keys/flatpak-repo.pub.asc',
    'flatpak remote-add --if-not-exists --gpg-import=/tmp/flatpak-cn.asc flatpak-cn https://repo.flatpak.cn/',
  ].join(' && '),
);
const runCommand = computed(() => `flatpak run ${appId.value}`);

/** 运行时状态是否已确认（首次渲染要等它，避免操作区先渲染成离线态再跳成在线态） */
const statusChecked = ref(false);

// ===== 运行中状态（flatpak ps 轮询，运行中时「启动」变「停止」） =====
const isRunning = ref(false);
const RUN_POLL_INTERVAL = 5000;
let runPoller = null;

async function loadRunning() {
  if (!connectionOk.value) return;
  try {
    const data = await fetchRunningApps();
    isRunning.value = (data.instances ?? []).some((i) => i.app_id === appId.value);
  } catch {
    // 静默忽略（运行时短暂不可达等），保留上一次结果
  }
}

/** 停止（强行退出）正在运行的应用 */
async function onStopClick() {
  try {
    await killApp(appId.value);
    snackbar({ message: `已停止：${appId.value}`, placement: 'bottom' });
  } catch (e) {
    snackbar({ message: `停止失败：${e.message || ''}`, placement: 'bottom' });
  } finally {
    loadRunning();
  }
}

/**
 * 是否显示骨架屏。
 *
 * 需要「详情加载完成」+「运行时状态确认」都就绪后才一次性渲染真实内容：
 * 否则会先按未连接状态画出「手动安装」按钮，紧接着又变成「仓库下拉 + 安装 + 手动安装」，
 * 信息卡高度突变，看起来就是闪一下。
 */
const showSkeleton = computed(
  () =>
    loading.value ||
    (!error.value && !!app.value && !statusChecked.value) ||
    // 详情 404 后正在确认是否为自建应用：先保持骨架，避免 404 → 详情来回闪
    (isNotFound.value && builderChecking.value),
);

// 一键安装运行时的命令（未连接运行时时展示）
const runtimeInstallCommand = RUNTIME_INSTALL_COMMAND;

async function loadApp() {
  // 离开详情页时 vue-router 会先更新路由再卸载组件，watch 以 undefined 触发一次；
  // 不拦截会请求 /appstream/undefined 并污染访问统计
  if (!appId.value) return;

  // 换应用时重置图片加载失败状态与运行状态
  iconFailed.value = false;
  isRunning.value = false;
  builderApp.value = null;
  builderIconOk.value = true;
  builderShots.value = [];

  // 自建应用列表与详情并行加载（不阻塞详情渲染）；
  // 详情 404 时才等列表结果：命中则渲染自建应用兜底视图，未命中走 404 页
  // finally 带当前 id 校验：应用 A 的请求先返回时不能提前放行应用 B 的骨架屏（会闪 404）
  const currentId = appId.value;
  builderChecking.value = true;
  const builderTask = loadBuilderApp().finally(() => {
    if (currentId === appId.value) builderChecking.value = false;
  });
  await fetchDetail(appId.value, 'zh');
  if (errorStatus.value === 404) {
    await builderTask;
    if (builderApp.value) await probeBuilderShots();
  }

  // 默认展开第一个有更新说明的版本
  openRelease.value = releases.value.findIndex((r) => r.hasContent);
  if (!error.value && app.value) {
    // 设置页面标题：应用名称 + 摘要
    const appTitle = app.value.name || '';
    const appSummary = app.value.summary || '';
    if (appTitle) {
      document.title = `${appTitle}${appSummary ? ` - ${appSummary}` : ''} - Flatpak Apps - Linux应用商店`;
    }
  } else if (error.value) {
    // 自建应用兜底视图：用自建应用信息设置标题
    if (isNotFound.value && builderApp.value) {
      document.title = `${builderApp.value.name} - 自建应用 - Flatpak Apps - Linux应用商店`;
    } else {
      document.title = `${isNotFound.value ? '应用未找到' : '加载失败'} - Flatpak Apps - Linux应用商店`;
    }
  }

  // 检查运行时连接和安装状态
  await checkConnectionAndInstallStatus();
}

/**
 * 确认运行时状态后再放行真实内容。
 * 运行时若一直无响应（端口被丢包而非拒绝连接），最多等 1.5s 就先渲染，
 * 避免骨架屏无限挂着。
 */
async function checkConnectionAndInstallStatus() {
  statusChecked.value = false;
  try {
    await Promise.race([
      resolveRuntimeStatus(),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  } finally {
    statusChecked.value = true;
  }
}

async function resolveRuntimeStatus() {
  connectionOk.value = false;
  isInstalled.value = false;
  try {
    await fetchHealth();
    connectionOk.value = true;
    runtimeBlocked.value = false;
  } catch {
    connectionOk.value = false;
    // 连不上时区分「服务未启动」与「浏览器拦截本地网络请求」（Chrome LNA 权限被拒）
    runtimeBlocked.value = (await isLocalNetworkBlocked()) === true;
    return;
  }
  // 连接后取服务能力：是否以 root 运行（决定系统级安装是否需要提权）；
  // 同时更新共享版本状态（一键安装按版本 ≥ 0.3.0 开放）
  try {
    const version = await fetchVersion();
    runtimePrivileged.value = !!version?.privileged;
    applyRuntimeVersion(version);
  } catch {
    runtimePrivileged.value = false;
  }
  // 连接后立即查一次运行状态（后续由轮询保持）
  loadRunning();
  // 连接正常，检查当前应用是否已安装（列表已合并系统级 + 用户级两个范围）
  try {
    const data = await fetchInstalledList({ app: true });
    const list = data.apps ?? [];
    const foundItem = Array.isArray(list)
      ? list.find(item => item.app_id === appId.value || item.name === appId.value)
      : null;
    isInstalled.value = !!foundItem;
    installedInstallation.value = foundItem?.installation || '';
  } catch {
    isInstalled.value = false;
    installedInstallation.value = '';
  }
  // 连接正常，获取远程仓库列表
  try {
    // fetchRemotes() 已通过 runtimeFetch 解包返回 body.data（即 { remotes, count }），
    // 不要再取 .data?.remotes（会得到 undefined）
    const remoteData = await fetchRemotes();
    remotes.value = remoteData.remotes ?? [];
    // 默认选中源在打开弹窗时按 remoteOptions 决定，这里无需处理
  } catch {
    remotes.value = [];
  }

  // 页面刷新后：从后端恢复该应用的运行中任务（安装中/卸载中），
  // 任务完成后通过回调实时刷新已安装状态，按钮自动切换为「启动 + 卸载」
  resumeRunningTasks((taskAppId, taskType, status, installed) => {
    if (taskAppId !== appId.value) return;
    if (status === 'completed') {
      isInstalled.value = installed;
      snackbar({
        message: taskType === 'install'
          ? (installed ? `已安装：${taskAppId}` : '安装未生效，请重试')
          : (installed ? '卸载未生效，请重试' : `已卸载：${taskAppId}`),
        placement: 'bottom',
      });
    } else {
      snackbar({
        message: (taskType === 'install' ? '安装' : '卸载') + '失败，请重试',
        placement: 'bottom',
      });
    }
  });
}

// ===== 右侧「热门应用」侧栏 =====
/** 侧栏展示的热门应用数量 */
const SIDEBAR_APP_COUNT = 6;

const sidebarApps = ref([]);
const sidebarLoading = ref(true);

/** 推荐应用（管理员在后台标记 is_recommended） */
const recommendedApps = ref([]);
const recommendedLoading = ref(true);

/** 侧栏图标地址（与 AppCard 的判定保持一致，非法则回退占位图标） */
function sidebarIcon(item) {
  const url = resolveUrl(item.icon || '');
  return url.startsWith('http') || url.startsWith('/') ? url : '';
}

async function loadSidebarApps() {
  try {
    // 优先用本站访问统计热门排行；不可用时回退原收藏集接口
    const ranked = await fetchRankedApps('hot', SIDEBAR_APP_COUNT);
    sidebarApps.value = (ranked.list || []).slice(0, SIDEBAR_APP_COUNT);
  } catch {
    try {
      const list = await fetchCollection('popular', 1, SIDEBAR_APP_COUNT);
      sidebarApps.value = list.slice(0, SIDEBAR_APP_COUNT);
    } catch (e) {
      console.warn('获取热门应用失败', e);
      sidebarApps.value = [];
    }
  } finally {
    sidebarLoading.value = false;
  }
}

async function loadRecommendedApps() {
  try {
    const list = await fetchCollection('recommended', 1, SIDEBAR_APP_COUNT);
    recommendedApps.value = list.slice(0, SIDEBAR_APP_COUNT);
  } catch (e) {
    // 后端尚未提供 recommended 应用集时静默隐藏该块
    console.warn('获取推荐应用失败', e);
    recommendedApps.value = [];
  } finally {
    recommendedLoading.value = false;
  }
}

// ===== 同作者的其他应用：按 developer_name 检索（排除当前应用，最多 6 个） =====
const developerApps = ref([]);
const developerAppsLoading = ref(false);
let developerReqSeq = 0; // 竞态守卫：快速切换应用时只采纳最后一次请求的结果

async function loadDeveloperApps(devName) {
  const seq = ++developerReqSeq;
  if (!devName) {
    developerApps.value = [];
    developerAppsLoading.value = false;
    return;
  }
  developerAppsLoading.value = true;
  try {
    const res = await fetchSearch({ developer: devName, pageSize: 8 });
    if (seq !== developerReqSeq) return;
    // 搜索响应的列表项只有 id 字段（无 app_id），两者都取再排除当前应用
    developerApps.value = (res.list || [])
      .map((a) => ({ ...a, app_id: a.app_id || a.id }))
      .filter((a) => a.app_id && a.app_id !== appId.value)
      .slice(0, 6);
  } catch (e) {
    // 检索失败时静默隐藏该区块
    if (seq === developerReqSeq) developerApps.value = [];
  } finally {
    if (seq === developerReqSeq) developerAppsLoading.value = false;
  }
}

// 应用详情加载完成后（developer_name 变化时）刷新同作者应用
watch(() => app.value?.developer_name, (name) => {
  loadDeveloperApps(name || '');
});

// ===== 相关应用集：包含当前应用的应用集（公开接口，按累计访问量取前 6） =====
const relatedCollections = ref([]);
const relatedCollectionsLoading = ref(false);
let relatedReqSeq = 0; // 竞态守卫：快速切换应用时只采纳最后一次请求的结果

async function loadRelatedCollections() {
  const seq = ++relatedReqSeq;
  if (!appId.value) {
    relatedCollections.value = [];
    relatedCollectionsLoading.value = false;
    return;
  }
  relatedCollectionsLoading.value = true;
  try {
    const data = await fetchAppCollectionsForApp(appId.value, 6);
    if (seq !== relatedReqSeq) return;
    relatedCollections.value = data.list || [];
  } catch {
    // 接口失败时静默隐藏该区块
    if (seq === relatedReqSeq) relatedCollections.value = [];
  } finally {
    if (seq === relatedReqSeq) relatedCollectionsLoading.value = false;
  }
}

// 应用详情加载完成后刷新相关应用集（含当前应用的集合随内容变化）
watch(appId, () => {
  loadRelatedCollections();
}, { immediate: true });

onMounted(() => {
  loadApp();
  loadSidebarApps();
  loadRecommendedApps();
  // 运行状态轮询（连接前静默跳过，连接成功后开始生效）
  runPoller = setInterval(loadRunning, RUN_POLL_INTERVAL);
});

onUnmounted(() => {
  if (runPoller) clearInterval(runPoller);
});
watch(appId, loadApp);

const resolvedIcon = computed(() => resolveUrl(app.value?.icon || ''));

/** 应用标签（AppStream keywords，已由后端清洗），点击跳转同标签应用列表 */
const appTags = computed(() => {
  const kw = app.value?.keywords;
  return Array.isArray(kw) ? kw.filter((k) => typeof k === 'string' && k.trim()).slice(0, 12) : [];
});

/** 应用图标加载失败（URL 看着合法但 404 等），失败后回退到图标占位 */
const iconFailed = ref(false);
const showIcon = computed(
  () =>
    !iconFailed.value &&
    !!resolvedIcon.value &&
    (resolvedIcon.value.startsWith('http') || resolvedIcon.value.startsWith('/')),
);

/** 有可用地址的截图（保留 appstream 原始结构，尺寸挑选交给轮播组件） */
const screenshots = computed(() =>
  (app.value?.screenshots ?? []).filter(
    (s) => Array.isArray(s.sizes) && s.sizes.some((sz) => sz.src)
  ),
);

const releases = computed(() => {
  if (!app.value?.releases) return [];
  return app.value.releases.slice(0, 5).map(r => {
    const description = r.description || '';
    return {
      version: r.version,
      date: r.timestamp ? new Date(r.timestamp * 1000).toLocaleDateString('zh-CN') : '',
      description,
      // 去掉标签与空白后仍有文字才算有内容，否则不提供展开（如 <p></p> 这种空壳）
      hasContent: description.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0,
      type: r.type || 'stable',
    };
  });
});

const urls = computed(() => app.value?.urls || {});


// 解析许可证名称
const licenseName = computed(() => {
  if (!app.value?.project_license) return '';
  const license = app.value.project_license;
  // LicenseRef-proprietary 显示为"私有许可证"（可能带有 =url 后缀）
  if (license === 'LicenseRef-proprietary' || license.startsWith('LicenseRef-proprietary=')) {
    return '私有许可证';
  }
  return license;
});

// 构建许可证链接
const licenseLink = computed(() => {
  if (!app.value?.project_license) return null;
  const license = app.value.project_license;
  // LicenseRef-proprietary 从字符串中提取链接（格式: LicenseRef-proprietary=https://...）
  if (license.startsWith('LicenseRef-proprietary=')) {
    const url = license.slice('LicenseRef-proprietary='.length);
    return url || null;
  }
  return app.value.urls?.license || null;
});

/**
 * 链接区块的按钮列表。
 * 使用 Bootstrap 自带主题色（primary/secondary/success/danger/warning/info），
 * 每类链接一个配色便于区分；没有地址的不渲染。
 */
const linkItems = computed(() => {
  const u = urls.value;
  return [
    { key: 'license', href: licenseLink.value, icon: 'bi-clipboard-check', label: '许可证', buttonClass: 'btn-secondary' },
    { key: 'homepage', href: u.homepage, icon: 'bi-house', label: '主页', buttonClass: 'btn-primary' },
    { key: 'help', href: u.help, icon: 'bi-question-circle', label: '帮助', buttonClass: 'btn-info' },
    { key: 'bugtracker', href: u.bugtracker, icon: 'bi-bug', label: '问题反馈', buttonClass: 'btn-danger' },
    { key: 'donation', href: u.donation, icon: 'bi-heart', label: '捐赠', buttonClass: 'btn-warning' },
    { key: 'vcs_browser', href: u.vcs_browser, icon: 'bi-code-slash', label: '源码', buttonClass: 'btn-dark' },
    { key: 'translate', href: u.translate, icon: 'bi-translate', label: '翻译', buttonClass: 'btn-success' },
  ].filter((item) => !!item.href);
});

function goBack() {
  // 站内有上一页时原路返回（vue-router 把上一页路径记在 history.state.back），
  // 直接打开详情页（新标签页 / 应用首屏）没有可返回的页面，则回首页
  if (window.history.state?.back) {
    router.back();
  } else {
    router.push({ name: 'browse' });
  }
}

/** 展开的版本历史下标（-1 表示全部收起） */
const openRelease = ref(-1);

/** 版本历史条目的 DOM 引用，用于展开/收起后把视口锚定到该条目 */
const releaseItems = ref([]);

function setReleaseRef(el, index) {
  if (el) releaseItems.value[index] = el;
}

/**
 * 展开某个版本历史条目，并把视口锚定到该条目。
 * 始终保留一个展开项：点击已展开的那条不做收起。
 */
function expandRelease(index) {
  if (openRelease.value === index) return;
  openRelease.value = index;
  nextTick(() => {
    releaseItems.value[index]?.scrollIntoView({ block: 'start' });
  });
}

async function onInstallClick() {
  // 未连接运行时，或运行时版本过低（一键安装需 ≥ 0.3.0）：直接打开手动安装对话框。
  // 已安装时例外——低版本运行时仍允许卸载
  if (!connectionOk.value || (!installSupported.value && !isInstalled.value)) {
    commandDialogOpen.value = true;
    return;
  }
  if (taskState.value.running) return;

  // 已安装 → 执行卸载（等待完成并验证），携带该应用所在的安装范围；
  // 系统级卸载 + 非 root 服务需要先验证提权密码
  if (isInstalled.value) {
    if (installedInstallation.value === 'system' && !runtimePrivileged.value) {
      pwdValue.value = '';
      pwdError.value = '';
      removePwdDialogOpen.value = true;
      return;
    }
    await doRemove();
    return;
  }

  // 未安装 → 打开安装弹窗，在弹窗内选择安装源（安装范围跟随源）
  openInstallDialog();
}

/** 安装弹窗「开始安装」：系统级 + 非 root 服务先进入密码步骤，否则直接提交 */
function onInstallConfirm() {
  if (selectedScope.value === 'system' && !runtimePrivileged.value) {
    pwdValue.value = '';
    pwdError.value = '';
    installStep.value = 'password';
    return;
  }
  installDialogOpen.value = false;
  doInstall();
}

/** 提交安装任务；安装范围跟随所选源（系统级 + 非 root 服务再附提权密码） */
async function doInstall(password) {
  const extra = selectedScope.value === 'system'
    ? { installation: 'system', ...(password ? { password } : {}) }
    : { installation: 'user' };
  try {
    const installed = await startInstall(appId.value, selectedRemoteName.value, extra);
    isInstalled.value = installed;
    installedInstallation.value = selectedScope.value;
    snackbar({
      message: installed ? `已安装：${appId.value}` : '安装未生效，请重试',
      placement: 'bottom',
    });
  } catch (e) {
    alert({
      headline: '安装失败',
      description: e.message || '请检查 FlatpakCN 服务是否正常运行。',
      confirmText: '知道了',
    });
  }
}

/** 卸载弹窗「验证并卸载」：先验证密码，通过后提交系统级卸载 */
async function onRemovePwdConfirm() {
  if (pwdVerifying.value || !pwdValue.value) return;
  pwdVerifying.value = true;
  pwdError.value = '';
  try {
    await verifyElevation(pwdValue.value);
    const password = pwdValue.value;
    removePwdDialogOpen.value = false;
    await doRemove(password);
  } catch (e) {
    pwdError.value = e?.message || '密码错误或无法提权';
  } finally {
    pwdVerifying.value = false;
    pwdValue.value = '';
  }
}

/** 提交卸载任务；系统级 + 非 root 服务携带提权密码 */
async function doRemove(password) {
  try {
    const installed = await startRemove(
      appId.value,
      installedInstallation.value || undefined,
      password,
    );
    isInstalled.value = installed;
    if (!installed) installedInstallation.value = '';
    snackbar({
      message: installed ? '卸载未生效，请重试' : `已卸载：${appId.value}`,
      placement: 'bottom',
    });
  } catch (e) {
    snackbar({
      message: `卸载失败：${e.message || ''}`,
      placement: 'bottom',
    });
  }
}

/** 密码步骤「验证并安装」：先验证密码（只验证不执行命令），通过后提交系统级安装 */
async function onPwdConfirm() {
  if (pwdVerifying.value || !pwdValue.value) return;
  pwdVerifying.value = true;
  pwdError.value = '';
  try {
    await verifyElevation(pwdValue.value);
    const password = pwdValue.value;
    installDialogOpen.value = false;
    await doInstall(password);
  } catch (e) {
    pwdError.value = e?.message || '密码错误或无法提权';
  } finally {
    pwdVerifying.value = false;
    pwdValue.value = '';
  }
}

async function onRunClick() {
  try {
    await runApp(appId.value);
    snackbar({
      message: `已启动：${appId.value}`,
      placement: 'bottom',
    });
    // 应用启动需要一点时间才会出现在 flatpak ps，延迟后刷新运行状态
    setTimeout(loadRunning, 2500);
  } catch (e) {
    snackbar({
      message: `启动失败：${e.message || ''}`,
      placement: 'bottom',
    });
  }
}
</script>

<template>
  <div class="app-detail app-page">
    <div class="detail-main">
    <!-- 顶部返回栏 -->
    <div class="detail-topbar d-flex align-items-center gap-2">
      <button type="button" class="btn back-btn" aria-label="返回" @click="goBack">
        <i class="bi bi-arrow-left" aria-hidden="true"></i>
      </button>
      <span class="h5 mb-0">应用详情</span>
    </div>

    <!-- 加载中：骨架屏结构与真实内容一一对应 -->
    <template v-if="showSkeleton">
      <!-- 应用信息卡 -->
      <div class="card info-card">
        <div class="card-body d-flex flex-column flex-md-row align-items-stretch align-items-md-center gap-3">
          <div class="d-flex gap-3 align-items-center flex-grow-1 min-w-0">
            <div class="app-skeleton sk-icon flex-shrink-0"></div>
            <div class="sk-info flex-grow-1 min-w-0 d-flex flex-column gap-2">
              <div class="app-skeleton sk-name" style="width: 42%"></div>
              <div class="app-skeleton sk-summary" style="width: 72%"></div>
              <div class="d-flex flex-wrap gap-2">
                <div class="app-skeleton sk-badge"></div>
                <div class="app-skeleton sk-badge"></div>
                <div class="app-skeleton sk-badge"></div>
              </div>
            </div>
          </div>

          <!-- 操作区：安装按钮 + 手动安装（安装配置在弹窗内） -->
          <div class="sk-actions flex-shrink-0">
            <div class="app-skeleton sk-button"></div>
            <div class="app-skeleton sk-link"></div>
          </div>
        </div>
      </div>

      <!-- 截图（对应轮播框：图 + 叠加的指示器，无标题） -->
      <section>
        <div class="sk-shot-frame">
          <div class="app-skeleton sk-screenshot"></div>
          <div class="sk-dots">
            <div v-for="n in 5" :key="n" class="app-skeleton sk-dot"></div>
          </div>
        </div>
      </section>

      <!-- 描述 -->
      <section class="d-flex flex-column gap-2">
        <div class="app-skeleton sk-title"></div>
        <div class="d-flex flex-column gap-2">
          <div class="app-skeleton sk-text" style="width: 100%"></div>
          <div class="app-skeleton sk-text" style="width: 96%"></div>
          <div class="app-skeleton sk-text" style="width: 88%"></div>
          <div class="app-skeleton sk-text" style="width: 64%"></div>
        </div>
      </section>

      <!-- 链接 -->
      <section class="d-flex flex-column gap-2">
        <div class="app-skeleton sk-title"></div>
        <div class="d-flex flex-wrap gap-2">
          <div v-for="n in 5" :key="n" class="app-skeleton sk-chip"></div>
        </div>
      </section>

      <!-- 版本历史（对应手风琴：第一条展开、第二条收起） -->
      <section class="d-flex flex-column gap-2">
        <div class="app-skeleton sk-title"></div>
        <div class="release-accordion">
          <div class="accordion-item">
            <div class="sk-release-row">
              <div class="app-skeleton sk-release-head"></div>
            </div>
          </div>
          <div class="accordion-item">
            <div class="sk-release-row">
              <div class="app-skeleton sk-release-head"></div>
            </div>
            <div class="sk-release-body">
              <div class="app-skeleton sk-text" style="width: 92%"></div>
              <div class="app-skeleton sk-text" style="width: 68%"></div>
            </div>
          </div>
        </div>
      </section>

      <span class="visually-hidden">加载中...</span>
    </template>

    <!-- 自建应用：构建流水线产出、尚未收录进应用目录（详情接口 404 时的兜底视图） -->
    <template v-else-if="isNotFound && builderApp">
      <!-- 应用信息卡 -->
      <div class="card info-card">
        <div class="card-body d-flex flex-column flex-md-row align-items-stretch align-items-md-center gap-3">
          <div class="d-flex gap-3 align-items-center flex-grow-1 min-w-0">
            <div class="info-icon flex-shrink-0">
              <img
                v-if="builderIconOk && builderIcon"
                :src="builderIcon"
                alt=""
                class="icon-img"
                @error="builderIconOk = false"
              />
              <i v-else class="bi bi-box-seam icon-fallback" aria-hidden="true"></i>
            </div>
            <div class="flex-grow-1 min-w-0">
              <h1 class="h4 mb-1 app-name">{{ builderApp.name }}</h1>
              <p class="text-body-secondary mb-2">本站构建流水线打包的 Flatpak 应用，尚未收录至应用目录</p>
              <div class="d-flex flex-wrap gap-2">
                <span class="badge rounded-pill fw-normal text-secondary-emphasis bg-secondary-subtle">
                  v{{ builderApp.version }}
                </span>
                <span class="badge rounded-pill fw-normal text-secondary-emphasis bg-secondary-subtle">
                  {{ builderApp.arch }}
                </span>
                <span class="badge rounded-pill fw-normal text-secondary-emphasis bg-secondary-subtle">
                  {{ String(builderApp.format || '').toUpperCase() }} 打包
                </span>
                <span v-if="builderBuiltDate" class="badge rounded-pill fw-normal text-secondary-emphasis bg-secondary-subtle">
                  构建于 {{ builderBuiltDate }}
                </span>
                <span
                  v-if="String(builderApp.smoke || '').startsWith('pass')"
                  class="badge rounded-pill fw-normal text-success-emphasis bg-success-subtle"
                  :title="`冒烟测试：${builderApp.smoke}`"
                >
                  <i class="bi bi-check-lg me-1" aria-hidden="true"></i>冒烟测试通过
                </span>
              </div>
            </div>
          </div>

          <!-- 操作区：命令安装 + 下载 .flatpakref 安装文件 -->
          <div class="d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center gap-2 flex-shrink-0">
            <button type="button" class="btn btn-primary" @click="commandDialogOpen = true">
              <i class="bi bi-terminal me-1" aria-hidden="true"></i>
              安装
            </button>
            <a
              class="btn btn-link text-decoration-none"
              :href="builderApp.flatpakref_url"
              :download="`${appId}.flatpakref`"
            >
              下载安装文件
            </a>
          </div>

          <!-- 右上角：收藏 -->
          <div class="app-top-actions">
            <button
              type="button"
              class="btn app-action-icon"
              :class="{ 'is-fav': isFav }"
              :title="isFav ? '取消收藏' : '收藏'"
              :aria-label="isFav ? `取消收藏 ${builderApp.name}` : `收藏 ${builderApp.name}`"
              @click="onToggleFavorite"
            >
              <i class="bi" :class="isFav ? 'bi-heart-fill' : 'bi-heart'" aria-hidden="true"></i>
            </button>
          </div>
        </div>
      </div>

      <!-- 截图（探测期间用骨架占位，全部不存在时隐藏区块） -->
      <section v-if="builderShotsLoading || builderShotSlides.length > 0">
        <Carousel v-if="builderShotSlides.length > 0" mode="gallery" :slides="builderShotSlides" item-label="截图" />
        <div v-else class="sk-shot-frame">
          <div class="app-skeleton sk-screenshot"></div>
        </div>
      </section>

      <!-- 安装说明 -->
      <section class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">安装说明</h2>
        <p class="text-body-secondary mb-0">
          该应用来自本站构建流水线，发布在 flatpak-cn 软件源（Flathub 官方源中没有）。
          点击「安装」获取命令在终端执行：首次安装先添加 flatpak-cn 软件源（导入公钥 + remote-add），
          再用 <code>flatpak install flatpak-cn {{ appId }}</code> 安装；
          也可以下载 .flatpakref 安装文件，运行 <code>flatpak install --from</code> 一键安装（自动添加源）。
        </p>
      </section>

      <!-- 应用评论（按包名自动关联） -->
      <section class="app-comments">
        <Comments target-type="app" :target-key="appId" />
      </section>
    </template>

    <!-- 404：应用不存在 -->
    <div v-else-if="isNotFound" class="notfound-state text-center py-5">
      <div class="notfound-card">
        <div class="notfound-code" aria-hidden="true">404</div>
        <i class="bi bi-box-seam notfound-icon d-block mb-3" aria-hidden="true"></i>
        <h1 class="h5 mb-2">未找到该应用</h1>
        <p class="text-body-secondary mb-1">
          应用 <code class="notfound-appid">{{ appId }}</code> 可能不存在、已下架，或尚未被收录
        </p>
        <p class="text-body-secondary small mb-4">链接可能有误，也可以搜索类似的应用</p>
        <div class="d-flex justify-content-center gap-2 flex-wrap">
          <button type="button" class="btn btn-primary" @click="goSearch">
            <i class="bi bi-search me-1" aria-hidden="true"></i>搜索相关应用
          </button>
          <button type="button" class="btn btn-outline-primary" @click="goHome">
            <i class="bi bi-house me-1" aria-hidden="true"></i>返回首页
          </button>
        </div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="empty-state text-center py-5">
      <i class="bi bi-exclamation-circle empty-icon d-block mb-3" aria-hidden="true"></i>
      <p>{{ error }}</p>
      <button type="button" class="btn btn-outline-primary" @click="loadApp">重试</button>
    </div>

    <!-- 内容 -->
    <template v-else-if="app">
      <!-- 应用信息卡 -->
      <div class="card info-card">
        <div class="card-body d-flex flex-column flex-md-row align-items-stretch align-items-md-center gap-3">
          <div class="d-flex gap-3 align-items-center flex-grow-1 min-w-0">
            <div class="info-icon flex-shrink-0">
              <img
                v-if="showIcon"
                :src="resolvedIcon"
                alt=""
                class="icon-img"
                @error="iconFailed = true"
              />
              <i v-else class="bi bi-box-seam icon-fallback" aria-hidden="true"></i>
            </div>
            <div class="flex-grow-1 min-w-0">
              <h1 class="h4 mb-1 app-name">{{ app.name }}</h1>
              <p class="text-body-secondary mb-2">{{ app.summary }}</p>
              <div class="d-flex flex-wrap gap-2">
                <span v-if="app.developer_name" class="badge rounded-pill fw-normal text-secondary-emphasis bg-secondary-subtle">
                  {{ app.developer_name }}
                </span>
                <span v-if="app.project_license" class="badge rounded-pill fw-normal text-secondary-emphasis bg-secondary-subtle">
                  <a v-if="licenseLink" :href="licenseLink" target="_blank" rel="noopener" class="badge-link">{{ licenseName }}</a>
                  <span v-else>{{ licenseName }}</span>
                </span>
                <!-- 管理员推荐（AppStream 元数据 is_recommended） -->
                <span v-if="app.is_recommended" class="badge rounded-pill fw-normal app-badge-recommended">
                  <i class="bi bi-star-fill me-1" aria-hidden="true"></i>推荐
                </span>
                <span v-if="app.is_free_license" class="badge rounded-pill fw-normal text-success-emphasis bg-success-subtle">
                  免费开源
                </span>
                <span v-if="app.is_mobile_friendly" class="badge rounded-pill fw-normal text-info-emphasis bg-info-subtle">
                  移动端友好
                </span>
                <!-- 自建应用：构建流水线信息（版本/架构/格式），卡片上不再展示这些 -->
                <template v-if="builderApp">
                  <span v-if="builderApp.version" class="badge rounded-pill fw-normal text-primary-emphasis bg-primary-subtle">
                    v{{ builderApp.version }}
                  </span>
                  <span v-if="builderApp.arch" class="badge rounded-pill fw-normal text-primary-emphasis bg-primary-subtle">
                    {{ builderApp.arch }}
                  </span>
                  <span v-if="builderApp.format" class="badge rounded-pill fw-normal text-primary-emphasis bg-primary-subtle">
                    {{ String(builderApp.format).toUpperCase() }} 构建 · flatpak-cn 源
                  </span>
                </template>
              </div>
              <!-- 标签：点击查看同标签的应用 -->
              <div v-if="appTags.length > 0" class="d-flex flex-wrap gap-2 mt-2">
                <router-link
                  v-for="tag in appTags"
                  :key="tag"
                  class="badge rounded-pill fw-normal app-tag-link"
                  :to="{ path: '/filter', query: { keyword_tag: tag } }"
                  :title="`查看「${tag}」标签下的应用`"
                >
                  <i class="bi bi-tag me-1" aria-hidden="true"></i>{{ tag }}
                </router-link>
              </div>
            </div>
          </div>

          <!-- 已安装：启动/停止（运行中显示停止，强行退出）+ 卸载 -->
          <template v-if="connectionOk && isInstalled">
            <div class="d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center gap-2 flex-shrink-0">
              <button
                v-if="isRunning"
                type="button"
                class="btn btn-outline-danger"
                :disabled="taskState.running"
                @click="onStopClick"
              >
                <i class="bi bi-stop-fill me-1" aria-hidden="true"></i>
                停止
              </button>
              <button
                v-else
                type="button"
                class="btn btn-outline-primary"
                :disabled="taskState.running"
                @click="onRunClick"
              >
                <i class="bi bi-play-fill me-1" aria-hidden="true"></i>
                启动
              </button>
              <button
                type="button"
                class="btn btn-primary"
                :disabled="taskState.running"
                @click="onInstallClick"
              >
                <span v-if="taskState.loading" class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
                {{ installLabel }}
              </button>
              <button
                type="button"
                class="btn btn-link text-decoration-none"
                @click="commandDialogOpen = true"
              >
                手动安装
              </button>
            </div>
          </template>

          <!-- 已连接但未安装：点击安装后在弹窗内选择安装源与范围 -->
          <template v-else-if="connectionOk">
            <div class="d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center gap-2 flex-shrink-0">
              <!-- 运行时版本 ≥ 0.3.0：一键安装 -->
              <template v-if="installSupported">
                <button
                  type="button"
                  class="btn btn-primary"
                  :disabled="taskState.running"
                  @click="onInstallClick"
                >
                  <span v-if="taskState.loading" class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
                  {{ installLabel }}
                </button>
                <button
                  type="button"
                  class="btn btn-link text-decoration-none"
                  @click="commandDialogOpen = true"
                >
                  手动安装
                </button>
              </template>
              <!-- 低版本运行时（< 0.3.0）：隐藏一键安装，仅手动安装 -->
              <button
                v-else
                type="button"
                class="btn btn-primary"
                @click="commandDialogOpen = true"
              >
                手动安装
              </button>
            </div>
          </template>

          <!-- 离线：直接按钮，点击打开手动安装对话框 -->
          <button
            v-else
            type="button"
            class="btn btn-primary flex-shrink-0"
            :disabled="taskState.running"
            @click="onInstallClick"
          >
            <span v-if="taskState.loading" class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
            手动安装
          </button>

        <!-- 右上角：收藏 / 应用集 / 分享（纯图标，任何状态下都可用） -->
        <div class="app-top-actions">
          <button
            type="button"
            class="btn app-action-icon"
            :class="{ 'is-fav': isFav }"
            :title="isFav ? '取消收藏' : '收藏'"
            :aria-label="isFav ? `取消收藏 ${app.name}` : `收藏 ${app.name}`"
            @click="onToggleFavorite"
          >
            <i class="bi" :class="isFav ? 'bi-heart-fill' : 'bi-heart'" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            class="btn app-action-icon"
            title="添加到应用集"
            aria-label="添加到应用集"
            @click="openCollectionDialog"
          >
            <i class="bi bi-collection" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            class="btn app-action-icon"
            title="分享"
            :aria-label="`分享 ${app.name}`"
            @click="openShare"
          >
            <i class="bi bi-share" aria-hidden="true"></i>
          </button>
        </div>
        </div>
      </div>

      <!-- 添加到应用集对话框 -->
      <AppModal v-model="collectionDialogOpen" headline="应用集" icon="bi-collection" size="modal-sm">
        <template v-if="authState.ready && authState.authenticated">
          <div class="d-flex gap-2 mb-3">
            <input
              v-model="newCollectionName"
              type="text"
              class="form-control form-control-sm"
              placeholder="输入名称新建应用集"
              maxlength="60"
              @keydown.enter="onCreateCollection"
            />
            <button
              type="button"
              class="btn btn-sm btn-primary text-nowrap flex-shrink-0"
              :disabled="creatingCollection"
              @click="onCreateCollection"
            >
              <i class="bi bi-plus-lg me-1" aria-hidden="true"></i>新建
            </button>
          </div>

          <div v-if="collectionsLoading" class="text-body-secondary small py-3 text-center">
            <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>加载中...
          </div>
          <div v-else-if="collectionsError" class="text-center py-3">
            <p class="small text-body-secondary mb-2">{{ collectionsError }}</p>
            <button type="button" class="btn btn-sm btn-outline-primary" @click="loadMyCollections">重试</button>
          </div>
          <div v-else-if="myCollections.length === 0" class="text-center text-body-secondary small py-3">
            还没有应用集，输入名称即可新建
          </div>
          <div v-else class="collection-picker">
            <button
              v-for="collection in myCollections"
              :key="collection.id"
              type="button"
              class="collection-picker__row"
              @click="toggleCollectionApp(collection)"
            >
              <i class="bi me-2" :class="collection.containsApp ? 'bi-check-circle-fill text-success' : 'bi-circle'" aria-hidden="true"></i>
              <span class="flex-grow-1 text-truncate text-start">{{ collection.name }}</span>
              <span class="text-body-secondary small ms-2 flex-shrink-0">{{ collection.appCount }} 个应用</span>
            </button>
          </div>
        </template>
        <template v-else-if="authState.ready">
          <div class="text-center py-3">
            <p class="text-body-secondary small mb-3">登录后即可创建应用集并把应用加入应用集</p>
            <button type="button" class="btn btn-primary btn-sm" @click="loginForCollections">
              <i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>立即登录
            </button>
          </div>
        </template>
        <div v-else class="text-center py-3 text-body-secondary small">检测登录中...</div>
      </AppModal>

      <!-- 分享对话框：链接复制 + 二维码 -->
      <AppModal v-model="shareOpen" headline="分享应用" icon="bi-share" size="modal-sm">
        <div class="text-center">
          <div class="d-flex align-items-stretch gap-2 mb-3">
            <input
              :value="shareUrl"
              type="text"
              class="form-control form-control-sm"
              readonly
              aria-label="应用链接"
              @focus="$event.target.select()"
            />
            <button type="button" class="btn btn-sm btn-primary text-nowrap flex-shrink-0" @click="copyShareUrl">
              <i class="bi bi-clipboard me-1" aria-hidden="true"></i>复制
            </button>
          </div>
          <div class="share-qr mx-auto">
            <div v-if="qrLoading" class="share-qr__tip">
              <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            </div>
            <img v-else-if="qrDataUrl" :src="qrDataUrl" alt="应用链接二维码" class="share-qr__img" />
            <div v-else class="share-qr__tip text-body-secondary small">二维码生成失败</div>
          </div>
          <p class="small text-body-secondary mb-0">扫码在手机上打开此应用</p>
        </div>
      </AppModal>

      <!-- 安装弹窗：第一步选择安装源与范围，系统级（非 root 服务）第二步输入提权密码 -->
      <AppModal
        v-model="installDialogOpen"
        headline="安装应用"
        icon="bi-download"
        size="modal-md"
      >
        <!-- 步骤一：安装配置 -->
        <template v-if="installStep === 'config'">
          <p class="text-body-secondary small mb-3">
            {{ app.name }}<span v-if="app.summary"> - {{ app.summary }}</span>
          </p>

          <label class="form-label" for="install-remote-select">安装来源</label>
          <select
            id="install-remote-select"
            v-model="selectedRemoteKey"
            class="form-select mb-3"
            :disabled="taskState.running"
          >
            <!-- 同名源可能同时存在于系统级与用户级，各自是一个选项；安装范围跟随所选源 -->
            <option
              v-for="opt in remoteOptions"
              :key="opt.key"
              :value="opt.key"
            >{{ opt.label }}</option>
          </select>
          <p class="text-body-secondary small mt-2 mb-0">
            <template v-if="selectedScope === 'system'">
              安装到系统（/var/lib/flatpak），所有账户共享{{ runtimePrivileged ? '' : '，提交前需验证本机用户密码（sudo）' }}。
            </template>
            <template v-else>
              安装到当前用户（~/.local/share/flatpak），即装即用，无需密码。
            </template>
          </p>
        </template>

        <!-- 步骤二：系统级提权密码 -->
        <template v-else>
          <p class="text-body-secondary small mb-2">
            以系统范围安装需要验证本机用户密码（sudo），密码仅在本次安装中使用，不会被保存。
          </p>
          <input
            ref="pwdInputRef"
            v-model="pwdValue"
            type="password"
            class="form-control"
            :disabled="pwdVerifying"
            autocomplete="current-password"
            placeholder="输入本机用户密码"
            aria-label="本机用户密码"
            @keyup.enter="onPwdConfirm"
          />
          <div v-if="pwdError" class="text-danger small mt-2" role="alert">{{ pwdError }}</div>
        </template>

        <template #footer>
          <template v-if="installStep === 'config'">
            <button type="button" class="btn btn-outline-secondary" @click="installDialogOpen = false">取消</button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="taskState.running"
              @click="onInstallConfirm"
            >
              <span v-if="taskState.loading" class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
              开始安装
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="btn btn-outline-secondary"
              :disabled="pwdVerifying"
              @click="installStep = 'config'"
            >
              返回
            </button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="pwdVerifying || !pwdValue"
              @click="onPwdConfirm"
            >
              <span v-if="pwdVerifying" class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
              验证并安装
            </button>
          </template>
        </template>
      </AppModal>

      <!-- 系统级卸载提权：输入本机用户密码（sudo），仅本次操作使用 -->
      <AppModal
        v-model="removePwdDialogOpen"
        headline="系统级卸载需要提权"
        icon="bi-shield-lock"
        size="modal-md"
      >
        <p class="text-body-secondary small mb-2">
          以系统范围卸载需要验证本机用户密码（sudo），密码仅在本次卸载中使用，不会被保存。
        </p>
        <input
          v-model="pwdValue"
          type="password"
          class="form-control"
          :disabled="pwdVerifying"
          autocomplete="current-password"
          placeholder="输入本机用户密码"
          aria-label="本机用户密码"
          @keyup.enter="onRemovePwdConfirm"
        />
        <div v-if="pwdError" class="text-danger small mt-2" role="alert">{{ pwdError }}</div>

        <template #footer>
          <button
            type="button"
            class="btn btn-outline-secondary"
            :disabled="pwdVerifying"
            @click="removePwdDialogOpen = false"
          >
            取消
          </button>
          <button
            type="button"
            class="btn btn-danger"
            :disabled="pwdVerifying || !pwdValue"
            @click="onRemovePwdConfirm"
          >
            <span v-if="pwdVerifying" class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
            验证并卸载
          </button>
        </template>
      </AppModal>

      <!-- 截图：轮播（复用统一轮播组件的 gallery 模式） -->
      <section v-if="screenshots.length > 0">
        <Carousel mode="gallery" :slides="screenshots" item-label="截图" />
      </section>

      <!-- 描述 -->
      <section v-if="app.description" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">描述</h2>
        <div class="description-content" v-html="sanitizeHtml(app.description)"></div>
      </section>

      <!-- 同作者的其他应用：说明底部按开发者检索（排除当前应用） -->
      <section v-if="developerAppsLoading || developerApps.length > 0" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">{{ app.developer_name }} 的其他应用</h2>
        <div v-if="developerAppsLoading" class="d-flex flex-column gap-2">
          <AppListSkeleton :count="2" compact flat />
        </div>
        <div v-else class="row row-cols-1 row-cols-md-2 g-3">
          <div v-for="dev in developerApps" :key="dev.app_id || dev.id" class="col">
            <AppCard
              :icon="dev.icon || ''"
              :title="dev.name"
              :desc="dev.summary"
              :app-id="dev.app_id || dev.id"
              :recommended="!!dev.is_recommended"
            />
          </div>
        </div>
      </section>

      <!-- 相关应用集：包含当前应用的应用集（按累计访问量取前 6，区块为空时隐藏） -->
      <section v-if="relatedCollectionsLoading || relatedCollections.length > 0" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">相关应用集</h2>
        <div v-if="relatedCollectionsLoading" class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3" aria-busy="true">
          <div v-for="n in 3" :key="n" class="col">
            <div class="card appset-skel" aria-hidden="true">
              <div class="card-body d-flex align-items-center gap-3">
                <div class="app-skeleton appset-skel__icon flex-shrink-0"></div>
                <div class="flex-grow-1">
                  <div class="app-skeleton appset-skel__line" style="width: 55%"></div>
                  <div class="app-skeleton appset-skel__sub mt-1" style="width: 40%"></div>
                </div>
              </div>
            </div>
          </div>
          <span class="visually-hidden">加载中...</span>
        </div>
        <div v-else class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3">
          <div v-for="collection in relatedCollections" :key="collection.id" class="col">
            <AppSetCard :collection="collection" />
          </div>
        </div>
      </section>

      <!-- 链接：按类型使用不同按钮配色，便于快速区分 -->
      <section v-if="linkItems.length" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">链接</h2>
        <div class="d-flex flex-wrap gap-2">
          <a
            v-for="link in linkItems"
            :key="link.key"
            :href="link.href"
            target="_blank"
            rel="noopener"
            class="btn btn-sm"
            :class="link.buttonClass"
          >
            <i :class="['bi', link.icon, 'me-1']" aria-hidden="true"></i> {{ link.label }}
          </a>
        </div>
      </section>

      <!-- 版本历史：手风琴，只有带更新说明的版本才可展开 -->
      <section v-if="releases.length > 0" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">版本历史</h2>

        <div class="accordion release-accordion">
          <div v-for="(rel, i) in releases" :key="rel.version" class="accordion-item">
            <template v-if="rel.hasContent">
              <h3 class="accordion-header">
                <button
                  type="button"
                  class="accordion-button"
                  :class="{ collapsed: openRelease !== i }"
                  :aria-expanded="openRelease === i"
                  @click="expandRelease(i)"
                >
                  <span class="fw-semibold">{{ rel.version }}</span>
                  <span
                    v-if="rel.type === 'development'"
                    class="badge rounded-pill text-warning-emphasis bg-warning-subtle ms-2"
                  >开发版</span>
                  <span v-if="rel.date" class="text-body-secondary small release-date">{{ rel.date }}</span>
                </button>
              </h3>

              <div class="accordion-collapse collapse" :class="{ show: openRelease === i }">
                <div class="accordion-body release-desc" v-html="sanitizeHtml(rel.description)"></div>
              </div>
            </template>

            <!-- 没有更新说明：只展示版本号与日期，不提供展开 -->
            <div v-else class="release-static">
              <span class="fw-semibold">{{ rel.version }}</span>
              <span
                v-if="rel.type === 'development'"
                class="badge rounded-pill text-warning-emphasis bg-warning-subtle"
              >开发版</span>
              <span v-if="rel.date" class="text-body-secondary small ms-auto">{{ rel.date }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- 应用评论（按包名自动关联） -->
      <section class="app-comments">
        <Comments target-type="app" :target-key="appId" />
      </section>
    </template>

    <!-- 复制命令对话框：放在内容分支之外，目录外的自建应用兜底视图也能打开 -->
    <AppModal
      v-model="commandDialogOpen"
      headline="手动安装"
      icon="bi-terminal"
      size="modal-md"
    >
      <p class="text-body-secondary small">
        在安装之前，请确保按照 Linux 发行版的
        <a href="https://flatpak.cn/distro" target="_blank" rel="noopener">设置指南</a>
        进行操作
      </p>

      <!-- 运行时版本过低：说明一键安装被隐藏的原因并给出更新入口 -->
      <div v-if="!installSupported" class="alert alert-warning py-2 small" role="alert">
        <i class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>
        当前 FlatpakCN 服务版本较低{{ runtimeVersionState.version ? `（v${runtimeVersionState.version}）` : '' }}，
        一键安装需要 v{{ MIN_INSTALL_VERSION }} 及以上，已切换为手动安装。
        可<a :href="RUNTIME_REPO_URL" target="_blank" rel="noopener">更新 FlatpakCN 服务</a>后使用一键安装。
      </div>

      <div class="d-flex flex-column gap-3">
        <!-- 自建应用：首次安装前先添加 flatpak-cn 软件源（导入公钥 + remote-add） -->
        <div v-if="builderApp">
          <label class="form-label">添加软件源（首次安装时执行）</label>
          <CodeInput :code="builderRemoteSetup" label="添加 flatpak-cn 软件源" />
        </div>

        <div>
          <label class="form-label">安装</label>
          <CodeInput :code="installCommand" label="安装命令" />
        </div>

        <div>
          <label class="form-label">运行</label>
          <CodeInput :code="runCommand" label="运行命令" />
        </div>
      </div>

      <!-- 自建应用：附 .flatpakref 安装文件直链 -->
      <template v-if="builderApp">
        <hr class="my-3" />
        <p class="text-body-secondary small mb-0">
          也可以
          <a :href="builderApp.flatpakref_url" :download="`${appId}.flatpakref`">下载 .flatpakref 安装文件</a>
          ，下载后运行 <code>flatpak install --from {{ appId }}.flatpakref</code>（首次安装自动添加 flatpak-cn 源）。
        </p>
      </template>

      <!-- 未连接运行时时的一键安装提示（运行时已存在时隐藏）；被浏览器拦截时改为授权引导 -->
      <template v-if="!connectionOk">
        <hr class="my-3" />

        <div>
          <template v-if="runtimeBlocked">
            <p class="fw-medium mb-1">浏览器已拦截本地网络请求</p>
            <p class="text-body-secondary small mb-0">
              本站需要访问您电脑上的 FlatpakCN 服务，浏览器要求先获得授权：
              点击地址栏左侧的站点设置，将「本地网络访问」权限设为「允许」，然后刷新页面重试。
            </p>
          </template>
          <template v-else>
            <p class="fw-medium mb-1">
              尚未安装
              <a :href="RUNTIME_REPO_URL" target="_blank" rel="noopener">FlatpakCN 服务</a>？
            </p>
            <p class="text-body-secondary small mb-2">在终端执行以下命令即可一键安装并开机自启：</p>
            <CodeInput :code="runtimeInstallCommand" label="安装 FlatpakCN 服务" />
            <p class="text-body-secondary small mb-0 mt-2">
              FlatpakCN 服务为开源软件，仅在本地监听，不会上传您的个人数据。
            </p>
          </template>
        </div>
      </template>
    </AppModal>

    </div>

    <!-- 右侧应用侧栏（宽屏并排单列，窄屏排到内容下方后自动分成多列） -->
    <aside class="detail-sidebar">
      <!-- 推荐应用：后台「应用集 App 列表管理 → 推荐应用」维护的列表 -->
      <template v-if="recommendedLoading || recommendedApps.length">
        <h2 class="h6 fw-semibold detail-sidebar__title">推荐应用</h2>
        <div class="detail-sidebar__list">
          <AppListSkeleton v-if="recommendedLoading" :count="SIDEBAR_APP_COUNT" compact flat />
          <AppCard
            v-for="item in recommendedApps"
            v-else
            :key="item.app_id || item.id"
            compact
            :icon="item.icon || ''"
            :title="item.name"
            :desc="item.summary"
            :app-id="item.app_id || item.id"
          />
        </div>
      </template>

      <h2
        class="h6 fw-semibold detail-sidebar__title"
        :class="{ 'detail-sidebar__title--sub': recommendedLoading || recommendedApps.length }"
      >
        热门应用
      </h2>
      <div class="detail-sidebar__list">
        <AppListSkeleton v-if="sidebarLoading" :count="SIDEBAR_APP_COUNT" compact flat />
        <AppCard
          v-for="item in sidebarApps"
          v-else
          :key="item.app_id || item.id"
          compact
          :icon="item.icon || ''"
          :title="item.name"
          :desc="item.summary"
          :app-id="item.app_id || item.id"
        />
      </div>
    </aside>
  </div>
</template>

<style scoped>
/* 侧栏标题下边距（窄屏无对齐要求，紧凑一些；宽屏规则在下方媒体查询里覆盖） */
.detail-sidebar__title {
  margin-bottom: 0.5rem;
}

.detail-sidebar__title--sub {
  margin-top: 1rem;
}

.detail-sidebar__list {
  /* 按可用宽度自动决定每行卡片数：宽屏侧栏固定 18rem 仍是单列，
     窄屏侧栏换行到主内容下方后按 16rem 最小列宽自动分成多列。
     min(16rem, 100%) 兜底极窄视口，避免最小列宽超出容器。 */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
  gap: 0.5rem;
}

/* 左列：返回栏 + 全部详情内容，纵向排列并保持原来的间距 */
.detail-main {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  gap: 1rem;
}

/* 宽屏：主内容与右侧侧栏并排。
   返回栏放在左列内，侧栏标题自然与「应用详情」处于同一行 */
@media (min-width: 992px) {
  .app-detail {
    flex-direction: row;
    align-items: flex-start;
  }

  .detail-sidebar {
    flex: 0 0 18rem;
  }

  /* 两个板块标题行高统一（都等于返回按钮高度），
     首个标题因此与「应用详情」中心对齐；下边距 = 主内容各区块间距，
     使紧随其后的列表首行与信息卡顶边齐平 */
  .detail-sidebar > .detail-sidebar__title {
    line-height: 2.25rem;
    margin-bottom: 1rem;
  }
}

.min-w-0 {
  min-width: 0;
}

/* 返回按钮：圆形、默认无边框，悬浮/按下用背景色体现 */
.back-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--bs-body-color);
  background-color: transparent;
}

.back-btn:hover {
  background-color: var(--bs-secondary-bg);
}

.back-btn:active {
  /* 按下比悬浮更深一档 */
  background-color: var(--bs-border-color);
  color: var(--bs-body-color);
}

.back-btn:focus-visible {
  outline: none;
  background-color: var(--bs-secondary-bg);
  box-shadow: 0 0 0 0.25rem rgba(var(--app-primary-rgb), 0.25);
}

/* ===== 详情页骨架屏：尺寸与真实元素对齐，切换时不产生位移 ===== */.sk-icon {
  width: 4rem;
  height: 4rem;
  border-radius: 1rem;
}

/* 名称 + 摘要 + 标签，与真实文本块等高（约 84px），避免卡片高度突变 */
.sk-info {
  min-height: 5.25rem;
}

.sk-name {
  height: 1.5rem;
}

.sk-summary {
  height: 0.875rem;
}

.sk-badge {
  width: 3.5rem;
  height: 1.25rem;
  border-radius: 50rem;
}

/* 操作区：与真实按钮组同尺寸 */
.sk-actions {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.sk-button {
  width: 100%;
  height: 2.375rem;
  border-radius: 0.375rem;
}

.sk-link {
  width: 100%;
  height: 2.25rem;
  border-radius: 0.375rem;
}

/* 区块标题（对应 h2.h6） */
.sk-title {
  width: 3.5rem;
  height: 1.125rem;
}

.sk-screenshot {
  width: 100%;
  height: 360px;
}

/* 截图轮播的指示器：与真实轮播一样叠在图片底部居中 */
.sk-shot-frame {
  position: relative;
}

.sk-dots {
  position: absolute;
  bottom: 0.625rem;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 0.375rem;
  padding: 0.25rem 0.5rem;
  border-radius: 50rem;
  background: rgba(0, 0, 0, 0.32);
}

.sk-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.sk-text {
  height: 0.875rem;
}

/* 链接按钮（btn-sm） */
.sk-chip {
  width: 5rem;
  height: 1.9375rem;
  border-radius: 0.375rem;
}

/* 版本历史条目（骨架）：对齐手风琴的标题行 / 内容区 */
.sk-release-row {
  padding: 0.625rem 0.875rem;
}

.sk-release-body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0.875rem;
  border-top: 1px solid var(--bs-accordion-border-color);
}

.sk-release-head {
  width: 6rem;
  height: 1rem;
}

@media (min-width: 768px) {
  /* 桌面端操作区为横排：仓库下拉 + 安装按钮 + 手动安装 */
  .sk-actions {
    flex-direction: row;
    align-items: center;
  }

  .sk-button {
    width: 4.5rem;
  }

  .sk-link {
    width: 4rem;
  }
}

@media (max-width: 600px) {
  .sk-screenshot {
    height: 50vw;
  }
}

.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 3rem;
  opacity: 0.4;
}

/* 404：应用不存在 */
.notfound-card {
  max-width: 560px;
  margin: 0 auto;
  padding: 3rem 1.5rem;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}
.notfound-code {
  font-size: clamp(3.5rem, 14vw, 5.5rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.08em;
  color: var(--bs-primary);
  opacity: 0.22;
}
.notfound-icon {
  font-size: 2.5rem;
  opacity: 0.45;
}
.notfound-appid {
  color: var(--bs-body-color);
  background: var(--bs-secondary-bg);
  padding: 0.1rem 0.4rem;
  border-radius: 0.35rem;
  font-size: 0.85em;
  word-break: break-all;
}

/* 顶部信息卡：边框、阴影与圆角同 AppCard 保持一致（AppCard 已去边框） */
.info-card {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
  /* 右上角纯图标操作区的定位基准 */
  position: relative;
}

/* 相关应用集加载骨架：与应用集卡片同构 */
.appset-skel {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

.appset-skel__icon {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.5rem;
}

.appset-skel__line {
  height: 0.9rem;
}

.appset-skel__sub {
  height: 0.75rem;
}

/* 右上角操作区：收藏 / 应用集 / 分享，纯图标无边框 */
.app-top-actions {
  position: absolute;
  top: 0.375rem;
  right: 0.5rem;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 0;
}

.app-top-actions .app-action-icon {
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--bs-secondary-color);
  font-size: 0.9375rem;
  transition: background-color 0.15s ease-in-out, color 0.15s ease-in-out;
}

.app-top-actions .app-action-icon:hover {
  background: var(--bs-secondary-bg);
  color: var(--bs-body-color);
}

.app-top-actions .app-action-icon:active {
  background: var(--bs-border-color);
  color: var(--bs-body-color);
}

.app-top-actions .app-action-icon:focus-visible {
  outline: none;
  box-shadow: 0 0 0 0.25rem rgba(var(--app-primary-rgb), 0.25);
}

/* 应用名称：给右上角按钮留位，长名称提前换行 */
.app-name {
  padding-right: 8.25rem;
}

/* 收藏 / 分享图标按钮 */
.app-action-icon {
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.05rem;
}

.app-action-icon.is-fav {
  color: #e6397e;
}

.app-top-actions .app-action-icon.is-fav:hover {
  color: #e6397e;
  background: rgba(230, 57, 126, 0.08);
}

.app-action-icon.is-fav:hover {
  color: #e6397e;
}

/* 应用集选择列表 */
.collection-picker {
  max-height: 16rem;
  overflow-y: auto;
  margin: 0 -0.5rem;
}

.collection-picker__row {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 0.5rem 0.625rem;
  background: transparent;
  border: 0;
  border-radius: 0.5rem;
  color: inherit;
  text-align: left;
}

.collection-picker__row:hover {
  background: var(--bs-tertiary-bg);
}

/* 分享二维码 */
.share-qr {
  width: 200px;
  height: 200px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 0.75rem;
  margin-bottom: 0.75rem;
}

.share-qr__img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.share-qr__tip {
  color: var(--bs-secondary-color);
}

.info-icon {
  width: 4rem;
  height: 4rem;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 用次级底色：图标加载失败时占位图标也能看出是一个方框 */
  background: var(--bs-secondary-bg);
  border-radius: 1rem;
  overflow: hidden;
}

.icon-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.icon-fallback {
  font-size: 2rem;
  color: var(--bs-secondary-color);
}

.badge-link {
  color: inherit;
  text-decoration: none;
}

.badge-link:hover {
  text-decoration: underline;
}

/* 截图轮播的容器 / 轨道 / 图片样式都在统一组件 Carousel.vue 中 */

/* 描述 */
.description-content {
  font-size: 0.875rem;
  line-height: 1.6;
  color: var(--bs-secondary-color);
}

.description-content :deep(p) {
  margin: 0 0 0.5rem 0;
}

.description-content :deep(ul) {
  margin: 0 0 0.5rem 0;
  padding-left: 1.25rem;
}

.description-content :deep(li) {
  margin-bottom: 0.25rem;
}

/* 版本历史：手风琴。圆角用 Bootstrap 默认值：外圆角（--bs-accordion-border-radius）
   与按钮内圆角（--bs-accordion-inner-border-radius）是一对变量，只调大外圆角会让
   按钮的不透明背景盖住四个角的边框。 */
.release-accordion {
  --bs-accordion-btn-padding-y: 0.625rem;
  --bs-accordion-btn-padding-x: 0.875rem;
  --bs-accordion-body-padding-y: 0.75rem;
  --bs-accordion-body-padding-x: 0.875rem;
}

/* 日期靠右占满剩余空间，箭头固定间距跟在后面 */
.release-accordion .accordion-button::after {
  margin-left: 0.75rem;
}

.release-date {
  margin-left: auto;
}

/* 没有更新说明的条目：与可展开项同高同底色，只是不带箭头、不可点击 */
.release-static {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 0.875rem;
  color: var(--bs-accordion-btn-color);
  background-color: var(--bs-accordion-btn-bg);
}

.release-desc {
  font-size: 0.8rem;
  color: var(--bs-secondary-color);
  line-height: 1.5;
}

.release-desc :deep(ul) {
  margin: 0.25rem 0 0 0;
  padding-left: 1rem;
}

.release-desc :deep(p:last-child) {
  margin-bottom: 0;
}
</style>

<style scoped>
/* 管理员推荐徽标：明暗主题各配色 */
.app-badge-recommended {
  color: #855808;
  background: #fff3cd;
  border: 1px solid #ffe08a;
}

[data-bs-theme='dark'] .app-badge-recommended {
  color: #ffe08a;
  background: rgba(255, 193, 7, 0.14);
  border-color: rgba(255, 193, 7, 0.35);
}

/* 可点击标签：静态观感与普通徽标一致，hover 提示可点击 */
.app-tag-link {
  text-decoration: none;
  color: var(--bs-secondary-color);
  background: var(--bs-tertiary-bg);
  border: 1px solid var(--bs-border-color);
  transition: color 0.15s ease-in-out, background-color 0.15s ease-in-out, border-color 0.15s ease-in-out;
}

.app-tag-link:hover,
.app-tag-link:focus {
  color: var(--bs-primary);
  border-color: var(--bs-primary);
  text-decoration: none;
}
</style>
