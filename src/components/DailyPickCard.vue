<script setup>
/**
 * 首页「每日应用」卡片
 *
 * 两种版式，随尺寸切换：
 * - ≥540px：与轮播并排，卡片被拉伸到与轮播等高 → 纵向居中版式（标签 + 大图标 + 名称 + 简介）
 * - <540px：改为上下两栏，卡片整行宽、高度自然 → 横向版式，与 AppCard 一致
 *
 * 卡片底色跟随该应用图标的主色调（与首页轮播每张幻灯片的处理一致）。
 */
import { computed, ref, watch } from 'vue';
import config, { resolveUrl } from '../services/config.js';
import { getIconColor } from '../services/iconColorCache.js';
import { mixColor, parseColor } from '../services/theme.js';
import { useDarkMode } from '../composables/useDarkMode.js';

const props = defineProps({
  /** 每日精选数据：{ app_id, name, summary, icon } */
  pick: { type: Object, default: null },
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['open']);
const { isDark } = useDarkMode();

const resolvedIcon = computed(() => resolveUrl(props.pick?.icon || ''));
const iconFailed = ref(false);
const showIcon = computed(
  () =>
    !iconFailed.value &&
    !!resolvedIcon.value &&
    (resolvedIcon.value.startsWith('http') || resolvedIcon.value.startsWith('/')),
);

// ===== 跟随图标主色的底色 =====
const iconColor = ref('');

watch(
  () => props.pick?.app_id,
  async (appId) => {
    iconColor.value = '';
    if (!appId) return;
    const url = resolvedIcon.value;
    if (!url || (!url.startsWith('http') && !url.startsWith('/'))) return;
    // 取不到主色（图片跨域/加载失败）时退回品牌主色，避免卡片变成一块灰底
    iconColor.value = (await getIconColor(url)) || config.colorScheme;
  },
  { immediate: true },
);

/** 悬浮 / 按下状态：用于在同色系里调整底色深浅 */
const hovered = ref(false);
const pressed = ref(false);

const cardStyle = computed(() => {
  if (!iconColor.value) return null;

  const level = pressed.value ? 'active' : hovered.value ? 'hover' : 'idle';
  // 浅色模式：底色调浅，悬浮再深一档；暗色模式：底色压暗，悬浮提亮一档
  const ratio = isDark.value
    ? { idle: 0.62, hover: 0.5, active: 0.42 }[level]
    : { idle: 0.42, hover: 0.28, active: 0.18 }[level];
  const target = isDark.value ? '#000000' : '#ffffff';

  return {
    backgroundColor: mixColor(iconColor.value, target, ratio),
    color: isDark.value ? '#ffffff' : '#1a1a1a',
  };
});

/** 取色相（0~360），灰阶返回 -1 */
function hueOf({ r, g, b }) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return -1;
  const d = max - min;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

/**
 * 图标主色与「每日应用」标签底色（品牌主色）色相接近时，
 * 标签改用警示色，避免两者糊在一起。
 */
const badgeClass = computed(() => {
  if (!iconColor.value) return 'text-bg-primary';
  const a = parseColor(iconColor.value);
  const b = parseColor(config.colorScheme);
  if (!a || !b) return 'text-bg-primary';

  const ha = hueOf(a);
  const hb = hueOf(b);
  if (ha < 0 || hb < 0) return 'text-bg-primary';

  const diff = Math.min(Math.abs(ha - hb), 360 - Math.abs(ha - hb));
  return diff < 40 ? 'text-bg-danger' : 'text-bg-primary';
});

/** 整张卡片可点击，点击后打开该应用详情 */
function onOpen() {
  if (!props.pick?.app_id) return;
  emit('open', props.pick.app_id);
}

function onKeydown(event) {
  if (!props.pick?.app_id) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    onOpen();
  }
}
</script>

<template>
  <div
    class="card daily-pick flex-grow-1"
    :class="{ 'daily-pick--clickable': !!pick, 'daily-pick--tinted': !!cardStyle }"
    :style="cardStyle"
    :role="pick ? 'button' : undefined"
    :tabindex="pick ? 0 : undefined"
    @click="onOpen"
    @keydown="onKeydown"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false; pressed = false"
    @mousedown="pressed = true"
    @mouseup="pressed = false"
  >
    <!-- 加载中：与首页轮播一致的加载动画 -->
    <div v-if="loading" class="daily-pick__loading">
      <div class="spinner-border text-primary" role="status">
        <span class="visually-hidden">加载中...</span>
      </div>
    </div>

    <div v-else-if="pick" class="card-body daily-pick__body">
      <div class="daily-pick__icon flex-shrink-0">
        <img v-if="showIcon" :src="resolvedIcon" :alt="pick.name" @error="iconFailed = true" />
        <i v-else class="bi bi-box-seam daily-pick__fallback" aria-hidden="true"></i>
      </div>

      <div class="daily-pick__text min-w-0">
        <span class="badge rounded-pill fw-normal daily-pick__badge" :class="badgeClass">每日应用</span>
        <div class="daily-pick__title line-clamp-1">{{ pick.name || pick.app_id }}</div>
        <div v-if="pick.summary" class="daily-pick__desc line-clamp-2">
          {{ pick.summary }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 默认（与轮播并排的纯色面板）：不加边框和阴影，与轮播幻灯片观感一致；
   未取到主色（加载中 / 图片取色失败）时用次级底色兜底，避免整块看不见 */
.daily-pick {
  border: 0;
  box-shadow: none;
  background-color: var(--bs-body-bg);
  border-radius: var(--app-radius);
  transition: background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}


.daily-pick--clickable {
  cursor: pointer;
}


.daily-pick--clickable:focus-visible {
  outline: none;
  border-color: var(--app-primary);
  box-shadow: 0 0 0 0.25rem rgba(var(--app-primary-rgb), 0.25);
}

/* 加载中：与轮播的加载态一致（居中转圈） */
.daily-pick__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 6rem;
}

/* ===== 版式一（≥540px）：与轮播并排的「高卡片」，纵向居中 ===== */
.daily-pick__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  text-align: center;
}

.daily-pick__text {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
}

/* 标签独占一行，应用名再长也不会被它挤掉 */
.daily-pick__badge {
  align-self: center;
}

.daily-pick__title,
.daily-pick__desc {
  width: 100%;
}

.daily-pick__icon {
  width: 72px;
  height: 72px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 1rem;
  overflow: hidden;
}

/* 图标必须撑满并等比缩放：漏掉这条时 <img> 会按原始尺寸（128px）渲染，
   再被外框的 overflow: hidden 裁掉，看起来就是"图标被放大并截了一块" */
.daily-pick__icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.daily-pick__fallback {
  font-size: 1.75rem;
  color: var(--bs-secondary-color);
}

.daily-pick__title {
  font-weight: 500;
  line-height: 1.4;
}

.daily-pick__desc {
  margin-top: 0.25rem;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: var(--bs-secondary-color);
}

/* 跟随主色着色时底色恒为浅色，文字统一用深色（与首页轮播一致） */
.daily-pick--tinted .daily-pick__desc {
  color: inherit;
  opacity: 0.75;
}

/* ===== 版式二（<540px）：上下两栏后的「整行矮卡片」，横向，与 AppCard 一致 ===== */
@media (max-width: 539.98px) {
  /* 单独一行时只加阴影，边框与并排时同样不加 */
  .daily-pick {
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08), 0 2px 8px rgba(0, 0, 0, 0.06);
  }

  /* 单独一行时悬浮加深阴影 */
  .daily-pick--clickable:hover {
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1), 0 4px 14px rgba(var(--app-primary-rgb), 0.18);
  }

  .daily-pick--clickable:active {
    box-shadow: 0 1px 3px rgba(var(--app-primary-rgb), 0.25);
  }

  .daily-pick__body {
    flex-direction: row;
    align-items: center;
    gap: 1rem;
    text-align: left;
  }

  .daily-pick__text {
    align-items: flex-start;
  }

  .daily-pick__badge {
    /* 手机端整行卡片：标签靠右 */
    align-self: flex-end;
  }

  .daily-pick__icon {
    width: 3rem;
    height: 3rem;
    border-radius: 0.75rem;
  }

  .daily-pick__fallback {
    font-size: 1.5rem;
  }

  .daily-pick__title {
    font-size: 1rem;
  }

  .daily-pick__desc {
    font-size: 0.875rem;
    line-height: 1.4;
    min-height: calc(1.4 * 0.875rem * 2);
  }
}

.min-w-0 {
  min-width: 0;
}
</style>
