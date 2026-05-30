import { createRouter, createWebHistory } from 'vue-router';
import BrowsePage from '../components/BrowsePage.vue';
import FilterPage from '../components/FilterPage.vue';
import ManagePage from '../components/ManagePage.vue';
import AppDetail from '../components/AppDetail.vue';

const routes = [
  {
    path: '/',
    name: 'browse',
    component: BrowsePage,
    meta: { title: '浏览' },
  },
  {
    path: '/filter',
    redirect: '/filter/all',
  },
  {
    path: '/filter/:category?',
    name: 'filter',
    component: FilterPage,
    meta: { title: '筛选' },
  },
  {
    path: '/search',
    name: 'search',
    component: FilterPage,
    meta: { title: '搜索' },
  },
  {
    path: '/manage',
    redirect: '/manage/apps',
  },
  {
    path: '/manage/:tab',
    name: 'manage',
    component: ManagePage,
    meta: { title: '管理' },
  },
  {
    path: '/app/:appId',
    name: 'app-detail',
    component: AppDetail,
    meta: { title: '' }, // 在 AppDetail.vue 中动态设置
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    // 浏览器前进/后退时使用保存的位置
    if (savedPosition) {
      return savedPosition;
    }
    return { top: 0 };
  },
});

// 手动记录滚动位置（因为滚动容器是 .main-content 而非 window）
const scrollMap = new Map();

router.afterEach((to) => {
  const el = document.querySelector('.main-content');
  if (el) {
    requestAnimationFrame(() => {
      el.scrollTop = scrollMap.get(to.fullPath) || 0;
    });
  }
});

// 全局路由守卫：设置页面标题
router.afterEach((to) => {
  const title = to.meta?.title || 'Flatpak Apps';
  document.title = `${title} | Flatpak Apps`;
});

router.beforeEach((to, from) => {
  const el = document.querySelector('.main-content');
  if (el) {
    scrollMap.set(from.fullPath, el.scrollTop);
  }
});

export default router;
