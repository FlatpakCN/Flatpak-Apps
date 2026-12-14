<script setup>
/**
 * 栅格容器：在最后一行末尾补足空白单元格，保证 lattice 分隔线始终画满整行。
 * 列数取自容器当前计算后的 grid-template-columns，随容器查询/媒体查询自动更新。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({
  /** 真实条目数量（不含补齐单元格），变化时重新计算需要补几格 */
  items: { type: Number, default: 0 },
});

const root = ref(null);
const fill = ref(0);
let observer = null;

function columnCount(el) {
  const template = getComputedStyle(el).gridTemplateColumns || '';
  const repeat = template.match(/repeat\(\s*(\d+)\s*,/);
  if (repeat) return Number(repeat[1]) || 1;
  return template.split(/\s+/).filter(Boolean).length || 1;
}

function updateFill() {
  const el = root.value;
  if (!el || !props.items) {
    fill.value = 0;
    return;
  }
  const cols = columnCount(el);
  fill.value = (cols - (props.items % cols)) % cols;
}

watch(() => props.items, updateFill);

onMounted(() => {
  updateFill();
  observer = new ResizeObserver(updateFill);
  observer.observe(root.value);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});
</script>

<template>
  <div ref="root">
    <slot />
    <span
      v-for="n in fill"
      :key="`__fill-${n}`"
      class="fp-cell fp-cell--fill"
      aria-hidden="true"
    ></span>
  </div>
</template>
