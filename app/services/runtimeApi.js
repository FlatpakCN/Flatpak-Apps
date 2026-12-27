/**
 * FlatpakCN 服务 API 服务模块
 * 封装与 flatpakcn-runtime 后端的所有通信
 *
 * 运行时服务默认地址：http://127.0.0.1:52013
 * 可在管理页面设置中修改
 */

import {
  authHeaders,
  getRuntimeBase,
  markAuthUnauthorized,
} from './runtimeAuth.js';

/**
 * 获取运行时服务的 base URL
 * 优先使用 localStorage 中设置的 runtime API 地址，否则回退到 http://127.0.0.1:52013
 */
function getBase() {
  return getRuntimeBase();
}

/**
 * 保存运行时 API 地址
 */
export function setRuntimeBase(url) {
  if (typeof localStorage !== 'undefined') localStorage.setItem('runtime_api_base', url.replace(/\/+$/, ''));
}

/**
 * 统一请求封装
 */
async function runtimeFetch(path, options = {}) {
  const base = getBase().replace(/\/+$/, '');
  const url = `${base}${path}`;
  // 请求级超时兜底（默认 120s）：后端同步接口若长时间不返回，
  // 前端给出可读错误并释放调用方状态，而不是无限等待
  const timeoutMs = options.timeoutMs ?? 120000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...options.headers,
    },
    signal: controller.signal,
  }).finally(() => clearTimeout(timer));
  let body = null;
  try {
    body = await res.json();
  } catch {
    if (res.status === 401) {
      markAuthUnauthorized();
      const err = new Error('缺少访问凭证或凭证无效');
      err.code = 401;
      throw err;
    }
    // 空/非 JSON 响应（旧版运行时的 404 空 body、网关错误页等）时给出可读错误
    throw new Error(`请求失败 (${res.status}${res.statusText ? ` ${res.statusText}` : ''})`);
  }
  if (!body.success) {
    const msg = body.error?.message || body.message || `请求失败 (${res.status})`;
    // 附上错误码与附加数据（如 409 时的已安装应用列表），便于调用方弹确认框
    const err = new Error(msg);
    err.code = body.error?.code ?? res.status;
    if (err.code === 401) markAuthUnauthorized();
    if (body.error?.reason) err.reason = body.error.reason;
    if (body.error?.installed_apps) err.installedApps = body.error.installed_apps;
    throw err;
  }
  return body.data ?? body;
}

// ===========================================================================
// 系统信息
// ===========================================================================

/** 健康接口是公开的，可以直接检测尚未配置凭证的地址。 */
export async function fetchHealth({ base = getBase(), timeoutMs = 120000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/api/health`, {
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`健康检查返回 HTTP ${res.status}`);
    const body = await res.json();
    if (!body?.success) throw new Error('FlatpakCN 服务未通过健康检查');
    return body.data ?? body;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 获取版本信息
 */
export async function fetchVersion() {
  return runtimeFetch('/api/version', { method: 'GET' });
}

/**
 * 校验系统级操作提权密码（只验证，不执行命令；仅本机来源可用）
 * POST /api/elevate/verify
 * @param {string} password
 * @returns {Promise<{verified: boolean, needed: boolean}>}
 */
export async function verifyElevation(password) {
  return runtimeFetch('/api/elevate/verify', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

// ===========================================================================
// 应用管理
// ===========================================================================

/**
 * 列出已安装的应用
 * @param {object} [params]
 * @param {boolean} [params.app] - 显示应用
 * @param {boolean} [params.runtime] - 显示运行时
 * @param {boolean} [params.all] - 显示全部
 */
export async function fetchInstalledList(params = {}) {
  const qs = new URLSearchParams();
  if (params.app) qs.set('app', 'true');
  if (params.runtime) qs.set('runtime', 'true');
  if (params.all) qs.set('all', 'true');
  const query = qs.toString();
  return runtimeFetch(`/api/list${query ? '?' + query : ''}`, { method: 'GET' });
}

/**
 * 搜索应用（在远程仓库中搜索）
 * @param {string} keyword
 */
export async function fetchRemoteSearch(keyword) {
  return runtimeFetch(`/api/search?q=${encodeURIComponent(keyword)}`, { method: 'GET' });
}

/**
 * 获取应用详情
 * @param {string} appId
 * @param {'user'|'system'} [scope] - 该应用的安装范围（列表中的 installation）；
 *   缺省由服务按自身启动配置决定，可能与应用实际安装范围不一致
 */
export async function fetchAppInfo(appId, scope, targetRef) {
  const qs = new URLSearchParams();
  if (scope === 'user' || scope === 'system') qs.set('scope', scope);
  if (targetRef) qs.set('target_ref', targetRef);
  return runtimeFetch(`/api/info/${encodeURIComponent(appId)}${qs.size ? '?' + qs.toString() : ''}`, { method: 'GET' });
}

/**
 * 安装应用
 * @param {object} params
 * @param {string} params.remote - 远程仓库名称
 * @param {string} params.app_id - 应用 ID
 * @param {boolean} [params.non_interactive] - 非交互模式
 * @param {string} [params.arch] - 架构
 * @param {string} [params.branch] - 分支
 */
export async function installApp(params) {
  return runtimeFetch('/api/install', {
    method: 'POST',
    body: JSON.stringify({
      remote: params.remote,
      app_id: params.app_id,
      non_interactive: params.non_interactive ?? true,
      arch: params.arch ?? null,
      branch: params.branch ?? null,
      no_deps: params.no_deps ?? false,
      include_sdk: params.include_sdk ?? false,
    }),
  });
}

/**
 * 卸载应用
 * @param {string} appId
 * @param {boolean} [force]
 */
export async function removeApp(appId, force = false) {
  return runtimeFetch('/api/remove', {
    method: 'POST',
    body: JSON.stringify({
      app_id: appId,
      non_interactive: true,
      keep_ref: false,
      force_remove: force,
    }),
  });
}

/**
 * 更新应用
 * @param {string[]} [appIds] - 空数组表示更新全部
 */
export async function updateApps(appIds = []) {
  return runtimeFetch('/api/update', {
    method: 'POST',
    body: JSON.stringify({
      app_ids: appIds,
      non_interactive: true,
    }),
  });
}

/**
 * 运行应用
 * @param {string} appId
 * @param {string[]} [args]
 */
/**
 * 运行应用
 * @param {string} appId
 * @param {string[]} [args]
 */
export async function runApp(appId, args = [], target = {}) {
  return runtimeFetch('/api/run', {
    method: 'POST',
    body: JSON.stringify({ app_id: appId, args, installation: target.installation, target_ref: target.target_ref }),
  });
}

// ===========================================================================
// 用户数据管理（~/.var/app/<app-id>）
// ===========================================================================

/**
 * 列出全部用户数据目录（前端与已安装清单比对可找出孤儿数据）
 * GET /api/user-data
 * @returns {Promise<{entries: Array<{app_id: string, size_bytes: number}>, count: number}>}
 */
export async function fetchUserData() {
  return runtimeFetch('/api/user-data', { method: 'GET' });
}

/**
 * 删除指定应用的用户数据目录
 * DELETE /api/user-data/:app_id
 */
export async function deleteUserData(appId) {
  return runtimeFetch(`/api/user-data/${encodeURIComponent(appId)}`, { method: 'DELETE' });
}

// ===========================================================================
// Flatpak 平台（系统 flatpak 本体）
// ===========================================================================

/**
 * Flatpak 平台状态
 * GET /api/platform
 * @returns {Promise<{installed: boolean, flatpak_version: string, package_manager: string|null}>}
 */
export async function fetchPlatform() {
  return runtimeFetch('/api/platform', { method: 'GET' });
}

/**
 * 提交 Flatpak 平台安装/更新任务（包管理器 + 提权密码）
 * @param {'install'|'update'} action
 * @param {string} password
 */
export async function submitFlatpakPlatformTask(action, password) {
  return runtimeFetch(`/api/tasks/flatpak-${action}`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

// ===========================================================================
// 应用权限管理
// ===========================================================================

/**
 * 读取应用权限（metadata 基线 + override 覆盖）
 * GET /api/permissions/:app_id
 */
export async function fetchPermissions(appId, scope = 'system') {
  return runtimeFetch(`/api/permissions/${encodeURIComponent(appId)}?scope=${scope}`, { method: 'GET' });
}

/**
 * 重置应用的全部 override（恢复打包默认权限）
 * DELETE /api/permissions/:app_id
 */
export async function resetPermissions(appId, scope = 'system') {
  return runtimeFetch(`/api/permissions/${encodeURIComponent(appId)}?scope=${scope}`, { method: 'DELETE' });
}

/**
 * 设置应用权限覆盖
 * POST /api/override
 * @param {object} params - { app_id, scope, socket, nosocket, device, nodevice, filesystem, env }
 */
export async function setPermissionOverride(params) {
  return runtimeFetch('/api/override', {
    method: 'POST',
    body: JSON.stringify({
      app_id: params.app_id,
      scope: params.scope ?? null,
      socket: params.socket ?? null,
      nosocket: params.nosocket ?? null,
      device: params.device ?? null,
      nodevice: params.nodevice ?? null,
      filesystem: params.filesystem ?? null,
      env: params.env ?? null,
    }),
  });
}

// ===========================================================================
// 源测速
// ===========================================================================

/**
 * 并发测各源地址的延迟与下载速度
 * POST /api/speedtest
 * @param {string[]} urls - 源仓库地址（去重后）
 * @returns {Promise<Array<{url: string, ok: boolean, ttfb_ms: number, bytes: number, total_ms: number, speed_bps: number, error: string|null}>>}
 */
export async function runSpeedTest(urls) {
  return runtimeFetch('/api/speedtest', {
    method: 'POST',
    body: JSON.stringify({ urls }),
  });
}

// ===========================================================================
// 远程仓库管理
// ===========================================================================

/**
 * 列出远程仓库
 * @param {string} [scope] - "user" | "system" | undefined(默认)
 */
export async function fetchRemotes(scope) {
  const qs = scope ? `?scope=${scope}` : '';
  return runtimeFetch(`/api/remotes${qs}`, { method: 'GET' });
}

/**
 * 列出系统级 + 桌面用户级的全部远程仓库（scope=all）。
 * 旧版服务不认识 scope=all 时会回退为默认视图（系统级），这里再兜底一次，
 * 保证前端不会因服务版本旧而空白或报错。
 */
export async function fetchAllRemotes() {
  try {
    return await fetchRemotes('all');
  } catch {
    return fetchRemotes();
  }
}

/**
 * 添加远程仓库
 * @param {object} params
 * @param {string} params.name - 仓库名称
 * @param {string} params.url - 仓库 URL
 * @param {boolean} [params.no_gpg_verify]
 * @param {boolean} [params.if_not_exists]
 * @param {string} [params.title]
 * @param {string} [params.scope] - "user" | "system" | undefined(默认)
 */
export async function addRemote(params) {
  return runtimeFetch('/api/remotes/add', {
    method: 'POST',
    body: JSON.stringify({
      name: params.name,
      url: params.url,
      no_gpg_verify: params.no_gpg_verify ?? false,
      if_not_exists: params.if_not_exists ?? false,
      title: params.title ?? null,
      scope: params.scope ?? null,
    }),
  });
}

/**
 * 删除远程仓库
 * @param {string} name
 * @param {string} [scope] - "user" | "system" | undefined(默认)
 * @param {boolean} [force=false] - 源下有已安装应用时是否强制删除
 */
export async function deleteRemote(name, scope, force = false) {
  return runtimeFetch('/api/remotes/delete', {
    method: 'POST',
    body: JSON.stringify({ name, scope: scope ?? null, force }),
  });
}

/**
 * 修改远程仓库
 * @param {object} params
 * @param {string} params.name - 仓库名称（必填）
 * @param {string} [params.url] - 新 URL
 * @param {boolean} [params.no_gpg_verify] - 是否跳过 GPG 验证
 * @param {string} [params.title] - 新标题
 * @param {string} [params.scope] - "user" | "system" | undefined(默认)
 */
export async function modifyRemote(params) {
  return runtimeFetch('/api/remotes/modify', {
    method: 'POST',
    body: JSON.stringify({
      name: params.name,
      url: params.url ?? null,
      no_gpg_verify: params.no_gpg_verify ?? null,
      title: params.title ?? null,
      scope: params.scope ?? null,
      password: params.password ?? null,
    }),
  });
}

// ===========================================================================
// 更新管理
// ===========================================================================

/**
 * 获取有更新的应用列表
 * GET /api/updates
 * @returns {Promise<Array<{app_id: string}>>}
 */
export async function fetchUpdates() {
  // remote-ls 需联网遍历所有远程源；与后端 120s 超时对齐再留 10s 余量
  return runtimeFetch('/api/updates?scope=all', { method: 'GET', timeoutMs: 130000 });
}

// ===========================================================================
// 异步任务 API（返回 task_id，后台执行）
// ===========================================================================

/**
 * 提交安装任务
 * POST /api/tasks/install
 * @param {object} params
 * @param {string} params.remote
 * @param {string} params.app_id
 * @param {boolean} [params.non_interactive]
 */
export async function submitInstallTask(params) {
  return runtimeFetch('/api/tasks/install', {
    method: 'POST',
    body: JSON.stringify({
      remote: params.remote,
      app_id: params.app_id,
      flatpakref_source: params.flatpakref_source,
      arch: params.arch,
      branch: params.branch,
      non_interactive: params.non_interactive ?? true,
      // 系统级安装：安装范围 + 提权密码（服务非 root 时需要；密码仅内存中使用，不入任务存储）
      installation: params.installation ?? null,
      password: params.password ?? null,
    }),
  });
}

/**
 * 提交卸载任务
 * POST /api/tasks/remove
 * @param {string} appId
 * @param {boolean} [force]
 * @param {string} [installation] - "user" | "system"（只卸载该安装范围的那一份）
 * @param {string} [password] - 系统级卸载的提权密码（服务非 root 时需要）
 */
export async function submitRemoveTask(appId, force = false, installation, password, targetRef) {
  return runtimeFetch('/api/tasks/remove', {
    method: 'POST',
    body: JSON.stringify({
      app_id: appId,
      non_interactive: true,
      force_remove: force,
      installation: installation ?? null,
      target_ref: targetRef,
      password: password ?? null,
    }),
  });
}

/**
 * 提交更新任务
 * POST /api/tasks/update
 * @param {string[]} appIds - 空数组表示更新全部
 */
export async function submitUpdateTask(appIds = [], options = {}) {
  return runtimeFetch('/api/tasks/update', {
    method: 'POST',
    body: JSON.stringify({
      app_ids: appIds,
      installation: options.installation,
      target_ref: options.target_ref,
      password: options.password,
      non_interactive: true,
    }),
  });
}

/**
 * 获取任务详情
 * GET /api/tasks/:id
 * @param {string} taskId
 */
export async function fetchTaskDetail(taskId) {
  return runtimeFetch(`/api/tasks/${encodeURIComponent(taskId)}`, { method: 'GET' });
}

/**
 * 获取任务列表（含运行中任务，用于刷新页面后恢复安装/卸载状态）
 * GET /api/tasks?limit=50
 * @param {number} [limit=50]
 */
export async function fetchTasks(limit = 50) {
  return runtimeFetch(`/api/tasks?limit=${limit}`, { method: 'GET' });
}

/**
 * 取消任务（支持排队中/运行中的任务）
 * POST /api/tasks/:id/cancel
 * @param {string} taskId
 */
export async function cancelTask(taskId) {
  return runtimeFetch(`/api/tasks/${encodeURIComponent(taskId)}/cancel`, { method: 'POST' });
}

/**
 * 清理已结束的任务（保留排队中/运行中的任务）
 * POST /api/tasks/cleanup
 * @returns {Promise<{cleaned: number}>}
 */
export async function cleanupFinishedTasks() {
  return runtimeFetch('/api/tasks/cleanup', { method: 'POST' });
}
