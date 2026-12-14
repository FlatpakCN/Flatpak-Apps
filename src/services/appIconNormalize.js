/**
 * 应用集图标规范化
 *
 * 应用图标原始留白、尺寸各不相同，直接拼进 2×2 的组合封面会显得大小不一。
 * 这里统一处理单个图标：
 *   1. 按透明通道裁掉四周透明边；
 *   2. 把图案等比缩放到标准画布的 70%；
 *   3. 图案居中绘制，并带一层柔和阴影。
 * 画布保持透明，图标随卡片底色（含悬停态）自然融合；
 * 组合成 2×2 由 AppSetIcon 组件用 CSS 网格完成。
 *
 * 处理失败（跨域污染画布、图片加载失败等）时回退原图地址。
 * 结果按「地址 + 画布尺寸」缓存，同一次会话内不重复解码。
 */

const CONTENT_RATIO = 0.7;
const DEFAULT_SIZE = 64;
const SAMPLE_MAX = 256;
const ALPHA_THRESHOLD = 8;
const SHADOW_COLOR = 'rgba(57, 38, 24, 0.22)';

const cache = new Map();

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图标加载失败'));
    img.src = url;
  });
}

/** 找出非透明像素的包围盒（采样画布坐标），全透明时返回 null */
function opaqueBounds(data, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] <= ALPHA_THRESHOLD) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

async function normalize(url, size) {
  const img = await loadImage(url);
  const { naturalWidth: w, naturalHeight: h } = img;
  if (!w || !h) return url;

  // 采样画布：限制在 256 以内，避免大图逐像素扫描过慢
  const sampleScale = Math.min(1, SAMPLE_MAX / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * sampleScale));
  const sh = Math.max(1, Math.round(h * sampleScale));
  const sample = document.createElement('canvas');
  sample.width = sw;
  sample.height = sh;
  const sampleCtx = sample.getContext('2d', { willReadFrequently: true });
  if (!sampleCtx) return url;
  sampleCtx.drawImage(img, 0, 0, sw, sh);

  let pixels;
  try {
    pixels = sampleCtx.getImageData(0, 0, sw, sh).data;
  } catch {
    // 跨域图片导致画布被污染，保留原图
    return url;
  }

  const bounds = opaqueBounds(pixels, sw, sh);
  if (!bounds) return url;

  // 采样坐标换算回原图像素
  const sx = bounds.x / sampleScale;
  const sy = bounds.y / sampleScale;
  const sourceW = bounds.width / sampleScale;
  const sourceH = bounds.height / sampleScale;

  // 标准画布：保持透明，图案缩放到 70% 居中并带阴影
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return url;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const target = size * CONTENT_RATIO;
  const scale = Math.min(target / sourceW, target / sourceH);
  const drawW = sourceW * scale;
  const drawH = sourceH * scale;
  const drawX = (size - drawW) / 2;
  const drawY = (size - drawH) / 2;

  // 阴影随画布尺寸缩放，画到图案下方
  ctx.shadowColor = SHADOW_COLOR;
  ctx.shadowBlur = size * 0.05;
  ctx.shadowOffsetY = size * 0.035;
  ctx.drawImage(img, sx, sy, sourceW, sourceH, drawX, drawY, drawW, drawH);

  return canvas.toDataURL('image/png');
}

/**
 * 规范化单个图标
 * @param {string} url 图标地址（需允许跨域读取像素）
 * @param {number} [size=64] 标准画布边长
 * @returns {Promise<string>} 处理后的 data URL；失败时返回原地址
 */
export function normalizeIcon(url, size = DEFAULT_SIZE) {
  if (!url) return Promise.resolve('');
  const key = `${url}@${size}`;
  if (cache.has(key)) return cache.get(key);
  const task = normalize(url, size).catch(() => url);
  cache.set(key, task);
  return task;
}
