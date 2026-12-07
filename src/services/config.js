import { reactive } from 'vue';
import { applyPrimaryColor, applyTheme, DEFAULT_PRIMARY, LEGACY_PRIMARY_COLORS, THEME_AUTO } from './theme.js';

/**
 * 安全读取 localStorage：浏览器「阻止所有 Cookie」/部分隐私模式下访问会直接抛
 * SecurityError，本模块在顶层求值，不捕获会导致整站白屏
 */
function safeGet(key) {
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
export const DEFAULT_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'https://api.flatpak.cn').replace(/\/+$/, '');

/** 默认的运行时 API 地址 */
export const DEFAULT_RUNTIME_API_BASE = 'http://127.0.0.1:52013';

const config = reactive({
  // 用 ?? 而不是 ||：允许存入空字符串表示「同源 API」（配合 vite 代理本地联调）
  apiBase: safeGet('api_base') ?? DEFAULT_API_BASE,
  theme: safeGet('theme') || THEME_AUTO,
  colorScheme: readColorScheme(),
});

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

/** 启动时恢复主题与主色（在挂载前调用，避免闪烁） */
export function initAppearance() {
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
