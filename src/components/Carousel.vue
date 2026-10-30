<script setup>
import { ref, computed, watch, onMounted, onUnmounted, onActivated, onDeactivated, onBeforeMount } from 'vue';
import { fetchAppOfTheWeek } from '../services/api.js';
import { resolveUrl } from '../services/config.js';
import { getIconColor } from '../services/iconColorCache.js';
import { lighten, mixColor, readableTextColor } from '../services/theme.js';
import { useDarkMode } from '../composables/useDarkMode.js';

const { isDark } = useDarkMode();

const props = defineProps({
  /**
   * 展示模式：
   * - banner：首页横幅。自动拉取「每周精选」，失败时回退到 slides 兜底数据；
   *   幻灯片为「应用信息 + 截图」双栏布局，带 app_id 的可点击跳转详情。
   * - gallery：图库。slides 直接传 appstream screenshots 原始数组，单张大图居中展示。
   */
  mode: {
    type: String,
    default: 'banner',
    validator: (v) => ['banner', 'gallery'].includes(v),
  },
  /** banner 模式为兜底幻灯片（title/desc/color），gallery 模式为 appstream screenshots 数组 */
  slides: {
    type: Array,
    default: () => [],
  },
  /** 是否自动轮播（用户操作后暂停，5 秒无操作后恢复） */
  autoplay: {
    type: Boolean,
    default: true,
  },
  /** 无障碍标签里的条目名（如「截图」），拼进「第 N 张截图」「上一张截图」 */
  itemLabel: {
    type: String,
    default: '',
  },
});

const isBanner = computed(() => props.mode === 'banner');

// ===== 幻灯片数据 =====
// banner 模式：内部拉取每周精选，失败时回退 props.slides
const bannerSlides = ref([]);
const fallbackSlides = ref([]);
const carouselLoading = ref(true);

/** 截图目标宽度：按 2x DPR 估算展示需求，选「刚好覆盖」的最小尺寸截图，
 *  避免为小图区域加载原图（此前取最大尺寸，首页 6 张轮播图直接拉了 3.8MB 的原始 PNG） */
const SHOT_TARGET_WIDTH = 800;

/** 从 appstream 截图的 sizes 里挑一档：刚好覆盖目标宽度的最小图，否则最大图 */
function pickShotSize(sizes) {
  if (!Array.isArray(sizes) || sizes.length === 0) return null;
  const sorted = [...sizes].filter((s) => s.src).sort((a, b) => (a.width || 0) - (b.width || 0));
  if (sorted.length === 0) return null;
  return sorted.find((s) => (s.width || 0) >= SHOT_TARGET_WIDTH) || sorted[sorted.length - 1];
}

/** 应用封面截图：优先取标记为 default 的那张，再挑尺寸 */
function pickAppScreenshot(app) {
  const screenshots = app?.screenshots;
  if (!Array.isArray(screenshots) || screenshots.length === 0) return null;
  const shot = screenshots.find((s) => s.default === true) || screenshots[0];
  return pickShotSize(shot.sizes);
}

function pickIcon(app) {
  if (Array.isArray(app?.icons) && app.icons.length > 0) {
    const sorted = [...app.icons]
      .filter((i) => i.url)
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
  const screenshot = pickAppScreenshot(app);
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
      bannerSlides.value = await Promise.all(
        apps.map(app => buildSlide(app))
      );
    } else {
      bannerSlides.value = fallbackSlides.value;
    }
  } catch (err) {
    console.warn('获取本周精选应用失败，使用备用数据', err);
    bannerSlides.value = fallbackSlides.value;
  } finally {
    carouselLoading.value = false;
  }
}

// gallery 模式：把 appstream screenshots 规范为渲染用的幻灯片
const gallerySlides = computed(() => {
  if (!Array.isArray(props.slides)) return [];
  return props.slides
    .map((s) => {
      const size = pickShotSize(s?.sizes);
      if (!size) return null;
      return {
        caption: s.caption || '',
        src: resolveUrl(size.src),
        shotWidth: size.width || 0,
        shotHeight: size.height || 0,
      };
    })
    .filter(Boolean);
});

// 统一的渲染数据源
const carouselSlides = computed(() => (isBanner.value ? bannerSlides.value : gallerySlides.value));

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

/** banner 幻灯片右侧展示的图片：优先截图，退化为图标 */
function slideImage(slide) {
  return slide.screenshot || slide.icon || '';
}

// 用于渲染的列表：[克隆最后一张, ...真实列表, 克隆第一张]。
// 单张时也保持这个结构（[s, s, s]），current=1 恒指向第一张真实幻灯片。
const displaySlides = computed(() => {
  const slides = carouselSlides.value;
  if (slides.length === 0) return slides;
  return [slides[slides.length - 1], ...slides, slides[0]];
});

// ===== 轮播核心（循环、自动播放、触摸滑动） =====
// 当前索引（包含克隆项，0 = 最后一张的克隆，1 = 第一张真实项）
const current = ref(1);
const animating = ref(true);
let timer = null;
const interval = 5000;

/** 拖拽过程中的横向偏移（px），跟手用 */
const dragOffset = ref(0);

const trackStyle = computed(() => ({
  transform: `translateX(calc(-${current.value * 100}% + ${dragOffset.value}px))`,
}));

onBeforeMount(() => {
  fallbackSlides.value = props.slides;
});

function stopAutoplay() {
  clearInterval(timer);
  timer = null;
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
}

// 用户操作后暂停自动轮播，延迟后恢复
const resumeDelay = 5000;
let resumeTimer = null;

function pauseAndResume() {
  stopAutoplay();
  clearTimeout(resumeTimer);
  if (!props.autoplay) return;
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
  pauseAndResume();
}

onMounted(() => {
  if (isBanner.value) loadAppOfTheWeek();
  if (props.autoplay) timer = setInterval(next, interval);
});

onUnmounted(() => {
  stopAutoplay();
  clearTimeout(resumeTimer);
});

// keep-alive 停活时停止自动轮播，重新激活时恢复，避免不可见时定时器空转
onDeactivated(() => {
  stopAutoplay();
  clearTimeout(resumeTimer);
});

onActivated(() => {
  if (props.autoplay) {
    stopAutoplay();
    timer = setInterval(next, interval);
  }
});

// 幻灯片列表变化（gallery 模式切换应用等）后校正越界索引
watch(realCount, () => {
  if (realCount.value > 0 && (current.value < 1 || current.value > realCount.value)) {
    current.value = 1;
  }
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
  stopAutoplay();
  clearTimeout(resumeTimer);
  // 停止过渡动画，使拖拽跟手
  animating.value = false;
  dragOffset.value = 0;
}

function onTouchMove(e) {
  if (realCount.value <= 1) return;
  const touch = e.touches[0];
  const deltaX = touch.clientX - touchStartX;
  const deltaY = touch.clientY - touchStartY;

  // 先判断是否水平滑动（横向位移大于纵向且超过 5px），否则交给页面纵向滚动
  if (!isSwiping) {
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 5) isSwiping = true;
    else return;
  }

  e.preventDefault();
  touchDeltaX = deltaX;
  // 实时跟手偏移
  dragOffset.value = deltaX;
}

function onTouchEnd() {
  if (realCount.value <= 1) {
    animating.value = true;
    return;
  }
  // 归零偏移并恢复过渡：达到阈值就切换，否则自动回弹到当前张
  dragOffset.value = 0;
  animating.value = true;

  if (isSwiping) {
    isSwiping = false;
    if (touchDeltaX < -swipeThreshold) next();
    else if (touchDeltaX > swipeThreshold) prev();
  }
  pauseAndResume();
}

// 指示器当前激活索引（0-based，对应真实幻灯片）
const activeDot = computed(() => {
  if (realCount.value <= 1) return 0;
  if (current.value > realCount.value) return 0;
  if (current.value < 1) return realCount.value - 1;
  return current.value - 1;
});

/**
 * banner 单张幻灯片的背景与文字色。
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
</script>

<template>
  <div class="carousel" :class="`carousel--${mode}`">
    <div v-if="isBanner && carouselLoading" class="carousel-loading">
      <div class="spinner-border text-primary" role="status">
        <span class="visually-hidden">加载中...</span>
      </div>
    </div>

    <template v-else>
      <div
        class="carousel-track"
        :class="{ 'carousel-track--no-transition': !animating }"
        :style="trackStyle"
        @touchstart.passive="onTouchStart"
        @touchmove="onTouchMove"
        @touchend.passive="onTouchEnd"
        @touchcancel.passive="onTouchEnd"
      >
        <!-- 带 app_id 的幻灯片是站内真实链接（<a>）：爬虫可抓取，中键/Ctrl 新标签打开 -->
        <component
          :is="slide.app_id ? 'router-link' : 'div'"
          :to="slide.app_id ? { name: 'app-detail', params: { appId: slide.app_id } } : undefined"
          v-for="(slide, i) in displaySlides"
          :key="i"
          class="carousel-slide"
          :class="{ 'carousel-slide--clickable': slide.app_id }"
          :style="isBanner ? slideStyle(slide) : undefined"
        >
          <!-- banner 模式：左侧应用信息，右侧截图（移动端只显示信息） -->
          <template v-if="isBanner">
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
          </template>

          <!-- gallery 模式：单张大图居中 -->
          <template v-else>
            <img
              v-if="!failedImages.has(slide.src)"
              :src="slide.src"
              :alt="slide.caption"
              class="slide-shot"
              :width="slide.shotWidth || undefined"
              :height="slide.shotHeight || undefined"
              loading="lazy"
              decoding="async"
              @error="markImageFailed(slide.src)"
            />
            <div v-else class="img-placeholder">
              <i class="bi bi-image" aria-hidden="true"></i>
              <span>{{ slide.caption || '截图加载失败' }}</span>
            </div>
          </template>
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
          :aria-label="`第 ${i + 1} 张${itemLabel}`"
          @click="onUserGoTo(i)"
        ></button>
      </div>

      <template v-if="realCount > 1">
        <button
          type="button"
          class="carousel-nav carousel-nav--prev"
          :aria-label="`上一张${itemLabel}`"
          @click.stop="onUserPrev"
        >
          <i class="bi bi-chevron-left" aria-hidden="true"></i>
        </button>
        <button
          type="button"
          class="carousel-nav carousel-nav--next"
          :aria-label="`下一张${itemLabel}`"
          @click.stop="onUserNext"
        >
          <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </button>
      </template>
    </template>
  </div>
</template>

<style scoped>
/* ===== 基础结构（两种模式共用） ===== */
.carousel {
  position: relative;
  overflow: hidden;
  user-select: none;
  background: var(--bs-secondary-bg);
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
  /* 横向滑动交给轮播手势，纵向仍可滚动页面 */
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
  /* 渲染成 <a> 时去掉下划线与链接色，观感与原来的 div 一致 */
  text-decoration: none;
  color: inherit;
}

.carousel-slide--clickable {
  cursor: pointer;
}

/* 图片加载失败的占位：布局两种模式共用，文字色由各模式微调 */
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

/* ===== banner 模式（首页横幅） ===== */
.carousel--banner {
  height: 200px;
}

.carousel--banner .carousel-slide {
  flex-direction: column;
}

/* 移动端：只显示 LOGO + 名称 + 说明，不显示截图 */
.carousel--banner .slide-image {
  display: none;
}

.carousel--banner .slide-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 1.5rem;
  text-align: center;
}

.carousel--banner .slide-content h3 {
  margin: 0 0 0.5rem;
  font-size: 1.1rem;
  font-weight: 500;
  text-shadow: var(--slide-text-shadow, none);
}

.carousel--banner .slide-icon {
  width: 56px;
  height: 56px;
  object-fit: contain;
  margin-bottom: 0.75rem;
}

/* 图标加载失败时的占位：只画一个图标，不加底色和圆角（与正常图标观感一致） */
.carousel--banner .slide-icon--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.75rem;
  color: inherit;
  opacity: 0.75;
}

.carousel--banner .slide-content p {
  margin: 0;
  opacity: 0.9;
  font-size: 0.875rem;
  text-shadow: var(--slide-text-shadow, none);
}

/* PC端：左侧APP信息，右侧截图 */
@media (min-width: 768px) {
  .carousel--banner {
    height: 320px;
  }

  .carousel--banner .carousel-slide {
    flex-direction: row;
  }

  .carousel--banner .slide-content {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    padding: 1.5rem 2.5rem 1.5rem 2rem;
    text-align: center;
    order: 1;
  }

  .carousel--banner .slide-content h3 {
    font-size: 1.5rem;
    margin-bottom: 0.75rem;
  }

  .carousel--banner .slide-icon {
    width: 64px;
    height: 64px;
    margin-bottom: 0.75rem;
  }

  .carousel--banner .slide-content p {
    font-size: 1rem;
    line-height: 1.6;
  }

  .carousel--banner .slide-image {
    display: flex;
    width: 50%;
    flex: none;
    order: 2;
    align-items: center;
    justify-content: center;
    padding: 1.25rem;
    background: rgba(0, 0, 0, 0.08);
  }

  .carousel--banner .slide-image img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    border-radius: 0.5rem;
  }
}

/* ===== gallery 模式（详情页截图） ===== */
.carousel--gallery {
  height: 360px;
  /* 与详情页原先的 rounded-3（--bs-border-radius-lg）一致 */
  border-radius: var(--bs-border-radius-lg);
}

.carousel--gallery .carousel-slide {
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

/* 截图占位用次级文字色（banner 占位沿用幻灯片配色） */
.carousel--gallery .img-placeholder {
  color: var(--bs-secondary-color);
}

.slide-shot {
  height: 100%;
  width: auto;
  max-width: 100%;
  display: block;
  object-fit: contain;
}

@media (max-width: 600px) {
  .carousel--gallery {
    height: 50vw;
  }

  .slide-shot {
    width: 100%;
    height: 100%;
  }
}

/* 指示器与切换按钮使用全局 .carousel-nav / .carousel-dots（style.css 中各轮播共用同一套） */
</style>
