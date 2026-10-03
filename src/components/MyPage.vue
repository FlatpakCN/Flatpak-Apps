<script setup>
/**
 * 我的页面：用户信息 + Tabs（收藏 / 应用集 / 我的评论）
 *
 * - 收藏（账户级，需登录）：细分「应用」与「应用集（收藏别人的应用集）」两个子页签；
 * - 应用集：我创建的应用合集，点击进入独立页 /collections/:id（可分享、可被他人收藏）；
 * - 我的评论：我在全站（应用 / 应用集 / 发行版 / 文档）发过的评论，可跳回原处。
 * 状态同步到 URL（?tab= / ?type=），刷新与前进后退可用。
 */
import { ref, computed, watch, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppCard from './AppCard.vue';
import AppSetIcon from './AppSetIcon.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import AppModal from './AppModal.vue';
import { authState, signIn, signOut, updateAccountProfile, uploadAvatarData } from '../services/logto.js';
import { snackbar } from '../services/toast.js';
import {
  fetchUserFavorites,
  removeUserFavorite,
  fetchUserCollections,
  createUserCollection,
  fetchMyComments,
} from '../services/api.js';

const route = useRoute();
const router = useRouter();

// ===== 用户信息 =====
const user = computed(() => authState.value.user);
const displayName = computed(() => user.value?.name || user.value?.username || '用户');
const isLoggedIn = computed(() => authState.value.ready && authState.value.authenticated);

// ===== Tabs（同步到 URL）=====
const TAB_VALUES = ['favorites', 'collections', 'comments'];
const tab = ref(TAB_VALUES.includes(route.query.tab) ? route.query.tab : 'favorites');
const favType = ref(route.query.type === 'collection' ? 'collection' : 'app');

function switchTab(value) {
  tab.value = value;
  router.replace({ query: { ...route.query, tab: value === 'favorites' ? undefined : value } });
}

function switchFavType(value) {
  favType.value = value;
  router.replace({ query: { ...route.query, type: value === 'collection' ? value : undefined } });
}

// ===== 收藏列表（账户级）=====
const favApps = ref([]);
const favCollections = ref([]);
const favLoading = ref(false);
const favError = ref('');

async function loadFavorites() {
  if (!isLoggedIn.value) return;
  favLoading.value = true;
  favError.value = '';
  try {
    const [apps, collections] = await Promise.all([
      fetchUserFavorites('app'),
      fetchUserFavorites('collection'),
    ]);
    favApps.value = apps.list || [];
    favCollections.value = collections.list || [];
  } catch (e) {
    favError.value = e.message || '加载收藏失败';
  } finally {
    favLoading.value = false;
  }
}

// 登录态就绪后加载当前 tab 的数据；tab 切换 / URL 直达（含登录未就绪时）也各自触发
watch(
  () => [authState.value.ready, authState.value.authenticated],
  ([ready, authenticated]) => {
    if (ready && authenticated) {
      loadFavorites();
      if (tab.value === 'collections') loadCollections();
      if (tab.value === 'comments') loadMyComments(true);
    }
  },
  { immediate: true },
);

/** 取消收藏应用（从列表移除） */
async function onUnfavApp(app) {
  try {
    await removeUserFavorite('app', app.app_id);
    favApps.value = favApps.value.filter((item) => item.app_id !== app.app_id);
    snackbar({ message: '已取消收藏', placement: 'bottom' });
  } catch (e) {
    snackbar({ message: e.message || '操作失败', placement: 'bottom' });
  }
}

/** 取消收藏应用集（从列表移除） */
async function onUnfavCollection(collection) {
  try {
    await removeUserFavorite('collection', collection.id);
    favCollections.value = favCollections.value.filter((item) => item.id !== collection.id);
    snackbar({ message: '已取消收藏', placement: 'bottom' });
  } catch (e) {
    snackbar({ message: e.message || '操作失败', placement: 'bottom' });
  }
}

// ===== 我的应用集 =====
const collections = ref([]);
const collectionsLoading = ref(false);
const collectionsError = ref('');
const newName = ref('');
const newDescription = ref('');
const creating = ref(false);

async function loadCollections() {
  if (!isLoggedIn.value) return;
  collectionsLoading.value = true;
  collectionsError.value = '';
  try {
    const data = await fetchUserCollections();
    collections.value = data.list || [];
  } catch (e) {
    collectionsError.value = e.message || '加载失败';
  } finally {
    collectionsLoading.value = false;
  }
}

// 进入页面时 tab 已经是 collections 也要加载（URL 直达场景）
watch(tab, (value) => {
  if (value === 'collections') loadCollections();
  if (value === 'comments') loadMyComments(true);
}, { immediate: true });

// ===== 我的评论 =====
const myComments = ref([]);
const commentsTotal = ref(0);
const commentsPage = ref(1);
const commentsLoading = ref(false);
const commentsLoadingMore = ref(false);
const commentsError = ref('');
const COMMENTS_PAGE_SIZE = 10;

async function loadMyComments(reset = false) {
  if (!isLoggedIn.value) return;
  if (reset) {
    commentsLoading.value = true;
    commentsPage.value = 1;
  } else {
    commentsLoadingMore.value = true;
  }
  commentsError.value = '';
  const targetPage = reset ? 1 : commentsPage.value + 1;
  try {
    const data = await fetchMyComments(targetPage, COMMENTS_PAGE_SIZE);
    myComments.value = reset ? (data.list || []) : [...myComments.value, ...(data.list || [])];
    commentsTotal.value = data.total || 0;
    commentsPage.value = data.page || targetPage;
  } catch (e) {
    commentsError.value = e.message || '加载评论失败';
  } finally {
    commentsLoading.value = false;
    commentsLoadingMore.value = false;
  }
}

const hasMoreComments = computed(() => myComments.value.length < commentsTotal.value);

const COMMENT_TARGET_LABELS = { distro: '发行版配置', docs: '文档', app: '应用', collection: '应用集' };

function commentTargetLabel(item) {
  const label = COMMENT_TARGET_LABELS[item.targetType] || '评论';
  if (item.targetName) return `${label}「${item.targetName}」`;
  if (item.targetType === 'collection') return `${label}（已删除）`;
  return label;
}

function commentTargetLink(item) {
  if (!item.targetType || !item.targetKey) return null;
  if (item.targetType === 'app') return `/app/${encodeURIComponent(item.targetKey)}`;
  if (item.targetType === 'collection') return `/collections/${encodeURIComponent(item.targetKey)}`;
  if (item.targetType === 'distro') return `https://flatpak.cn/distro/${encodeURIComponent(item.targetKey)}`;
  if (item.targetType === 'docs') return `https://flatpak.cn/docs/${encodeURIComponent(item.targetKey)}`;
  return null;
}

function openCommentTarget(item) {
  const link = commentTargetLink(item);
  if (!link) return;
  if (link.startsWith('http')) window.open(link, '_blank', 'noopener');
  else router.push(link);
}

function timeAgo(dateStr) {
  const t = new Date(dateStr).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.floor((Date.now() - t) / 1000);
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} 天前`;
  return new Date(dateStr).toLocaleDateString('zh-CN');
}

// 创建应用集走模态框
const createOpen = ref(false);

function openCreate() {
  newName.value = '';
  newDescription.value = '';
  createOpen.value = true;
}

async function onCreate() {
  const name = newName.value.trim();
  if (!name || creating.value) return;
  creating.value = true;
  try {
    const created = await createUserCollection(name, newDescription.value.trim());
    collections.value.unshift(created);
    createOpen.value = false;
    newName.value = '';
    newDescription.value = '';
    snackbar({ message: `已创建应用集「${created.name}」，点击卡片添加应用`, placement: 'bottom' });
  } catch (e) {
    snackbar({ message: e.message || '创建失败', placement: 'bottom' });
  } finally {
    creating.value = false;
  }
}

function onLogin() {
  signIn();
}

// ===== 账号管理（自设置页迁入：退出 / 头像 / 昵称 / 账号安全）=====
// 退出有两段网络等待（清后端会话 + Logto 结束会话跳转），用 loading 态覆盖空窗
const signOutBusy = ref(false);

async function onSignOut() {
  if (signOutBusy.value) return;
  signOutBusy.value = true;
  try {
    await signOut();
  } catch (e) {
    snackbar({ message: e?.message || '退出失败，请检查网络后重试', placement: 'bottom' });
  } finally {
    signOutBusy.value = false;
  }
}

const nameInput = ref('');
const nameBusy = ref(false);
const avatarBusy = ref(false);
const avatarInput = ref(null);

// 昵称原位编辑：点击昵称旁的铅笔图标后，昵称变输入框 + 确认/取消
const editNameOpen = ref(false);
const nameInputRef = ref(null);

function startEditName() {
  nameInput.value = authState.value.user?.name || '';
  editNameOpen.value = true;
  nextTick(() => {
    nameInputRef.value?.focus();
    nameInputRef.value?.select();
  });
}

function cancelEditName() {
  editNameOpen.value = false;
  nameInput.value = authState.value.user?.name || '';
}

// 与 Jumbotron 账号资料对比，未改动时禁用保存按钮
const nameDirty = computed(
  () => (nameInput.value || '').trim() !== (authState.value.user?.name || '')
);

// 用户资料变化（含重新登录）时同步输入框
watch(() => authState.value.user?.name, (val) => { nameInput.value = val || ''; }, { immediate: true });

// 把接口返回的资料写回全局登录态（用户卡/评论区立即生效）
function applyProfile(profile) {
  if (!profile) return;
  const user = authState.value.user;
  if (!user) return;
  if (profile.displayName != null) user.name = profile.displayName;
  if (profile.avatar != null) {
    user.avatar = profile.avatar;
    user.picture = profile.avatar;
  }
}

function pickAvatar() {
  avatarInput.value?.click();
}

function onAvatarChange(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
    snackbar({ message: '仅支持 PNG / JPG / WebP / GIF 图片', placement: 'bottom' });
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    snackbar({ message: '图片不能超过 2MB', placement: 'bottom' });
    return;
  }
  const reader = new FileReader();
  reader.onload = async () => {
    avatarBusy.value = true;
    try {
      // 先把图片转存到 COS，再写入 Jumbotron 账号资料
      const url = await uploadAvatarData(String(reader.result));
      applyProfile(await updateAccountProfile({ avatar: url }));
      snackbar({ message: '头像已更新', placement: 'bottom' });
    } catch (err) {
      snackbar({ message: err?.message || '头像上传失败', placement: 'bottom' });
    } finally {
      avatarBusy.value = false;
    }
  };
  reader.onerror = () => snackbar({ message: '读取图片失败', placement: 'bottom' });
  reader.readAsDataURL(file);
}

async function saveNickname() {
  const name = nameInput.value.trim();
  if (nameBusy.value || name === (authState.value.user?.name || '')) return;
  nameBusy.value = true;
  try {
    applyProfile(await updateAccountProfile({ displayName: name }));
    editNameOpen.value = false;
    snackbar({ message: '昵称已保存', placement: 'bottom' });
  } catch (err) {
    snackbar({ message: err?.message || '保存失败', placement: 'bottom' });
  } finally {
    nameBusy.value = false;
  }
}

/**
 * 前往 Jumbotron 账户中心（默认账户管理页）
 * 携带 redirect 参数：操作成功后自动返回本页（整页加载会重新拉取登录态）
 */
function openAccountCenter(path = '/account') {
  const back = window.location.origin + window.location.pathname;
  window.open(`https://auth.jumbotron.cn${path}?redirect=${encodeURIComponent(back)}`, '_blank', 'noopener');
}

function goCollection(id) {
  router.push({ name: 'user-collection', params: { id } });
}
</script>

<template>
  <div class="my-page app-page">
    <!-- ===== 用户信息卡（账号中心） ===== -->
    <div class="card my-user-card mb-3">
      <div class="card-body">
        <div class="d-flex align-items-center gap-3">
          <!-- 已登录：头像（点击更换） + 资料 + 退出登录 -->
          <template v-if="authState.ready && authState.authenticated">
            <button
              type="button"
              class="avatar-edit-btn flex-shrink-0"
              :disabled="avatarBusy"
              aria-label="更换头像"
              title="更换头像"
              @click="pickAvatar"
            >
              <img v-if="user?.avatar" :src="user.avatar" alt="" class="account-avatar" />
              <i v-else class="bi bi-person-circle account-avatar-placeholder" aria-hidden="true"></i>
              <span class="avatar-cam" aria-hidden="true">
                <span v-if="avatarBusy" class="spinner-border spinner-border-sm"></span>
                <i v-else class="bi bi-camera-fill"></i>
              </span>
            </button>
            <input
              ref="avatarInput"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              class="d-none"
              @change="onAvatarChange"
            />
            <div class="flex-grow-1 min-w-0">
              <!-- 昵称：默认展示，点铅笔图标原位编辑 -->
              <template v-if="!editNameOpen">
                <h1 class="h5 mb-1 d-flex align-items-center gap-2">
                  <span class="text-truncate">{{ displayName }}</span>
                  <button
                    type="button"
                    class="btn btn-link p-0 text-body-secondary name-edit-btn flex-shrink-0"
                    title="修改昵称"
                    aria-label="修改昵称"
                    @click="startEditName"
                  >
                    <i class="bi bi-pencil-square" aria-hidden="true"></i>
                  </button>
                </h1>
                <p class="text-body-secondary small mb-0 text-truncate">
                  {{ user?.email || `登录账号：${user?.username || user?.sub || '—'}` }}
                </p>
              </template>
              <!-- 编辑中：昵称原位变输入框 + 确认 / 取消 -->
              <template v-else>
                <div class="d-flex align-items-center gap-2 mb-1">
                  <input
                    ref="nameInputRef"
                    v-model="nameInput"
                    type="text"
                    class="form-control form-control-sm name-edit-input"
                    maxlength="40"
                    placeholder="输入新昵称"
                    aria-label="新昵称"
                    @keyup.enter="saveNickname"
                    @keyup.esc="cancelEditName"
                  />
                  <button
                    type="button"
                    class="btn btn-sm btn-primary flex-shrink-0"
                    :disabled="nameBusy || !nameDirty"
                    :title="nameDirty ? '确认修改' : '昵称未改动'"
                    aria-label="确认修改昵称"
                    @click="saveNickname"
                  >
                    <span v-if="nameBusy" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                    <i v-else class="bi bi-check-lg" aria-hidden="true"></i>
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-secondary flex-shrink-0"
                    title="取消"
                    aria-label="取消修改昵称"
                    @click="cancelEditName"
                  >
                    <i class="bi bi-x-lg" aria-hidden="true"></i>
                  </button>
                </div>
                <p class="text-body-secondary small mb-0 text-truncate">
                  {{ user?.email || `登录账号：${user?.username || user?.sub || '—'}` }}
                </p>
              </template>
            </div>
            <button
              type="button"
              class="btn btn-sm btn-outline-danger flex-shrink-0"
              :disabled="signOutBusy"
              @click="onSignOut"
            >
              <span v-if="signOutBusy" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
              <i v-else class="bi bi-box-arrow-right me-1" aria-hidden="true"></i>退出登录
            </button>
          </template>

          <!-- 未登录：登录引导 -->
          <template v-else-if="authState.ready">
            <span class="my-avatar flex-shrink-0">
              <i class="bi bi-person-circle" aria-hidden="true"></i>
            </span>
            <div class="flex-grow-1 min-w-0">
              <h1 class="h5 mb-1">未登录</h1>
              <p class="text-body-secondary small mb-2">登录后可以收藏应用与应用集，云端同步到账户</p>
              <button type="button" class="btn btn-primary btn-sm" @click="onLogin">
                <i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>使用 Jumbotron 账号登录 / 注册
              </button>
            </div>
          </template>

          <div class="flex-grow-1" v-else>
            <p class="text-body-secondary small mb-0">检测登录中...</p>
          </div>
        </div>

        <!-- 账户管理（登录后显示）：密码等安全设置由 Jumbotron 账户中心托管 -->
        <div v-if="authState.ready && authState.authenticated" class="mt-3 pt-3 border-top d-flex flex-wrap align-items-center gap-2">
          <div class="flex-grow-1 text-body-secondary small">
            昵称与头像保存到 Jumbotron 账号，密码等安全设置在账户中心统一管理。
          </div>
          <button
            type="button"
            class="btn btn-sm btn-outline-secondary flex-shrink-0"
            @click="openAccountCenter('/account')"
          >
            <i class="bi bi-person-gear me-1" aria-hidden="true"></i>账户管理
          </button>
        </div>
      </div>
    </div>

    <!-- ===== 主 Tabs：收藏 / 应用集 / 我的评论 ===== -->
    <ul class="nav nav-pills my-tabs mb-3">
      <li class="nav-item">
        <button type="button" class="nav-link d-flex align-items-center gap-2" :class="{ active: tab === 'favorites' }" @click="switchTab('favorites')">
          <i class="bi bi-heart" aria-hidden="true"></i>收藏
        </button>
      </li>
      <li class="nav-item">
        <button type="button" class="nav-link d-flex align-items-center gap-2" :class="{ active: tab === 'collections' }" @click="switchTab('collections')">
          <i class="bi bi-collection" aria-hidden="true"></i>我的应用集
        </button>
      </li>
      <li class="nav-item">
        <button type="button" class="nav-link d-flex align-items-center gap-2" :class="{ active: tab === 'comments' }" @click="switchTab('comments')">
          <i class="bi bi-chat-left-text" aria-hidden="true"></i>我的评论
        </button>
      </li>
    </ul>

    <!-- ===== 收藏：应用 / 应用集 ===== -->
    <template v-if="tab === 'favorites'">
      <div v-if="authState.ready && !authState.authenticated" class="empty-state text-center py-5">
        <i class="bi bi-heart empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-2">收藏功能需要登录后使用，收藏内容云端保存到账户</p>
        <button type="button" class="btn btn-outline-primary btn-sm" @click="onLogin">
          <i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>去登录
        </button>
      </div>

      <template v-else>
        <!-- 子页签：应用 / 应用集 -->
        <ul class="nav nav-pills my-tabs my-tabs--sub mb-3">
          <li class="nav-item">
            <button type="button" class="nav-link" :class="{ active: favType === 'app' }" @click="switchFavType('app')">
              应用<span class="ms-1">{{ favApps.length }}</span>
            </button>
          </li>
          <li class="nav-item">
            <button type="button" class="nav-link" :class="{ active: favType === 'collection' }" @click="switchFavType('collection')">
              应用集<span class="ms-1">{{ favCollections.length }}</span>
            </button>
          </li>
        </ul>

        <!-- 收藏加载骨架：按子页签区分（应用卡片 / 应用集卡片） -->
        <AppCardSkeleton v-if="favLoading && favType === 'app'" :count="6" />
        <div v-else-if="favLoading" class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3" aria-busy="true">
          <div v-for="n in 6" :key="n" class="col">
            <div class="card appset-skel h-100">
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

        <div v-else-if="favError" class="empty-state text-center py-4">
          <i class="bi bi-exclamation-triangle empty-icon d-block mb-2" aria-hidden="true"></i>
          <p class="small mb-2">{{ favError }}</p>
          <button type="button" class="btn btn-outline-primary btn-sm" @click="loadFavorites">重试</button>
        </div>

        <!-- 收藏的应用 -->
        <template v-else-if="favType === 'app'">
          <div v-if="favApps.length === 0" class="empty-state text-center py-5">
            <i class="bi bi-heart empty-icon d-block mb-2" aria-hidden="true"></i>
            <p class="mb-0">还没有收藏的应用</p>
            <p class="small text-body-secondary mb-0">点击应用卡片或详情页的 ♡ 即可收藏</p>
            <router-link to="/search" class="btn btn-outline-primary btn-sm mt-3">
              <i class="bi bi-search me-1" aria-hidden="true"></i>去发现应用
            </router-link>
          </div>
          <div v-else class="row row-cols-1 row-cols-md-2 row-cols-xl-3 row-cols-xxl-3 g-3">
            <div v-for="app in favApps" :key="app.app_id" class="col">
              <AppCard
                :icon="app.icon || ''"
                :title="app.name"
                :desc="app.summary"
                :app-id="app.app_id"
                :recommended="!!app.is_recommended"
                :developer="app.developer_name || ''"
                :show-favorite="false"
              >
                <template #action>
                  <button
                    type="button"
                    class="btn my-unfav"
                    title="取消收藏"
                    :aria-label="`取消收藏 ${app.name}`"
                    @click.prevent.stop="onUnfavApp(app)"
                  >
                    <i class="bi bi-heart-fill" aria-hidden="true"></i>
                  </button>
                </template>
              </AppCard>
            </div>
          </div>
        </template>

        <!-- 收藏的应用集（别人的应用集） -->
        <template v-else>
          <div v-if="favCollections.length === 0" class="empty-state text-center py-5">
            <i class="bi bi-collection empty-icon d-block mb-2" aria-hidden="true"></i>
            <p class="mb-0">还没有收藏的应用集</p>
            <p class="small text-body-secondary mb-0">打开别人的应用集页面，点击 ♡ 即可收藏到账户</p>
          </div>
          <div v-else class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3">
            <div v-for="collection in favCollections" :key="collection.id" class="col">
              <div class="card collection-card h-100" role="button" tabindex="0" @click="goCollection(collection.id)" @keydown.enter="goCollection(collection.id)">
                <div class="card-body d-flex align-items-center gap-3">
                  <span class="collection-card__icon flex-shrink-0">
                    <AppSetIcon :icons="collection.icons || []" />
                  </span>
                  <div class="flex-grow-1 min-w-0">
                    <div class="fw-medium text-truncate">{{ collection.name }}</div>
                    <div class="text-body-secondary small text-truncate">
                      {{ collection.appCount }} 个应用 · by {{ collection.owner.displayName }}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn my-unfav"
                    title="取消收藏"
                    :aria-label="`取消收藏 ${collection.name}`"
                    @click.prevent.stop="onUnfavCollection(collection)"
                  >
                    <i class="bi bi-heart-fill" aria-hidden="true"></i>
                  </button>
                  <i class="bi bi-chevron-right text-body-secondary" aria-hidden="true"></i>
                </div>
              </div>
            </div>
          </div>
        </template>
      </template>
    </template>

    <!-- ===== 我的应用集 ===== -->
    <template v-else-if="tab === 'collections'">
      <div v-if="authState.ready && !authState.authenticated" class="empty-state text-center py-5">
        <i class="bi bi-collection empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-2">登录后即可创建和管理应用集</p>
        <button type="button" class="btn btn-outline-primary btn-sm" @click="onLogin">
          <i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>去登录
        </button>
      </div>

      <template v-else>
        <!-- 新建应用集：入口按钮，表单在模态框中 -->
        <div class="d-flex justify-content-end mb-3">
          <button type="button" class="btn btn-primary btn-sm" @click="openCreate">
            <i class="bi bi-plus-lg me-1" aria-hidden="true"></i>创建应用集
          </button>
        </div>

        <div v-if="collectionsError" class="empty-state text-center py-4">
          <i class="bi bi-exclamation-triangle empty-icon d-block mb-2" aria-hidden="true"></i>
          <p class="small mb-2">{{ collectionsError }}</p>
          <button type="button" class="btn btn-outline-primary btn-sm" @click="loadCollections">重试</button>
        </div>

        <!-- 应用集加载骨架：与应用集卡片同构（图标方块 + 名称 + 计数） -->
        <div v-else-if="collectionsLoading" class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3" aria-busy="true">
          <div v-for="n in 6" :key="n" class="col">
            <div class="card appset-skel h-100">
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

        <div v-else-if="collections.length === 0" class="empty-state text-center py-4">
          <i class="bi bi-collection empty-icon d-block mb-2" aria-hidden="true"></i>
          <p class="mb-0">还没有应用集，创建一个吧</p>
          <p class="small text-body-secondary mb-0">创建后可分享链接，其他用户可以收藏你的应用集</p>
          <button type="button" class="btn btn-outline-primary btn-sm mt-3" @click="openCreate">
            <i class="bi bi-plus-lg me-1" aria-hidden="true"></i>创建应用集
          </button>
        </div>

        <div v-else class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3">
          <div v-for="collection in collections" :key="collection.id" class="col">
            <div class="card collection-card h-100" role="button" tabindex="0" @click="goCollection(collection.id)" @keydown.enter="goCollection(collection.id)">
              <div class="card-body d-flex align-items-center gap-3">
                <span class="collection-card__icon flex-shrink-0">
                  <AppSetIcon :icons="collection.icons || []" />
                </span>
                <div class="flex-grow-1 min-w-0">
                  <div class="fw-medium text-truncate">{{ collection.name }}</div>
                  <div class="text-body-secondary small">{{ collection.appCount }} 个应用</div>
                </div>
                <i class="bi bi-chevron-right text-body-secondary" aria-hidden="true"></i>
              </div>
            </div>
          </div>
        </div>
      </template>
    </template>

    <!-- ===== 我的评论 ===== -->
    <template v-else-if="tab === 'comments'">
      <div v-if="authState.ready && !authState.authenticated" class="empty-state text-center py-5">
        <i class="bi bi-chat-left-text empty-icon d-block mb-2" aria-hidden="true"></i>
        <p class="mb-2">登录后即可查看你在全站发表的评论</p>
        <button type="button" class="btn btn-outline-primary btn-sm" @click="onLogin">
          <i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>去登录
        </button>
      </div>

      <template v-else>
        <!-- 加载骨架：评论行（头像位 + 两行文字） -->
        <div v-if="commentsLoading" class="card my-comments-card" aria-busy="true">
          <div v-for="n in 4" :key="n" class="comment-skel">
            <div class="app-skeleton comment-skel__avatar flex-shrink-0"></div>
            <div class="flex-grow-1">
              <div class="app-skeleton comment-skel__line" style="width: 70%"></div>
              <div class="app-skeleton comment-skel__line comment-skel__line--sm mt-1" style="width: 45%"></div>
            </div>
          </div>
          <span class="visually-hidden">加载中...</span>
        </div>

        <div v-else-if="commentsError" class="empty-state text-center py-4">
          <i class="bi bi-exclamation-triangle empty-icon d-block mb-2" aria-hidden="true"></i>
          <p class="small mb-2">{{ commentsError }}</p>
          <button type="button" class="btn btn-outline-primary btn-sm" @click="loadMyComments(true)">重试</button>
        </div>

        <div v-else-if="myComments.length === 0" class="empty-state text-center py-5">
          <i class="bi bi-chat-left-text empty-icon d-block mb-2" aria-hidden="true"></i>
          <p class="mb-0">还没有发表过评论</p>
          <p class="small text-body-secondary mb-0">在应用或应用集页面的评论区畅所欲言吧</p>
        </div>

        <template v-else>
          <div class="card my-comments-card">
            <button
              v-for="item in myComments"
              :key="item.id"
              type="button"
              class="my-comment"
              @click="openCommentTarget(item)"
            >
              <span class="my-comment__icon flex-shrink-0">
                <i class="bi" :class="item.targetType === 'collection' ? 'bi-collection' : item.targetType === 'app' ? 'bi-box-seam' : 'bi-file-text'" aria-hidden="true"></i>
              </span>
              <span class="my-comment__body">
                <span class="my-comment__content line-clamp-2">
                  <span v-if="item.parentId" class="text-body-secondary">回复：</span>{{ item.content }}
                </span>
                <span class="my-comment__meta small text-body-secondary">
                  评论于 {{ commentTargetLabel(item) }}
                  <span v-if="item.status !== 'visible'" class="badge rounded-pill fw-normal text-warning-emphasis bg-warning-subtle ms-1">已隐藏</span>
                  <span class="ms-auto">{{ timeAgo(item.createdAt) }}</span>
                </span>
              </span>
              <i class="bi bi-chevron-right my-comment__go text-body-secondary" aria-hidden="true"></i>
            </button>
          </div>

          <div v-if="hasMoreComments" class="d-flex justify-content-center py-2">
            <button type="button" class="btn btn-outline-primary btn-sm" :disabled="commentsLoadingMore" @click="loadMyComments(false)">
              <span v-if="commentsLoadingMore" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
              加载更多（{{ myComments.length }} / {{ commentsTotal }}）
            </button>
          </div>
          <p v-else-if="myComments.length > COMMENTS_PAGE_SIZE" class="text-center text-body-secondary small mb-0">
            已加载全部 {{ commentsTotal }} 条评论
          </p>
        </template>
      </template>
    </template>

    <!-- 创建应用集对话框：名称 + 说明 -->
    <AppModal v-model="createOpen" headline="创建应用集" icon="bi-plus-circle">
      <label class="form-label small fw-medium mb-1" for="coll-create-name">名称</label>
      <input
        id="coll-create-name"
        v-model="newName"
        type="text"
        class="form-control form-control-sm"
        maxlength="60"
        placeholder="应用集名称（最多 60 字，名称可以重复）"
        @keydown.enter="onCreate"
      />
      <label class="form-label small fw-medium mb-1 mt-3" for="coll-create-desc">说明</label>
      <textarea
        id="coll-create-desc"
        v-model="newDescription"
        class="form-control form-control-sm"
        rows="4"
        maxlength="500"
        placeholder="介绍一下这个应用集（可选，会展示在应用集页面）"
      ></textarea>
      <div class="text-body-secondary small text-end mt-1">{{ newDescription.length }} / 500</div>

      <template #footer>
        <button type="button" class="btn btn-outline-secondary" :disabled="creating" @click="createOpen = false">取消</button>
        <button type="button" class="btn btn-primary" :disabled="creating || !newName.trim()" @click="onCreate">
          <span v-if="creating" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
          创建
        </button>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
.my-title-icon {
  color: var(--app-primary);
  font-size: 1rem;
}

.my-user-card {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

.my-avatar {
  width: 3.25rem;
  height: 3.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 50%;
  overflow: hidden;
  font-size: 2rem;
  color: var(--bs-secondary-color);
}

.my-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 账号头像（跟随 Jumbotron 账号资料；点击更换） */
.account-avatar {
  width: 3.25rem;
  height: 3.25rem;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

.account-avatar-placeholder {
  font-size: 3.25rem;
  line-height: 1;
  color: var(--bs-secondary-color);
}

/* 头像编辑按钮（相机角标提示可更换） */
.avatar-edit-btn {
  position: relative;
  padding: 0;
  border: 0;
  background: none;
  width: 3.25rem;
  height: 3.25rem;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.avatar-edit-btn:disabled {
  cursor: default;
}
.avatar-cam {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--bs-primary);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  box-shadow: 0 0 0 2px var(--bs-body-bg);
}

/* 昵称原位编辑：铅笔图标默认低调显示，悬浮/聚焦时提亮；输入框窄宽不挤占头部 */
.name-edit-btn {
  font-size: 0.875rem;
  line-height: 1;
  opacity: 0.55;
  transition: opacity 0.15s ease-in-out, color 0.15s ease-in-out;
}

.name-edit-btn:hover,
.name-edit-btn:focus-visible {
  opacity: 1;
  color: var(--app-primary);
}

.name-edit-input {
  max-width: 12rem;
}

.min-w-0 {
  min-width: 0;
}

/* 主 / 子页签：与分类侧栏同一套 nav-pills 观感 */
.my-tabs {
  gap: 0.5rem;
}

.my-tabs .nav-link {
  display: inline-flex;
  cursor: pointer;
}

.my-tabs--sub .nav-link {
  padding: 0.25rem 0.75rem;
  font-size: 0.875rem;
}

.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 2.5rem;
  opacity: 0.4;
}

/* 应用集加载骨架：与 collection-card 同构（图标方块 2.75rem + 两行文字） */
.appset-skel {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

.appset-skel__icon {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.75rem;
}

.appset-skel__line {
  height: 1rem;
}

.appset-skel__sub {
  height: 0.8rem;
}

/* 我的评论列表：单卡片分行的可点击评论行 */
.my-comments-card {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
  overflow: hidden;
}

.my-comment {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.75rem 1rem;
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--bs-border-color);
  text-align: left;
  color: inherit;
  transition: background-color 0.15s ease-in-out;
}

.my-comment:last-child {
  border-bottom: 0;
}

.my-comment:hover {
  background: var(--bs-tertiary-bg);
}

.my-comment__icon {
  width: 2.25rem;
  height: 2.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 0.5rem;
  color: var(--app-primary);
  font-size: 1rem;
}

.my-comment__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.my-comment__content {
  font-size: 0.9375rem;
  line-height: 1.45;
}

.my-comment__meta {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.my-comment__go {
  flex-shrink: 0;
  font-size: 1rem;
}

/* 评论加载骨架行 */
.comment-skel {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--bs-border-color);
}

.comment-skel:last-child {
  border-bottom: 0;
}

.comment-skel__avatar {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 0.5rem;
}

.comment-skel__line {
  height: 0.9375rem;
}

.comment-skel__line--sm {
  height: 0.75rem;
}

/* 应用集卡片：与 AppCard 同款质感 */
.collection-card {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
  cursor: pointer;
  text-decoration: none;
  color: inherit;
  transition: background-color 0.15s ease-in-out;
}

.collection-card:hover {
  background-color: var(--bs-tertiary-bg);
}

.collection-card__icon {
  width: 2.75rem;
  height: 2.75rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 0.75rem;
  color: var(--app-primary);
  font-size: 1.25rem;
}

/* 收藏列表上的取消收藏按钮（AppCard 备用操作位 / 应用集卡片内） */
.my-unfav {
  width: 1.75rem;
  height: 1.75rem;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #e6397e;
  font-size: 0.9375rem;
  line-height: 1;
  opacity: 0.75;
  flex-shrink: 0;
}

.my-unfav:hover {
  opacity: 1;
  background: var(--bs-tertiary-bg);
}
</style>
