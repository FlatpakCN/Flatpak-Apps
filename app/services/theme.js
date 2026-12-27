/**
 * 主题服务：明暗模式与主色管理
 *
 * - 明暗模式：写入 <html data-bs-theme="light|dark">，由 Bootstrap 6 处理配色
 * - 主色：写入 CSS 变量 --app-primary 系列，供 style.css 中的组件覆盖规则使用
 */

export const THEME_LIGHT = 'light';
export const THEME_DARK = 'dark';
export const THEME_AUTO = 'auto';

/** 应用目录默认使用陶土红。用户保存的自选主色仍优先。 */
export const DEFAULT_PRIMARY = '#a44935';

/** 历史版本的默认主色，读取本地配置时按「未设置」处理，避免旧值覆盖品牌色 */
export const LEGACY_PRIMARY_COLORS = ['#3f51b5'];

const darkMedia = () => window.matchMedia('(prefers-color-scheme: dark)');
// 注意：darkMedia 只在 resolveTheme/applyTheme 中调用，调用前已确保处于浏览器环境

let systemWatcherBound = false;

/* -------------------------------------------------------------------------- */
/* 颜色工具                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * 解析 #rgb / #rrggbb / rgb() 颜色为 { r, g, b }
 * @param {string} color
 * @returns {{r:number,g:number,b:number}|null}
 */
export function parseColor(color) {
  if (!color || typeof color !== 'string') return null;
  const value = color.trim();

  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }

  const rgb = value.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (rgb) {
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
  }

  return null;
}

function toHex({ r, g, b }) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`;
}

/** 按比例把颜色向目标色混合（ratio 0~1，越大越接近目标色） */
export function mixColor(color, target, ratio) {
  const a = parseColor(color);
  const b = parseColor(target);
  if (!a || !b) return color;
  return toHex({
    r: a.r + (b.r - a.r) * ratio,
    g: a.g + (b.g - a.g) * ratio,
    b: a.b + (b.b - a.b) * ratio,
  });
}

const mix = mixColor;

/** 把颜色向白色靠拢（变浅） */
export function lighten(color, ratio = 0.2) {
  return mixColor(color, '#ffffff', ratio);
}

/** 根据背景亮度选择可读的前景色（黑或白） */
export function readableTextColor(color) {
  const rgb = parseColor(color);
  if (!rgb) return '#ffffff';
  // 相对亮度（sRGB 近似）
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.62 ? '#1a1a1a' : '#ffffff';
}

/** 为渐变生成一个略深的同色系端点 */
export function darken(color, ratio = 0.25) {
  return mix(color, '#000000', ratio);
}

/* -------------------------------------------------------------------------- */
/* 主色                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * 应用主色。目标元素默认是 <html>，变量会向下继承；
 * 也可以传入具体元素，实现局部着色（如轮播单张幻灯片）。
 * @param {string} color 形如 "#3f51b5"
 * @param {HTMLElement} [target]
 */
export function applyPrimaryColor(color, target = typeof document !== 'undefined' ? document.documentElement : null) {
  if (typeof document === 'undefined') return;
  const rgb = parseColor(color);
  if (!rgb || !target) return;

  const hex = toHex(rgb);
  const isDark = document.documentElement.getAttribute('data-bs-theme') === 'dark';
  const contrast = readableTextColor(hex);

  target.style.setProperty('--app-primary', hex);
  target.style.setProperty('--app-primary-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
  target.style.setProperty('--app-primary-contrast', contrast);
  target.style.setProperty('--app-primary-hover', isDark ? mix(hex, '#ffffff', 0.12) : mix(hex, '#000000', 0.12));
  target.style.setProperty(
    '--app-primary-active',
    isDark ? mix(hex, '#ffffff', 0.22) : mix(hex, '#000000', 0.22),
  );
  target.style.setProperty('--app-primary-soft', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.14)`);
}

/** 清除某个元素上的局部主色（回退到继承值） */
export function clearPrimaryColor(target) {
  if (!target) return;
  ['--app-primary', '--app-primary-rgb', '--app-primary-contrast', '--app-primary-hover',
    '--app-primary-active', '--app-primary-soft'].forEach((name) => {
    target.style.removeProperty(name);
  });
}

/* -------------------------------------------------------------------------- */
/* 明暗模式                                                                    */
/* -------------------------------------------------------------------------- */

/** 解析 auto 模式下的实际主题 */
export function resolveTheme(theme) {
  if (theme === THEME_DARK) return THEME_DARK;
  if (theme === THEME_LIGHT) return THEME_LIGHT;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return THEME_LIGHT;
  try {
    return darkMedia().matches ? THEME_DARK : THEME_LIGHT;
  } catch {
    return THEME_LIGHT;
  }
}

/**
 * 应用明暗模式
 * @param {'light'|'dark'|'auto'} theme
 */
export function applyTheme(theme) {
  if (typeof document === 'undefined') return resolveTheme(theme);
  const resolved = resolveTheme(theme);
  document.documentElement.setAttribute('data-bs-theme', resolved);

  // auto 模式下跟随系统变化
  try {
    if (!systemWatcherBound) {
      systemWatcherBound = true;
      const media = darkMedia();
      const listener = () => {
        if ((localStorage.getItem('theme') || THEME_AUTO) === THEME_AUTO) {
          applyTheme(THEME_AUTO);
        }
      };
      if (media.addEventListener) media.addEventListener('change', listener);
      else if (media.addListener) media.addListener(listener);
    }
  } catch {
    // 环境不支持 matchMedia 时忽略
  }

  return resolved;
}
