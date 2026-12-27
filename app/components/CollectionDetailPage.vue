<script setup>
import { ref, computed, watch, nextTick, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import Comments from './Comments.vue';
import AppModal from './AppModal.vue';
import LatticeGrid from './LatticeGrid.vue';
import { authState, signIn } from '../services/jumbotron.js';
import { snackbar } from '../services/toast.js';
import { confirm as confirmDialog } from '../services/dialog.js';
import QRCode from 'qrcode';
import {
  fetchUserCollectionApps,
  removeAppFromUserCollection,
  updateUserCollection,
  deleteUserCollection,
} from '../services/api.js';
import { toggleCollectionFavorite } from '../services/userFavorites.js';
import { firstCategoryLabel } from '../services/categories.js';
import AppIcon from './AppIcon.vue';

defineOptions({ name: 'CollectionDetailPage' });

const props = defineProps({
  initialData: { type: Object, default: null },
  initialError: { type: String, default: '' },
});
const emit = defineEmits(['updated']);

const route = useRoute();
const router = useRouter();

const loading = ref(!props.initialData && !props.initialError);
const loadError = ref(props.initialError || '');
const info = ref(null);
const apps = ref([]);
const isFav = ref(false);
let privateReloaded = false;

const collectionId = computed(() => {
  const value = route.params.id;
  return Array.isArray(value) ? value[0] : String(value || '');
});

const owner = computed(() => info.value?.owner || null);

function applyData(data) {
  info.value = data?.collection || null;
  apps.value = Array.isArray(data?.list) ? data.list : [];
  isFav.value = Boolean(data?.isFavorited);
}

if (props.initialData) applyData(props.initialData);

watch(
  () => props.initialData,
  (data) => {
    if (!data) return;
    privateReloaded = false;
    loadError.value = '';
    loading.value = false;
    applyData(data);
  },
);

watch(
  () => props.initialError,
  (message) => {
    if (!message) return;
    info.value = null;
    apps.value = [];
    loadError.value = message;
    loading.value = false;
  },
);

async function load() {
  if (!import.meta.client || !collectionId.value) return;
  loading.value = true;
  loadError.value = '';
  try {
    const data = await fetchUserCollectionApps(collectionId.value);
    applyData(data);
  } catch (e) {
    loadError.value = e.message || '应用集不存在或已被删除';
    info.value = null;
  } finally {
    loading.value = false;
  }
}

// 登录后刷新私有状态（isOwner / isFavorited）；SSR 与公开缓存不携带 Cookie
watch(
  () => [authState.value.ready, authState.value.authenticated],
  ([ready, authenticated]) => {
    if (!import.meta.client || !ready || !authenticated || privateReloaded) return;
    if (!info.value) return;
    privateReloaded = true;
    load();
  },
  { immediate: true },
);

// ===== 收藏 =====
async function onToggleFavorite() {
  if (authState.value.ready && !authState.value.authenticated) {
    snackbar({ message: '登录后即可收藏应用集', placement: 'bottom' });
    return;
  }
  const result = await toggleCollectionFavorite(collectionId.value);
  if (result !== null) isFav.value = result;
}

// ===== 作者管理 =====
const editOpen = ref(false);
const editName = ref('');
const editDescription = ref('');
const editBusy = ref(false);

function openEdit() {
  editName.value = info.value?.name || '';
  editDescription.value = info.value?.description || '';
  editOpen.value = true;
}

async function onSaveEdit() {
  if (!info.value || editBusy.value) return;
  const name = editName.value.trim();
  const description = editDescription.value.trim();
  if (!name) {
    snackbar({ message: '应用集名称不能为空', placement: 'bottom' });
    return;
  }
  editBusy.value = true;
  try {
    const updated = await updateUserCollection(info.value.id, { name, description });
    info.value.name = updated.name;
    info.value.description = updated.description || '';
    editOpen.value = false;
    emit('updated', { ...info.value });
    snackbar({ message: '已保存', placement: 'bottom' });
  } catch (e) {
    snackbar({ message: e.message || '保存失败', placement: 'bottom' });
  } finally {
    editBusy.value = false;
  }
}

// ===== 分享 =====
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

async function onDelete() {
  if (!info.value) return;
  const ok = await confirmDialog({
    headline: '删除应用集',
    description: `确定删除「${info.value.name}」吗？应用集内的应用引用会一并移除，应用本身不受影响。`,
    variant: 'danger',
  });
  if (!ok) return;
  try {
    await deleteUserCollection(info.value.id);
    snackbar({ message: '已删除应用集', placement: 'bottom' });
    router.replace('/me?tab=collections');
  } catch (e) {
    snackbar({ message: e.message || '删除失败', placement: 'bottom' });
  }
}

async function onRemoveApp(app) {
  if (!info.value) return;
  try {
    await removeAppFromUserCollection(info.value.id, app.app_id);
    apps.value = apps.value.filter((item) => item.app_id !== app.app_id);
    snackbar({ message: `已从「${info.value.name}」移除`, placement: 'bottom' });
  } catch (e) {
    snackbar({ message: e.message || '移除失败', placement: 'bottom' });
  }
}

function onLogin() {
  signIn();
}

onMounted(() => {
  // 无服务端数据时（如纯客户端进入）补拉一次
  if (!props.initialData && !props.initialError) load();
});
</script>

<template>
  <div class="collection-page app-page">
    <template v-if="loading">
      <header class="fp-page-head collection-header" aria-busy="true">
        <div class="collection-header__copy collection-skel-copy" aria-hidden="true">
          <div class="collection-skel-title"><span class="app-skeleton"></span></div>
          <div class="collection-header__meta">
            <span class="owner-avatar app-skeleton"></span>
            <span class="app-skeleton collection-skel-owner"></span>
            <span><span class="app-skeleton collection-skel-count"></span></span>
          </div>
          <p v-if="!info || info.description || info.isOwner" class="description-text">
            <span class="app-skeleton collection-skel-description"></span>
          </p>
        </div>
        <div class="d-flex align-items-center gap-2" aria-hidden="true">
          <span class="app-skeleton collection-skel-action"></span>
          <span class="app-skeleton collection-skel-action"></span>
        </div>
        <span class="visually-hidden" role="status">正在加载应用集</span>
      </header>
      <div
        v-if="authState.ready && !authState.authenticated"
        class="alert theme-info d-flex align-items-center gap-2 py-2 small"
        aria-hidden="true"
      >
        <span class="app-skeleton collection-skel-notice-icon"></span>
        <span class="collection-skel-notice-copy flex-grow-1">
          <span class="app-skeleton collection-skel-notice"></span>
          <span class="app-skeleton collection-skel-notice collection-skel-notice--short"></span>
        </span>
        <span class="app-skeleton collection-skel-login"></span>
      </div>
      <div class="catalog-grid-wrap"><AppCardSkeleton :count="9" /></div>
    </template>

    <!-- 不存在 / 加载失败 -->
    <div v-else-if="loadError" class="fp-empty fp-lattice" role="alert">
      <AppIcon name="cloud-slash" aria-hidden="true" />
      <h1 class="h5 mb-2">应用集暂时不可用</h1>
      <p>{{ loadError }}</p>
      <button type="button" class="btn btn-outline theme-primary fp-focus" @click="load">重试</button>
    </div>

    <template v-else-if="info">
      <header class="fp-page-head collection-header">
        <div class="collection-header__copy">
          <h1>{{ info.name }}</h1>
          <div class="collection-header__meta">
            <span class="owner-avatar" aria-hidden="true">
              <img v-if="owner?.avatar" :src="owner.avatar" alt="" />
              <AppIcon name="person-circle" v-else />
            </span>
            <span>{{ owner?.displayName || owner?.username || '未知作者' }} 的应用集</span>
            <span>{{ apps.length }} 个应用</span>
          </div>
          <p v-if="info.description" class="description-text">{{ info.description }}</p>
          <p v-else-if="info.isOwner">添加说明，告诉访客这个应用集适合哪些场景。</p>
        </div>

        <div class="d-flex align-items-center gap-2">
          <button
            type="button"
            class="fp-key-button fp-focus"
            :class="{ 'is-fav': isFav }"
            :aria-label="`收藏应用集 ${info.name}`"
            :aria-pressed="isFav"
            @click="onToggleFavorite"
          >
            <AppIcon :name="isFav ? 'bi-heart-fill' : 'bi-heart'" />
            {{ isFav ? '已收藏' : '收藏' }}
          </button>
          <button type="button" class="fp-key-button fp-focus" aria-label="分享应用集" @click="openShare">
            <AppIcon name="share" aria-hidden="true" /> 分享
          </button>
        </div>
      </header>

      <!-- 作者管理条：编辑（模态框）/ 删除 -->
      <div v-if="info.isOwner" class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <button type="button" class="btn btn-sm btn-link text-decoration-none" @click="openEdit">
          <AppIcon name="pencil" class="me-1" aria-hidden="true" />编辑
        </button>
        <button type="button" class="btn btn-sm btn-outline theme-danger sm:ms-auto" @click="onDelete">
          <AppIcon name="trash" class="me-1" aria-hidden="true" />删除应用集
        </button>
      </div>

      <!-- 未登录提示条（可浏览，收藏需登录） -->
      <div v-if="authState.ready && !authState.authenticated" class="alert theme-info d-flex align-items-center gap-2 py-2 small">
        <AppIcon name="info-circle" aria-hidden="true" />
        <span class="flex-grow-1">登录后可以收藏此应用集，并把自己的收藏同步到账户</span>
        <button type="button" class="btn btn-sm btn-solid theme-primary text-nowrap" @click="onLogin">登录</button>
      </div>

      <!-- 应用列表 -->
      <div v-if="apps.length === 0" class="fp-empty fp-lattice">
        <AppIcon name="inboxes" aria-hidden="true" />
        <p class="mb-0">应用集还是空的</p>
        <p v-if="info.isOwner" class="small fg-2 mb-0">在应用详情页点击「应用集」即可把应用加进来</p>
      </div>
      <div v-else class="catalog-grid-wrap">
        <LatticeGrid class="app-grid fp-lattice fp-lattice--cells" :items="apps.length">
          <AppCard
            v-for="app in apps"
            :key="app.app_id"
            class="fp-cell"
            :icon="app.icon || ''"
            :title="app.name"
            :desc="app.summary"
            :app-id="app.app_id"
            :recommended="!!app.is_recommended"
            :developer="app.developer_name || ''"
            :category="firstCategoryLabel(app)"
          >
            <template v-if="info.isOwner" #action>
              <button
                type="button"
                class="btn my-remove"
                title="从应用集移除"
                :aria-label="`从应用集移除 ${app.name}`"
                @click.prevent.stop="onRemoveApp(app)"
              >
                <AppIcon name="dash-circle" aria-hidden="true" />
              </button>
            </template>
          </AppCard>
        </LatticeGrid>
      </div>

      <!-- 应用集评论（与应用评论共用同一套评论系统：游客可读、登录可发表） -->
      <section class="collection-comments">
        <Comments target-type="collection" :target-key="info.id" />
      </section>

      <!-- 分享对话框：链接复制 + 二维码 -->
      <AppModal v-model="shareOpen" headline="分享应用集" icon="bi-share" size="dialog-sm">
        <div class="text-center">
          <div class="d-flex align-items-stretch gap-2 mb-3">
            <input
              :value="shareUrl"
              type="text"
              class="form-control form-control-sm"
              readonly
              aria-label="应用集链接"
              @focus="$event.target.select()"
            />
            <button type="button" class="btn btn-sm btn-solid theme-primary text-nowrap flex-shrink-0" @click="copyShareUrl">
              <AppIcon name="clipboard" class="me-1" aria-hidden="true" />复制
            </button>
          </div>
          <div class="share-qr mx-auto">
            <div v-if="qrLoading" class="share-qr__tip">
              <span class="spinner-border spinner-sm" aria-hidden="true"></span>
            </div>
            <img v-else-if="qrDataUrl" :src="qrDataUrl" alt="应用集链接二维码" class="share-qr__img" />
            <div v-else class="share-qr__tip fg-2 small">二维码生成失败</div>
          </div>
          <p class="small fg-2 mb-0">扫码在手机上打开此应用集</p>
        </div>
      </AppModal>

      <!-- 编辑应用集对话框：名称 + 说明 -->
      <AppModal v-model="editOpen" headline="编辑应用集" icon="bi-pencil-square">
        <label class="form-label small fw-medium mb-1" for="coll-edit-name">名称</label>
        <input
          id="coll-edit-name"
          v-model="editName"
          type="text"
          class="form-control form-control-sm"
          maxlength="60"
          placeholder="应用集名称（最多 60 字，名称可以重复）"
          @keydown.enter="onSaveEdit"
        />
        <label class="form-label small fw-medium mb-1 mt-3" for="coll-edit-desc">说明</label>
        <textarea
          id="coll-edit-desc"
          v-model="editDescription"
          class="form-control form-control-sm"
          rows="4"
          maxlength="500"
          placeholder="介绍一下这个应用集（可选，会展示在应用集页面）"
        ></textarea>
        <div class="fg-2 small text-end mt-1">{{ editDescription.length }} / 500</div>

        <template #footer>
          <button type="button" class="btn btn-outline theme-secondary" :disabled="editBusy" @click="editOpen = false">取消</button>
          <button type="button" class="btn btn-solid theme-primary" :disabled="editBusy || !editName.trim()" @click="onSaveEdit">
            <span v-if="editBusy" class="spinner-border spinner-sm me-1" aria-hidden="true"></span>
            保存
          </button>
        </template>
      </AppModal>
    </template>
  </div>
</template>

<style scoped>
.collection-skel-copy {
  flex: 1 1 14rem;
  max-width: 25rem;
}

.collection-skel-title {
  font-size: var(--fp-title-size);
  line-height: 1.2;
}

.collection-skel-title > .app-skeleton {
  display: inline-block;
  width: min(70%, 12rem);
  height: 0.68em;
  vertical-align: middle;
}

.collection-skel-owner,
.collection-skel-count,
.collection-skel-description,
.collection-skel-notice {
  display: inline-block;
  height: 0.625rem;
  vertical-align: middle;
}

.collection-skel-owner { width: 6rem; }
.collection-skel-count { width: 3.5rem; }
.collection-skel-description { width: min(100%, 18rem); height: 0.75rem; }
.collection-skel-notice { width: min(100%, 19rem); }
.collection-skel-notice-icon { width: 0.875rem; height: 0.875rem; }
.collection-skel-login { width: 3.25rem; height: 1.9375rem; }
.collection-skel-action { width: 4.25rem; height: 2.25rem; }

.collection-skel-notice-copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.5rem;
}

.collection-skel-notice--short {
  display: none;
}

@media (max-width: 575.98px) {
  .collection-skel-notice-copy {
    min-height: 3em;
  }

  .collection-skel-notice--short {
    display: block;
    width: 55%;
  }
}

.collection-header__meta > .app-skeleton {
  flex: none;
}

.collection-page {
  gap: var(--fp-space-4);
}

.collection-header__copy {
  min-width: 0;
  overflow-wrap: anywhere;
}

.collection-header__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem 0.625rem;
  margin-top: var(--fp-space-2);
  color: var(--fp-muted);
  font-size: 0.875rem;
}

.collection-header__meta > span:last-child {
  padding-inline-start: 0.625rem;
  border-inline-start: 1px solid var(--fp-rule);
}

.collection-header .is-fav {
  color: var(--fp-accent);
  background: var(--fp-tint);
}

.owner-avatar {
  width: 1.5rem;
  height: 1.5rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background-color: var(--bs-bg-2);
  border-radius: 50%;
  overflow: hidden;
  font-size: 1rem;
  color: var(--bs-fg-2);
}

.owner-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 编辑条：名称一行、说明多行占满整行 */
.edit-name-input {
  width: 14rem;
}

.edit-desc-input {
  flex: 1 1 100%;
}

.description-text {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.6;
  font-size: 0.9375rem;
}

/* 分享二维码 */
.share-qr {
  width: 200px;
  height: 200px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-bg-2);
  border-radius: 0.75rem;
  margin-bottom: 0.75rem;
}

.share-qr__img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.share-qr__tip {
  color: var(--bs-fg-2);
}

.rename-input {
  width: 14rem;
}

.my-remove {
  width: 1.75rem;
  height: 1.75rem;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--bs-fg-2);
  font-size: 0.9375rem;
  line-height: 1;
  opacity: 0.75;
}

.app-card:hover .my-remove {
  opacity: 1;
}

.my-remove:hover {
  color: var(--bs-danger-fg);
  background: var(--bs-bg-1);
}
</style>
