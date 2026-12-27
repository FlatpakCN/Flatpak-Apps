const RESTORE_TIMEOUT = 5000;

function pageNumber(query) {
  const page = Number(query.page);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

function isPageChange(to, from) {
  const queryKeys = Object.keys({ ...from.query, ...to.query });
  return pageNumber(to.query) !== pageNumber(from.query)
    && queryKeys.every(key => key === 'page' || JSON.stringify(to.query[key]) === JSON.stringify(from.query[key]));
}

function scrollToTarget(main, id) {
  const target = document.getElementById(id);
  if (!target || !main.contains(target)) return false;
  target.scrollIntoView({ block: 'start', inline: 'nearest' });
  target.focus({ preventScroll: true });
  return true;
}

/** Vue Router 的滚动回调按历史条目触发，页面使用自己的 main 滚动容器。 */
export function createScrollMemory(history) {
  const positions = new Map();
  let entry = history.state.position;
  let departing;
  let pending;

  function savePosition(_to, from) {
    const main = document.getElementById('main-content');
    if (!main || !from.matched.length) return;

    const top = pending?.top ?? main.scrollTop;
    departing = { from, top };
    positions.set(entry, { path: from.fullPath, top });
  }

  function finishNavigation() {
    pending?.cancel();
    entry = history.state.position;
  }

  // 旧历史位置可能在骨架屏底部之外，等新内容撑开后再恢复。
  function scrollWhenReady(main, perform, { top, fallback } = {}) {
    pending?.cancel();
    if (perform()) return true;

    const content = main.querySelector('.app-content') || main;
    const events = new AbortController();
    function check() {
      if (!events.signal.aborted && perform()) cancel();
    }
    const resize = new ResizeObserver(check);
    const mutation = top === undefined ? new MutationObserver(check) : null;
    const timer = setTimeout(() => {
      fallback?.();
      cancel();
    }, RESTORE_TIMEOUT);

    function cancel() {
      events.abort();
      clearTimeout(timer);
      resize.disconnect();
      mutation?.disconnect();
      pending = null;
    }

    pending = { cancel, top };
    resize.observe(content);
    resize.observe(main);
    mutation?.observe(content, { childList: true, subtree: true });
    main.addEventListener('wheel', cancel, { passive: true, signal: events.signal });
    main.addEventListener('pointerdown', cancel, { passive: true, signal: events.signal });
    window.addEventListener('keydown', cancel, { signal: events.signal });
    return false;
  }

  function restoreTop(main, top) {
    scrollWhenReady(main, () => {
      if (top > main.scrollHeight - main.clientHeight + 1) return false;
      main.scrollTop = top;
      return true;
    }, { top, fallback: () => { main.scrollTop = top; } });
  }

  function scrollBehavior(to, from, browserPosition) {
    const main = document.getElementById('main-content');
    if (!main) return;

    const saved = browserPosition && positions.get(entry);
    if (saved?.path === to.fullPath) {
      restoreTop(main, saved.top);
      return;
    }

    if (to.hash) {
      const located = scrollWhenReady(main, () => scrollToTarget(main, to.hash.slice(1)));
      if (!located && to.path !== from.path) main.scrollTop = 0;
      return;
    }

    if (to === from) return;

    const newSearch = to.name === 'search' && to.query.keyword !== from.query.keyword;
    if (to.path !== from.path || (newSearch && !to.query.keyword)) {
      main.scrollTop = 0;
      return;
    }

    const resultsId = to.meta.resultsId;
    if (resultsId && (newSearch || isPageChange(to, from))) {
      scrollWhenReady(main, () => scrollToTarget(main, resultsId));
      return;
    }

    if (departing?.from === from) restoreTop(main, departing.top);
  }

  return { savePosition, finishNavigation, scrollBehavior };
}
