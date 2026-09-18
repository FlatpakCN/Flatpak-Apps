<script setup>
import { ref, computed, onMounted, onUnmounted, onBeforeMount } from 'vue';
import { fetchAppOfTheWeek } from '../services/api.js';
import { resolveUrl } from '../services/config.js';
import { getIconColor } from '../services/iconColorCache.js';
import { lighten, mixColor, readableTextColor } from '../services/theme.js';
import { useDarkMode } from '../composables/useDarkMode.js';

const { isDark } = useDarkMode();

const props = defineProps({
  slides: {
    type: Array,
    default: () => [
      {
        title: '浏览已安装的应用',
        desc: '查看系统中所有 Flatpak 应用',
        color: '#667eea',
      },
      {
        title: '发现新应用',
        desc: '从 Flathub 探索成千上万的 Flatpak 应用',
        color: '#f5576c',
      },
      {
        title: '一键管理',
        desc: '安装、更新、卸载，轻松搞定',
        color: '#4facfe',
      },
    ],
  },
});

// 当前索引（包含克隆项，0 = 最后一张的克隆，1 = 第一张真实项）
const current = ref(1);
const animating = ref(true);
let timer = null;
const interval = 5000;

const carouselSlides = ref([]);
const fallbackSlides = ref([]);
const carouselLoading = ref(true);

// 真实幻灯片数量
const realCount = computed(() => carouselSlides.value.length);

/** 加载失败的图片地址集合，用于渲染占位样式 */
const failedImages = ref(new Set());

function markImageFailed(src) {
  if (!src) return;
  const next = new Set(failedImages.value);
  next.add(src);
  failedImages.value = next;
}

/** 幻灯片右侧展示的图片：优先截图，退化为图标 */
function slideImage(slide) {
  return slide.screenshot || slide.icon || '';
}

// 用于渲染的列表：[克隆最后一张, ...真实列表, 克隆第一张]
const displaySlides = computed(() => {
  const slides = carouselSlides.value;
  if (slides.length <= 1) return slides;
  return [slides[slides.length - 1], ...slides, slides[0]];
});

/**
 * 单张幻灯片的背景与文字色。
 *
 * 背景统一叠一层浅色薄纱（白色半透明层），并把主色整体提亮成柔和的浅色调，
 * 避免整块颜色过深；文字色按叠纱后的最亮处自适应，保证对比度。
 */
function slideStyle(slide) {
  const VEIL_ALPHA = 0.25;

  // 兼容直接传入 CSS 渐变的外部用法
  if (!slide.color && slide.gradient) {
    const veil = isDark.value
      ? 'linear-gradient(rgba(0, 0, 0, 0.35), rgba(0, 0, 0, 0.35))'
      : `linear-gradient(rgba(255, 255, 255, ${VEIL_ALPHA}), rgba(255, 255, 255, ${VEIL_ALPHA}))`;
    return {
      background: `${veil}, ${slide.gradient}`,
      color: isDark.value ? '#ffffff' : '#1a1a1a',
      '--slide-text-shadow': isDark.value ? '0 1px 3px rgba(0, 0, 0, 0.28)' : 'none',
    };
  }

  if (slide.color) {
    if (isDark.value) {
      // 暗色模式：把主色压暗，避免大片高亮色块
      const start = mixColor(slide.color, '#000000', 0.55);
      const end = mixColor(slide.color, '#000000', 0.72);
      const color = readableTextColor(start);
      return {
        background: `linear-gradient(135deg, ${start} 0%, ${end} 100%)`,
        color,
        '--slide-text-shadow': color === '#ffffff' ? '0 1px 3px rgba(0, 0, 0, 0.28)' : 'none',
      };
    }

    // 浅色模式：两端都做提亮，整体呈浅色渐变（不再压暗）
    const start = lighten(slide.color, 0.55);
    const end = lighten(slide.color, 0.15);
    const veil = `linear-gradient(rgba(255, 255, 255, ${VEIL_ALPHA}), rgba(255, 255, 255, ${VEIL_ALPHA}))`;
    // 按叠了薄纱后最亮的位置判断文字色
    const color = readableTextColor(mixColor(start, '#ffffff', VEIL_ALPHA));
    return {
      background: `${veil}, linear-gradient(135deg, ${start} 0%, ${end} 100%)`,
      color,
      '--slide-text-shadow': color === '#ffffff' ? '0 1px 3px rgba(0, 0, 0, 0.28)' : 'none',
    };
  }

  return { background: 'var(--bs-secondary-bg)', color: 'var(--bs-body-color)' };
}

onBeforeMount(() => {
  fallbackSlides.value = props.slides;
});

/** 截图目标宽度：slide-image 约占 hero 一半（~600px），按 2x DPR 估算 */
const SHOT_TARGET_WIDTH = 800;

/**
 * 选「刚好覆盖展示需求」的最小尺寸截图，避免为小图区域加载原图
 * （此前取最大尺寸，首页 6 张轮播图直接拉了 3.8MB 的原始 PNG）。
 * 返回 { src, width, height }，供 <img> 同时输出宽高属性。
 */
function pickScreenshot(app) {
  const screenshots = app?.screenshots;
  if (!Array.isArray(screenshots) || screenshots.length === 0) return null;
  const shot = screenshots.find(s => s.default === true) || screenshots[0];
  if (!Array.isArray(shot.sizes) || shot.sizes.length === 0) return null;
  const sorted = [...shot.sizes]
    .filter(s => s.src)
    .sort((a, b) => (a.width || 0) - (b.width || 0));
  if (sorted.length === 0) return null;
  const fit = sorted.find(s => (s.width || 0) >= SHOT_TARGET_WIDTH);
  return fit || sorted[sorted.length - 1];
}

function pickIcon(app) {
  if (Array.isArray(app?.icons) && app.icons.length > 0) {
    const sorted = [...app.icons]
      .filter(i => i.url)
      .sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)));
    if (sorted.length > 0) return sorted[0].url;
  }
  return app?.icon || '';
}

async function buildSlide(app) {
  const slide = {
    title: app.name || app.app_id,
    desc: app.summary || '',
    icon: resolveUrl(app.icon),
    screenshot: '',
    app_id: app.app_id,
    color: '',
    gradient: '',
  };
  // 直接使用每周精选返回的完整数据（已含 screenshots/icons）
  const screenshot = pickScreenshot(app);
  if (screenshot) {
    slide.screenshot = resolveUrl(screenshot.src);
    slide.shotWidth = screenshot.width || 0;
    slide.shotHeight = screenshot.height || 0;
  }
  const icon = pickIcon(app);
  if (icon) slide.icon = resolveUrl(icon);
  // 从图标提取主色调（带本地缓存）
  if (slide.icon) {
    slide.color = (await getIconColor(slide.icon)) || '';
  }
  return slide;
}

async function loadAppOfTheWeek() {
  try {
    const apps = await fetchAppOfTheWeek();
    if (apps && apps.length > 0) {
      carouselSlides.value = await Promise.all(
        apps.map(app => buildSlide(app))
      );
    } else {
      carouselSlides.value = fallbackSlides.value;
    }
  } catch (err) {
    console.warn('获取本周精选应用失败，使用备用数据', err);
    carouselSlides.value = fallbackSlides.value;
  } finally {
    carouselLoading.value = false;
  }
}

// 跳转到指定索引（无动画），用于克隆项跳回真实项
function jumpTo(index) {
  animating.value = false;
  current.value = index;
  // 强制回流后再开启动画
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      animating.value = true;
    });
  });
}

function next() {
  if (realCount.value <= 1) return;
  current.value++;
  // 如果滑到克隆的第一张（末尾位置），动画结束后跳回真实第一张
  if (current.value > realCount.value) {
    setTimeout(() => jumpTo(1), 500);
  }
}

function prev() {
  if (realCount.value <= 1) return;
  current.value--;
  // 如果滑到克隆的最后一张（位置0），动画结束后跳回真实最后一张
  if (current.value < 1) {
    setTimeout(() => jumpTo(realCount.value), 500);
  }
}

function goTo(index) {
  current.value = index + 1; // +1 因为前面有克隆项
  pauseAndResume();
}

// 用户操作后暂停自动轮播，延迟后恢复
const resumeDelay = 5000;
let resumeTimer = null;

function pauseAndResume() {
  clearInterval(timer);
  timer = null;
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => {
    timer = setInterval(next, interval);
  }, resumeDelay);
}

// 用户交互（点击前后按钮、指示器）时暂停并延迟恢复
function onUserNext() {
  next();
  pauseAndResume();
}

function onUserPrev() {
  prev();
  pauseAndResume();
}

function onUserGoTo(index) {
  goTo(index);
}

onMounted(() => {
  loadAppOfTheWeek();
  timer = setInterval(next, interval);
});

onUnmounted(() => {
  clearInterval(timer);
  clearTimeout(resumeTimer);
});

// 触摸滑动支持
let touchStartX = 0;
let touchStartY = 0;
let touchDeltaX = 0;
let isSwiping = false;
const swipeThreshold = 50; // 触发切换的最小滑动距离

function onTouchStart(e) {
  if (realCount.value <= 1) return;
  const touch = e.touches[0];
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
  touchDeltaX = 0;
  isSwiping = false;
  // 暂停自动轮播
  clearInterval(timer);
  timer = null;
  clearTimeout(resumeTimer);
  // 停止过渡动画，使拖拽跟手
  animating.value = false;
}

function onTouchMove(e) {
  if (realCount.value <= 1) return;
  const touch = e.touches[0];
  const deltaX = touch.clientX - touchStartX;
  const deltaY = touch.clientY - touchStartY;

  // 判断是否水平滑动（超过竖直方向）
  if (!isSwiping && Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 5) {
    isSwiping = true;
  }

  if (isSwiping) {
    e.preventDefault();
    touchDeltaX = deltaX;
    // 实时跟手偏移
    const baseOffset = -current.value * 100;
    const pxToPercent = (deltaX / e.currentTarget.parentElement.offsetWidth) * 100;
    current.value = current.value; // 触发响应式
    e.currentTarget.style.transform = `translateX(${baseOffset + pxToPercent}%)`;
  }
}

function onTouchEnd(e) {
  if (realCount.value <= 1 || !isSwiping) {
    animating.value = true;
    return;
  }
  isSwiping = false;
  animating.value = true;

  if (touchDeltaX < -swipeThreshold) {
    next();
  } else if (touchDeltaX > swipeThreshold) {
    prev();
  }
  // 未达到阈值则回弹（current 不变，动画自动回弹）

  pauseAndResume();
}

// 指示器当前激活索引（0-based，对应真实幻灯片）
const activeDot = computed(() => {
  if (realCount.value <= 1) return 0;
  if (current.value > realCount.value) return 0;
  if (current.value < 1) return realCount.value - 1;
  return current.value - 1;
});
</script>

<template>
  <div class="carousel">
    <div v-if="carouselLoading" class="carousel-loading">
      <div class="spinner-border text-primary" role="status">
        <span class="visually-hidden">加载中...</span>
      </div>
    </div>

    <template v-else>
      <div
        class="carousel-track"
        :class="{ 'carousel-track--no-transition': !animating }"
        :style="{ transform: `translateX(-${current * 100}%)` }"
        @touchstart="onTouchStart"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
      >
        <!-- 带 app_id 的幻灯片是站内真实链接（<a>）：爬虫可抓取，中键/Ctrl 新标签打开 -->
        <component
          :is="slide.app_id ? 'router-link' : 'div'"
          :to="slide.app_id ? { name: 'app-detail', params: { appId: slide.app_id } } : undefined"
          v-for="(slide, i) in displaySlides"
          :key="i"
          class="carousel-slide"
          :class="{ 'carousel-slide--clickable': slide.app_id }"
          :style="slideStyle(slide)"
        >
          <div class="slide-content">
            <img
              v-if="slide.icon && !failedImages.has(slide.icon)"
              :src="slide.icon"
              :alt="slide.title"
              class="slide-icon"
              @error="markImageFailed(slide.icon)"
            />
            <i
              v-else-if="slide.icon"
              class="slide-icon slide-icon--fallback bi bi-box-seam"
              aria-hidden="true"
            ></i>
            <h3>{{ slide.title }}</h3>
            <p v-if="slide.desc">{{ slide.desc }}</p>
          </div>
          <div class="slide-image" v-if="slideImage(slide)">
            <!-- 首屏可见的第一张真实幻灯片（displaySlides[1]）高优加载，
                 其余（含首尾克隆页）懒加载，避免一次拉全量截图 -->
            <img
              v-if="!failedImages.has(slideImage(slide))"
              :src="slideImage(slide)"
              :alt="slide.title"
              :width="slide.shotWidth || undefined"
              :height="slide.shotHeight || undefined"
              :loading="i === 1 ? 'eager' : 'lazy'"
              :fetchpriority="i === 1 ? 'high' : undefined"
              decoding="async"
              @error="markImageFailed(slideImage(slide))"
            />
            <div v-else class="img-placeholder">
              <i class="bi bi-image" aria-hidden="true"></i>
              <span>{{ slide.title }}</span>
            </div>
          </div>
        </component>
      </div>

      <!-- 指示器 -->
      <div v-if="realCount > 1" class="carousel-dots">
        <button
          v-for="(_, i) in realCount"
          :key="i"
          type="button"
          class="carousel-dot"
          :class="{ 'carousel-dot--active': i === activeDot }"
          :aria-label="`第 ${i + 1} 张`"
          @click="onUserGoTo(i)"
        ></button>
      </div>

      <template v-if="realCount > 1">
        <button
          type="button"
          class="carousel-nav carousel-nav--prev"
          aria-label="上一张"
          @click.stop="onUserPrev"
        >
          <i class="bi bi-chevron-left" aria-hidden="true"></i>
        </button>
        <button
          type="button"
          class="carousel-nav carousel-nav--next"
          aria-label="下一张"
          @click.stop="onUserNext"
        >
          <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </button>
      </template>
    </template>
  </div>
</template>

<style scoped>
.carousel {
  position: relative;
  overflow: hidden;
  user-select: none;
  background: var(--bs-secondary-bg);
  height: 200px;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
  touch-action: pan-y;
}

.carousel-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.carousel-track {
  display: flex;
  height: 100%;
  /* 平移切换动画 */
  transition: transform 0.5s ease;
}

/* 克隆项回跳时临时关掉过渡，避免“倒带” */
.carousel-track--no-transition {
  transition: none;
}

.carousel-slide {
  flex: 0 0 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  /* 渲染成 <a> 时去掉下划线与链接色，观感与原来的 div 一致 */
  text-decoration: none;
  color: inherit;
}

.carousel-slide--clickable {
  cursor: pointer;
}

/* 移动端：只显示 LOGO + 名称 + 说明，不显示截图 */
.carousel-slide .slide-image {
  display: none;
}

.carousel-slide .slide-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 1.5rem;
  text-align: center;
}

.carousel-slide .slide-content h3 {
  margin: 0 0 0.5rem;
  font-size: 1.1rem;
  font-weight: 500;
  text-shadow: var(--slide-text-shadow, none);
}

.carousel-slide .slide-icon {
  width: 56px;
  height: 56px;
  object-fit: contain;
  margin-bottom: 0.75rem;
}

/* 图标加载失败时的占位：只画一个图标，不加底色和圆角（与正常图标观感一致） */
.carousel-slide .slide-icon--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.75rem;
  color: inherit;
  opacity: 0.75;
}

/* 图片加载失败的占位：底色沿用幻灯片的浅色薄纱，与轮播背景保持一致 */
.img-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  width: 100%;
  height: 100%;
  padding: 1rem;
  text-align: center;
  color: inherit;
  opacity: 0.75;
}

.img-placeholder i {
  font-size: 2.5rem;
}

.img-placeholder span {
  font-size: 0.875rem;
  line-height: 1.4;
  max-width: 90%;
}

.carousel-slide .slide-content p {
  margin: 0;
  opacity: 0.9;
  font-size: 0.875rem;
  text-shadow: var(--slide-text-shadow, none);
}

/* 指示器 */
/* 指示器使用全局 .carousel-dots / .carousel-dot（与详情页截图轮播同一套样式） */

/* PC端：左侧APP信息，右侧截图 */
@media (min-width: 768px) {
  .carousel {
    height: 320px;
  }

  .carousel-slide {
    flex-direction: row;
  }

  .carousel-slide .slide-content {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    padding: 1.5rem 2.5rem 1.5rem 2rem;
    text-align: center;
    order: 1;
  }

  .carousel-slide .slide-content h3 {
    font-size: 1.5rem;
    margin-bottom: 0.75rem;
  }

  .carousel-slide .slide-icon {
    width: 64px;
    height: 64px;
    margin-bottom: 0.75rem;
  }

  .carousel-slide .slide-content p {
    font-size: 1rem;
    line-height: 1.6;
  }

  .carousel-slide .slide-image {
    display: flex;
    width: 50%;
    flex: none;
    order: 2;
    align-items: center;
    justify-content: center;
    padding: 1.25rem;
    background: rgba(0, 0, 0, 0.08);
  }

  .carousel-slide .slide-image img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    border-radius: 0.5rem;
  }
}

/* 切换按钮使用全局 .carousel-nav（与详情页截图轮播同一套样式） */
</style>
