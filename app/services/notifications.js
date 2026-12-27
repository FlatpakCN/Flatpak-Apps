/**
 * 通知服务（评论回复 / @提及）
 * 鉴权复用跨站会话 Cookie；未登录时静默返回空数据，不报错。
 */
import { ref, watch } from 'vue';
import { authState } from './jumbotron.js';
import config, { resolveApiBase } from './config.js';

/** 后端 API 地址 */
function apiBase() {
  return (resolveApiBase() || '').replace(/\/+$/, '');
}

/** 未读数（顶栏铃铛红点） */
export const unreadCount = ref(0);

/** 通知列表（下拉面板展示最近若干条） */
export const notifications = ref([]);

/** 是否已成功拉取过列表（区分空态与未加载） */
export const notificationsLoaded = ref(false);
let unreadRevision = 0;

/** 拉取未读数（未登录置 0，静默失败） */
export async function fetchUnreadCount() {
  if (!authState.value.authenticated) {
    unreadCount.value = 0;
    return;
  }
  const revision = ++unreadRevision;
  try {
    const res = await fetch(`${apiBase()}/api/v2/notifications/unread-count`, {
      credentials: 'include',
    });
    const json = await res.json();
    if (json?.code === 0 && revision === unreadRevision) {
      unreadCount.value = json.data?.unreadCount || 0;
    }
  } catch {
    // 静默
  }
}

/** 拉取通知列表（默认最近 10 条），同时刷新未读数 */
export async function fetchNotifications() {
  if (!authState.value.authenticated) {
    notifications.value = [];
    unreadCount.value = 0;
    return;
  }
  const revision = ++unreadRevision;
  try {
    const res = await fetch(`${apiBase()}/api/v2/notifications?page=1&pageSize=10`, {
      credentials: 'include',
    });
    const json = await res.json();
    if (json?.code === 0 && revision === unreadRevision) {
      notifications.value = json.data?.list || [];
      unreadCount.value = json.data?.unreadCount || 0;
      notificationsLoaded.value = true;
    }
  } catch {
    // 静默
  }
}

/**
 * 标记已读：传 ids 数组按条标记，或 all: true 全部标记
 * 成功后本地同步状态（避免再拉一次列表）
 */
export async function markNotificationsRead({ ids = null, all = false } = {}) {
  const userId = authState.value.user?.id;
  try {
    const res = await fetch(`${apiBase()}/api/v2/notifications/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(all ? { all: true } : { ids }),
    });
    const json = await res.json();
    if (json?.code !== 0 || userId !== authState.value.user?.id) return;
    ++unreadRevision;
    if (all) {
      notifications.value = notifications.value.map((n) => ({ ...n, isRead: true }));
      unreadCount.value = 0;
    } else if (Array.isArray(ids) && ids.length > 0) {
      const set = new Set(ids);
      let changed = 0;
      notifications.value = notifications.value.map((n) => {
        if (set.has(n.id) && !n.isRead) {
          changed += 1;
          return { ...n, isRead: true };
        }
        return n;
      });
      unreadCount.value = Math.max(0, unreadCount.value - changed);
    }
  } catch {
    // 静默
  }
}

// 登出时清空本地通知状态（仅客户端；SSR 无用户会话）
if (import.meta.client) {
  watch(
    () => authState.value.authenticated ? authState.value.user?.id : null,
    () => {
      ++unreadRevision;
      unreadCount.value = 0;
      notifications.value = [];
      notificationsLoaded.value = false;
    }
  );
}
