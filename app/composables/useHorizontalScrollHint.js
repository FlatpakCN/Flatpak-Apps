/**
 * 横向滚动提示
 *
 * 判断横向滚动容器左右两侧是否还有被遮挡的内容，
 * 供「两侧渐隐遮罩」按需显隐（纯 CSS 的 background-attachment 方案只能影响
 * 容器背后的区域，会被子元素挡住，做不出真正的虚化，所以这里用 JS 判断滚动位置）。
 *
 * @param {import('vue').Ref<HTMLElement|null>} elRef 滚动容器
 */
import { nextTick, onMounted, onUnmounted, ref } from 'vue';

export function useHorizontalScrollHint(elRef) {
  const canScrollStart = ref(false);
  const canScrollEnd = ref(false);

  let observer = null;
  let raf = 0;

  function update() {
    const el = elRef.value;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    // 留 1px 容差，避免小数宽度导致边缘抖动
    canScrollStart.value = el.scrollLeft > 1;
    canScrollEnd.value = max > 1 && el.scrollLeft < max - 1;
  }

  function schedule() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(update);
  }

  onMounted(async () => {
    await nextTick();
    update();

    const el = elRef.value;
    if (!el) return;

    // 内容或尺寸变化（标签增减、窗口缩放）后重新判断
    observer = new ResizeObserver(schedule);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    window.addEventListener('resize', schedule);
  });

  onUnmounted(() => {
    observer?.disconnect();
    window.removeEventListener('resize', schedule);
    cancelAnimationFrame(raf);
  });

  return { canScrollStart, canScrollEnd, update: schedule };
}
