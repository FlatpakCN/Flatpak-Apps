<script setup>
import { ref, computed, watch, onMounted, onUnmounted, onActivated, onDeactivated, onBeforeMount } from 'vue';
import { fetchAppOfTheWeek } from '../services/api.js';
import { screenshotCandidates } from '../services/catalog.js';
import { resolveUrl } from '../services/config.js';
import AppIcon from './AppIcon.vue';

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
  /** banner 模式为兜底幻灯片（title/desc），gallery 模式为 appstream screenshots 数组 */
  slides: {
    type: Array,
    default: () => [],
  },
  loading: { type: Boolean, default: false },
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

function buildSlide(app) {
  const shot = pickAppScreenshot(app);
  return {
    title: app.name || app.app_id,
    desc: app.summary || '',
    icon: resolveUrl(pickIcon(app)),
    screenshot: shot ? resolveUrl(shot.src) : '',
    shotWidth: shot?.width,
    shotHeight: shot?.height,
    app_id: app.app_id,
  };
}

async function loadAppOfTheWeek() {
  try {
    const apps = await fetchAppOfTheWeek();
    if (apps && apps.length > 0) {
      bannerSlides.value = apps.map(buildSlide);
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
  return props.slides.flatMap((shot, index) => {
    const sizes = screenshotCandidates(shot, SHOT_TARGET_WIDTH);
    if (!sizes.length) return [];
    const size = sizes.find(item => !failedImages.value.has(item.src));
    return [{
      index,
      caption: shot.caption || '',
      src: size?.src,
      shotWidth: size?.width,
      shotHeight: size?.height,
    }];
  });
});

const galleryUnavailable = computed(() => !isBanner.value && gallerySlides.value.length > 0
  && gallerySlides.value.every(slide => !slide.src));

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

// 详情图库的首尾克隆项用于循环平移。
const galleryTrackSlides = computed(() => {
  const slides = gallerySlides.value;
  if (slides.length === 0) return slides;
  return [slides[slides.length - 1], ...slides, slides[0]];
});

// ===== 轮播核心（循环、自动播放、触摸滑动） =====
// 第一张真实幻灯片的索引为 1，详情图库另有首尾克隆项。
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
  if (isBanner.value) {
    current.value = current.value % realCount.value + 1;
    return;
  }
  current.value++;
  // 如果滑到克隆的第一张（末尾位置），动画结束后跳回真实第一张
  if (current.value > realCount.value) {
    setTimeout(() => jumpTo(1), 500);
  }
}

function prev() {
  if (realCount.value <= 1) return;
  if (isBanner.value) {
    current.value = current.value === 1 ? realCount.value : current.value - 1;
    return;
  }
  current.value--;
  // 如果滑到克隆的最后一张（位置0），动画结束后跳回真实最后一张
  if (current.value < 1) {
    setTimeout(() => jumpTo(realCount.value), 500);
  }
}

function goTo(index) {
  current.value = index + 1;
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
  // 详情图库跟手移动，首页精选只在松手时切换。
  if (!isBanner.value) dragOffset.value = deltaX;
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

const currentBanner = computed(() => bannerSlides.value[activeDot.value]);

function disableLeavingBanner(el) {
  el.inert = true;
}
</script>

<template>
  <div class="carousel" :class="[`carousel--${mode}`, { 'carousel--unavailable': !loading && galleryUnavailable }]">
    <h2 v-if="isBanner" class="slide-label">本周精选</h2>
    <div v-if="isBanner && carouselLoading" class="carousel-loading">
      <div class="slide-content" role="status">
        <div class="d-flex align-items-center gap-3">
          <span class="app-skeleton slide-icon" aria-hidden="true"></span>
          <span class="app-skeleton slide-placeholder" aria-hidden="true"></span>
        </div>
        <span class="visually-hidden">正在加载本周精选</span>
      </div>
    </div>

    <template v-else-if="!isBanner && loading">
      <div class="app-skeleton gallery-skeleton" aria-hidden="true"></div>
      <template v-if="realCount !== 1">
        <div class="carousel-dots" aria-hidden="true">
          <span v-for="n in realCount || 3" :key="n" class="carousel-dot gallery-skeleton__dot">
            <span class="app-skeleton"></span>
          </span>
        </div>
        <span class="carousel-nav carousel-nav--prev gallery-skeleton__nav" aria-hidden="true">
          <span class="app-skeleton"></span>
        </span>
        <span class="carousel-nav carousel-nav--next gallery-skeleton__nav" aria-hidden="true">
          <span class="app-skeleton"></span>
        </span>
      </template>
    </template>

    <template v-else>
      <div
        v-if="isBanner"
        class="banner-stage"
        @touchstart.passive="onTouchStart"
        @touchmove="onTouchMove"
        @touchend.passive="onTouchEnd"
        @touchcancel.passive="onTouchEnd"
      >
        <Transition name="banner-fade" @before-leave="disableLeavingBanner">
          <component
            :is="currentBanner.app_id ? 'router-link' : 'div'"
            v-if="currentBanner"
            :key="activeDot"
            :to="currentBanner.app_id ? { name: 'app-detail', params: { appId: currentBanner.app_id } } : undefined"
            class="carousel-slide"
            :class="{ 'carousel-slide--clickable': currentBanner.app_id }"
          >
            <div class="slide-content">
              <div class="d-flex align-items-center gap-3">
                <img
                  v-if="currentBanner.icon && !failedImages.has(currentBanner.icon)"
                  :src="currentBanner.icon"
                  alt=""
                  class="slide-icon"
                  @error="markImageFailed($event.currentTarget.getAttribute('src'))"
                />
                <AppIcon name="box-seam" v-else class="slide-icon slide-icon--fallback" aria-hidden="true" />
                <div class="min-w-0">
                  <h3 class="line-clamp-1">{{ currentBanner.title }}</h3>
                  <p v-if="currentBanner.desc" class="line-clamp-2">{{ currentBanner.desc }}</p>
                </div>
              </div>
              <span v-if="currentBanner.app_id" class="slide-cta d-none d-md-inline">
                查看应用 <AppIcon name="arrow-right" class="ms-1" aria-hidden="true" />
              </span>
            </div>
            <div v-if="currentBanner.screenshot && !failedImages.has(currentBanner.screenshot)" class="slide-image">
              <img
                :src="currentBanner.screenshot"
                alt=""
                :width="currentBanner.shotWidth"
                :height="currentBanner.shotHeight"
                :fetchpriority="activeDot === 0 ? 'high' : undefined"
                decoding="async"
                @error="markImageFailed($event.currentTarget.getAttribute('src'))"
              />
            </div>
          </component>
        </Transition>
      </div>

      <div v-else-if="galleryUnavailable" class="img-placeholder" role="status">
        <AppIcon name="image" aria-hidden="true" />
        <span>截图暂时无法显示</span>
        <button type="button" class="btn btn-outline-primary btn-sm fp-focus" @click="failedImages = new Set()">重新加载</button>
      </div>

      <div
        v-else
        class="carousel-track"
        :class="{ 'carousel-track--no-transition': !animating }"
        :style="trackStyle"
        @touchstart.passive="onTouchStart"
        @touchmove="onTouchMove"
        @touchend.passive="onTouchEnd"
        @touchcancel.passive="onTouchEnd"
      >
        <div v-for="(slide, index) in galleryTrackSlides" :key="index" class="carousel-slide">
          <img
            v-if="slide.src"
            :key="slide.src"
            :src="slide.src"
            :alt="slide.caption"
            class="slide-shot"
            :width="slide.shotWidth || undefined"
            :height="slide.shotHeight || undefined"
            loading="lazy"
            decoding="async"
            @error="markImageFailed($event.currentTarget.getAttribute('src'))"
          />
          <div v-else class="img-placeholder">
            <AppIcon name="image" aria-hidden="true" />
            <span>这张截图暂时无法显示</span>
          </div>
        </div>
      </div>

      <!-- 指示器 -->
      <div v-if="realCount > 1 && !galleryUnavailable" class="carousel-dots">
        <button
          v-for="(_, i) in realCount"
          :key="i"
          type="button"
          class="carousel-dot"
          :class="{ 'carousel-dot--active': i === activeDot }"
          :aria-label="`第 ${i + 1} 张${itemLabel}`"
          :aria-current="i === activeDot ? 'true' : undefined"
          @click="onUserGoTo(i)"
        ></button>
      </div>

      <template v-if="realCount > 1 && !galleryUnavailable">
        <button
          type="button"
          class="carousel-nav carousel-nav--prev"
          :aria-label="`上一张${itemLabel}`"
          @click.stop="onUserPrev"
        >
          <AppIcon name="chevron-left" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="carousel-nav carousel-nav--next"
          :aria-label="`下一张${itemLabel}`"
          @click.stop="onUserNext"
        >
          <AppIcon name="chevron-right" aria-hidden="true" />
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

.img-placeholder .app-icon {
  font-size: 2.5rem;
}

.img-placeholder span {
  font-size: 0.875rem;
  line-height: 1.4;
  max-width: 90%;
}

/* 首页精选叠放新旧内容，切换时只过渡透明度。 */
.banner-stage {
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  height: 100%;
}

.banner-stage .carousel-slide {
  grid-area: 1 / 1;
}

.banner-fade-enter-active,
.banner-fade-leave-active {
  transition: opacity 0.22s ease;
}

.banner-fade-enter-from,
.banner-fade-leave-to {
  opacity: 0;
}

.banner-fade-leave-active {
  pointer-events: none;
}

.carousel--banner {
  height: 8.75rem;
  color: var(--fp-ink);
  background: var(--fp-tint);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-panel-radius);
  box-shadow: none;
}

.carousel--banner .carousel-slide--clickable:focus-visible {
  outline: 2px solid var(--fp-accent);
  outline-offset: -4px;
}

.carousel--banner .slide-content {
  flex: 1;
  min-width: 0;
  padding: 2rem 0.875rem 2.75rem;
  display: grid;
  align-content: center;
  gap: 0.5rem;
}

.slide-label {
  position: absolute;
  inset: 0.75rem auto auto 0.875rem;
  margin: 0;
  pointer-events: none;
  color: var(--fp-accent);
  font-size: 0.8125rem;
  font-weight: 600;
}

.carousel--banner .slide-content h3 {
  margin: 0 0 0.125rem;
  font-size: 1rem;
  font-weight: 600;
}

.carousel--banner .slide-content p {
  margin: 0;
  color: var(--fp-muted);
  font-size: 0.875rem;
  line-height: 1.35;
}

.carousel--banner .slide-icon {
  inline-size: 2.75rem;
  block-size: 2.75rem;
  object-fit: contain;
  flex: none;
}

.carousel--banner .slide-icon--fallback {
  display: grid;
  place-items: center;
  color: var(--fp-accent);
  font-size: 1.5rem;
}

.slide-cta {
  color: var(--fp-accent);
  font-size: 0.8125rem;
  font-weight: 600;
}

.carousel-slide--clickable:hover .slide-cta {
  text-decoration: underline;
  text-underline-offset: 0.17em;
}

.slide-placeholder {
  inline-size: min(65%, 10rem);
  block-size: 0.875rem;
}

.carousel--banner .slide-image {
  display: none;
}

.carousel--banner .carousel-nav {
  top: auto;
  bottom: 0.375rem;
  transform: none;
  width: 2rem;
  height: 2rem;
  color: var(--fp-accent);
  background: var(--fp-surface);
  border-color: var(--fp-border);
  box-shadow: none;
}

.carousel--banner .carousel-nav:hover {
  background: var(--fp-tint);
  border-color: var(--fp-accent);
}

.carousel--banner .carousel-nav--prev {
  left: auto;
  right: 2.875rem;
}

.carousel--banner .carousel-nav--next {
  right: 0.5rem;
}

.carousel--banner .carousel-dots {
  left: 0.75rem;
  bottom: 0.625rem;
  gap: 0;
  max-width: calc(100% - 6.75rem);
  overflow-x: auto;
  padding-inline: 0.25rem;
  background: var(--fp-surface);
  border: 1px solid var(--fp-border);
  transform: none;
  backdrop-filter: none;
}

.carousel--banner .carousel-dot {
  flex: 0 0 1.125rem;
}

.carousel--banner .carousel-dot::before {
  background: var(--fp-muted);
  opacity: 0.6;
}

.carousel--banner .carousel-dot--active::before,
.carousel--banner .carousel-dot:hover::before {
  background: var(--fp-accent);
  opacity: 1;
}

.carousel--banner .carousel-dot:focus-visible::before {
  box-shadow: 0 0 0 2px var(--fp-accent);
}

@media (min-width: 768px) {
  .carousel--banner {
    --featured-image-width: 52%;
    height: clamp(12rem, 17.25vw, 15.5rem);
  }

  .carousel--banner .slide-content {
    padding: 2.125rem 0.75rem 3.25rem 1.125rem;
  }

  .carousel--banner .slide-label {
    inset: 1rem auto auto 1.125rem;
  }

  .carousel--banner .slide-content h3 {
    font-size: clamp(1.125rem, 1.55vw, 1.5rem);
  }

  .carousel--banner .slide-icon {
    inline-size: clamp(2.75rem, 4vw, 3.625rem);
    block-size: clamp(2.75rem, 4vw, 3.625rem);
  }

  .carousel--banner .slide-image {
    display: grid;
    flex: 0 0 var(--featured-image-width);
    min-width: 0;
    min-height: 0;
    place-items: center;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    margin: 0.75rem 0.75rem 0.75rem 0;
    padding: 1px;
    overflow: hidden;
  }

  .carousel--banner .slide-image img {
    display: block;
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    border-radius: var(--fp-panel-radius);
    outline: 1px solid var(--fp-border);
  }

  .carousel--banner .carousel-nav {
    bottom: 0.75rem;
  }

  .carousel--banner .carousel-nav--prev {
    right: calc(var(--featured-image-width) + 3.125rem);
  }

  .carousel--banner .carousel-nav--next {
    right: calc(var(--featured-image-width) + 0.75rem);
  }

  .carousel--banner .carousel-dots {
    left: 1rem;
    bottom: 0.9375rem;
    max-width: calc(100% - var(--featured-image-width) - 6.375rem);
  }
}

@media (min-width: 992px) {
  .carousel--banner {
    --featured-image-width: 56%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .banner-fade-enter-active,
  .banner-fade-leave-active,
  .carousel--banner .app-skeleton {
    animation: none;
    transition: none;
  }
}

/* ===== gallery 模式（详情页截图） ===== */
.carousel--gallery {
  height: 360px;
  /* 与详情页原先的 rounded-3（--bs-border-radius-lg）一致 */
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-panel-radius);
  background: var(--fp-surface);
  box-shadow: none;
}

.carousel--gallery .carousel-nav,
.carousel--gallery .carousel-dots {
  background: var(--fp-surface);
  color: var(--fp-accent);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-control-radius);
  box-shadow: none;
  backdrop-filter: none;
}

.carousel--gallery .carousel-nav:is(:hover, :focus-visible) {
  background: var(--fp-tint);
}

.carousel--gallery .carousel-dot::before {
  background: var(--fp-muted);
}

.carousel--gallery .carousel-dot--active::before {
  background: var(--fp-accent);
}

.gallery-skeleton {
  height: 100%;
  max-width: 100%;
  margin-inline: auto;
  aspect-ratio: 16 / 9;
  border-radius: var(--fp-control-radius);
}

.gallery-skeleton__dot,
.gallery-skeleton__nav {
  pointer-events: none;
}

.gallery-skeleton__dot::before {
  display: none;
}

.gallery-skeleton__dot > .app-skeleton,
.gallery-skeleton__nav > .app-skeleton {
  width: 0.375rem;
  height: 0.375rem;
}

.gallery-skeleton__dot:first-child > .app-skeleton {
  width: 1rem;
}

.carousel.carousel--unavailable {
  height: 9.5rem;
}

@media (prefers-reduced-motion: reduce) {
  .carousel-track {
    transition: none;
  }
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
