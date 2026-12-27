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

let generation = 0;
let pending;
const mutations = new Set();

export function loadFavoritesData() {
  if (pending) return pending;
  const current = generation;
  const task = Promise.all([fetchUserFavorites('app'), fetchUserFavorites('collection')])
    .then(([apps, collections]) => {
      if (current !== generation) return null;
      favAppIds.value = new Set((apps.list || []).map(item => item.app_id));
      favCollectionIds.value = new Set((collections.list || []).map(item => item.id));
      return [apps, collections];
    }).finally(() => {
      if (pending === task) pending = undefined;
    });
  pending = task;
  return task;
}

if (import.meta.client) {
  watch(
    () => authState.value.authenticated ? authState.value.user?.id : null,
    id => {
      generation++;
      pending = undefined;
      mutations.clear();
      favAppIds.value = favCollectionIds.value = null;
      if (id != null) loadFavoritesData().catch(() => {}); // 点击收藏时可重试
    },
    { immediate: true, flush: 'sync' },
  );
}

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


async function changeFavorite(type, id, removeOnly = false) {
  if (!id || !requireLogin()) return null;
  const current = generation;
  const key = type + ':' + id;
  if (mutations.has(key)) return null;
  mutations.add(key);
  const ids = type === 'app' ? favAppIds : favCollectionIds;
  let had;
  try {
    if (!ids.value || pending) await loadFavoritesData();
    if (generation !== current) return null;
    had = ids.value.has(id);
    const removing = removeOnly || had;
    if (removing) ids.value.delete(id);
    else ids.value.add(id);
    if (removing) await removeUserFavorite(type, id);
    else await addUserFavorite(type, id);
    if (generation !== current) return null;
    if (removing) ids.value.delete(id);
    else ids.value.add(id);
    return !removing;
  } catch (e) {
    if (generation === current) {
      if (had === true) ids.value.add(id);
      if (had === false) ids.value.delete(id);
      snackbar({ message: e.message || '操作失败', placement: 'bottom' });
    }
    return null;
  } finally {
    if (generation === current) mutations.delete(key);
  }
}

export const toggleAppFavorite = app => changeFavorite('app', app?.id);
export const toggleCollectionFavorite = id => changeFavorite('collection', id);
export const unfavorite = (type, id) => changeFavorite(type, id, true);
