<script setup>
import { computed } from 'vue';
import { resolveUrl } from '../services/config.js';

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
    <div class="card-body d-flex align-items-center gap-3">
      <div class="app-card__icon flex-shrink-0">
        <img v-if="resolvedIcon && isImageUrl" :src="resolvedIcon" alt="" class="app-card__img" />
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
  border: 0;
  border-radius: var(--app-radius);
  /* 常驻阴影，与首页轮播统一（--app-shadow），卡片不靠 hover 位移体现层次 */
  box-shadow: var(--app-shadow);
  /* 悬浮/按下的底色变化带过渡（与 Bootstrap 的 .list-group-item-action 一致） */
  transition: background-color 0.15s ease-in-out, border-color 0.15s ease-in-out, box-shadow 0.15s ease-in-out;
}

.app-card--clickable {
  cursor: pointer;
}

/* 悬浮 / 按下：沿用 Bootstrap 列表组链接的底色
   （--bs-tertiary-bg → --bs-secondary-bg，明暗主题自动适配，不再用主色淡底） */
.app-card--clickable:hover {
  background-color: var(--bs-tertiary-bg);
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
</style>
