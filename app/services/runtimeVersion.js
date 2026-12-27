/**
 * 运行时版本检测与兼容性判断
 *
 * - 前端维护「最低兼容版本」常量：低于它的运行时缺少安装范围/提权等关键接口，
 *   需要提示用户更新运行时
 * - 版本号语义：语义化版本 x.y.z（后端 Cargo.toml version），允许带 v 前缀与预发布后缀
 * - 检测结果为模块级共享状态：App.vue 启动时检测一次，全局横幅与设置页共用
 */
import { ref, computed } from 'vue';
import { fetchVersion } from './runtimeApi.js';
import { LATEST_RUNTIME_VERSION as ENV_LATEST_RUNTIME_VERSION } from './env.js';

/** 最低兼容版本：低于此版本提示更新（安装范围/提权能力自该版本引入） */
export const MIN_RUNTIME_VERSION = '0.2.0';

/** 一键安装所需的最低运行时版本：低于它隐藏详情页一键安装按钮，回退手动安装 */
export const MIN_INSTALL_VERSION = '0.3.0';

/** 用户级远程仓库所需的最低服务版本：0.4.0 起支持 scope=all 与以桌面用户身份操作 */
export const MIN_USER_REMOTES_VERSION = '0.4.0';

/** 最新已发布的服务版本：构建时由 CI 从 CNB 最新 v* 标签注入；
 *  本地开发未注入时回退到当前发布版本。用于提示「服务有新版本」。 */
export const LATEST_RUNTIME_VERSION =
  (ENV_LATEST_RUNTIME_VERSION || '0.3.2612091').replace(/^v/i, '').trim();

/** 解析 "v0.2.1-beta.1" → [0, 2, 1]（忽略前缀与预发布段；解析失败返回 null） */
export function parseVersion(v) {
  if (!v || typeof v !== 'string') return null;
  const m = v.trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** a >= b ？任一无法解析返回 null（未知不视为不兼容） */
export function versionGte(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return true;
    if (pa[i] < pb[i]) return false;
  }
  return true;
}

/** 版本检测结果（模块级共享状态） */
const detected = ref({
  status: 'unknown', // unknown | checking | ok | outdated | undetectable
  version: '',
  flatpakVersion: '',
  error: '',
});

export const runtimeVersionState = computed(() => detected.value);
export const flatpakrefSupported = computed(() => detected.value.flatpakrefInstall === true);
export const exactAppRefsSupported = computed(() => detected.value.exactAppRefs === true);

/** 运行时是否低于最低兼容版本（true 时全局横幅提示更新） */
export const runtimeOutdated = computed(() => detected.value.status === 'outdated');

/** 是否落后于最新发布版本（可用于提示「有新版本」）。
 *  版本未知/无法解析时不提示，避免误报。 */
export const runtimeUpdateAvailable = computed(
  () => versionGte(detected.value.version, LATEST_RUNTIME_VERSION) === false,
);

/** 一键安装是否可用（运行时 ≥ MIN_INSTALL_VERSION）。
 *  版本未知/无法解析时不限制——检测失败不应误伤可用功能，未连接场景由连接状态另行处理 */
export const installSupported = computed(() => {
  const gte = versionGte(detected.value.version, MIN_INSTALL_VERSION);
  return gte === null ? true : gte;
});

/** 服务端是否支持用户级远程仓库（≥ 0.4.0）。
 *
 * 低于 0.4.0 的服务不支持 scope=all，也无法以桌面用户身份读取/修改用户级源；
 * 前端只能看到系统级源，需要显示兼容性提示，而不是把用户级源当成不存在。
 * 版本未知/无法解析时按「不支持」处理，避免旧服务被误判。
 */
export const userRemotesSupported = computed(
  () => versionGte(detected.value.version, MIN_USER_REMOTES_VERSION) === true,
);

/** 用已获取的 /api/version 结果更新检测状态（调用方已请求过版本接口时复用，避免重复请求）
 *  @param {{version?: string, flatpak_version?: string}} info */
export function applyRuntimeVersion(info) {
  const version = info?.version || '';
  // 后端返回形如 "Flatpak 1.18.2"，去掉前缀避免展示时重复
  const flatpakVersion = (info?.flatpak_version || '').replace(/^Flatpak\s*/i, '');
  const gte = versionGte(version, MIN_RUNTIME_VERSION);
  detected.value = {
    status: gte === null ? 'undetectable' : gte ? 'ok' : 'outdated',
    version,
    flatpakVersion,
    flatpakrefInstall: info?.flatpakref_install === true,
    exactAppRefs: info?.exact_app_refs === true,
    privileged: info?.privileged === true,
    error: '',
  };
}

/** 执行检测：只读 /api/version，不抛错（失败归为 undetectable，不打扰用户） */
export async function checkRuntimeVersion() {
  detected.value = {
    ...detected.value,
    status: 'checking',
    error: '',
  };
  try {
    const info = await fetchVersion();
    applyRuntimeVersion(info);
  } catch (e) {
    // 服务未连接时不提示版本问题（连接状态由浮动按钮/管理页负责）
    detected.value = {
      status: 'unknown',
      version: '',
      flatpakVersion: '',
      error: e?.message || '',
    };
  }
  return detected.value;
}
