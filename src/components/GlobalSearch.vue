<script setup>
/**
 * 全局搜索浮层（命令面板）
 *
 * Ctrl/⌘+K 或 / 唤起；输入实时搜应用，运行时已连接时还能直接运行已装应用；
 * 键盘全程可操作：↑↓ 选择、Enter 打开、Esc 关闭。挂载于 App.vue 根部。
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import { fetchSearch, fetchAppCollections, fetchAppstream } from '../services/api.js';
import { fetchInstalledList, runApp } from '../services/runtimeApi.js';
import { useRuntimeStatus } from '../services/runtimeStatus.js';
import { resolveUrl } from '../services/config.js';
import { snackbar } from '../services/toast.js';

const router = useRouter();
const runtimeStatus = useRuntimeStatus();

const open = ref(false);
const query = ref('');
const inputRef = ref(null);
const listRef = ref(null);
const results = ref([]);
const collectionResults = ref([]);
const searching = ref(false);
const installedApps = ref([]);
const highlightIndex = ref(0);

let searchTimer = null;
let searchSeq = 0;

const QUICK_LINKS = [
  { label: '首页 · 浏览应用', icon: 'bi-compass', to: '/' },
  { label: '分类筛选', icon: 'bi-funnel', to: '/filter/all' },
  { label: '搜索', icon: 'bi-search', to: '/search' },
  { label: '我的', icon: 'bi-person', to: '/me' },
  { label: '管理应用', icon: 'bi-gear', to: '/manage/apps' },
];

/** 扁平行模型：快捷入口 / 应用结果 / 应用集结果 / 已装应用 / 完整搜索动作，供 ↑↓ 统一导航 */
const rows = computed(() => {
  const kw = query.value.trim();
  const out = [];

  if (!kw) {
    QUICK_LINKS.forEach((link, i) => {
      out.push({ ...link, type: 'link', header: i === 0 ? '快捷入口' : '' });
    });
    if (runtimeStatus.value.ok) {
      installedApps.value.slice(0, 8).forEach((app, i) => {
        out.push({ type: 'installed', app, header: i === 0 ? '已安装' : '' });
      });
    }
    return out;
  }

  results.value.forEach((app, i) => {
    out.push({ type: 'app', app, header: i === 0 ? '应用' : '' });
  });
  collectionResults.value.forEach((collection, i) => {
    out.push({
      type: 'collection',
      collection,
      header: i === 0 ? '应用集' : '',
    });
  });
  if (runtimeStatus.value.ok) {
    const kwLower = kw.toLowerCase();
    installedApps.value
      .filter(
        (app) =>
          (app.name || '').toLowerCase().includes(kwLower) ||
          (app.app_id || '').toLowerCase().includes(kwLower),
      )
      .slice(0, 4)
      .forEach((app, i) => {
        out.push({ type: 'installed', app, header: i === 0 ? '已安装' : '' });
      });
  }
  out.push({ type: 'search', kw });
  return out;
});

// 输入防抖请求搜索接口（应用 + 应用集并行）
watch(query, (val) => {
  highlightIndex.value = 0;
  clearTimeout(searchTimer);
  const kw = val.trim();
  if (!kw) {
    results.value = [];
    collectionResults.value = [];
    searching.value = false;
    return;
  }
  searching.value = true;
  const seq = ++searchSeq;
  searchTimer = setTimeout(async () => {
    const [appsRes, collectionsRes] = await Promise.allSettled([
      fetchSearch({ keyword: kw, page: 1, pageSize: 8 }),
      fetchAppCollections(6, kw),
    ]);
    if (seq !== searchSeq) return;
    results.value = appsRes.status === 'fulfilled'
      ? (appsRes.value.list || []).filter((app) => app.app_id || app.id)
      : [];
    collectionResults.value = collectionsRes.status === 'fulfilled'
      ? (collectionsRes.value.list || []).slice(0, 4)
      : [];
    searching.value = false;
  }, 200);
});

// 浮层打开时锁住背后内容区滚动
watch(open, (v) => {
  const el = document.querySelector('.main-content');
  if (el) el.style.overflow = v ? 'hidden' : '';
});

let searchTrigger;

async function show() {
  if (open.value) return;
  searchTrigger = document.activeElement;
  open.value = true;
  query.value = '';
  results.value = [];
  collectionResults.value = [];
  highlightIndex.value = 0;
  refreshInstalled();
  await nextTick();
  inputRef.value?.focus();
}

function close() {
  open.value = false;
  const trigger = searchTrigger;
  searchTrigger = null;
  if (trigger?.isConnected) trigger.focus({ preventScroll: true });
}

defineExpose({ show });

function refreshInstalled() {
  if (!runtimeStatus.value.ok || installedApps.value.length > 0) return;
  fetchInstalledList({ app: true })
    .then((data) => {
      installedApps.value = data?.apps ?? [];
      loadInstalledIcons();
    })
    .catch(() => {
      installedApps.value = [];
    });
}

// ===== 已装应用图标补全 =====
// runtime 已装列表不带图标；按 app_id 从镜像站应用详情接口取本地图标（内存缓存，失败静默）
const installedIcons = ref({}); // appId -> 图标 URL

async function loadInstalledIcons() {
  const ids = installedApps.value
    .map((app) => app.app_id)
    .filter((id) => id && !(id in installedIcons.value));
  for (const id of ids) {
    installedIcons.value[id] = ''; // 先占位，避免重复请求
  }
  await Promise.allSettled(
    ids.map(async (id) => {
      try {
        const detail = await fetchAppstream(id, 'zh', { countView: false });
        const icon = detail?.icon || detail?.icons?.[0]?.url || '';
        installedIcons.value[id] = icon || '';
      } catch {
        installedIcons.value[id] = '';
      }
    }),
  );
}

function moveHighlight(delta) {
  const total = rows.value.length;
  if (total === 0) return;
  highlightIndex.value = (highlightIndex.value + delta + total) % total;
  nextTick(() => {
    listRef.value
      ?.querySelector('.gs-row.is-highlight')
      ?.scrollIntoView({ block: 'nearest' });
  });
}

function executeRow(row) {
  close();
  if (row.type === 'link') {
    router.push(row.to);
  } else if (row.type === 'search') {
    router.push({ path: '/search', query: { keyword: row.kw, page: 1 } });
  } else if (row.type === 'collection') {
    router.push({ name: 'user-collection', params: { id: row.collection.id } });
  } else {
    router.push({ name: 'app-detail', params: { appId: row.app.app_id || row.app.id } });
  }
}

async function onRun(row, event) {
  event.stopPropagation();
  try {
    await runApp(row.app.app_id);
    snackbar({ message: `已启动：${row.app.name || row.app.app_id}`, placement: 'bottom' });
  } catch (e) {
    snackbar({ message: `启动失败：${e.message || ''}`, placement: 'bottom' });
  }
}

function isEditable(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function onGlobalKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (open.value) close();
    else show();
    return;
  }
  if (e.key === '/' && !open.value && !isEditable(e.target)) {
    e.preventDefault();
    show();
    return;
  }
  if (!open.value) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    close();
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    moveHighlight(1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    moveHighlight(-1);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const row = rows.value[highlightIndex.value];
    if (row) executeRow(row);
  }
}

function rowIconUrl(row) {
  if (row.type === 'installed') {
    const icon = installedIcons.value[row.app.app_id] || '';
    return icon ? resolveUrl(icon) : '';
  }
  if (!row.app?.icon) return '';
  return resolveUrl(row.app.icon);
}

function rowIcon(row) {
  if (row.type === 'link') return row.icon;
  if (row.type === 'search') return 'bi-search';
  if (row.type === 'collection') return 'bi-collection';
  return 'bi-box-seam';
}

function rowLabel(row) {
  if (row.type === 'link') return row.label;
  if (row.type === 'search') return `搜索“${row.kw}”`;
  if (row.type === 'collection') return row.collection.name;
  return row.app.name || row.app.app_id || row.app.id;
}

function rowSub(row) {
  if (row.type === 'app' || row.type === 'installed') {
    return row.app.summary || row.app.app_id || '';
  }
  if (row.type === 'collection') {
    const by = row.collection.owner?.displayName || '';
    return `${row.collection.appCount} 个应用 · by ${by}`;
  }
  return '';
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown);
  const el = document.querySelector('.main-content');
  if (el) el.style.overflow = '';
});
</script>

<template>
  <Teleport to="body">
    <Transition name="gs">
      <!-- 背景滚动已由 .main-content overflow:hidden 锁定；
           列表自身 overscroll-behavior:contain，不要在遮罩上 preventDefault 滚轮，
           否则结果列表也无法滚轮滚动 -->
      <div v-if="open" class="gs-overlay" @click.self="close">
        <div class="gs-panel" role="dialog" aria-modal="true" aria-label="全局搜索">
          <div class="gs-input-row">
            <i class="bi bi-search gs-input-icon" aria-hidden="true"></i>
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              class="gs-input"
              placeholder="搜索应用、跳转页面…"
              aria-label="搜索应用或页面"
              autocomplete="off"
              spellcheck="false"
            />
            <button type="button" class="gs-esc" aria-label="关闭" @click="close">Esc</button>
          </div>

          <div ref="listRef" class="gs-list">
            <template v-for="(row, i) in rows" :key="row.type + '-' + (row.app ? row.app.app_id || row.app.id : row.to || row.kw)">
              <div v-if="row.header" class="gs-header">{{ row.header }}</div>
              <div
                class="gs-row"
                :class="{ 'is-highlight': highlightIndex === i }"
                @mousemove="highlightIndex = i"
                @click="executeRow(row)"
              >
                <span class="gs-row__icon">
                  <img v-if="rowIconUrl(row)" :src="rowIconUrl(row)" alt="" />
                  <i v-else :class="['bi', rowIcon(row)]" aria-hidden="true"></i>
                </span>
                <span class="gs-row__text">
                  <span class="gs-row__name line-clamp-1">{{ rowLabel(row) }}</span>
                  <span v-if="rowSub(row)" class="gs-row__sub line-clamp-1">{{ rowSub(row) }}</span>
                </span>
                <button
                  v-if="row.type === 'installed'"
                  type="button"
                  class="btn btn-sm btn-outline-primary gs-run"
                  @click="onRun(row, $event)"
                >
                  <i class="bi bi-play-fill" aria-hidden="true"></i>运行
                </button>
                <i class="bi bi-arrow-right-short gs-row__go" aria-hidden="true"></i>
              </div>
            </template>

            <div v-if="rows.length === 0" class="gs-empty">
              <i class="bi bi-inboxes" aria-hidden="true"></i>
              <p class="mb-0">{{ searching ? '搜索中…' : '没有匹配的结果' }}</p>
            </div>
          </div>

          <div class="gs-footer">
            <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
            <span><kbd>Enter</kbd> 打开</span>
            <span><kbd>Esc</kbd> 关闭</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.gs-overlay {
  position: fixed;
  inset: 0;
  z-index: 1080;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(2px);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 10vh 1rem 1rem;
}

.gs-panel {
  width: min(640px, 100%);
  background: var(--bs-body-bg);
  border: 1px solid var(--bs-border-color);
  border-radius: 1rem;
  box-shadow: 0 1rem 3rem rgba(0, 0, 0, 0.3);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.gs-input-row {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--bs-border-color);
}

.gs-input-icon {
  color: var(--bs-secondary-color);
  font-size: 1.1rem;
}

.gs-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--bs-body-color);
  font-size: 1.05rem;
}

.gs-esc {
  flex: none;
  font-size: 0.6875rem;
  color: var(--bs-secondary-color);
  background: var(--bs-tertiary-bg);
  border: 1px solid var(--bs-border-color);
  border-radius: 0.375rem;
  padding: 0.125rem 0.4rem;
}

.gs-list {
  max-height: 50vh;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.375rem;
}

.gs-header {
  /* 分组之间的间隔加大（组内行保持紧凑），让分组边界更清晰 */
  margin-top: 0.875rem;
  padding: 0.5rem 0.625rem 0.25rem;
  font-size: 0.6875rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--bs-secondary-color);
}

.gs-row {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.5rem 0.625rem;
  border-radius: 0.625rem;
  cursor: pointer;
}

.gs-row.is-highlight {
  /* 主题蓝淡底（约 12% 不透明度），比灰底更显眼且与主色呼应 */
  background: rgba(var(--app-primary-rgb), 0.12);
}

.gs-row__icon {
  width: 2.25rem;
  height: 2.25rem;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 0.5rem;
  color: var(--bs-secondary-color);
  font-size: 1.1rem;
  overflow: hidden;
}

.gs-row__icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.gs-row__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.gs-row__name {
  font-weight: 500;
  font-size: 0.9375rem;
  line-height: 1.35;
}

.gs-row__sub {
  font-size: 0.75rem;
  color: var(--bs-secondary-color);
  line-height: 1.35;
}

.gs-run {
  flex: none;
}

.gs-row__go {
  flex: none;
  color: var(--bs-secondary-color);
  font-size: 1.1rem;
}

.gs-empty {
  text-align: center;
  padding: 2.5rem 1rem;
  color: var(--bs-secondary-color);
}

.gs-empty .bi {
  font-size: 2rem;
  display: block;
  margin-bottom: 0.5rem;
  opacity: 0.5;
}

.gs-footer {
  display: flex;
  gap: 1rem;
  padding: 0.5rem 1rem;
  border-top: 1px solid var(--bs-border-color);
  font-size: 0.75rem;
  color: var(--bs-secondary-color);
}

.gs-footer kbd {
  font-size: 0.6875rem;
  padding: 0.1rem 0.3rem;
}

/* 渐入动画 */
.gs-enter-active,
.gs-leave-active {
  transition: opacity 0.15s ease;
}

.gs-enter-active .gs-panel,
.gs-leave-active .gs-panel {
  transition: transform 0.15s ease;
}

.gs-enter-from,
.gs-leave-to {
  opacity: 0;
}

.gs-enter-from .gs-panel,
.gs-leave-to .gs-panel {
  transform: translateY(-8px) scale(0.98);
}
</style>
