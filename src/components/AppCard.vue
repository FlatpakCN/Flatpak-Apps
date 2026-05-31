<script setup>
import { computed } from 'vue';
import { resolveUrl } from '../services/config.js';
import config from '../services/config.js';

const props = defineProps({
  icon: { type: String, default: '' },
  title: { type: String, required: true },
  desc: { type: String, default: '' },
  /** 可选，传入 app_id 时用 API 图标地址 */
  appId: { type: String, default: '' },
});

// 解析图标：优先用传入的 icon，否则根据 appId 拼接
const resolvedIcon = computed(() => {
  if (props.icon) return resolveUrl(props.icon);
  if (props.appId) {
    const base = config.apiBase.replace(/\/+$/, '');
    return `${base}/uploads/apps/${props.appId}/logo/icon.png`;
  }
  return '';
});

const isImageUrl = computed(() => {
  const url = resolvedIcon.value;
  return url && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('/'));
});

const emit = defineEmits(['click']);
</script>

<template>
  <mdui-card
    variant="elevated"
    class="app-card"
    :clickable="!!appId"
    @click="appId && emit('click', appId)"
  >
    <div class="app-card__inner">
      <div class="app-card__icon">
        <img v-if="resolvedIcon && isImageUrl" :src="resolvedIcon" alt="" class="app-card__img" />
        <div v-else class="app-card__icon-placeholder"></div>
      </div>
      <div class="app-card__body">
        <div class="app-card__title">{{ title }}</div>
        <div v-if="desc" class="app-card__desc">{{ desc }}</div>
      </div>
    </div>
  </mdui-card>
</template>

<style scoped>
.app-card {
  border-radius: 12px;
  overflow: hidden;
  width: 100%;
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);
}

.app-card__inner {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px;
}

.app-card__icon {
  flex-shrink: 0;
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(128, 128, 128, 0.1);
  border-radius: 12px;
}

.app-card__img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.app-card__icon-placeholder {
  width: 100%;
  height: 100%;
  background: rgba(128, 128, 128, 0.08);
  border-radius: 12px;
}

.app-card__body {
  flex: 1;
  min-width: 0;
}

.app-card__title {
  font-size: 1rem;
  font-weight: 500;
  color: var(--mdui-color-on-surface, #1c1b1f);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.app-card__desc {
  margin-top: 4px;
  font-size: 0.875rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: calc(1.4 * 0.875rem * 2);
}
</style>
