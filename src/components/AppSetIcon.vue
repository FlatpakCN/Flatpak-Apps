<script setup>
/**
 * 应用集封面图标：集内前 4 个应用图标的 2×2 组合。
 * 不足 4 个（或图标缺失）的格子用默认占位图标填补；
 * 尺寸由外层容器决定，组件内部永远铺满 100%。
 */
import { computed } from 'vue';
import { resolveUrl } from '../services/config.js';

const props = defineProps({
  /** 应用集返回的图标数组（后端取前 4 个可见应用的本地图标） */
  icons: { type: Array, default: () => [] },
});

/** 恒定 4 格：真实图标不足时以空字符串占位，模板回退默认图标 */
const cells = computed(() => {
  const resolved = (props.icons || [])
    .map((icon) => (icon ? resolveUrl(icon) : ''))
    .filter(Boolean);
  return [0, 1, 2, 3].map((i) => resolved[i] || '');
});
</script>

<template>
  <span class="appset-icon" aria-hidden="true">
    <span v-for="(icon, i) in cells" :key="i" class="appset-icon__cell">
      <img v-if="icon" :src="icon" alt="" loading="lazy" />
      <i v-else class="bi bi-box-seam" aria-hidden="true"></i>
    </span>
  </span>
</template>

<style scoped>
.appset-icon {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  gap: 1px;
  width: 100%;
  height: 100%;
  background: var(--bs-secondary-bg);
  overflow: hidden;
}

.appset-icon__cell {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bs-body-bg);
  overflow: hidden;
}

.appset-icon__cell img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

/* 占位图标尺寸随格子自适应（格子约为容器的 1/2 减间距） */
.appset-icon__cell .bi {
  font-size: 0.55em;
  color: var(--bs-secondary-color);
}
</style>
