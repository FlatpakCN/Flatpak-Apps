import { createScrollMemory } from '../services/scrollMemory.js';

/**
 * 页面滚动由 .main-content 容器负责，接管 Nuxt/Vue Router 滚动行为：
 * 保留前进后退位置记忆、分页锚点与 hash 定位。
 */
export default defineNuxtPlugin((nuxtApp) => {
  if (!import.meta.client) return;
  const router = useRouter();
  const memory = createScrollMemory(window.history);

  router.beforeResolve((to, from) => {
    memory.savePosition(to, from);
  });

  router.afterEach((to, from, failure) => {
    if (failure) return;
    memory.finishNavigation();
    memory.scrollBehavior(to, from);
  });

  router.options.scrollBehavior = (to, from, savedPosition) => {
    memory.scrollBehavior(to, from, savedPosition);
    return false;
  };
});
