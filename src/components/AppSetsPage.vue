<script setup>
/**
 * 应用集列表页（/app-sets）：展示全部非空应用集
 *
 * 排序：「最热」（按累计访问量）/「最新」（按更新时间），状态同步到 URL（?sort=hot）；
 * 入口：首页侧边栏「应用集」标题链接。
 */
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppSetCard from './AppSetCard.vue';
import { fetchAppCollections } from '../services/api.js';

const route = useRoute();
const router = useRouter();

const sort = ref(route.query.sort === 'hot' ? 'hot' : 'new');

function switchSort(value) {
  sort.value = value;
  router.replace({ query: { ...route.query, sort: value === 'hot' ? value : undefined } });
}

const collections = ref([]);
const loading = ref(true);
const error = ref('');

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const data = await fetchAppCollections(100, '', sort.value);
    collections.value = data.list || [];
  } catch (e) {
    error.value = e.message || '加载应用集失败';
  } finally {
    loading.value = false;
  }
}

// 排序切换 / URL 直达都重新加载
watch(sort, load, { immediate: true });

const pageTitle = computed(() => (sort.value === 'hot' ? '热门应用集' : '最新应用集'));

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/');
}
</script>

<template>
  <div class="app-sets-page app-page">
    <!-- 头部：返回 + 标题 + 排序切换 -->
    <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
      <button type="button" class="btn back-btn" aria-label="返回" @click="goBack">
        <i class="bi bi-arrow-left" aria-hidden="true"></i>
      </button>
      <h1 class="h5 mb-0">应用集</h1>
      <ul class="nav nav-pills app-sets-tabs ms-auto">
        <li class="nav-item">
          <button type="button" class="nav-link" :class="{ active: sort === 'hot' }" @click="switchSort('hot')">
            最热
          </button>
        </li>
        <li class="nav-item">
          <button type="button" class="nav-link" :class="{ active: sort === 'new' }" @click="switchSort('new')">
            最新
          </button>
        </li>
      </ul>
    </div>
    <p class="text-body-secondary small mb-3">
      {{ sort === 'hot' ? '按累计访问量排列的热门应用集' : '按更新时间排列的最新应用集' }} · 由社区用户创建并分享
    </p>

    <!-- 加载失败 -->
    <div v-if="error" class="empty-state text-center py-5">
      <i class="bi bi-exclamation-triangle empty-icon d-block mb-2" aria-hidden="true"></i>
      <p class="small mb-2">{{ error }}</p>
      <button type="button" class="btn btn-outline-primary btn-sm" @click="load">重试</button>
    </div>

    <!-- 加载骨架：与应用集卡片同构 -->
    <div v-else-if="loading" class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3" aria-busy="true">
      <div v-for="n in 9" :key="n" class="col">
        <div class="card appset-skel h-100" aria-hidden="true">
          <div class="card-body d-flex align-items-center gap-3">
            <div class="app-skeleton appset-skel__icon flex-shrink-0"></div>
            <div class="flex-grow-1">
              <div class="app-skeleton appset-skel__line" style="width: 55%"></div>
              <div class="app-skeleton appset-skel__sub mt-1" style="width: 40%"></div>
            </div>
          </div>
        </div>
      </div>
      <span class="visually-hidden">加载中...</span>
    </div>

    <!-- 空状态 -->
    <div v-else-if="collections.length === 0" class="empty-state text-center py-5">
      <i class="bi bi-collection empty-icon d-block mb-2" aria-hidden="true"></i>
      <p class="mb-0">还没有可展示的应用集</p>
      <p class="small text-body-secondary mb-0">登录后创建应用集并添加应用，就会出现在这里</p>
    </div>

    <!-- 应用集网格 -->
    <div v-else class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3">
      <div v-for="collection in collections" :key="collection.id" class="col">
        <AppSetCard :collection="collection" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.app-sets-tabs {
  gap: 0.5rem;
}

.app-sets-tabs .nav-link {
  display: inline-flex;
  cursor: pointer;
  padding: 0.25rem 0.875rem;
  font-size: 0.875rem;
}

.empty-state {
  color: var(--bs-secondary-color);
}

.empty-icon {
  font-size: 2.5rem;
  opacity: 0.4;
}

/* 返回按钮：圆形、无边框，悬浮/按下用背景色体现（与其他页面 back-btn 同款） */
.back-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--bs-body-color);
  background-color: transparent;
}

.back-btn:hover {
  background-color: var(--bs-secondary-bg);
}

.back-btn:active {
  background-color: var(--bs-border-color);
  color: var(--bs-body-color);
}

/* 应用集加载骨架：与 AppSetCard 同款质感 */
.appset-skel {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

.appset-skel__icon {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.5rem;
}

.appset-skel__line {
  height: 0.9rem;
}

.appset-skel__sub {
  height: 0.75rem;
}
</style>
