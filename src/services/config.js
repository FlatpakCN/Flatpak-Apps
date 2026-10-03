import { reactive } from 'vue';
import { applyPrimaryColor, applyTheme, DEFAULT_PRIMARY, LEGACY_PRIMARY_COLORS, THEME_AUTO } from './theme.js';

/**
 * 读取本地保存的主色。
 * 旧版本默认主色（靛蓝）等历史值按「未设置」处理，避免覆盖新的品牌色。
 */
function readColorScheme() {
  const stored = localStorage.getItem('color_scheme');
  if (!stored) return DEFAULT_PRIMARY;
  if (LEGACY_PRIMARY_COLORS.includes(stored.toLowerCase())) return DEFAULT_PRIMARY;
  return stored;
}

/** 默认的 Flathub API 地址（恢复默认设置时也用它，避免多处写死不一致） */
export const DEFAULT_API_BASE = 'https://api.flatpak.cn';

/** 默认的运行时 API 地址 */
export const DEFAULT_RUNTIME_API_BASE = 'http://127.0.0.1:52013';

const config = reactive({
  // 用 ?? 而不是 ||：允许存入空字符串表示「同源 API」（配合 vite 代理本地联调）
  apiBase: localStorage.getItem('api_base') ?? DEFAULT_API_BASE,
  theme: localStorage.getItem('theme') || THEME_AUTO,
  colorScheme: readColorScheme(),
});

export function setApiBase(url) {
  config.apiBase = url.replace(/\/+$/, '');
  localStorage.setItem('api_base', config.apiBase);
}

export function setTheme(theme) {
  config.theme = theme;
  localStorage.setItem('theme', theme);
  applyTheme(theme);
}

export function setColorScheme(hex) {
  config.colorScheme = hex;
  localStorage.setItem('color_scheme', hex);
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
