/**
 * 图标颜色缓存工具
 * 从图标图片中提取主色调，并缓存在 localStorage 中，
 * 避免反复解码图片像素数据（开销较大）。
 *
 * 缓存键：iconColorCache:{iconUrl}
 * 缓存值：Hex 颜色字符串（如 "#667eea"）或空字符串（提取失败）
 * 缓存有效期：30 天
 */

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

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图标加载失败'));
    img.src = url;
  });
}

function toHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * 从图片像素中提取主色调
 *
 * 思路：缩小到 32×32 采样 → 忽略透明、近黑、近白与接近灰阶的像素 →
 * 按 RGB 高 4 位分桶统计 → 取像素最多的桶的平均色。
 *
 * @param {string} url 图片地址（需允许跨域读取，否则画布被污染会返回 null）
 * @returns {Promise<string|null>} hex 颜色
 */
async function extractDominantColor(url) {
  const img = await loadImage(url);

  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);

  let data;
  try {
    data = ctx.getImageData(0, 0, size, size).data;
  } catch {
    // 跨域图片导致画布被污染
    return null;
  }

  const buckets = new Map();

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue; // 透明像素

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);

    if (max < 24 || min > 232) continue; // 近黑 / 近白
    if (max - min < 12) continue; // 接近灰阶

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
    bucket.count += 1;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    buckets.set(key, bucket);
  }

  if (buckets.size === 0) return null;

  let best = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.count > best.count) best = bucket;
  }

  return toHex(best.r / best.count, best.g / best.count, best.b / best.count);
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
    const color = await extractDominantColor(iconUrl);
    const hex = color || '';
    setCache(iconUrl, hex);
    return hex || null;
  } catch {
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
