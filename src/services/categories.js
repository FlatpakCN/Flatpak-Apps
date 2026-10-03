/**
 * 分类中文映射（共享）
 *
 * FilterPage 的分类侧栏与 AppCard 的分类徽标都从这里取文案，
 * 避免同一套映射散落在多个组件里。
 */

/** 分类 slug → 中文名（/filter/:category 的路由参数口径） */
export const CATEGORY_NAMES = {
  all: '全部',
  audiovideo: '影音',
  development: '开发',
  education: '教育',
  game: '游戏',
  graphics: '图形',
  healthfitness: '健康',
  network: '网络',
  office: '办公',
  science: '科学',
  system: '系统',
  utility: '工具',
};

/** 分类 slug → 图标（与 FilterPage 侧栏一致） */
export const CATEGORY_ICONS = {
  all: 'bi-grid-3x3-gap',
  audiovideo: 'bi-play-circle',
  development: 'bi-code-slash',
  education: 'bi-mortarboard',
  game: 'bi-controller',
  graphics: 'bi-palette',
  healthfitness: 'bi-heart-pulse',
  network: 'bi-globe2',
  office: 'bi-briefcase',
  science: 'bi-flask',
  system: 'bi-cpu',
  utility: 'bi-tools',
};

/**
 * Flathub 原始分类名（AudioVideo / Graphics / ...）→ 中文名。
 * 列表接口返回的 categories 是 Flathub 原始值，这里只做展示映射，未收录的返回空串（徽标隐藏）。
 */
const FLATHUB_CATEGORY_LABELS = {
  AudioVideo: '影音',
  Audio: '影音',
  Video: '影音',
  Development: '开发',
  Education: '教育',
  Game: '游戏',
  Graphics: '图形',
  Health: '健康',
  Medical: '健康',
  Network: '网络',
  Office: '办公',
  Science: '科学',
  System: '系统',
  Utility: '工具',
};

/** 取 Flathub 分类名的中文展示文案，未收录返回空串 */
export function flathubCategoryLabel(category) {
  return FLATHUB_CATEGORY_LABELS[category] || '';
}

/** 取应用第一个可展示为中文的分类文案（categories 为空或全未收录时返回空串） */
export function firstCategoryLabel(app) {
  const categories = Array.isArray(app?.categories) ? app.categories : [];
  for (const category of categories) {
    const label = flathubCategoryLabel(category);
    if (label) return label;
  }
  return '';
}
