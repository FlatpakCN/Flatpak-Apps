/**
 * FlatpakCN 服务访问凭证
 *
 * 0.3 起服务除 /api/health、/api/version 外所有接口都要求 Bearer 凭证。
 * 凭证由服务首次启动时生成（安装脚本默认 /var/lib/flatpakcn/token），
 * 浏览器无法读取本机文件，需要用户粘贴一次并保存在 localStorage。
 */
import { reactive } from 'vue';
import { DEFAULT_RUNTIME_API_BASE } from './config.js';

const TOKEN_KEY = 'runtime_token';
export const RUNTIME_CREDENTIALS_ID = 'runtime-credentials';
export const RUNTIME_CREDENTIALS_ROUTE = `/manage/settings#${RUNTIME_CREDENTIALS_ID}`;

/** 全局凭证状态：unknown（未检测）/ ok / missing（未配置）/ invalid（已配置但无效） */
export const authState = reactive({
  status: 'unknown',
  checked: false,
});

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** 与服务地址保持一致：优先读取用户在设置页配置的地址 */
export function getRuntimeBase() {
  return storageGet('runtime_api_base') || DEFAULT_RUNTIME_API_BASE;
}

let temporaryToken;
export function getRuntimeToken() {
  if (temporaryToken?.base === getRuntimeBase()) return temporaryToken.value;
  return (storageGet(TOKEN_KEY) || '').trim();
}

export function setRuntimeToken(token) {
  const value = (token || '').trim();
  try {
    if (!import.meta.client) return false;
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
    temporaryToken = undefined;
    return true;
  } catch {
    temporaryToken = { base: getRuntimeBase(), value };
    return false;
  }
}

export function hasRuntimeToken() {
  return !!getRuntimeToken();
}

export function authHeaders(token = getRuntimeToken()) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function markAuthOk() {
  authState.status = 'ok';
  authState.checked = true;
}

export function markAuthUnknown() {
  authState.status = 'unknown';
  authState.checked = false;
}

/**
 * 请求被 401 拒绝时调用：有凭证说明凭证失效，没有凭证说明服务要求认证
 */
export function markAuthUnauthorized() {
  authState.status = getRuntimeToken() ? 'invalid' : 'missing';
  authState.checked = true;
}

/**
 * 用受保护接口探测凭证是否可用（/api/tasks 仅读取任务列表，开销很小）
 * @param {string} [token] - 指定要验证的凭证（设置页保存前验证），缺省用已保存凭证
 * @returns {Promise<'ok'|'missing'|'invalid'|'unknown'>}
 */
export async function probeRuntimeAuth(token, { timeoutMs = 8000 } = {}) {
  const useStored = token === undefined;
  const presented = useStored ? getRuntimeToken() : (token || '').trim();
  const base = getRuntimeBase().replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/api/tasks?limit=1`, {
      headers: { Accept: 'application/json', ...authHeaders(presented) },
      signal: controller.signal,
    });
    let body = null;
    try { body = await res.json(); } catch { /* 非 JSON 响应 */ }
    if (res.ok && body?.success) {
      if (useStored) markAuthOk();
      return 'ok';
    }
    if (res.status === 401) {
      const result = presented ? 'invalid' : 'missing';
      if (useStored) markAuthUnauthorized();
      return result;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 拼接 WebSocket 地址：浏览器 WS 无法设置 Authorization 头，
 * 服务端支持 ?token= 作为唯一降级通道
 */
export function buildRuntimeWsUrl(path) {
  const base = getRuntimeBase().replace(/^http/, 'ws').replace(/\/+$/, '');
  const url = `${base}${path.startsWith('/') ? '' : '/'}${path}`;
  const token = getRuntimeToken();
  if (!token) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}
