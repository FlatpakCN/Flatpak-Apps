/**
 * 搜索历史（localStorage）
 *
 * 搜索框聚焦时下拉展示最近搜索；同词去重、最新的排最前，上限 10 条。
 */

const KEY = 'search_history';
const MAX_ITEMS = 10;

export function getSearchHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((kw) => typeof kw === 'string' && kw) : [];
  } catch {
    return [];
  }
}

/** 记录一次搜索：去重、置顶、裁剪上限 */
export function addSearchHistory(keyword) {
  const kw = String(keyword || '').trim();
  if (!kw) return;
  const list = getSearchHistory().filter((item) => item !== kw);
  list.unshift(kw);
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_ITEMS)));
}

export function removeSearchHistory(keyword) {
  localStorage.setItem(
    KEY,
    JSON.stringify(getSearchHistory().filter((item) => item !== keyword)),
  );
}

export function clearSearchHistory() {
  localStorage.removeItem(KEY);
}
