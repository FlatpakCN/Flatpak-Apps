<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import BannerCarousel from './BannerCarousel.vue';
import AppCard from './AppCard.vue';
import { fetchCollection } from '../services/api.js';
import '@mdui/icons/apps-outage.js';

const router = useRouter();

// Tab → collection type 映射
const TYPE_MAP = {
  hot: 'popular',
  trending: 'trending',
  new: 'recently-added',
  update: 'recently-updated',
  mobile: 'mobile',
  domestic: 'domestic',
};

const PAGE_SIZE = 24;

const activeTab = ref('hot');
const apps = ref([]);
const currentPage = ref(1);
const loading = ref(true);
const loadingMore = ref(false);

function hasMore() {
  return apps.value.length % PAGE_SIZE === 0 && apps.value.length > 0;
}

/** 预加载图标图片，确保图片下载完再展示 */
function preloadIcons(list) {
  const urls = list
    .map((app) => app.icon)
    .filter((icon) => icon && (icon.startsWith('http://') || icon.startsWith('https://')));

  if (urls.length === 0) return;

  return Promise.allSettled(
    urls.map(
      (url) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = resolve;
          img.onerror = resolve; // 加载失败也不阻塞
          img.src = url;
        }),
    ),
  );
}

async function loadApps(page, append = false) {
  if (page === 1) {
    loading.value = true;
  } else {
    loadingMore.value = true;
  }
  try {
    const list = await fetchCollection(TYPE_MAP[activeTab.value], page, PAGE_SIZE);

    // 等待新加载的图标全部下载完再渲染
    if (list.length > 0) {
      await preloadIcons(list);
    }

    if (append) {
      apps.value = [...apps.value, ...list];
    } else {
      apps.value = list;
    }
    currentPage.value = page;
  } catch (e) {
    console.error('获取收藏集失败', e);
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

function switchTab(tab) {
  if (tab === activeTab.value) return;
  activeTab.value = tab;
  apps.value = [];
  currentPage.value = 1;
  loadApps(1);
}

function loadMore() {
  if (loadingMore.value || !hasMore()) return;
  loadApps(currentPage.value + 1, true);
}

// 轮播图幻灯片
const carouselSlides = [
  {
    title: '浏览已安装的应用',
    desc: '查看系统中所有 Flatpak 应用',
    gradient: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  },
  {
    title: '发现新应用',
    desc: '从 Flathub 探索成千上万的 Flatpak 应用',
    gradient: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  },
  {
    title: '一键管理',
    desc: '安装、更新、卸载，轻松搞定',
    gradient: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  },
];

onMounted(() => {
  loadApps(1);
});
</script>

<template>
  <div class="browse-page">
    <BannerCarousel :slides="carouselSlides" />

    <mdui-tabs class="browse-tabs" :value="activeTab">
      <mdui-tab value="hot" @click="switchTab('hot')">热门应用</mdui-tab>
        <mdui-tab value="trending" @click="switchTab('trending')">飙升应用</mdui-tab>
        <mdui-tab value="new" @click="switchTab('new')">最新发布</mdui-tab>
        <mdui-tab value="update" @click="switchTab('update')">最近更新</mdui-tab>
        <mdui-tab value="mobile" @click="switchTab('mobile')">移动应用</mdui-tab>
        <mdui-tab value="domestic" @click="switchTab('domestic')">国产应用</mdui-tab>
    </mdui-tabs>

    <div v-if="loading" class="loading-spinner">
      <mdui-circular-progress></mdui-circular-progress>
    </div>

    <template v-else>
      <div v-if="apps.length === 0" class="empty-state">
        <mdui-icon-apps-outage class="empty-icon"></mdui-icon-apps-outage>
        <p>该分类下暂无应用</p>
      </div>

      <div v-else class="app-grid">
        <AppCard
          v-for="app in apps"
          :key="app.app_id || app.id"
          :icon="app.icon || ''"
          :title="app.name"
          :desc="app.summary"
          :app-id="app.app_id || app.id"
          @click="(appId) => router.push({ name: 'app-detail', params: { appId } })"
        />
      </div>

      <div v-if="hasMore()" class="load-more-wrapper">
        <mdui-button
          :loading="loadingMore"
          :disabled="loadingMore"
          variant="outlined"
          @click="loadMore"
        >
          加载更多
        </mdui-button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.browse-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1200px;
  margin-left: auto;
  margin-right: auto;
  min-height: 100vh;
}

.browse-tabs {
  --mdui-tab-min-width: 0;
  max-width: 100%;
}

/* 标签栏：保持横向一行，内容超出时横向滚动（移动端适配） */
.browse-tabs::part(container) {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
  flex-wrap: nowrap;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

/* 标签项：保持自然宽度，不被压缩导致文字纵向换行 */
.browse-tabs mdui-tab {
  flex: 0 0 auto;
  white-space: nowrap;
}

.app-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}

.loading-spinner {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 64px 0;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 0;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.empty-icon {
  font-size: 48px;
  opacity: 0.4;
}

.load-more-wrapper {
  display: flex;
  justify-content: center;
  padding: 16px 0;
}
</style>
