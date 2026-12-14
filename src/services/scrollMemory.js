/**
 * 列表页滚动位置记忆
 *
 * 列表页（首页 / 筛选 / 搜索）使用 keep-alive 缓存，从详情页返回时
 * 由 onActivated 恢复离开前的滚动位置。保存动作在 router.afterEach
 * 重置 scrollTop 之前完成（onDeactivated 晚于 afterEach，来不及保存）。
 * 按完整路由缓存，浏览器前进/后退与详情页往返都适用。
 */

const saved = {};

export function saveScrollPosition(path, top) {
  saved[path] = top || 0;
}

export function getScrollPosition(path) {
  return saved[path] || 0;
}

/** 滚动容器与 router/index.js 的 afterEach 保持一致 */
export function getMainContentEl() {
  return document.querySelector('.main-content');
}
