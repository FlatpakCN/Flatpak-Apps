<script setup>
/**
 * 我的页面：用户信息 + Tabs（收藏 / 应用集 / 我的评论）
 *
 * - 收藏（账户级，需登录）：细分「应用」与「应用集（收藏别人的应用集）」两个子页签；
 * - 应用集：我创建的应用合集，点击进入独立页 /collections/:id（可分享、可被他人收藏）；
 * - 我的评论：我在全站（应用 / 应用集 / 发行版 / 文档）发过的评论，可跳回原处。
 * 状态同步到 URL（?tab= / ?type=），刷新与前进后退可用。
 */
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppCard from './AppCard.vue';
import AppSetCard from './AppSetCard.vue';
import CatalogSegments from './CatalogSegments.vue';
import AppCardSkeleton from './AppCardSkeleton.vue';
import AppModal from './AppModal.vue';
import LatticeGrid from './LatticeGrid.vue';
import { authState, signIn, signOut, accountCenter } from '../services/jumbotron.js';
import { snackbar } from '../services/toast.js';
import AppIcon from './AppIcon.vue';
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
const userId = computed(() => isLoggedIn.value ? user.value?.id : null);

// ===== Tabs（同步到 URL）=====
const tabs = [
  { value: 'favorites', label: '收藏', icon: 'bi-heart' },
  { value: 'collections', label: '我的应用集', icon: 'bi-collection' },
  { value: 'comments', label: '我的评论', icon: 'bi-chat-left-text' },
];
const tab = computed(() => tabs.find(item => item.value === route.query.tab)?.value || 'favorites');
const favType = computed(() => route.query.type === 'collection' ? 'collection' : 'app');
const tabItems = computed(() => tabs.map(item => ({
  ...item,
  to: { name: 'me', query: { ...route.query, tab: item.value === 'favorites' ? undefined : item.value } },
})));
const favoriteTypes = computed(() => [
  {
    value: 'app',
    label: favoritesPending.value ? '应用' : `应用 ${favApps.value.length}`,
    to: { name: 'me', query: { ...route.query, type: undefined } },
  },
  {
    value: 'collection',
    label: favoritesPending.value ? '应用集' : `应用集 ${favCollections.value.length}`,
    to: { name: 'me', query: { ...route.query, type: 'collection' } },
  },
]);

// ===== 收藏列表（账户级）=====
const favApps = ref([]);
const favCollections = ref([]);
const favLoading = ref(false);
const favoritesPending = computed(() => !authState.value.ready || favLoading.value);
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

watch(userId, (id) => {
  if (id != null) loadFavorites();
}, { immediate: true });

watch([userId, tab], ([id, activeTab]) => {
  if (id == null) return;
  if (activeTab === 'collections') loadCollections();
  if (activeTab === 'comments') loadMyComments(true);
}, { immediate: true });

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

onMounted(() => {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('auth_error')) return;
  url.searchParams.delete('auth_error');
  window.history.replaceState(window.history.state, '', url.href);
  snackbar({ message: '登录未完成，请重新从 FlatpakCN 发起登录', placement: 'bottom' });
});

</script>

<template>
  <div class="my-page app-page">
    <header class="fp-page-head">
      <div>
        <h1>我的</h1>
        <p>管理收藏、应用集与评论，登录后同步到账户。</p>
      </div>
    </header>
    <section class="card my-user-card fp-lattice" aria-label="账户" :aria-busy="!authState.ready || undefined">

      <div class="card-body">
        <div class="d-flex align-items-center gap-3">
          <!-- 已登录：头像、昵称和退出登录 -->
          <template v-if="authState.ready && authState.authenticated">
            <span class="my-avatar flex-shrink-0">
              <img v-if="user?.avatar" :src="user.avatar" alt="" class="account-avatar" referrerpolicy="no-referrer" />
              <AppIcon name="person-circle" v-else class="account-avatar-placeholder" aria-hidden="true" />
            </span>
            <div class="flex-grow-1 min-w-0">
              <h2 class="h5 mb-1 text-truncate">{{ displayName }}</h2>
            </div>
            <button
              type="button"
              class="btn btn-sm btn-outline-danger flex-shrink-0"
              :disabled="signOutBusy"
              @click="onSignOut"
            >
              <span v-if="signOutBusy" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
              <AppIcon name="box-arrow-right" v-else class="me-1" aria-hidden="true" />退出登录
            </button>
          </template>

          <!-- 未登录：登录引导 -->
          <template v-else-if="authState.ready">
            <span class="my-avatar flex-shrink-0">
              <AppIcon name="person-circle" aria-hidden="true" />
            </span>
            <div class="flex-grow-1 min-w-0">
              <h2 class="h5 mb-1">登录账户</h2>
              <p class="text-body-secondary small mb-2">登录后可以收藏应用与应用集，云端同步到账户</p>
              <button type="button" class="btn btn-primary btn-sm" @click="onLogin">
                <AppIcon name="box-arrow-in-right" class="me-1" aria-hidden="true" />登录/注册
              </button>
            </div>
          </template>

          <template v-else>
            <span class="my-avatar app-skeleton flex-shrink-0" aria-hidden="true"></span>
            <div class="flex-grow-1 min-w-0 account-skeleton" aria-hidden="true">
              <span class="app-skeleton account-skeleton__name"></span>
              <span class="app-skeleton account-skeleton__summary"></span>
              <span class="app-skeleton account-skeleton__summary account-skeleton__summary--short"></span>
              <span class="app-skeleton account-skeleton__action"></span>
            </div>
            <span class="visually-hidden" role="status">正在检测登录状态</span>
          </template>
        </div>

        <!-- 账户管理（登录后显示）：密码等安全设置由 Jumbotron 账户中心托管 -->
        <div v-if="authState.ready && authState.authenticated" class="mt-3 pt-3 border-top d-flex flex-wrap align-items-center gap-2">
          <div class="flex-grow-1 text-body-secondary small">
            在 Jumbotron 账号中心修改昵称、头像和密码。资料在下次登录时同步。
          </div>
          <a :href="accountCenter" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-secondary flex-shrink-0">
            <AppIcon name="person-gear" class="me-1" aria-hidden="true" />账户管理
          </a>
        </div>
      </div>
    </section>

    <CatalogSegments :items="tabItems" :selected="tab" label="个人中心" />

    <!-- ===== 收藏：应用 / 应用集 ===== -->
    <template v-if="tab === 'favorites'">
      <div v-if="authState.ready && !authState.authenticated" class="empty-state fp-empty fp-lattice">
        <AppIcon name="heart" class="empty-icon d-block mb-2" aria-hidden="true" />
        <p class="mb-2">登录后可以在这里查看收藏</p>
        <button type="button" class="btn btn-outline-primary btn-sm" @click="onLogin">
          <AppIcon name="box-arrow-in-right" class="me-1" aria-hidden="true" />去登录
        </button>
      </div>

      <template v-else>
        <CatalogSegments :items="favoriteTypes" :selected="favType" label="收藏类型" />

        <!-- 收藏加载骨架：按子页签区分（应用卡片 / 应用集卡片） -->
        <div v-if="favoritesPending && favType === 'app'" class="catalog-grid-wrap">
          <AppCardSkeleton :count="Math.min(favApps.length || 6, 6)" />
        </div>
        <div v-else-if="favoritesPending" class="collection-grid fp-lattice fp-lattice--cells" aria-busy="true">
          <AppSetCard v-for="n in Math.min(favCollections.length || 3, 6)" :key="n" class="fp-cell" />
          <span class="visually-hidden" role="status">正在加载收藏的应用集</span>
        </div>

        <div v-else-if="favError" class="empty-state text-center py-4">
          <AppIcon name="exclamation-triangle" class="empty-icon d-block mb-2" aria-hidden="true" />
          <p class="small mb-2">{{ favError }}</p>
          <button type="button" class="btn btn-outline-primary btn-sm" @click="loadFavorites">重试</button>
        </div>

        <!-- 收藏的应用 -->
        <template v-else-if="favType === 'app'">
          <div v-if="favApps.length === 0" class="empty-state fp-empty fp-lattice">
            <AppIcon name="heart" class="empty-icon d-block mb-2" aria-hidden="true" />
            <p class="mb-0">还没有收藏的应用</p>
            <p class="small text-body-secondary mb-0">在应用详情页点击 ♡ 即可收藏</p>
            <router-link to="/search" class="btn btn-outline-primary btn-sm mt-3">
              <AppIcon name="search" class="me-1" aria-hidden="true" />去发现应用
            </router-link>
          </div>
          <div v-else class="catalog-grid-wrap">
            <LatticeGrid class="app-grid fp-lattice fp-lattice--cells" :items="favApps.length">
              <AppCard
                v-for="app in favApps"
                :key="app.app_id"
                class="fp-cell"
                :icon="app.icon || ''"
                :title="app.name"
                :desc="app.summary"
                :app-id="app.app_id"
                :recommended="!!app.is_recommended"
                :developer="app.developer_name || ''"
              >
                <template #action>
                  <button
                    type="button"
                    class="btn my-unfav"
                    title="取消收藏"
                    :aria-label="`取消收藏 ${app.name}`"
                    @click.prevent.stop="onUnfavApp(app)"
                  >
                    <AppIcon name="heart-fill" aria-hidden="true" />
                  </button>
                </template>
              </AppCard>
            </LatticeGrid>
          </div>
        </template>

        <!-- 收藏的应用集（别人的应用集） -->
        <template v-else>
          <div v-if="favCollections.length === 0" class="empty-state fp-empty fp-lattice">
            <AppIcon name="collection" class="empty-icon d-block mb-2" aria-hidden="true" />
            <p class="mb-0">还没有收藏的应用集</p>
            <p class="small text-body-secondary mb-0">打开别人的应用集页面，点击 ♡ 即可收藏到账户</p>
          </div>
          <LatticeGrid v-else class="collection-grid fp-lattice fp-lattice--cells" :items="favCollections.length">
            <AppSetCard
              v-for="collection in favCollections"
              :key="collection.id"
              :collection="collection"
              class="fp-cell"
            >
              <template #action>
                <button
                  type="button"
                  class="btn my-unfav"
                  title="取消收藏"
                  :aria-label="`取消收藏 ${collection.name}`"
                  @click="onUnfavCollection(collection)"
                >
                  <AppIcon name="heart-fill" aria-hidden="true" />
                </button>
              </template>
            </AppSetCard>
          </LatticeGrid>
        </template>
      </template>
    </template>

    <!-- ===== 我的应用集 ===== -->
    <template v-else-if="tab === 'collections'">
      <div v-if="authState.ready && !authState.authenticated" class="empty-state fp-empty fp-lattice">
        <AppIcon name="collection" class="empty-icon d-block mb-2" aria-hidden="true" />
        <p class="mb-2">登录后即可创建和管理应用集</p>
        <button type="button" class="btn btn-outline-primary btn-sm" @click="onLogin">
          <AppIcon name="box-arrow-in-right" class="me-1" aria-hidden="true" />去登录
        </button>
      </div>

      <template v-else>
        <!-- 新建应用集：入口按钮，表单在模态框中 -->
        <div class="d-flex justify-content-end mb-3">
          <button type="button" class="btn btn-primary btn-sm" @click="openCreate">
            <AppIcon name="plus-lg" class="me-1" aria-hidden="true" />创建应用集
          </button>
        </div>

        <div v-if="collectionsError" class="empty-state text-center py-4">
          <AppIcon name="exclamation-triangle" class="empty-icon d-block mb-2" aria-hidden="true" />
          <p class="small mb-2">{{ collectionsError }}</p>
          <button type="button" class="btn btn-outline-primary btn-sm" @click="loadCollections">重试</button>
        </div>

        <!-- 应用集加载骨架：与应用集卡片同构（图标方块 + 名称 + 计数） -->
        <div v-else-if="!authState.ready || collectionsLoading" class="collection-grid fp-lattice fp-lattice--cells" aria-busy="true">
          <AppSetCard v-for="n in Math.min(collections.length || 3, 6)" :key="n" class="fp-cell" />
          <span class="visually-hidden" role="status">正在加载我的应用集</span>
        </div>

        <div v-else-if="collections.length === 0" class="empty-state text-center py-4">
          <AppIcon name="collection" class="empty-icon d-block mb-2" aria-hidden="true" />
          <p class="mb-0">还没有应用集，创建一个吧</p>
          <p class="small text-body-secondary mb-0">创建后可分享链接，其他用户可以收藏你的应用集</p>
          <button type="button" class="btn btn-outline-primary btn-sm mt-3" @click="openCreate">
            <AppIcon name="plus-lg" class="me-1" aria-hidden="true" />创建应用集
          </button>
        </div>

        <LatticeGrid v-else class="collection-grid fp-lattice fp-lattice--cells" :items="collections.length">
          <AppSetCard
            v-for="collection in collections"
            :key="collection.id"
            :collection="collection"
            class="fp-cell"
          />
        </LatticeGrid>
      </template>
    </template>

    <!-- ===== 我的评论 ===== -->
    <template v-else-if="tab === 'comments'">
      <div v-if="authState.ready && !authState.authenticated" class="empty-state fp-empty fp-lattice">
        <AppIcon name="chat-left-text" class="empty-icon d-block mb-2" aria-hidden="true" />
        <p class="mb-2">登录后即可查看你在全站发表的评论</p>
        <button type="button" class="btn btn-outline-primary btn-sm" @click="onLogin">
          <AppIcon name="box-arrow-in-right" class="me-1" aria-hidden="true" />去登录
        </button>
      </div>

      <template v-else>
        <div v-if="!authState.ready || commentsLoading" class="card my-comments-card" aria-busy="true">
          <div v-for="n in Math.min(myComments.length || 4, 4)" :key="n" class="my-comment" aria-hidden="true">
            <span class="my-comment__icon app-skeleton flex-shrink-0"></span>
            <span class="my-comment__body">
              <span class="my-comment__content"><span class="app-skeleton comment-skel__line"></span></span>
              <span class="my-comment__meta small">
                <span class="app-skeleton comment-skel__target"></span>
                <span class="app-skeleton comment-skel__time"></span>
              </span>
            </span>
            <span class="app-skeleton comment-skel__go"></span>
          </div>
          <span class="visually-hidden" role="status">正在加载我的评论</span>
        </div>

        <div v-else-if="commentsError" class="empty-state text-center py-4">
          <AppIcon name="exclamation-triangle" class="empty-icon d-block mb-2" aria-hidden="true" />
          <p class="small mb-2">{{ commentsError }}</p>
          <button type="button" class="btn btn-outline-primary btn-sm" @click="loadMyComments(true)">重试</button>
        </div>

        <div v-else-if="myComments.length === 0" class="empty-state fp-empty fp-lattice">
          <AppIcon name="chat-left-text" class="empty-icon d-block mb-2" aria-hidden="true" />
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
                <AppIcon :name="item.targetType === 'collection' ? 'bi-collection' : item.targetType === 'app' ? 'bi-box-seam' : 'bi-file-text'" />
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
              <AppIcon name="chevron-right" class="my-comment__go text-body-secondary" aria-hidden="true" />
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
.my-page {
  gap: var(--fp-space-4);
}

.my-user-card {
  border: 0;
  border-radius: 0;
}

.my-user-card .card-body {
  padding: var(--fp-space-4);
}

.my-avatar {
  width: 3.25rem;
  height: 3.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--bs-secondary-bg);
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

.account-skeleton {
  display: grid;
  min-height: 5.5rem;
  align-content: center;
  justify-items: start;
  gap: var(--fp-space-1);
}

.account-skeleton__name {
  width: min(55%, 8rem);
  height: 1.25rem;
}

.account-skeleton__summary {
  width: min(82%, 19rem);
  height: 0.875rem;
}

.account-skeleton__summary--short {
  display: none;
}

@media (max-width: 575.98px) {
  .account-skeleton {
    min-height: 6.75rem;
  }

  .account-skeleton__summary--short {
    display: block;
    width: 52%;
  }
}

.account-skeleton__action {
  width: 5.75rem;
  height: 1.9375rem;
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


.min-w-0 {
  min-width: 0;
}

.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 2.5rem;
  opacity: 0.4;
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
  background-color: var(--bs-secondary-bg);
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

.comment-skel__line {
  display: inline-block;
  width: min(70%, 23rem);
  height: 0.9375rem;
  vertical-align: middle;
}

.comment-skel__target {
  width: min(45%, 11rem);
  height: 0.75rem;
}

.comment-skel__time {
  width: 2.75rem;
  height: 0.625rem;
  margin-inline-start: auto;
}

.comment-skel__go {
  flex: none;
  width: 1rem;
  height: 0.625rem;
}

.my-comment[aria-hidden] .my-comment__meta {
  min-height: 1.5em;
}

/* 收藏列表上的取消收藏按钮（AppCard / AppSetCard 备用操作位） */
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
  color: var(--fp-accent);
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
