<script setup>
import '@mdui/icons/explore.js';
import '@mdui/icons/filter-alt.js';
import '@mdui/icons/manage-accounts.js';
import '@mdui/icons/search.js';
import { useRouter, useRoute } from 'vue-router';
import { ref, onMounted, onUnmounted, computed } from 'vue';

const router = useRouter();
const route = useRoute();

const activeNav = computed(() => {
  if (route.path.startsWith('/filter')) return 'filter';
  if (route.path.startsWith('/search')) return 'search';
  if (route.path === '/') return 'browse';
  if (route.path.startsWith('/manage')) return 'manage';
  return '';
});

function onNavChange(e) {
  const val = e.target.value;
  if (!val) return;
  // 仅在切换到不同导航项时才跳转，避免初始化时重复触发导致重置路由
  const currentNav = activeNav.value;
  if (val === currentNav) return;
  if (val === 'filter') {
    router.push('/filter/all');
  } else if (val === 'search') {
    router.push('/search');
  } else if (val === 'manage') {
    router.push('/manage/apps');
  } else {
    router.push('/');
  }
}

const showLoading = ref(false);
const loadingTimer = ref(null);

function startLoading() {
  // 200ms 延迟后才显示加载动画，避免快速切换闪烁
  loadingTimer.value = setTimeout(() => {
    showLoading.value = true;
  }, 200);
}

function stopLoading() {
  if (loadingTimer.value) {
    clearTimeout(loadingTimer.value);
    loadingTimer.value = null;
  }
  showLoading.value = false;
}

onMounted(() => {
  router.beforeEach((_to, _from) => {
    startLoading();
  });
  router.afterEach(() => {
    stopLoading();
  });
  router.onError(() => {
    stopLoading();
  });
});

onUnmounted(() => {
  stopLoading();
});
</script>

<template>
  <div class="app-layout">
    <main class="main-content">
      <router-view />
    </main>

    <!-- 页面切换加载动画 -->
    <Transition name="loading-fade">
      <div v-if="showLoading" class="loading-overlay">
        <mdui-circular-progress></mdui-circular-progress>
      </div>
    </Transition>

    <mdui-navigation-bar
      :value="activeNav"
      @change="onNavChange"
      label-visibility="labeled"
    >
      <mdui-navigation-bar-item value="browse">
        <mdui-icon-explore slot="icon"></mdui-icon-explore>
        浏览
      </mdui-navigation-bar-item>
      <mdui-navigation-bar-item value="filter">
        <mdui-icon-filter-alt slot="icon"></mdui-icon-filter-alt>
        筛选
      </mdui-navigation-bar-item>
      <mdui-navigation-bar-item value="search">
        <mdui-icon-search slot="icon"></mdui-icon-search>
        搜索
      </mdui-navigation-bar-item>
      <mdui-navigation-bar-item value="manage">
        <mdui-icon-manage-accounts slot="icon"></mdui-icon-manage-accounts>
        管理
      </mdui-navigation-bar-item>
    </mdui-navigation-bar>
  </div>
</template>

<style scoped>
* {
  box-sizing: border-box;
}

.app-layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.main-content {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

/* 页面切换加载动画 */
.loading-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.3);
  z-index: 9999;
}

.loading-fade-enter-active,
.loading-fade-leave-active {
  transition: opacity 0.2s ease;
}

.loading-fade-enter-from,
.loading-fade-leave-to {
  opacity: 0;
}
</style>
