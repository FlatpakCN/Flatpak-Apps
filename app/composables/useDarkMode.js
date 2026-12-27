/**
 * 暗色模式检测
 *
 * 主题由 Bootstrap 写在 <html data-bs-theme="light|dark">，
 * 这里用 MutationObserver 跟随它变化（切换设置、跟随系统变化都能感知），
 * 供需要按主题调整配色的组件使用。
 */
import { ref, onMounted, onUnmounted } from 'vue';

export function useDarkMode() {
  const isDark = ref(false);
  let observer = null;

  const read = () => {
    isDark.value = document.documentElement.getAttribute('data-bs-theme') === 'dark';
  };

  onMounted(() => {
    read();
    observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-bs-theme'],
    });
  });

  onUnmounted(() => observer?.disconnect());

  return { isDark };
}
