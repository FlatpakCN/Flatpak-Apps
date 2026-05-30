<script setup>
import '@mdui/icons/chevron-left.js';
import '@mdui/icons/chevron-right.js';
import { ref, computed, watch, onMounted, onUnmounted, onBeforeMount, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { setColorScheme } from 'mdui/functions/setColorScheme.js';
import { fetchAppOfTheWeek } from '../services/api.js';
import { resolveUrl } from '../services/config.js';
import { getIconColor } from '../services/iconColorCache.js';

const router = useRouter();

const props = defineProps({
  slides: {
    type: Array,
    default: () => [
      {
        title: '浏览已安装的应用',
        desc: '查看系统中所有 Flatpak 应用',
        gradient: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      },
      {
        title: '发现新应用',
        desc: '从 Flathub 探索成千上万的 Flatpak 应用',
        gradient: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
      },
      {
        title: '一键管理',
        desc: '安装、更新、卸载，轻松搞定',
        gradient: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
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

// 用于渲染的列表：[克隆最后一张, ...真实列表, 克隆第一张]
const displaySlides = computed(() => {
  const slides = carouselSlides.value;
  if (slides.length <= 1) return slides;
  return [slides[slides.length - 1], ...slides, slides[0]];
});

onBeforeMount(() => {
  fallbackSlides.value = props.slides;
});

function pickScreenshot(app) {
  const screenshots = app?.screenshots;
  if (!Array.isArray(screenshots) || screenshots.length === 0) return '';
  const shot = screenshots.find(s => s.default === true) || screenshots[0];
  if (!Array.isArray(shot.sizes) || shot.sizes.length === 0) return '';
  const sizes = [...shot.sizes].sort((a, b) => (b.width * b.height) - (a.width * a.height));
  return sizes[0]?.src || '';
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
  };
  // 直接使用每周精选返回的完整数据（已含 screenshots/icons）
  const screenshot = pickScreenshot(app);
  if (screenshot) slide.screenshot = resolveUrl(screenshot);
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
        apps.slice(0, 5).map(app => buildSlide(app))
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

function onSlideClick(slide) {
  if (slide.app_id) {
    router.push({ name: 'app-detail', params: { appId: slide.app_id } });
  }
}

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

// 轮播图加载完成后，给每个 slide 应用动态配色
watch(carouselSlides, (slides) => {
  if (!slides.length) return;
  nextTick(() => {
    const carouselEl = document.querySelector('.carousel');
    const slideEls = document.querySelectorAll('.carousel-slide');
    // 取第一张有颜色的 slide 的颜色应用到整个 carousel（指示器用）
    const firstColor = slides.find(s => s.color)?.color;
    if (firstColor && carouselEl) {
      setColorScheme(firstColor, { target: carouselEl });
    }
    slides.forEach((slide, i) => {
      if (slide.color && slideEls[i + 1]) {
        // +1 因为 displaySlides 前面有一个克隆项
        setColorScheme(slide.color, { target: slideEls[i + 1] });
      }
    });
  });
}, { flush: 'post' });
</script>

<template>
  <div class="carousel">
    <div v-if="carouselLoading" class="carousel-loading">
      <mdui-circular-progress></mdui-circular-progress>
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
        <div
          v-for="(slide, i) in displaySlides"
          :key="i"
          class="carousel-slide"
          :class="{ 'carousel-slide--clickable': slide.app_id }"
          @click="onSlideClick(slide)"
        >
          <div class="slide-content">
            <img v-if="slide.icon" :src="slide.icon" :alt="slide.title" class="slide-icon" />
            <h3>{{ slide.title }}</h3>
            <p v-if="slide.desc">{{ slide.desc }}</p>
          </div>
          <div class="slide-image" v-if="slide.screenshot || slide.icon">
            <img :src="slide.screenshot || slide.icon" :alt="slide.title" />
          </div>
        </div>
      </div>

      <!-- 指示器 -->
      <div v-if="realCount > 1" class="carousel-dots">
        <span
          v-for="(_, i) in realCount"
          :key="i"
          class="carousel-dot"
          :class="{ 'carousel-dot--active': i === activeDot }"
          @click="onUserGoTo(i)"
        ></span>
      </div>

      <template v-if="realCount > 1">
        <mdui-button-icon class="carousel-btn carousel-btn--prev" @click="onUserPrev">
          <mdui-icon-chevron-left></mdui-icon-chevron-left>
        </mdui-button-icon>
        <mdui-button-icon class="carousel-btn carousel-btn--next" @click="onUserNext">
          <mdui-icon-chevron-right></mdui-icon-chevron-right>
        </mdui-button-icon>
      </template>
    </template>
  </div>
</template>

<style scoped>
.carousel {
  position: relative;
  overflow: hidden;
  user-select: none;
  background: rgb(var(--mdui-color-primary-container, 26 26 26));
  height: 200px;
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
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
  transition: transform 0.5s ease;
}

.carousel-track--no-transition {
  transition: none !important;
}

.carousel-slide {
  flex: 0 0 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  color: rgb(var(--mdui-color-on-primary-container, 255 255 255));
  background: rgb(var(--mdui-color-primary-container, 26 26 26));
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
  padding: 24px;
  text-align: center;
}

.carousel-slide .slide-content h3 {
  margin: 0 0 8px;
  font-size: 1.1rem;
  font-weight: 500;
}

.carousel-slide .slide-icon {
  width: 56px;
  height: 56px;
  border-radius: 14px;
  object-fit: contain;
  margin-bottom: 12px;
  background: rgba(var(--mdui-color-on-primary-container, 255 255 255), 0.1);
}

.carousel-slide .slide-content p {
  margin: 0;
  opacity: 0.85;
  font-size: 0.875rem;
}

/* 指示器 */
.carousel-dots {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 6px;
  z-index: 1;
}

.carousel-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(var(--mdui-color-on-primary-container, 255 255 255), 0.4);
  cursor: pointer;
  transition: all 0.3s ease;
}

.carousel-dot--active {
  background: rgb(var(--mdui-color-on-primary-container, 255 255 255));
  width: 18px;
  border-radius: 3px;
}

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
    padding: 24px 40px 24px 32px;
    text-align: center;
    order: 1;
  }

  .carousel-slide .slide-content h3 {
    font-size: 1.5rem;
    margin-bottom: 12px;
  }

  .carousel-slide .slide-icon {
    width: 64px;
    height: 64px;
    border-radius: 16px;
    margin-bottom: 12px;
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
    padding: 20px;
    background: rgb(var(--mdui-color-surface-container, 34 34 34));
  }

  .carousel-slide .slide-image img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    border-radius: 8px;
  }
}

.carousel-btn {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background: rgba(var(--mdui-color-on-primary-container, 255 255 255), 0.2);
  backdrop-filter: blur(4px);
  color: rgb(var(--mdui-color-on-primary-container, 255 255 255));
}

.carousel-btn:hover {
  background: rgba(var(--mdui-color-on-primary-container, 255 255 255), 0.35);
}

.carousel-btn--prev {
  left: 12px;
}

.carousel-btn--next {
  right: 12px;
}
</style>
