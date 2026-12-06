<script setup>
import { computed, ref, watch } from 'vue';
import { resolveUrl } from '../services/config.js';
import { isAppFavorite, toggleAppFavorite } from '../services/userFavorites.js';

const props = defineProps({
  icon: { type: String, default: '' },
  title: { type: String, required: true },
  desc: { type: String, default: '' },
  /** 可选，传入 app_id 时用 API 图标地址 */
  appId: { type: String, default: '' },
  /** 紧凑版：更小的图标与内边距、摘要只留一行（详情页侧栏使用） */
  compact: { type: Boolean, default: false },
  /** 管理员推荐的 AppStream 元数据标记（is_recommended） */
  recommended: { type: Boolean, default: false },
  /** 开发者名称（列表接口字段 developer_name，可空） */
  developer: { type: String, default: '' },
  /** 分类展示文案（已由调用方解析成中文，可空） */
  category: { type: String, default: '' },
  /** 是否显示收藏角标（无 app-id 时始终隐藏） */
  showFavorite: { type: Boolean, default: true },
});

// 解析图标：优先用传入的 icon
const resolvedIcon = computed(() => {
  if (props.icon) return resolveUrl(props.icon);
  return '';
});

const isImageUrl = computed(() => {
  const url = resolvedIcon.value;
  return url && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('/'));
});

/** 图标加载失败（404 等）后回退占位图标；换图标时重置，允许重试 */
const iconFailed = ref(false);
watch(() => props.icon, () => { iconFailed.value = false; });

/** 信息行：开发者 · 分类，两者都有才显示分隔点 */
const metaText = computed(() => {
  const parts = [props.developer, props.category].filter((item) => item && item.trim());
  return parts.join(' · ');
});

/** 收藏状态读账户收藏服务（线上保存，登录后自动同步） */
const isFav = computed(() => props.appId && isAppFavorite(props.appId));

function onToggleFavorite() {
  toggleAppFavorite({
    id: props.appId,
    name: props.title,
    summary: props.desc,
    icon: props.icon,
  });
}
</script>

<template>
  <!-- 站内真实链接（<a href="/app/xxx">）：对爬虫可见、支持中键/Ctrl 新标签打开；无 app-id 时退回纯展示 div -->
  <component
    :is="appId ? 'router-link' : 'div'"
    :to="appId ? { name: 'app-detail', params: { appId } } : undefined"
    class="card app-card h-100"
    :class="{ 'app-card--clickable': appId, 'app-card--compact': compact }"
    :title="title"
  >
    <!-- 收藏角标：阻断卡片链接的跳转 -->
    <button
      v-if="appId && showFavorite"
      type="button"
      class="app-card__fav btn"
      :class="{ 'is-active': isFav }"
      :title="isFav ? '取消收藏' : '收藏'"
      :aria-label="isFav ? `取消收藏 ${title}` : `收藏 ${title}`"
      @click.prevent.stop="onToggleFavorite"
    >
      <i class="bi" :class="isFav ? 'bi-heart-fill' : 'bi-heart'" aria-hidden="true"></i>
    </button>

    <!-- 备用操作位：与收藏角标同排（父组件决定内容，同样阻断链接跳转） -->
    <span v-if="$slots.action" class="app-card__slot" :class="{ 'app-card__slot--offset': appId && showFavorite }">
      <slot name="action" />
    </span>

    <div class="card-body d-flex align-items-center gap-3">
      <div class="app-card__icon flex-shrink-0">
        <img
          v-if="resolvedIcon && isImageUrl && !iconFailed"
          :src="resolvedIcon"
          alt=""
          class="app-card__img"
          @error="iconFailed = true"
        />
        <i v-else class="bi bi-box-seam app-card__placeholder" aria-hidden="true"></i>
      </div>

      <div class="flex-grow-1 min-w-0">
        <div class="app-card__title-row">
          <div class="app-card__title line-clamp-1">{{ title }}</div>
          <span v-if="recommended" class="badge rounded-pill app-card__badge" title="管理员推荐应用">
            <i class="bi bi-star-fill me-1" aria-hidden="true"></i>推荐
          </span>
        </div>
        <div
          v-if="desc"
          class="app-card__desc text-body-secondary line-clamp-2"
          :title="desc"
        >
          {{ desc }}
        </div>
        <div v-if="metaText" class="app-card__meta text-body-secondary line-clamp-1" :title="metaText">
          <i class="bi bi-person me-1" aria-hidden="true"></i>{{ metaText }}
        </div>
      </div>
    </div>
  </component>
</template>

<style scoped>
.app-card__title-row {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
}

.app-card__badge {
  flex-shrink: 0;
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 0.2em 0.55em;
  color: #855808;
  background: #fff3cd;
  border: 1px solid #ffe08a;
}

[data-bs-theme='dark'] .app-card__badge {
  color: #ffe08a;
  background: rgba(255, 193, 7, 0.14);
  border-color: rgba(255, 193, 7, 0.35);
}

.app-card {
  /* 渲染成 <a> 时去掉下划线与链接色，观感与原来的 div 一致 */
  text-decoration: none;
  color: inherit;
  background-color: var(--fp-surface);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-panel-radius);
  /* 收藏角标的定位基准 */
  position: relative;
  /* 悬浮/按下的底色变化带过渡（与 Bootstrap 的 .list-group-item-action 一致） */
  transition: background-color 0.15s ease-in-out, border-color 0.15s ease-in-out, box-shadow 0.15s ease-in-out;
}

.app-card--clickable {
  cursor: pointer;
}

/* 悬浮 / 按下：沿用 Bootstrap 列表组链接的底色
   （--bs-tertiary-bg → --bs-secondary-bg，明暗主题自动适配，不再用主色淡底） */
.app-card--clickable:hover {
  background-color: var(--fp-tint);
  border-color: var(--fp-accent);
}

.app-card--clickable:active {
  background-color: var(--bs-secondary-bg);
}

/* 键盘聚焦 */
.app-card--clickable:focus-visible {
  outline: none;
  border-color: var(--app-primary);
  box-shadow: 0 0 0 0.25rem rgba(var(--app-primary-rgb), 0.25);
}

/* 收藏角标：卡片右上角，默认隐藏，悬浮卡片（或已收藏）时显示 */
.app-card__fav {
  position: absolute;
  top: 0.375rem;
  right: 0.375rem;
  z-index: 2;
  width: 1.75rem;
  height: 1.75rem;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--bs-secondary-color);
  font-size: 0.9375rem;
  line-height: 1;
  opacity: 0;
  /* 隐藏时不响应点击，避免误触卡片右上角 */
  visibility: hidden;
  transition: opacity 0.15s ease-in-out, visibility 0s linear 0.15s;
}

.app-card:hover .app-card__fav,
.app-card:focus-within .app-card__fav,
.app-card__fav:focus-visible,
.app-card__fav.is-active {
  opacity: 1;
  visibility: visible;
  /* 显示时立即生效，隐藏延迟到透明过渡结束 */
  transition-delay: 0s;
}

.app-card__fav.is-active {
  color: #e6397e;
}

.app-card__fav:hover {
  background: var(--bs-tertiary-bg);
}

/* 触屏设备没有 hover：未收藏的角标常驻显示（否则无法从卡片收藏） */
@media (hover: none) {
  .app-card__fav {
    opacity: 0.75;
    visibility: visible;
  }

  .app-card__fav.is-active {
    opacity: 1;
  }
}

/* 备用操作位：收藏角标左侧（无收藏角标时贴右上角） */
.app-card__slot {
  position: absolute;
  top: 0.375rem;
  right: 0.375rem;
  z-index: 2;
  display: inline-flex;
}

.app-card__slot--offset {
  right: 2.375rem;
}

/* 紧凑版：详情页侧栏用，整体小一号 */
.app-card--compact .card-body {
  padding: 0.5rem 0.75rem;
  gap: 0.625rem;
}

.app-card--compact .app-card__icon {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.5rem;
}

.app-card--compact .app-card__placeholder {
  font-size: 1.25rem;
}

.app-card--compact .app-card__title {
  font-size: 0.9375rem;
}

.app-card--compact .app-card__desc {
  font-size: 0.8125rem;
  /* 摘要只留一行，行高固定，保证每行等高 */
  -webkit-line-clamp: 1;
  min-height: calc(1.4 * 0.8125rem);
}

.app-card__icon {
  width: 3rem;
  height: 3rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-secondary-bg);
  border-radius: 0.75rem;
  overflow: hidden;
}

.app-card__img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.app-card__placeholder {
  font-size: 1.5rem;
  color: var(--bs-secondary-color);
}

.min-w-0 {
  min-width: 0;
}

.app-card__title {
  font-weight: 500;
  line-height: 1.4;
}

.app-card__desc {
  margin-top: 0.25rem;
  font-size: 0.875rem;
  line-height: 1.4;
  min-height: calc(1.4 * 0.875rem * 2);
}

/* 信息行（开发者 · 分类）：紧凑版隐藏，避免侧栏卡片过高 */
.app-card__meta {
  margin-top: 0.125rem;
  font-size: 0.75rem;
  line-height: 1.4;
}

.app-card--compact .app-card__meta {
  display: none;
}
</style>
