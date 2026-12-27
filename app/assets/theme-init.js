// 首屏前确定明暗模式，避免闪烁（与 app/services/theme.js 的 resolveTheme 保持一致）
(function () {
  var theme = 'auto';
  try {
    theme = localStorage.getItem('theme') || 'auto';
  } catch (e) { /* 隐私模式下忽略 */ }
  var dark = theme === 'dark' ||
    (theme !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-bs-theme', dark ? 'dark' : 'light');

  var primary = null;
  try {
    primary = localStorage.getItem('color_scheme');
  } catch (e) { /* 隐私模式下忽略 */ }
  if (primary) {
    document.documentElement.style.setProperty('--app-primary', primary);
  }
})();
