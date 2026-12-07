<script setup>
/**
 * 应用集详情页（/collections/:id，按 id 路由）
 *
 * 开放读取：任何人拿到链接都能看（登录后附带收藏状态）；
 * - 其他用户：可以 ♡ 收藏这个应用集到自己的账户；
 * - 作者：可以重命名、删除应用集、移除其中的应用。
 */
import { ref, computed, watch, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppCard from './AppCard.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import Comments from './Comments.vue';
import AppModal from './AppModal.vue';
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
import { isCollectionFavorite, toggleCollectionFavorite } from '../services/userFavorites.js';

const route = useRoute();
const router = useRouter();

const loading = ref(true);
const loadError = ref('');
const info = ref(null); // { id, name, createdAt, isOwner, owner }
const apps = ref([]);
const isFav = ref(false);

const collectionId = computed(() => route.params.id);

const owner = computed(() => info.value?.owner || null);

async function load() {
  // 离开页面时路由先变更再卸载组件，watch 会以 undefined 触发一次，须拦截
  if (!collectionId.value) return;
  loading.value = true;
  loadError.value = '';
  try {
    const data = await fetchUserCollectionApps(collectionId.value);
    info.value = data.collection || null;
    apps.value = data.list || [];
    isFav.value = !!data.isFavorited;
    if (info.value?.name) {
      document.title = `${info.value.name} - 应用集 - Flatpak Apps - Linux应用商店`;
    }
  } catch (e) {
    loadError.value = e.message || '应用集不存在或已被删除';
    info.value = null;
  } finally {
    loading.value = false;
  }
}

watch(collectionId, load, { immediate: true });

// ===== 收藏（♡ 收藏别人的应用集；作者也可以收藏自己的）=====
async function onToggleFavorite() {
  if (authState.value.ready && !authState.value.authenticated) {
    snackbar({ message: '登录后即可收藏应用集', placement: 'bottom' });
    return;
  }
  const result = await toggleCollectionFavorite(collectionId.value);
  if (result !== null) isFav.value = result;
}

// ===== 作者管理（编辑名称/说明、删除；编辑走模态框）=====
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
    document.title = `${updated.name} - 应用集 - Flatpak Apps - Linux应用商店`;
    snackbar({ message: '已保存', placement: 'bottom' });
  } catch (e) {
    snackbar({ message: e.message || '保存失败', placement: 'bottom' });
  } finally {
    editBusy.value = false;
  }
}

// ===== 分享（链接 + 二维码）=====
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

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/me?tab=collections');
}

function onLogin() {
  signIn();
}
</script>

<template>
  <div class="collection-page app-page">
    <!-- 加载中：页面骨架（返回条 + 名称 + 说明卡 + 卡片网格），与真实布局同构 -->
    <div v-if="loading" aria-busy="true">
      <div class="d-flex align-items-center gap-2 mb-3">
        <div class="app-skeleton collection-skel-btn"></div>
        <div class="app-skeleton collection-skel-title"></div>
      </div>
      <div class="app-skeleton collection-skel-desc mb-3"></div>
      <AppCardSkeleton :count="8" />
      <span class="visually-hidden">加载中...</span>
    </div>

    <!-- 不存在 / 加载失败 -->
    <div v-else-if="loadError" class="empty-state text-center py-5">
      <i class="bi bi-cloud-slash empty-icon d-block mb-2" aria-hidden="true"></i>
      <p class="mb-2">{{ loadError }}</p>
      <button type="button" class="btn btn-outline-primary btn-sm" @click="load">重试</button>
    </div>

    <template v-else-if="info">
      <!-- 头部：返回 + 名称 + 作者 + 分享 + 收藏 -->
      <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
        <button type="button" class="btn back-btn" aria-label="返回" @click="goBack">
          <i class="bi bi-arrow-left" aria-hidden="true"></i>
        </button>
        <h1 class="h5 mb-0 text-truncate">{{ info.name }}</h1>
        <span class="text-body-secondary small">{{ apps.length }} 个应用</span>
        <div class="d-flex align-items-center gap-1 ms-auto">
          <button
            type="button"
            class="btn icon-btn"
            :class="{ 'is-fav': isFav }"
            :title="isFav ? '取消收藏该应用集' : '收藏该应用集'"
            :aria-label="isFav ? `取消收藏应用集 ${info.name}` : `收藏应用集 ${info.name}`"
            @click="onToggleFavorite"
          >
            <i class="bi" :class="isFav ? 'bi-heart-fill' : 'bi-heart'" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            class="btn icon-btn"
            title="分享应用集"
            aria-label="分享应用集"
            @click="openShare"
          >
            <i class="bi bi-share" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <!-- 作者行 -->
      <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <span class="d-inline-flex align-items-center gap-2 text-body-secondary small">
          <span class="owner-avatar">
            <img v-if="owner?.avatar" :src="owner.avatar" alt="" />
            <i v-else class="bi bi-person-circle" aria-hidden="true"></i>
          </span>
          {{ owner?.displayName || owner?.username || '未知作者' }} 的应用集
        </span>
        <span class="text-body-secondary small">·</span>
        <span class="text-body-secondary small">任何人可以通过链接查看并收藏此应用集</span>
      </div>

      <!-- 应用集说明（作者未填写时对非作者隐藏；作者可见填写引导） -->
      <div v-if="info.description || info.isOwner" class="description-card">
        <p v-if="info.description" class="mb-0 description-text">{{ info.description }}</p>
        <p v-else class="mb-0 text-body-secondary small">
          还没有应用集说明，点击下方「编辑」介绍一下这个应用集吧。
        </p>
      </div>

      <!-- 作者管理条：编辑（模态框）/ 删除 -->
      <div v-if="info.isOwner" class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <button type="button" class="btn btn-sm btn-link text-decoration-none" @click="openEdit">
          <i class="bi bi-pencil me-1" aria-hidden="true"></i>编辑
        </button>
        <button type="button" class="btn btn-sm btn-outline-danger ms-sm-auto" @click="onDelete">
          <i class="bi bi-trash me-1" aria-hidden="true"></i>删除应用集
        </button>
      </div>

      <!-- 未登录提示条（可浏览，收藏需登录） -->
      <div v-if="authState.ready && !authState.authenticated" class="alert alert-info d-flex align-items-center gap-2 py-2 small">
        <i class="bi bi-info-circle" aria-hidden="true"></i>
        <span class="flex-grow-1">登录后可以收藏此应用集，并把自己的收藏同步到账户</span>
        <button type="button" class="btn btn-sm btn-primary text-nowrap" @click="onLogin">登录</button>
      </div>

      <!-- 应用列表 -->
      <div v-if="apps.length === 0" class="empty-state text-center py-5">
        <i class="bi bi-inboxes empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-0">应用集还是空的</p>
        <p v-if="info.isOwner" class="small text-body-secondary mb-0">在应用详情页点击「应用集」即可把应用加进来</p>
      </div>
      <div v-else class="row row-cols-1 row-cols-md-2 row-cols-xl-3 row-cols-xxl-3 g-3">
        <div v-for="app in apps" :key="app.app_id" class="col">
          <AppCard
            :icon="app.icon || ''"
            :title="app.name"
            :desc="app.summary"
            :app-id="app.app_id"
            :recommended="!!app.is_recommended"
            :developer="app.developer_name || ''"
            :show-favorite="false"
          >
            <template v-if="info.isOwner" #action>
              <button
                type="button"
                class="btn my-remove"
                title="从应用集移除"
                :aria-label="`从应用集移除 ${app.name}`"
                @click.prevent.stop="onRemoveApp(app)"
              >
                <i class="bi bi-dash-circle" aria-hidden="true"></i>
              </button>
            </template>
          </AppCard>
        </div>
      </div>

      <!-- 应用集评论（与应用评论共用同一套评论系统：游客可读、登录可发表） -->
      <section class="collection-comments">
        <Comments target-type="collection" :target-key="info.id" />
      </section>

      <!-- 分享对话框：链接复制 + 二维码 -->
      <AppModal v-model="shareOpen" headline="分享应用集" icon="bi-share" size="modal-sm">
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
            <button type="button" class="btn btn-sm btn-primary text-nowrap flex-shrink-0" @click="copyShareUrl">
              <i class="bi bi-clipboard me-1" aria-hidden="true"></i>复制
            </button>
          </div>
          <div class="share-qr mx-auto">
            <div v-if="qrLoading" class="share-qr__tip">
              <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            </div>
            <img v-else-if="qrDataUrl" :src="qrDataUrl" alt="应用集链接二维码" class="share-qr__img" />
            <div v-else class="share-qr__tip text-body-secondary small">二维码生成失败</div>
          </div>
          <p class="small text-body-secondary mb-0">扫码在手机上打开此应用集</p>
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
        <div class="text-body-secondary small text-end mt-1">{{ editDescription.length }} / 500</div>

        <template #footer>
          <button type="button" class="btn btn-outline-secondary" :disabled="editBusy" @click="editOpen = false">取消</button>
          <button type="button" class="btn btn-primary" :disabled="editBusy || !editName.trim()" @click="onSaveEdit">
            <span v-if="editBusy" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
            保存
          </button>
        </template>
      </AppModal>
    </template>
  </div>
</template>

<style scoped>
/* 页面加载骨架尺寸：对齐真实头部（返回按钮 2rem 高）与说明卡 */
.collection-skel-btn {
  width: 4.5rem;
  height: 2rem;
  border-radius: 0.5rem;
}

.collection-skel-title {
  width: 12rem;
  height: 1.5rem;
}

.collection-skel-desc {
  height: 4.5rem;
  border-radius: var(--app-radius);
}

/* 右上角圆形图标按钮（收藏 / 分享）：与 back-btn 同款交互 */
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--bs-secondary-color);
  background-color: transparent;
  font-size: 1.05rem;
  transition: background-color 0.15s ease-in-out, color 0.15s ease-in-out;
}

.icon-btn:hover {
  background-color: var(--bs-secondary-bg);
  color: var(--bs-body-color);
}

.icon-btn:active {
  background-color: var(--bs-border-color);
  color: var(--bs-body-color);
}

.icon-btn.is-fav {
  color: #e6397e;
}

.icon-btn.is-fav:hover {
  color: #e6397e;
  background: rgba(230, 57, 126, 0.08);
}

/* 返回按钮：与应用详情页同款（圆形、无边框，悬浮/按下用背景色体现） */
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
  background-color: var(--bs-border-color);
  color: var(--bs-body-color);
}

.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 2.5rem;
  opacity: 0.4;
}

.owner-avatar {
  width: 1.5rem;
  height: 1.5rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 50%;
  overflow: hidden;
  font-size: 1rem;
  color: var(--bs-secondary-color);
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

/* 应用集说明卡片：与 AppCard 同款质感 */
.description-card {
  padding: 0.75rem 1rem;
  background: var(--bs-body-bg);
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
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
  color: var(--bs-secondary-color);
  font-size: 0.9375rem;
  line-height: 1;
  opacity: 0.75;
}

.app-card:hover .my-remove {
  opacity: 1;
}

.my-remove:hover {
  color: var(--bs-danger);
  background: var(--bs-tertiary-bg);
}
</style>
