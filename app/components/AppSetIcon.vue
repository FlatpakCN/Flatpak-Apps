<script setup>
/**
 * 应用集封面图标：集内前 4 个应用图标的 2×2 组合。
 * 每个图标先裁掉透明边、按 70% 居中合成到透明标准画布（带柔和阴影），
 * 再四格拼在一起；不足 4 个（或图标缺失）的格子留空，不显示占位图标。
 * 画布透明，卡片悬停变色时图标底色随卡片一起变化。
 */
import { computed, ref, watch } from 'vue';
import { resolveUrl } from '../services/config.js';
import { normalizeIcon } from '../services/appIconNormalize.js';

const props = defineProps({
  /** 应用集返回的图标数组（后端取前 4 个可见应用的本地图标） */
  icons: { type: Array, default: () => [] },
});

/** 处理后的图标地址；处理完成前先用原图，避免格子空窗 */
const resolved = ref([]);
let request = 0;

watch(
  () => props.icons,
  (icons) => {
    const seq = ++request;
    const urls = (icons || [])
      .map((icon) => (icon ? resolveUrl(icon) : ''))
      .filter(Boolean);
    resolved.value = urls;
    urls.forEach((url, index) => {
      normalizeIcon(url).then((output) => {
        if (seq !== request) return;
        const next = resolved.value.slice();
        next[index] = output;
        resolved.value = next;
      });
    });
  },
  { immediate: true },
);

/** 恒定 4 格：真实图标不足时留空，不再显示占位图标 */
const cells = computed(() => [0, 1, 2, 3].map((i) => resolved.value[i] || ''));
</script>

<template>
  <span class="appset-icon" aria-hidden="true">
    <span v-for="(icon, i) in cells" :key="i" class="appset-icon__cell">
      <img v-if="icon" :src="icon" alt="" loading="lazy" />
    </span>
  </span>
</template>

<style scoped>
.appset-icon {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

/* 透明底：休息态透出卡片表面色，悬停态随卡片变成浅色高亮 */
.appset-icon__cell {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.appset-icon__cell img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
