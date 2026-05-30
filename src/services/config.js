import { reactive } from 'vue';
import { setTheme as mduiSetTheme, setColorScheme as mduiSetColorScheme } from 'mdui';

const config = reactive({
  apiBase: localStorage.getItem('api_base') || 'https://api.flatpak.cn',
  theme: localStorage.getItem('theme') || 'auto',
  colorScheme: localStorage.getItem('color_scheme') || '#3F51B5',
});

export function setApiBase(url) {
  config.apiBase = url.replace(/\/+$/, '');
  localStorage.setItem('api_base', config.apiBase);
}

export function setTheme(theme) {
  config.theme = theme;
  localStorage.setItem('theme', theme);
  mduiSetTheme(theme);
}

export function setColorScheme(hex) {
  config.colorScheme = hex;
  localStorage.setItem('color_scheme', hex);
  mduiSetColorScheme(hex);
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
