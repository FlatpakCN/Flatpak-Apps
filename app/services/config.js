import { reactive } from 'vue';
import { applyPrimaryColor, applyTheme, DEFAULT_PRIMARY, LEGACY_PRIMARY_COLORS, THEME_AUTO } from './theme.js';
import { API_BASE_URL } from './env.js';

/**
 * 安全读取 localStorage：浏览器「阻止所有 Cookie」/部分隐私模式下访问会直接抛
 * SecurityError；SSR 没有 localStorage，同样返回 null。
 */
function safeGet(key) {
  if (typeof localStorage === 'undefined') return null;
  try { return localStorage.getItem(key); } catch { return null; }
}

/**
 * 读取本地保存的主色。
 * 旧版本默认主色（靛蓝）等历史值按「未设置」处理，避免覆盖新的品牌色。
 */
function readColorScheme() {
  const stored = safeGet('color_scheme');
  if (!stored) return DEFAULT_PRIMARY;
  if (LEGACY_PRIMARY_COLORS.includes(stored.toLowerCase())) return DEFAULT_PRIMARY;
  return stored;
}

/** 默认的 Flathub API 地址（恢复默认设置时也用它，避免多处写死不一致） */
export const DEFAULT_API_BASE = String(API_BASE_URL || 'https://api.flatpak.cn').replace(/\/+$/, '');

/** 默认的运行时 API 地址 */
export const DEFAULT_RUNTIME_API_BASE = 'http://127.0.0.1:52013';

const config = reactive({
  // 首屏/注水阶段固定使用构建期默认上游，保证 SSR 与客户端首帧一致；
  // 用户自定义镜像在 app:mounted 后通过 restoreClientApiBase 恢复并响应式更新。
  apiBase: DEFAULT_API_BASE,
  theme: safeGet('theme') || THEME_AUTO,
  colorScheme: readColorScheme(),
});

/** 客户端当前实际使用的公共 API 地址（优先用户自定义镜像） */
export function resolveApiBase() {
  if (typeof localStorage === 'undefined') return config.apiBase;
  const stored = safeGet('api_base');
  if (stored === null) return config.apiBase;
  return String(stored).replace(/\/+$/, '');
}

/** 注水完成后再恢复本地保存的自定义镜像，避免首帧 HTML 与客户端不一致 */
export function restoreClientApiBase() {
  if (typeof localStorage === 'undefined') return;
  const stored = safeGet('api_base');
  if (stored !== null) config.apiBase = String(stored).replace(/\/+$/, '');
}

export function setApiBase(url) {
  config.apiBase = url.replace(/\/+$/, '');
  try { localStorage.setItem('api_base', config.apiBase); } catch { /* 存储被禁时忽略 */ }
}

export function setTheme(theme) {
  config.theme = theme;
  try { localStorage.setItem('theme', theme); } catch { /* 存储被禁时忽略 */ }
  applyTheme(theme);
}

export function setColorScheme(hex) {
  config.colorScheme = hex;
  try { localStorage.setItem('color_scheme', hex); } catch { /* 存储被禁时忽略 */ }
  applyPrimaryColor(hex);
}

/** 启动时恢复主题与主色（仅客户端调用，避免 SSR 访问 document） */
export function initAppearance() {
  if (typeof document === 'undefined') return;
  applyTheme(config.theme);
  applyPrimaryColor(config.colorScheme);
}

export function resolveUrl(path) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) return path;
  // 只对包含 / 的路径做补全（如 /uploads/...），单词语法图标名不处理
  if (!path.includes('/')) return path;
  const base = config.apiBase.replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

export default config;
