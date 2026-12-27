import { ref } from 'vue';
import config, { resolveApiBase } from './config.js';
import { snackbar } from './toast.js';
import { JUMBOTRON_ACCOUNT_URL } from './env.js';

export const authState = ref({ ready: false, authenticated: false, user: null, loginAvailable: false });
export const accountCenter = JUMBOTRON_ACCOUNT_URL || 'https://auth.jumbotron.cn/';

let revision = 0;
let pending;

function authURL(route) {
  const base = resolveApiBase().replace(/\/+$/, '');
  const api = base.endsWith('/api/v2') ? base : base + '/api/v2';
  return api + '/auth/' + route;
}

async function session(method = 'GET') {
  const res = await fetch(authURL('session'), { method, credentials: 'include' });
  const result = await res.json().catch(() => null);
  if (!res.ok || result?.code !== 0) throw new Error(result?.message || '账号服务暂不可用');
  return result.data;
}

export function refreshAuth() {
  if (pending) return pending;
  const sequence = revision;
  const task = session().then(({ authenticated, user, loginAvailable }) => {
    if (sequence === revision) {
      authState.value = {
        ready: true,
        authenticated,
        loginAvailable: loginAvailable === true,
        user: authenticated && user ? { ...user, name: user.displayName, picture: user.avatar } : null,
      };
    }
  }).catch(() => {
    if (sequence === revision) authState.value = { ...authState.value, ready: true };
  }).finally(() => {
    if (pending === task) pending = undefined;
  });
  pending = task;
  return task;
}

export async function ensureBackendSession() {
  await refreshAuth();
  return authState.value.authenticated;
}

export async function signIn() {
  if (!import.meta.client) return;
  const returnTo = window.location.pathname + window.location.search + window.location.hash;
  if (!authState.value.loginAvailable) await refreshAuth();
  if (!authState.value.loginAvailable) {
    snackbar({ message: '账号登录暂不可用，请稍后再试', placement: 'bottom' });
    return;
  }
  const url = new URL(authURL('start'), window.location.origin);
  url.searchParams.set('returnTo', returnTo);
  window.location.assign(url.href);
}

export async function signOut() {
  ++revision;
  pending = undefined;
  await session('DELETE');
  ++revision;
  pending = undefined;
  authState.value = { ...authState.value, ready: true, authenticated: false, user: null };
}
// 初始会话刷新由默认布局在客户端挂载后触发，避免在 hydration 完成前修改 authState 导致页面文本不一致
