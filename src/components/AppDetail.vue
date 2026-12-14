<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { snackbar } from '../services/toast.js';
import { alert } from '../services/dialog.js';
import { useAppstream } from '../composables/useApi.js';
import { resolveUrl } from '../services/config.js';
import { fetchHealth, fetchAllRemotes, fetchVersion, runApp, verifyElevation } from '../services/runtimeApi.js';
import { flatpakRefUrl, flatpakRefCommand, installedKey, installedRef, shellQuote } from '../services/appInstall.js';
import { rankInstallSources, isFedoraRemote, isFlathubRemote } from '../services/flathubSource.js';
import { fetchCollection, fetchSearch, fetchAppCollectionsForApp, fetchRankedApps } from '../services/api.js';
import { isAppFavorite, toggleAppFavorite } from '../services/userFavorites.js';
import QRCode from 'qrcode';
import { authState, signIn } from '../services/jumbotron.js';
import {
  fetchUserCollections,
  createUserCollection,
  addAppToUserCollection,
  removeAppFromUserCollection,
} from '../services/api.js';
import { useTaskMonitor, loadInstalledInstances } from '../composables/useTaskMonitor.js';
import { RUNTIME_INSTALL_COMMAND, RUNTIME_REPO_URL } from '../services/runtimeStatus.js';
import { runtimeVersionState, installSupported, flatpakrefSupported, exactAppRefsSupported, userRemotesSupported, applyRuntimeVersion, MIN_INSTALL_VERSION, MIN_USER_REMOTES_VERSION } from '../services/runtimeVersion.js';
import DOMPurify from 'dompurify';

// 应用描述/版本说明是原始 HTML（Flathub 上游 + 后台本地化），v-html 渲染前必须净化（存储型 XSS 面）
function sanitizeHtml(html) {
  return DOMPurify.sanitize(html || '', { USE_PROFILES: { html: true } });
}
import { isLocalNetworkBlocked } from '../services/errorText.js';
import AppModal from './AppModal.vue';
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import CatalogGrid from './CatalogGrid.vue';
import StoreAppIcon from './StoreAppIcon.vue';
import AppSetCard from './AppSetCard.vue';
import LatticeGrid from './LatticeGrid.vue';
import CodeInput from './CodeInput.vue';
import Carousel from './Carousel.vue';
import Comments from './Comments.vue';
import AppIcon from './AppIcon.vue';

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
    name: app.value?.name || '',
    summary: app.value?.summary || '',
    icon: app.value?.icon || '',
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

/** 404 页操作：用 app ID 作关键词去搜索，或返回首页 */
function goSearch() {
  router.push({ path: '/search', query: { keyword: appId.value, page: 1 } });
}
function goHome() {
  router.push('/');
}
const connectionOk = ref(false);
const installedInstances = ref([]);
const selectedInstanceKey = ref('');
watch(installedInstances, instances => {
  if (!instances.some(item => installedKey(item) === selectedInstanceKey.value)) {
    selectedInstanceKey.value = instances.length ? installedKey(instances[0]) : '';
  }
});
const installedInstance = computed(() => installedInstances.value.find(item => installedKey(item) === selectedInstanceKey.value) || installedInstances.value[0]);
const isInstalled = computed(() => Boolean(installedInstance.value));
const canTargetInstalled = computed(() => exactAppRefsSupported.value || installedInstances.value.length <= 1);
/** 连接失败是否因浏览器拦截本地网络请求（Chrome LNA 权限被拒），用于展示授权引导 */
const runtimeBlocked = ref(false);
/** 已安装应用所在的安装范围（"user"|"system"|""），卸载时携带以定位正确的安装 */
const installedInstallation = computed(() => installedInstance.value?.installation || undefined);
const remotes = ref([]);

// ===== 安装来源与系统级提权 =====
/** 运行时服务是否以 root 运行（决定系统级安装是否需要提权密码） */
const runtimePrivileged = ref(false);
/** 选中的源键："名称|范围"——安装范围跟随所选源 */
const selectedRemoteKey = ref('');
/** 可选项：同名源可能同时存在于 system 与 user，各自是一个选项 */
const remoteOptions = computed(() => rankInstallSources(remotes.value));
const refUrl = computed(() => flatpakRefUrl(app.value));
const isFlatPark = computed(() => app.value?.source === 'flatpark');
/** 应用来源标签：Flathub 为默认来源不展示，其余来源（如 FlatPark）显示名称 */
const SOURCE_LABELS = { flatpark: 'FlatPark' };
const sourceLabel = computed(() => {
  const source = app.value?.source;
  if (!source || source === 'flathub') return '';
  return SOURCE_LABELS[source] || source;
});
/** 来源标签跳转地址：FlatPark 应用指向其站点详情页 */
const sourceUrl = computed(() => {
  if (app.value?.source !== 'flatpark') return '';
  const id = app.value?.id;
  return id ? `https://flatpark.org/zh-Hans/apps/${encodeURIComponent(id)}/` : '';
});
const sourceAvailable = computed(() => app.value?.source_available !== false);
const refOptions = computed(() => refUrl.value && flatpakrefSupported.value && ['flathub', 'flatpark'].includes(app.value?.source)
  ? ['user', 'system'].map(scope => ({ key: `@ref|${scope}`, scope, ref: true, label: `使用安装链接（${scope === 'user' ? '用户级' : '系统级'}）` }))
  : []);
const installOptions = computed(() => [...(isFlatPark.value ? [] : remoteOptions.value), ...refOptions.value]);
const selectedRemote = computed(() => installOptions.value.find(option => option.key === selectedRemoteKey.value));
const selectedScope = computed(() => selectedRemote.value?.scope || 'user');
const canStartInstall = computed(() => sourceAvailable.value && installSupported.value && (!isFlatPark.value || refOptions.value.length > 0));
/** 是否存在可用的 flathub 源（没有时不能静默把 fedora 设成默认） */
const hasFlathubSource = computed(() => remoteOptions.value.some(isFlathubRemote));
/** 选中的是 Fedora 发行版源：给出“可能装不上”的说明 */
const selectedIsFedora = computed(() => !!selectedRemote.value && isFedoraRemote(selectedRemote.value.name));
/** 当前选中的 flathub 源地址（命令旁展示，帮助确认换源已生效） */
const selectedFlathubUrl = computed(() =>
  selectedRemote.value?.name === 'flathub' ? selectedRemote.value.url : '',
);

// 打开安装弹窗时选默认源：按「源优先、同级用户级优先」排序后的第一项。
// 没有任何 flathub 源时保持未选中，由弹窗提示先添加源（不静默默认 fedora）。
function pickDefaultRemote() {
  const firstFlathub = remoteOptions.value.find(isFlathubRemote);
  selectedRemoteKey.value = (isFlatPark.value ? refOptions.value[0] : firstFlathub || refOptions.value[0])?.key || '';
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
  if (!installOptions.value.some((o) => o.key === selectedRemoteKey.value)) {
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

const installCommand = computed(() => {
  if (!sourceAvailable.value) return '';
  if (refUrl.value) return flatpakRefCommand(refUrl.value, selectedScope.value);
  return isFlatPark.value ? '' : `flatpak install flathub ${shellQuote(appId.value)}`;
});
const runCommand = computed(() => `flatpak run ${shellQuote(appId.value)}`);
/** 手动安装命令固定使用 remote 名称 flathub，这里展示它当前指向的地址 */
const primaryFlathubUrl = computed(() => remoteOptions.value.find(isFlathubRemote)?.url || '');

/** 运行时状态是否已确认（首次渲染要等它，避免操作区先渲染成离线态再跳成在线态） */
const statusChecked = ref(false);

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
    (!error.value && !!app.value && !statusChecked.value),
);

// 一键安装运行时的命令（未连接运行时时展示）
const runtimeInstallCommand = RUNTIME_INSTALL_COMMAND;

async function loadApp() {
  // 离开详情页时 vue-router 会先更新路由再卸载组件，watch 以 undefined 触发一次；
  // 不拦截会请求 /appstream/undefined 并污染访问统计
  if (!appId.value) return;

  await fetchDetail(appId.value, 'zh');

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
    document.title = `${isNotFound.value ? '应用未找到' : '加载失败'} - Flatpak Apps - Linux应用商店`;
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
  const currentAppId = appId.value;
  connectionOk.value = false;
  installedInstances.value = [];
  selectedInstanceKey.value = '';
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
  // 连接正常，检查当前应用是否已安装（列表已合并系统级 + 用户级两个范围）
  try {
    const instances = await loadInstalledInstances(currentAppId);
    if (appId.value === currentAppId) installedInstances.value = instances;
  } catch { /* the app detail is still available for manual installation */ }
  // 连接正常，获取远程仓库列表
  try {
    // fetchRemotes() 已通过 runtimeFetch 解包返回 body.data（即 { remotes, count }），
    // 不要再取 .data?.remotes（会得到 undefined）
    const remoteData = await fetchAllRemotes();
    remotes.value = remoteData.remotes ?? [];
    // 默认选中源在打开弹窗时按 remoteOptions 决定，这里无需处理
  } catch {
    remotes.value = [];
  }

  // 页面刷新后：从后端恢复该应用的运行中任务（安装中/卸载中），
  // 任务完成后通过回调实时刷新已安装状态，按钮自动切换为「启动 + 卸载」
  resumeRunningTasks((taskAppId, taskType, status, result) => {
    if (taskAppId !== appId.value) return;
    if (status === 'completed') {
      const { instances, installed } = result;
      installedInstances.value = instances;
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
});
watch(appId, () => {
  commandDialogOpen.value = false;
  installDialogOpen.value = false;
  removePwdDialogOpen.value = false;
  selectedRemoteKey.value = '';
  loadApp();
});

/** 应用标签（AppStream keywords，已由后端清洗），点击跳转同标签应用列表 */
const appTags = computed(() => {
  const kw = app.value?.keywords;
  return Array.isArray(kw) ? kw.filter((k) => typeof k === 'string' && k.trim()).slice(0, 12) : [];
});

// ===== 标签折叠：单行展示，放不下时收起为「展开更多 / 收起」 =====
const tagsRef = ref(null);
/** 隐藏量尺：按相同样式渲染全部标签，用于计算单行能放下多少个 */
const tagMeasureRef = ref(null);
const tagToggleMeasureRef = ref(null);
const tagsExpanded = ref(false);
/** 标签是否超出单行（需要折叠） */
const tagsClamped = ref(false);
/** 折叠状态下单行内的标签数量 */
const tagsVisibleCount = ref(0);

/** 实际渲染的标签：折叠时只渲染能放进单行的部分，其余不进入 DOM */
const visibleTags = computed(() => (
  tagsClamped.value && !tagsExpanded.value
    ? appTags.value.slice(0, tagsVisibleCount.value)
    : appTags.value
));

function updateTagsOverflow() {
  const list = tagsRef.value;
  const measure = tagMeasureRef.value;
  if (!list || !measure) {
    tagsClamped.value = false;
    return;
  }
  const widths = Array.from(measure.querySelectorAll('.app-tag-link'))
    .map((chip) => chip.getBoundingClientRect().width);
  const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
  // 预留 1px，避免四舍五入把「展开更多」挤到下一行
  const available = list.clientWidth - 1;
  const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
  if (totalWidth <= available) {
    tagsClamped.value = false;
    tagsExpanded.value = false;
    tagsVisibleCount.value = appTags.value.length;
    return;
  }
  const toggleWidth = tagToggleMeasureRef.value?.getBoundingClientRect().width || 0;
  let used = 0;
  let count = 0;
  for (const width of widths) {
    const extra = width + (count > 0 ? gap : 0);
    if (used + extra + gap + toggleWidth <= available) {
      used += extra;
      count += 1;
    } else break;
  }
  tagsVisibleCount.value = count;
  tagsClamped.value = true;
}

watch(appTags, () => {
  tagsExpanded.value = false;
  nextTick(updateTagsOverflow);
}, { immediate: true });

// 骨架屏期间内容未渲染，refs 还不存在；骨架结束、真实内容挂载后重新测量
watch(showSkeleton, (skeleton) => {
  if (!skeleton) nextTick(updateTagsOverflow);
});

onMounted(() => window.addEventListener('resize', updateTagsOverflow));
onBeforeUnmount(() => window.removeEventListener('resize', updateTagsOverflow));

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
  // SPDX 复合表达式（A AND B / A OR B）只展示首个许可证，其余用「等」概括，完整内容见 title
  const parts = license.split(/\s+(?:AND|OR)\s+/i).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} 等` : license;
});

// 提取 LicenseRef-proprietary=<url> 中内嵌的许可证链接（可出现在复合表达式任意位置）
function proprietaryLicenseUrl(license) {
  const match = /LicenseRef-proprietary=(\S+)/.exec(license || '');
  return match ? match[1] : null;
}

// 悬浮提示：内嵌 URL 替换为「私有许可证」，避免提示框出现过长的地址
const licenseTooltip = computed(() => {
  const license = app.value?.project_license;
  if (!license) return '';
  return license.replace(/LicenseRef-proprietary=\S+/g, '私有许可证');
});

// 构建许可证链接
const licenseLink = computed(() => {
  if (!app.value?.project_license) return null;
  return proprietaryLicenseUrl(app.value.project_license) || app.value.urls?.license || null;
});

/**
 * 链接区块的条目列表：每项一个图标 + 名称，没有地址的不渲染。
 */
const linkItems = computed(() => {
  const u = urls.value;
  return [
    { key: 'license', href: licenseLink.value, icon: 'bi-clipboard-check', label: '许可证' },
    { key: 'homepage', href: u.homepage, icon: 'bi-house', label: '主页' },
    { key: 'help', href: u.help, icon: 'bi-question-circle', label: '帮助' },
    { key: 'bugtracker', href: u.bugtracker, icon: 'bi-bug', label: '问题反馈' },
    { key: 'donation', href: u.donation, icon: 'bi-heart', label: '捐赠' },
    { key: 'vcs_browser', href: u.vcs_browser, icon: 'bi-code-slash', label: '源码' },
    { key: 'translate', href: u.translate, icon: 'bi-translate', label: '翻译' },
  ].filter((item) => !!item.href);
});

/** 展开的版本历史下标（-1 表示全部收起） */
const openRelease = ref(-1);

/** 版本历史条目的 DOM 引用，用于展开/收起后把视口锚定到该条目 */
const releaseItems = ref([]);

function setReleaseRef(el, index) {
  if (el) releaseItems.value[index] = el;
}

/**
 * 切换某个版本历史条目：点击已展开的收起，展开其他条目时自动收起上一条，
 * 展开后把视口锚定到该条目。
 */
function expandRelease(index) {
  const opening = openRelease.value !== index;
  openRelease.value = opening ? index : -1;
  if (!opening) return;
  nextTick(() => {
    releaseItems.value[index]?.scrollIntoView({ block: 'start' });
  });
}

async function onInstallClick() {
  // 未连接运行时，或运行时版本过低（一键安装需 ≥ 0.3.0）：直接打开手动安装对话框。
  // 已安装时例外——低版本运行时仍允许卸载
  if (!connectionOk.value || (!canStartInstall.value && !isInstalled.value)) {
    commandDialogOpen.value = true;
    return;
  }
  if (taskState.value.running) return;

  // 已安装 → 执行卸载（等待完成并验证），携带该应用所在的安装范围；
  // 系统级卸载 + 非 root 服务需要先验证提权密码
  if (isInstalled.value) {
    if (!canTargetInstalled.value) return;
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
  if (!selectedRemote.value || !canStartInstall.value) return;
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
  const option = selectedRemote.value;
  if (!option || !canStartInstall.value) return;
  const currentAppId = appId.value;
  const extra = { installation: option.scope, password };
  if (option.ref) {
    extra.flatpakref_source = app.value.source;
    extra.branch = app.value.branch || undefined;
  }
  try {
    const { installed, instances } = await startInstall(currentAppId, option.name || null, extra);
    if (appId.value === currentAppId) {
      installedInstances.value = instances;
      const instance = instances.find(item => item.installation === option.scope && (!extra.branch || item.branch === extra.branch));
      if (instance) selectedInstanceKey.value = installedKey(instance);
    }
    snackbar({
      message: installed ? `已安装：${currentAppId}` : '安装未生效，请重试',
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
  const currentAppId = appId.value;
  pwdVerifying.value = true;
  pwdError.value = '';
  try {
    await verifyElevation(pwdValue.value);
    if (appId.value !== currentAppId) return;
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
  const instance = installedInstance.value;
  if (!instance || !canTargetInstalled.value) return;
  const currentAppId = appId.value;
  try {
    const { installed, instances } = await startRemove(
      currentAppId,
      instance.installation || undefined,
      password,
      exactAppRefsSupported.value && instance.installation ? installedRef(instance) : undefined,
    );
    if (appId.value === currentAppId) installedInstances.value = instances;
    snackbar({
      message: installed ? '卸载未生效，请重试' : `已卸载：${currentAppId}`,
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
  const currentAppId = appId.value;
  pwdVerifying.value = true;
  pwdError.value = '';
  try {
    await verifyElevation(pwdValue.value);
    if (appId.value !== currentAppId) return;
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
  if (!canTargetInstalled.value || !installedInstance.value) return;
  try {
    const target = installedInstance.value;
    await runApp(appId.value, [], {
      installation: target.installation || undefined,
      target_ref: exactAppRefsSupported.value ? installedRef(target) : undefined,
    });
    snackbar({
      message: `已启动：${appId.value}`,
      placement: 'bottom',
    });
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
    <div class="detail-main" :aria-busy="showSkeleton || undefined">
    <h2 class="h6 fw-semibold detail-sidebar__title">应用详情</h2>

    <!-- 加载中：骨架屏结构与真实内容一一对应 -->
    <template v-if="showSkeleton">
      <!-- 应用信息卡 -->
      <div class="card info-card info-card--app fp-lattice" aria-hidden="true">
        <div class="card-body d-flex flex-column flex-md-row align-items-stretch align-items-md-center gap-3">
          <div class="app-top-actions">
            <span v-for="n in 3" :key="n" class="fp-icon-control app-action-icon">
              <span class="app-skeleton sk-action"></span>
            </span>
          </div>
          <div class="flex-grow-1 min-w-0">
            <!-- 第一行：图标 + 名称 / 说明 -->
            <div class="d-flex gap-3 align-items-start">
              <StoreAppIcon class="detail-app-icon sk-icon" loading />
              <div class="flex-grow-1 min-w-0">
                <div class="app-name sk-title-line"><span class="app-skeleton sk-name"></span></div>
                <p class="text-body-secondary mb-2">
                  <span class="app-skeleton sk-summary"></span>
                  <span class="sk-summary-next"><span class="app-skeleton sk-summary"></span></span>
                </p>
              </div>
            </div>
            <!-- 徽章与标签：从图标下方另起一行，与真实内容结构一致 -->
            <div class="d-flex flex-wrap gap-2 mt-2">
              <span v-for="n in 3" :key="n" class="app-skeleton sk-badge"></span>
            </div>
            <div v-if="loading || !app || appTags.length" class="d-flex flex-wrap gap-2 mt-2">
              <span v-for="width in ['4.5rem', '5.5rem', '3.5rem']" :key="width" class="app-skeleton sk-badge" :style="{ width }"></span>
            </div>
          </div>

          <div class="info-card__operations">
            <div class="info-card__install">
              <span v-for="n in 2" :key="n" class="btn">
                <span class="app-skeleton sk-action"></span>
              </span>
            </div>
          </div>
        </div>
      </div>

      <div v-if="loading || !app || screenshots.length" class="detail-gallery fp-lattice" aria-hidden="true">
        <Carousel mode="gallery" :slides="screenshots" :autoplay="false" loading />
      </div>

      <!-- 描述 -->
      <div v-if="loading || !app || app.description" class="d-flex flex-column gap-2" aria-hidden="true">
        <div class="app-skeleton sk-title"></div>
        <div class="d-flex flex-column gap-2">
          <div class="app-skeleton sk-text" style="width: 100%"></div>
          <div class="app-skeleton sk-text" style="width: 96%"></div>
          <div class="app-skeleton sk-text" style="width: 88%"></div>
          <div class="app-skeleton sk-text" style="width: 64%"></div>
        </div>
      </div>

      <!-- 链接 -->
      <div v-if="loading || !app || linkItems.length" class="d-flex flex-column gap-2" aria-hidden="true">
        <div class="app-skeleton sk-title"></div>
        <div class="detail-links fp-lattice fp-lattice--cells">
          <div v-for="n in 5" :key="n" class="detail-link fp-cell">
            <div class="app-skeleton sk-action"></div>
            <div class="app-skeleton sk-chip"></div>
            <div class="app-skeleton sk-arrow"></div>
          </div>
        </div>
      </div>

      <!-- 版本历史（对应列表：第一条收起、第二条展开） -->
      <div v-if="loading || !app || releases.length" class="d-flex flex-column gap-2" aria-hidden="true">
        <div class="app-skeleton sk-title"></div>
        <div class="release-list fp-lattice">
          <div v-for="n in 2" :key="n" class="release-item">
            <div class="release-head">
              <div class="app-skeleton sk-release-head"></div>
              <div class="app-skeleton sk-release-date"></div>
              <div class="app-skeleton sk-arrow"></div>
            </div>
            <div v-if="n === 1" class="release-body sk-release-body">
              <div class="app-skeleton sk-text" style="width: 92%"></div>
              <div class="app-skeleton sk-text" style="width: 68%"></div>
            </div>
          </div>
        </div>
      </div>

      <span class="visually-hidden" role="status">正在加载应用详情</span>
    </template>

    <!-- 404：应用不存在 -->
    <div v-else-if="isNotFound" class="notfound-state text-center py-5">
      <div class="notfound-card fp-lattice">
        <div class="notfound-code" aria-hidden="true">404</div>
        <AppIcon name="box-seam" class="notfound-icon d-block mb-3" aria-hidden="true" />
        <h1 class="h5 mb-2">未找到该应用</h1>
        <p class="text-body-secondary mb-1">
          应用 <code class="notfound-appid">{{ appId }}</code> 可能不存在、已下架，或尚未被收录
        </p>
        <p class="text-body-secondary small mb-4">链接可能有误，也可以搜索类似的应用</p>
        <div class="d-flex justify-content-center gap-2 flex-wrap">
          <button type="button" class="btn btn-primary" @click="goSearch">
            <AppIcon name="search" class="me-1" aria-hidden="true" />搜索相关应用
          </button>
          <button type="button" class="btn btn-outline-primary" @click="goHome">
            <AppIcon name="house" class="me-1" aria-hidden="true" />返回首页
          </button>
        </div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="empty-state text-center py-5">
      <AppIcon name="exclamation-circle" class="empty-icon d-block mb-3" aria-hidden="true" />
      <p>{{ error }}</p>
      <button type="button" class="btn btn-outline-primary" @click="loadApp">重试</button>
    </div>

    <!-- 内容 -->
    <template v-else-if="app">
      <!-- 应用信息卡 -->
      <div class="card info-card info-card--app fp-lattice">
        <div class="card-body d-flex flex-column flex-md-row align-items-stretch align-items-md-center gap-3">
          <!-- 收藏 / 应用集 / 分享：PC 端贴卡片右侧纵向排列，移动端置于卡片顶部 -->
          <div class="app-top-actions">
            <button
              type="button"
              class="fp-icon-control fp-focus app-action-icon"
              :class="{ 'is-fav': isFav }"
              :title="isFav ? '取消收藏' : '收藏'"
              :aria-label="isFav ? `取消收藏 ${app.name}` : `收藏 ${app.name}`"
              @click="onToggleFavorite"
            >
              <AppIcon :name="isFav ? 'bi-heart-fill' : 'bi-heart'" />
            </button>
            <button
              type="button"
              class="fp-icon-control fp-focus app-action-icon"
              title="添加到应用集"
              aria-label="添加到应用集"
              @click="openCollectionDialog"
            >
              <AppIcon name="collection" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="fp-icon-control fp-focus app-action-icon"
              title="分享"
              :aria-label="`分享 ${app.name}`"
              @click="openShare"
            >
              <AppIcon name="share" aria-hidden="true" />
            </button>
          </div>
          <div class="flex-grow-1 min-w-0">
            <!-- 第一行：图标 + 名称 / 说明 -->
            <div class="d-flex gap-3 align-items-start">
              <StoreAppIcon class="detail-app-icon" :icon="app.icon || app.icons?.[0]?.url || ''" />
              <div class="flex-grow-1 min-w-0">
                <div class="app-title-row">
                  <h1 class="app-name">{{ app.name }}</h1>
                  <component
                    :is="sourceUrl ? 'a' : 'span'"
                    v-if="sourceLabel"
                    class="badge detail-badge app-source-badge"
                    :href="sourceUrl || undefined"
                    :target="sourceUrl ? '_blank' : undefined"
                    :rel="sourceUrl ? 'noopener' : undefined"
                    :title="sourceUrl ? `在 ${sourceLabel} 查看` : undefined"
                  >{{ sourceLabel }}</component>
                </div>
                <p class="text-body-secondary mb-2 app-summary">{{ app.summary }}</p>
              </div>
            </div>
            <!-- 徽章与标签：从图标下方另起一行，通栏排列 -->
            <div class="d-flex flex-wrap gap-2 mt-2">
              <span v-if="app.developer_name" class="badge detail-badge">
                {{ app.developer_name }}
              </span>
              <span v-if="app.project_license" class="badge detail-badge" :title="licenseTooltip">
                <a v-if="licenseLink" :href="licenseLink" target="_blank" rel="noopener" class="badge-link">{{ licenseName }}</a>
                <span v-else>{{ licenseName }}</span>
              </span>
              <!-- 管理员推荐（AppStream 元数据 is_recommended） -->
              <span v-if="app.is_recommended" class="badge detail-badge app-badge-recommended">
                <AppIcon name="star-fill" class="me-1" aria-hidden="true" />推荐
              </span>
              <span v-if="app.is_free_license" class="badge detail-badge text-success-emphasis">
                免费开源
              </span>
              <span v-if="app.is_mobile_friendly" class="badge detail-badge">
                移动端友好
              </span>
            </div>
            <!-- 标签：单行展示，放不下时在同一行末尾显示「展开更多」 -->
            <div
              v-if="appTags.length > 0"
              ref="tagsRef"
              class="d-flex flex-wrap gap-2 mt-2"
              :class="{ 'app-tag-list--single-line': tagsClamped && !tagsExpanded }"
            >
              <router-link
                v-for="tag in visibleTags"
                :key="tag"
                class="badge detail-badge app-tag-link fp-focus"
                :to="{ path: '/filter', query: { keyword_tag: tag } }"
                :title="`查看「${tag}」标签下的应用`"
              >
                <AppIcon name="tag" class="me-1" aria-hidden="true" />{{ tag }}
              </router-link>
              <button
                v-if="tagsClamped"
                type="button"
                class="app-tag-toggle fp-focus"
                :aria-expanded="tagsExpanded"
                @click="tagsExpanded = !tagsExpanded"
              >
                {{ tagsExpanded ? '收起' : '展开更多' }}
                <AppIcon :name="tagsExpanded ? 'chevron-up' : 'chevron-down'" aria-hidden="true" />
              </button>
            </div>
            <!-- 隐藏量尺：按相同样式渲染全部标签，用于计算单行能容纳的数量 -->
            <div class="app-tag-measure-wrap" aria-hidden="true">
              <div ref="tagMeasureRef" class="app-tag-measure">
                <span v-for="tag in appTags" :key="tag" class="badge detail-badge app-tag-link">
                  <AppIcon name="tag" class="me-1" aria-hidden="true" />{{ tag }}
                </span>
                <span ref="tagToggleMeasureRef" class="app-tag-toggle">
                  展开更多<AppIcon name="chevron-down" aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>

          <div class="info-card__operations">
          <!-- 已安装：启动 + 卸载 + 命令（带文字标签，用颜色区分动作） -->
          <template v-if="connectionOk && isInstalled">
            <select v-if="installedInstances.length > 1" v-model="selectedInstanceKey"
              class="form-select form-select-sm w-auto" aria-label="已安装实例" :disabled="taskState.running">
              <option v-for="item in installedInstances" :key="installedKey(item)" :value="installedKey(item)">
                {{ item.installation === 'system' ? '系统级' : '用户级' }} · {{ item.origin }} · {{ item.branch }} · {{ item.arch }}
              </option>
            </select>
            <div class="info-card__install">
              <button
                type="button"
                class="btn info-install-run"
                title="启动"
                aria-label="启动"
                :disabled="taskState.running || !canTargetInstalled"
                @click="onRunClick"
              >
                <AppIcon name="play-fill" aria-hidden="true" />
                <span class="info-install-label">启动</span>
              </button>
              <button
                type="button"
                class="btn info-install-main is-uninstall"
                :title="installLabel"
                :aria-label="installLabel"
                :disabled="taskState.running || !canTargetInstalled"
                @click="onInstallClick"
              >
                <span v-if="taskState.loading" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                <AppIcon name="trash" v-else aria-hidden="true" />
                <span class="info-install-label">卸载</span>
              </button>
              <button
                type="button"
                class="btn info-install-cmd"
                title="手动安装"
                aria-label="手动安装"
                @click="commandDialogOpen = true"
              >
                <AppIcon name="terminal" aria-hidden="true" />
                <span class="info-install-label">命令</span>
              </button>
            </div>
          </template>

          <!-- 已连接但未安装：点击安装后在弹窗内选择安装源与范围 -->
          <template v-else-if="connectionOk">
            <div class="info-card__install">
              <!-- 运行时版本 ≥ 0.3.0：一键安装 -->
              <template v-if="canStartInstall">
                <button
                  type="button"
                  class="btn info-install-main"
                  :title="installLabel"
                  :aria-label="installLabel"
                  :disabled="taskState.running"
                  @click="onInstallClick"
                >
                  <span v-if="taskState.loading" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                  <AppIcon name="download" v-else aria-hidden="true" />
                  <span class="info-install-label">安装</span>
                </button>
                <button
                  type="button"
                  class="btn info-install-cmd"
                  title="手动安装"
                  aria-label="手动安装"
                  @click="commandDialogOpen = true"
                >
                  <AppIcon name="terminal" aria-hidden="true" />
                  <span class="info-install-label">命令</span>
                </button>
              </template>
              <!-- 低版本运行时（< 0.3.0）：隐藏一键安装，仅手动安装 -->
              <button
                v-else
                type="button"
                class="btn info-install-cmd"
                title="手动安装"
                aria-label="手动安装"
                @click="commandDialogOpen = true"
              >
                <AppIcon name="terminal" aria-hidden="true" />
                <span class="info-install-label">命令</span>
              </button>
            </div>
          </template>

          <!-- 离线：直接按钮，点击打开手动安装对话框 -->
          <div v-else class="info-card__install">
            <button
              type="button"
              class="btn info-install-cmd"
              title="手动安装"
              aria-label="手动安装"
              :disabled="taskState.running"
              @click="onInstallClick"
            >
              <AppIcon name="terminal" aria-hidden="true" />
              <span class="info-install-label">命令</span>
            </button>
          </div>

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
              <AppIcon name="plus-lg" class="me-1" aria-hidden="true" />新建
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
              <AppIcon
                class="me-2"
                :class="collection.containsApp ? 'text-success' : ''"
                :name="collection.containsApp ? 'bi-check-circle-fill' : 'bi-circle'"
              />
              <span class="flex-grow-1 text-truncate text-start">{{ collection.name }}</span>
              <span class="text-body-secondary small ms-2 flex-shrink-0">{{ collection.appCount }} 个应用</span>
            </button>
          </div>
        </template>
        <template v-else-if="authState.ready">
          <div class="text-center py-3">
            <p class="text-body-secondary small mb-3">登录后即可创建应用集并把应用加入应用集</p>
            <button type="button" class="btn btn-primary btn-sm" @click="loginForCollections">
              <AppIcon name="box-arrow-in-right" class="me-1" aria-hidden="true" />立即登录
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
              <AppIcon name="clipboard" class="me-1" aria-hidden="true" />复制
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
            class="form-select mb-2"
            :disabled="taskState.running"
          >
            <!-- 没有 flathub 源时不预选任何来源，避免静默落到 fedora -->
            <option v-if="!selectedRemoteKey" value="" disabled>请选择安装来源</option>
            <!-- 同名源可能同时存在于系统级与用户级，各自是一个选项；安装范围跟随所选源 -->
            <option
              v-for="opt in installOptions"
              :key="opt.key"
              :value="opt.key"
            >{{ opt.label }}</option>
          </select>

          <!-- 没有 flathub 源：提示先添加国内镜像，但仍允许手动选择现有源 -->
          <div v-if="!hasFlathubSource && !isFlatPark && !selectedRemote?.ref" class="alert alert-warning small py-2" role="alert">
            <AppIcon name="exclamation-triangle" class="me-1" aria-hidden="true" />
            未找到 flathub 源，相关应用可能无法安装。请先
            <router-link to="/manage/remotes" class="alert-link" @click="installDialogOpen = false">添加国内镜像</router-link>。
          </div>
          <div v-else-if="selectedIsFedora" class="alert alert-warning small py-2" role="alert">
            <AppIcon name="exclamation-triangle" class="me-1" aria-hidden="true" />
            fedora 源速度可能较慢，且不包含大部分 Flathub 应用。
          </div>

          <!-- 旧版服务兼容性提示：无法同时读取系统级与用户级源 -->
          <p v-if="!userRemotesSupported" class="small text-body-secondary mb-0">
            当前服务{{ runtimeVersionState.version ? `（v${runtimeVersionState.version}）` : '' }}低于
            {{ MIN_USER_REMOTES_VERSION }}，可能无法同时读取系统级与用户级安装源；
            升级后可完整识别，并按「国内源优先、同级用户级优先」排序。
          </p>

          <p class="text-body-secondary small mt-2 mb-0">
            <template v-if="selectedScope === 'system'">
              安装到系统（/var/lib/flatpak），所有账户共享{{ runtimePrivileged ? '' : '，提交前需验证本机用户密码（sudo）' }}。
            </template>
            <template v-else>
              安装到当前用户（~/.local/share/flatpak），即装即用，无需密码。
            </template>
          </p>
          <p v-if="selectedFlathubUrl" class="text-body-secondary small font-monospace text-break mt-1 mb-0">
            flathub 地址：{{ selectedFlathubUrl }}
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
              :disabled="taskState.running || !selectedRemoteKey"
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
      <section v-if="screenshots.length > 0" class="detail-gallery fp-lattice" aria-label="应用截图">
        <Carousel :key="appId" mode="gallery" :slides="screenshots" :autoplay="false" item-label="截图" />
      </section>

      <!-- 描述 -->
      <section v-if="app.description" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">描述</h2>
        <div class="description-content" v-html="sanitizeHtml(app.description)"></div>
      </section>

      <!-- 同作者的其他应用：说明底部按开发者检索（排除当前应用） -->
      <section v-if="developerAppsLoading || developerApps.length > 0" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">{{ app.developer_name }} 的其他应用</h2>
        <CatalogGrid :apps="developerApps" :loading="developerAppsLoading" :count="2" />
      </section>

      <!-- 相关应用集：包含当前应用的应用集（按累计访问量取前 6，区块为空时隐藏） -->
      <section v-if="relatedCollectionsLoading || relatedCollections.length > 0" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">相关应用集</h2>
        <LatticeGrid class="collection-grid fp-lattice fp-lattice--cells" :items="relatedCollections.length" :aria-busy="relatedCollectionsLoading || undefined">
          <template v-if="relatedCollectionsLoading">
            <AppSetCard v-for="n in 3" :key="n" class="fp-cell" />
          </template>
          <AppSetCard
            v-for="collection in relatedCollections"
            v-else
            :key="collection.id"
            :collection="collection"
            class="fp-cell"
          />
        </LatticeGrid>
      </section>

      <!-- 链接：与站内列表同款格子，图标 + 名称 + 外链箭头 -->
      <section v-if="linkItems.length" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">链接</h2>
        <div class="detail-links fp-lattice fp-lattice--cells">
          <a
            v-for="link in linkItems"
            :key="link.key"
            :href="link.href"
            target="_blank"
            rel="noopener"
            class="detail-link fp-cell fp-focus"
          >
            <AppIcon :name="link.icon" />
            <span>{{ link.label }}</span>
            <AppIcon name="arrow-up-right" class="detail-link__arrow" aria-hidden="true" />
          </a>
        </div>
      </section>

      <!-- 版本历史：可展开条目带箭头，没有更新说明的条目只展示版本号与日期 -->
      <section v-if="releases.length > 0" class="d-flex flex-column gap-2">
        <h2 class="h6 fw-semibold mb-0">版本历史</h2>

        <div class="release-list fp-lattice">
          <div
            v-for="(rel, i) in releases"
            :key="rel.version"
            :ref="(el) => setReleaseRef(el, i)"
            class="release-item"
          >
            <button
              v-if="rel.hasContent"
              type="button"
              class="release-head fp-focus"
              :aria-expanded="openRelease === i"
              @click="expandRelease(i)"
            >
              <span class="release-version">{{ rel.version }}</span>
              <span v-if="rel.type === 'development'" class="release-badge">开发版</span>
              <span class="release-meta">{{ rel.date }}</span>
              <AppIcon name="chevron-down" class="release-toggle" :class="{ 'is-open': openRelease === i }" />
            </button>

            <div v-else class="release-head">
              <span class="release-version">{{ rel.version }}</span>
              <span v-if="rel.type === 'development'" class="release-badge">开发版</span>
              <span class="release-meta">{{ rel.date }}</span>
            </div>

            <div v-if="rel.hasContent" v-show="openRelease === i" class="release-body" v-html="sanitizeHtml(rel.description)"></div>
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
      <div v-if="connectionOk && isFlatPark && !flatpakrefSupported" class="alert alert-warning py-2 small" role="alert">
        <a :href="RUNTIME_REPO_URL" target="_blank" rel="noopener">更新 FlatpakCN 服务</a>后可从站点直接安装 FlatPark 应用。
      </div>
      <div v-else-if="!installSupported" class="alert alert-warning py-2 small" role="alert">
        <AppIcon name="exclamation-triangle" class="me-1" aria-hidden="true" />
        当前 FlatpakCN 服务版本较低{{ runtimeVersionState.version ? `（v${runtimeVersionState.version}）` : '' }}，
        一键安装需要 v{{ MIN_INSTALL_VERSION }} 及以上，已切换为手动安装。
        可<a :href="RUNTIME_REPO_URL" target="_blank" rel="noopener">更新 FlatpakCN 服务</a>后使用一键安装。
      </div>

      <div class="d-flex flex-column gap-3">
        <div v-if="installCommand">
          <label class="form-label">安装</label>
          <CodeInput :code="installCommand" label="安装命令" />
          <a v-if="refUrl" :href="refUrl" class="small d-inline-block mt-1" target="_blank" rel="noopener noreferrer">下载 .flatpakref</a>
          <p v-else-if="primaryFlathubUrl" class="small text-body-secondary font-monospace text-break mt-1 mb-0">
            当前 flathub 源：{{ primaryFlathubUrl }}
          </p>
          <p v-else-if="connectionOk" class="small text-body-secondary mt-1 mb-0">
            未找到 flathub 源，请先在远程仓库中添加。
          </p>
        </div>
        <p v-else class="text-body-secondary small mb-0">该应用目前没有可用的安装入口。</p>

        <div>
          <label class="form-label">运行</label>
          <CodeInput :code="runCommand" label="运行命令" />
        </div>
      </div>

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
        <div class="detail-sidebar__list fp-lattice" :aria-busy="recommendedLoading || undefined">
          <AppCardSkeleton v-if="recommendedLoading" :count="SIDEBAR_APP_COUNT" compact />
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
      <div class="detail-sidebar__list fp-lattice" :aria-busy="sidebarLoading || undefined">
        <AppCardSkeleton v-if="sidebarLoading" :count="SIDEBAR_APP_COUNT" compact />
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
.app-detail {
  gap: var(--fp-section-gap);
}

.detail-sidebar__title {
  margin: 0 0 var(--fp-space-2);
  font-size: 1rem;
}

.detail-sidebar__title--sub {
  margin-top: var(--fp-space-4);
}

/* 移动端：主列标题到信息卡的间距与侧栏标题一致（12px） */
@media (max-width: 767.98px) {
  .detail-main > .detail-sidebar__title {
    margin-bottom: calc(-1 * var(--fp-space-2));
  }
}

.detail-sidebar__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(17rem, 100%), 1fr));
}

.detail-sidebar__list :deep(.card) {
  border: 0;
  border-inline-end: 1px solid var(--fp-border);
  border-block-end: 1px solid var(--fp-border);
  border-radius: 0;
  box-shadow: none;
}

.detail-main {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  gap: var(--fp-space-4);
}

.detail-main > section > h2 {
  font-size: 1.0625rem;
}

/* 截图轮播与上方信息卡片贴合 */
.detail-gallery {
  margin-block-start: calc(-1 * var(--fp-space-4));
}

/* 线条由 lattice 统一绘制（四边外延出角），去掉轮播自带的边框与圆角；
   卡片内上下各留 4px 间距，不贴线 */
.detail-gallery :deep(.carousel--gallery) {
  border: 0;
  border-radius: 0;
  padding-block: 4px;
}

/* 与上方卡片共用一条分隔线：去掉截图区自己的顶边线，避免两条线叠成 2px */
.detail-gallery::after {
  background-size:
    0 1px,
    calc(100% + 2 * var(--fp-cell-overhang)) 1px,
    1px calc(100% + 2 * var(--fp-cell-overhang)),
    1px calc(100% + 2 * var(--fp-cell-overhang));
}

@media (min-width: 992px) {
  .app-detail {
    flex-direction: row;
    align-items: flex-start;
    gap: clamp(1.5rem, 3vw, 2.75rem);
  }

  .detail-sidebar {
    flex: 0 0 clamp(14rem, 23vw, 18rem);
  }

  .detail-sidebar > .detail-sidebar__title {
    line-height: 2.125rem;
    margin-bottom: var(--fp-space-4);
  }
}

.min-w-0 {
  min-width: 0;
}

.detail-app-icon.sk-icon {
  border-radius: 1rem;
}

.sk-title-line {
  line-height: 1.2;
}

.sk-name,
.sk-summary {
  display: inline-block;
  vertical-align: middle;
}

.sk-name {
  width: min(62%, 13rem);
  height: 1.5rem;
}

.sk-summary {
  width: min(80%, 22rem);
  height: 0.875rem;
}

.sk-summary-next {
  display: none;
}

@media (max-width: 479.98px) {
  .sk-summary-next {
    display: block;
  }

  .sk-summary-next > .sk-summary {
    width: 52%;
  }
}

.sk-badge {
  width: 3.5rem;
  height: 1.4rem;
  border-radius: 50rem;
}

.sk-action {
  width: 0.875rem;
  height: 0.875rem;
}

.sk-title {
  width: 3.5rem;
  height: 1.125rem;
}

.sk-text {
  height: 0.875rem;
}

.sk-chip {
  width: 4.5rem;
  height: 0.875rem;
  border-radius: 2px;
}

.sk-arrow {
  width: 0.625rem;
  height: 0.625rem;
}

.detail-link > .sk-arrow,
.sk-release-date {
  margin-inline-start: auto;
}

.sk-release-body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.sk-release-head {
  width: 6rem;
  height: 1rem;
}

.sk-release-date {
  width: 4.25rem;
  height: 0.75rem;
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
}
.notfound-code {
  font-size: clamp(3.5rem, 14vw, 5.5rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.08em;
  color: var(--fp-accent);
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

.info-card {
  border: 0;
  border-radius: 0;
}

.info-card .card-body {
  padding: clamp(1.125rem, 2.4vw, 1.875rem);
}

/* PC：收藏 / 应用集 / 分享贴卡片右侧，纵向三等分，每个按钮占卡片高度的 1/3 */
@media (min-width: 768px) {
  .info-card--app {
    position: relative;
  }

  /* 主列标题与右侧「推荐应用」标题同高、同步上移，
     让标题文字顶部与其他页一致；卡片间距统一为 space-4（与推荐应用一致） */
  .detail-main > .detail-sidebar__title,
  .detail-sidebar > .detail-sidebar__title:first-child {
    line-height: 2.125rem;
    margin-top: -0.625rem;
  }

  .detail-main > .detail-sidebar__title {
    margin-bottom: 0;
  }

  /* 右侧给两列操作条让出宽度，正文不被压住 */
  .info-card--app .card-body {
    padding-right: calc(2.75rem + 8.25rem + clamp(1.125rem, 2.4vw, 1.875rem));
  }

  .info-card--app .app-top-actions {
    position: absolute;
    inset-block: 0;
    right: 0;
    width: 2.75rem;
    flex-direction: column;
    gap: 0;
    border-left: 1px solid var(--fp-guide);
  }

  .info-card--app .app-top-actions .app-action-icon {
    flex: 1 1 0;
    width: 100%;
    min-height: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
  }

  .info-card--app .app-top-actions .app-action-icon + .app-action-icon {
    border-top: 1px solid var(--fp-guide);
  }

  /* 启动 / 卸载 / 命令：紧贴图标条左侧，纵向等分（3 个各 1/3，2 个各 1/2）；
     带文字标签，PC 端宽度为纯图标列（2.75rem）的 3 倍 */
  .info-card--app .info-card__install {
    position: absolute;
    inset-block: 0;
    right: 2.75rem;
    width: 8.25rem;
    flex-direction: column;
    flex-wrap: nowrap;
    gap: 0;
    border-left: 1px solid var(--fp-guide);
  }

  .info-card--app .info-card__install > .btn {
    flex: 1 1 0;
    width: 100%;
    min-height: 0;
  }

  .info-card--app .info-card__install > .btn + .btn {
    border-top: 1px solid var(--fp-guide);
  }
}

/* 移动端：收藏/应用集/分享置于卡片顶部，安装操作条保留在卡片底部 */
@media (max-width: 767.98px) {
  .info-card--app .app-top-actions {
    width: auto;
    align-self: stretch;
    gap: 0;
    /* 抵消卡片上、左、右内边距，让按钮条贴合卡片顶部与左右边缘 */
    margin: calc(-1 * clamp(1.125rem, 2.4vw, 1.875rem)) calc(-1 * clamp(1.125rem, 2.4vw, 1.875rem)) 0;
    border-bottom: 1px solid var(--fp-guide);
  }

  .info-card--app .app-top-actions .app-action-icon {
    flex: 1 1 0;
    width: auto;
    min-height: 2.75rem;
    border: 0;
    border-radius: 0;
    background: transparent;
  }

  .info-card--app .app-top-actions .app-action-icon + .app-action-icon {
    border-left: 1px solid var(--fp-guide);
  }

  /* 安装操作组：卡片底部通栏，同款分段样式（3 个按钮各 1/3，2 个时各 1/2） */
  .info-card--app .info-card__operations {
    gap: 0;
  }

  .info-card--app .info-card__install {
    align-self: stretch;
    width: auto;
    flex-wrap: nowrap;
    gap: 0;
    /* 左右与底部抵消卡片内边距，按钮条贴合卡片左右及底部外框，避免出现双线 */
    margin: 0 calc(-1 * clamp(1.125rem, 2.4vw, 1.875rem)) calc(-1 * clamp(1.125rem, 2.4vw, 1.875rem));
    border-top: 1px solid var(--fp-guide);
  }

  .info-card--app .info-card__install > .btn {
    flex: 1 1 0;
    min-height: 3.25rem;
    border: 0;
    border-radius: 0;
  }

  .info-card--app .info-card__install > .btn + .btn {
    border-left: 1px solid var(--fp-guide);
  }
}

.info-card__operations {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: end;
  gap: var(--fp-space-2);
}

/* 安装操作组：PC 端保持按钮原样，允许换行 */
.info-card__install {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

/* 卡片右侧 7 个图标按钮（收藏/应用集/分享 + 启动/安装·卸载/命令）统一为纯图标：
   无背景无边框，悬停与按下给同一套底色反馈，只用图标颜色区分动作 */
.info-card--app .info-card__install > .btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.2rem;
  padding: 0.25rem 0.125rem;
  border: 0;
  border-radius: 0;
  background: transparent;
  line-height: 1;
}

/* 安装操作按钮图标下方的文字标签，颜色与图标保持一致 */
.info-install-label {
  color: var(--fp-muted);
  font-size: 0.75rem;
  line-height: 1;
  white-space: nowrap;
}

.info-card--app .info-install-run .info-install-label,
.info-card--app .info-install-main .info-install-label {
  color: var(--fp-success);
}

.info-card--app .info-install-main.is-uninstall .info-install-label {
  color: var(--fp-danger);
}

.info-card--app .app-top-actions .app-action-icon:hover,
.info-card--app .app-top-actions .app-action-icon:focus-visible,
.info-card--app .info-card__install > .btn:hover,
.info-card--app .info-card__install > .btn:focus-visible {
  background: var(--fp-tint);
}

/* 收藏 / 应用集 / 分享悬停时保持图标本色，只变底色，与安装按钮一致 */
.info-card--app .app-top-actions .app-action-icon:hover,
.info-card--app .app-top-actions .app-action-icon:focus-visible {
  color: var(--fp-ink);
}

.info-card--app .app-top-actions .app-action-icon:active,
.info-card--app .info-card__install > .btn:active {
  background: var(--fp-pressed);
}

.info-card--app .app-top-actions .app-action-icon .app-icon {
  font-size: 1.2rem;
  line-height: 1;
}

/* 带文字标签的安装操作按钮：图标略大于纯图标按钮 */
.info-card--app .info-card__install > .btn .app-icon {
  font-size: 1.65rem;
  line-height: 1;
}

/* 启动 / 安装绿、卸载红、命令灰 */
.info-card--app .info-install-run .app-icon { color: var(--fp-success); }
.info-card--app .info-install-main .app-icon { color: var(--fp-success); }
.info-card--app .info-install-main.is-uninstall .app-icon { color: var(--fp-danger); }
.info-card--app .info-install-cmd .app-icon { color: var(--fp-muted); }

.detail-app-icon {
  --store-icon-size: clamp(3.75rem, 7vw, 5.25rem);
  --store-icon-placeholder: 1.875rem;
}

.detail-badge {
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-control-radius);
  color: var(--fp-muted);
  background: var(--fp-canvas);
  font-weight: 500;
}

@media (max-width: 767.98px) {
  .info-card__operations {
    align-items: flex-start;
  }
}

.app-top-actions {
  display: flex;
  gap: var(--fp-space-1);
}

.app-action-icon.is-fav {
  color: var(--fp-accent);
  background: var(--fp-tint);
}

.app-name {
  margin: 0 0 var(--fp-space-1);
  font-size: clamp(1.5rem, 2.4vw, 1.875rem);
  font-weight: 720;
  letter-spacing: -0.035em;
  overflow-wrap: anywhere;
}

.app-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--fp-space-1);
  margin-bottom: var(--fp-space-1);
}

.app-title-row .app-name {
  margin: 0;
}

/* 来源标签：与应用名同行，字号收小避免抢占标题视觉；蓝色区分应用来源 */
.app-source-badge {
  flex: none;
  padding: 0.2rem 0.45rem;
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0;
  color: #2f5f96;
  border-color: color-mix(in srgb, #2f5f96 28%, var(--fp-border));
  background: color-mix(in srgb, #2f5f96 8%, var(--fp-canvas));
}

[data-bs-theme='dark'] .app-source-badge {
  color: #9cc7f5;
  border-color: color-mix(in srgb, #9cc7f5 30%, var(--fp-border));
  background: color-mix(in srgb, #9cc7f5 10%, var(--fp-canvas));
}

a.app-source-badge {
  text-decoration: none;
}

a.app-source-badge:hover,
a.app-source-badge:focus-visible {
  border-color: color-mix(in srgb, currentColor 55%, var(--fp-border));
}

/* 简介最多两行，超出省略，保证信息卡高度稳定 */
.app-summary {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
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

/* 链接：与站内列表同款格子 */
.detail-links {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(11rem, 100%), 1fr));
}

.detail-link {
  display: flex;
  align-items: center;
  gap: var(--fp-space-2);
  min-height: 2.625rem;
  padding: 0.4rem 0.875rem;
  color: var(--fp-ink);
  font-size: 0.875rem;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color var(--fp-motion);
}

.detail-link > .app-icon:first-child {
  color: var(--fp-accent);
  font-size: 0.9375rem;
}

.detail-link__arrow {
  margin-inline-start: auto;
  color: var(--fp-muted);
  font-size: 0.625rem;
}

a.detail-link:hover {
  background: var(--fp-tint);
}

.detail-link:focus-visible {
  outline-offset: -2px;
}

/* 版本历史：列表条目，行间一条分隔线 */
.release-item + .release-item {
  border-top: 1px solid var(--fp-guide);
}

.release-head {
  display: flex;
  align-items: center;
  gap: var(--fp-space-2);
  width: 100%;
  min-height: 2.625rem;
  padding: 0.4rem 0.875rem;
  border: 0;
  background: transparent;
  color: var(--fp-ink);
  font-size: 0.875rem;
  text-align: start;
  transition: background-color var(--fp-motion);
}

button.release-head:hover {
  background: var(--fp-tint);
}

.release-head:focus-visible {
  outline-offset: -2px;
}

.release-version {
  font-weight: 650;
}

.release-badge {
  padding: 0.0625rem 0.375rem;
  border-radius: var(--fp-control-radius);
  background: var(--fp-tint);
  color: var(--fp-accent);
  font-size: 0.6875rem;
  line-height: 1.4;
}

/* 日期靠右，箭头固定跟在后面 */
.release-meta {
  margin-inline-start: auto;
  color: var(--fp-muted);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.release-toggle {
  color: var(--fp-muted);
  font-size: 0.75rem;
  transition: transform var(--fp-motion);
}

.release-toggle.is-open {
  transform: rotate(180deg);
}

.release-body {
  padding: 0 0.875rem 0.75rem;
  color: var(--bs-secondary-color);
  font-size: 0.8rem;
  line-height: 1.5;
}

.release-body :deep(ul) {
  margin: 0.25rem 0 0 0;
  padding-left: 1rem;
}

.release-body :deep(p:last-child) {
  margin-bottom: 0;
}
</style>

<style scoped>
.app-badge-recommended {
  color: var(--fp-accent);
  background: var(--fp-tint);
}

/* 标签单行折叠：收起时禁止换行，标签与「展开更多」不可被压缩 */
.app-tag-list--single-line {
  flex-wrap: nowrap;
}

.app-tag-list--single-line .app-tag-link,
.app-tag-list--single-line .app-tag-toggle {
  flex: none;
}

/* 「展开更多 / 收起」：与标签同行，风格与标签文字一致 */
.app-tag-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--fp-muted);
  font-size: 0.8125rem;
  font-weight: 500;
  white-space: nowrap;
}

.app-tag-toggle:hover,
.app-tag-toggle:focus-visible {
  color: var(--fp-accent);
}

/* 隐藏量尺：放在文档流外，仅用于测量标签宽度 */
.app-tag-measure-wrap {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
}

.app-tag-measure {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  width: max-content;
  visibility: hidden;
}

/* 可点击标签：静态观感与普通徽标一致，hover 提示可点击 */
.app-tag-link {
  max-width: 100%;
  text-decoration: none;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  color: var(--bs-secondary-color);
  background: var(--bs-tertiary-bg);
  border: 1px solid var(--bs-border-color);
  transition: color 0.15s ease-in-out, background-color 0.15s ease-in-out, border-color 0.15s ease-in-out;
}

.app-tag-link:hover,
.app-tag-link:focus {
  color: var(--fp-accent);
  border-color: var(--fp-rule);
  text-decoration: none;
}
</style>
