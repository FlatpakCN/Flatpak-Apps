/**
 * 账户收藏（收藏应用 / 收藏别人的应用集）—— 线上保存，需登录
 *
 * 登录后拉取两类收藏的 id 集合供卡片心形按钮同步显示；
 * 切换采用乐观更新（失败回滚并提示），登录态变化时自动加载 / 清空。
 * 应用内所有心形按钮与「我的」页面共用这一份状态。
 */
import { ref, computed, watch } from 'vue';
import { authState } from './jumbotron.js';
import { fetchUserFavorites, addUserFavorite, removeUserFavorite } from './api.js';
import { snackbar } from './toast.js';

/** Set<string> | null（null = 未加载 / 未登录） */
const favAppIds = ref(null);
const favCollectionIds = ref(null);
const loading = ref(false);

async function loadAll() {
  if (loading.value) return;
  loading.value = true;
  try {
    const [apps, collections] = await Promise.all([
      fetchUserFavorites('app'),
      fetchUserFavorites('collection'),
    ]);
    favAppIds.value = new Set((apps.list || []).map((item) => item.app_id));
    favCollectionIds.value = new Set((collections.list || []).map((item) => item.id));
  } catch {
    // 拉取失败按空集合处理（心形显示未收藏状态，切换时会重新走接口）
    favAppIds.value = favAppIds.value || new Set();
    favCollectionIds.value = favCollectionIds.value || new Set();
  } finally {
    loading.value = false;
  }
}

// 登录态变化：已登录加载收藏，登出清空
watch(
  () => [authState.value.ready, authState.value.authenticated],
  ([ready, authenticated]) => {
    if (ready && authenticated) loadAll();
    else {
      favAppIds.value = null;
      favCollectionIds.value = null;
    }
  },
  { immediate: true },
);

/** 收藏数据是否就绪（已登录且已加载），用于「我的」页等待状态 */
export const favoritesReady = computed(
  () => authState.value.ready && authState.value.authenticated && !!favAppIds.value,
);

export function isAppFavorite(id) {
  return !!id && !!favAppIds.value?.has(id);
}

export function isCollectionFavorite(id) {
  return !!id && !!favCollectionIds.value?.has(id);
}

/** 未登录时给出提示，返回 null 便于调用方区分「未执行」 */
function requireLogin() {
  if (authState.value.ready && authState.value.authenticated) return true;
  snackbar({ message: '登录后即可收藏', placement: 'bottom' });
  return false;
}

/**
 * 收藏 / 取消收藏应用（乐观更新，失败回滚）
 * @returns {Promise<boolean|null>} true=已收藏 false=已取消 null=未执行
 */
export async function toggleAppFavorite(app) {
  if (!requireLogin()) return null;
  const id = app?.id;
  if (!id) return null;
  const had = isAppFavorite(id);
  if (had) favAppIds.value.delete(id);
  else favAppIds.value.add(id);
  try {
    if (had) await removeUserFavorite('app', id);
    else await addUserFavorite('app', id);
    return !had;
  } catch (e) {
    if (had) favAppIds.value.add(id);
    else favAppIds.value.delete(id);
    snackbar({ message: e.message || '操作失败', placement: 'bottom' });
    return null;
  }
}

/**
 * 收藏 / 取消收藏应用集（乐观更新，失败回滚）
 * @returns {Promise<boolean|null>} true=已收藏 false=已取消 null=未执行
 */
export async function toggleCollectionFavorite(collectionId) {
  if (!requireLogin()) return null;
  const id = collectionId;
  if (!id) return null;
  const had = isCollectionFavorite(id);
  if (had) favCollectionIds.value.delete(id);
  else favCollectionIds.value.add(id);
  try {
    if (had) await removeUserFavorite('collection', id);
    else await addUserFavorite('collection', id);
    return !had;
  } catch (e) {
    if (had) favCollectionIds.value.add(id);
    else favCollectionIds.value.delete(id);
    snackbar({ message: e.message || '操作失败', placement: 'bottom' });
    return null;
  }
}
