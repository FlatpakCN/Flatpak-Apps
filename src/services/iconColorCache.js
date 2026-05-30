/**
 * 图标颜色缓存工具
 * 从图标图片中提取主色调，并缓存在 localStorage 中，
 * 避免频繁调用 getColorFromImage（该 API 需解码图片像素数据，开销较大）。
 *
 * 缓存键：iconColorCache:{iconUrl}
 * 缓存值：Hex 颜色字符串（如 "#667eea"）或空字符串（提取失败）
 * 缓存有效期：30 天
 */

import { getColorFromImage } from 'mdui/functions/getColorFromImage.js';

const CACHE_PREFIX = 'iconColorCache:';
const CACHE_TTL = 30 * 24 * 60 * 60 * 1000; // 30 天

function cacheKey(iconUrl) {
  return CACHE_PREFIX + iconUrl;
}

function getCache(iconUrl) {
  try {
    const raw = localStorage.getItem(cacheKey(iconUrl));
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (Date.now() - entry.ts > CACHE_TTL) {
      localStorage.removeItem(cacheKey(iconUrl));
      return null;
    }
    return entry.color; // string | null
  } catch {
    return null;
  }
}

function setCache(iconUrl, color) {
  try {
    localStorage.setItem(
      cacheKey(iconUrl),
      JSON.stringify({ color, ts: Date.now() })
    );
  } catch {
    // localStorage 不可用（隐私模式、配额超限等）时静默忽略
  }
}

/**
 * 获取单个图标的主色调（带缓存）
 * @param {string} iconUrl - 图标 URL
 * @returns {Promise<string|null>} hex 颜色值，如 "#667eea"；失败返回 null
 */
export async function getIconColor(iconUrl) {
  if (!iconUrl) return null;

  // 1. 读缓存
  const cached = getCache(iconUrl);
  if (cached !== null) return cached || null;

  // 2. 缓存未命中 → 提取
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = iconUrl;
    const color = await getColorFromImage(img);
    const hex = color || '';
    setCache(iconUrl, hex);
    return hex || null;
  } catch (e) {
    setCache(iconUrl, '');
    return null;
  }
}

/**
 * 批量获取多个图标的主色调（并行提取）
 * @param {string[]} iconUrls - 图标 URL 数组
 * @returns {Promise<Map<string, string|null>>} URL → 颜色值的 Map
 */
export async function getIconColors(iconUrls) {
  const results = await Promise.allSettled(
    iconUrls.map(async (url) => {
      const color = await getIconColor(url);
      return { url, color };
    })
  );
  const map = new Map();
  for (const r of results) {
    if (r.status === 'fulfilled') {
      map.set(r.value.url, r.value.color);
    }
  }
  return map;
}
