import { resolveApiBase, resolveUrl } from './config.js';
import { fetchCollection, fetchRankedApps } from './api.js';

const CACHE_MS = 2 * 60 * 1000;

let hotCache;
let recommendedCache;

function sharedResult(previous, key, load) {
  if (previous?.key === key && previous.expires > Date.now()) return previous;
  const entry = { key, expires: Date.now() + CACHE_MS, result: null };
  entry.result = load().catch(error => {
    entry.expires = 0;
    throw error;
  });
  return entry;
}

export function fetchPopularApps() {
  hotCache = sharedResult(hotCache, resolveApiBase(), async () => {
    const ranked = await fetchRankedApps('hot', 24).catch(() => null);
    if (ranked?.list?.length) return ranked.list;
    return fetchCollection('popular', 1, 24);
  });
  return hotCache.result;
}

export function appId(app) {
  return app.app_id || app.id;
}

export function rankSearchMatches(apps, term) {
  const normalized = term.normalize('NFKC').toLowerCase();
  function rank(app) {
    const name = (app.name || '').normalize('NFKC').toLowerCase();
    const id = (appId(app) || '').toLowerCase();
    if (name === normalized || id === normalized) return 0;
    if (name.startsWith(normalized)) return 1;
    if (name.includes(normalized) || id.includes(normalized)) return 2;
    return 3;
  }
  return [...apps].sort((a, b) => rank(a) - rank(b));
}

export function screenshotCandidates(shot, targetWidth) {
  const sizes = (shot?.sizes ?? [])
    .filter(size => size?.src)
    .sort((a, b) => (a.width || 0) - (b.width || 0));
  if (!sizes.length) return [];
  const preferred = sizes.findIndex(size => size.width >= targetWidth);
  const index = preferred === -1 ? sizes.length - 1 : preferred;
  const byPreference = [sizes[index], ...sizes.slice(0, index).reverse(), ...sizes.slice(index + 1)];
  const unique = new Map(byPreference.map(size => [size.src, size]));
  return [...unique.values()].slice(0, 3).map(size => ({ ...size, src: resolveUrl(size.src) }));
}

export function fetchRecommendations() {
  recommendedCache = sharedResult(recommendedCache, resolveApiBase(), async () => {
    const apps = await fetchCollection('recommended', 1, 500);
    return apps.filter(appId);
  });
  return recommendedCache.result;
}
