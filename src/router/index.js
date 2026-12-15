import { createRouter, createWebHistory } from 'vue-router';
// 首页保持同步加载（落地页要最快出内容），其余页面按需分包
import BrowsePage from '../components/BrowsePage.vue';
import { refreshAuth } from '../services/jumbotron.js';
import { createScrollMemory } from '../services/scrollMemory.js';

const FilterPage = () => import('../components/FilterPage.vue');
const SearchPage = () => import('../components/SearchPage.vue');
const ManagePage = () => import('../components/ManagePage.vue');
const AppDetail = () => import('../components/AppDetail.vue');
const NotFoundPage = () => import('../components/NotFoundPage.vue');

const routes = [
  {
    path: '/',
    name: 'browse',
    component: BrowsePage,
    meta: { title: '首页' },
  },
  {
    path: '/filter',
    // 详情页的标签链接会携带筛选条件。
    redirect: (to) => ({ name: 'filter', params: { category: 'all' }, query: to.query, hash: to.hash }),
  },
  {
    path: '/filter/:category',
    name: 'filter',
    component: FilterPage,
    meta: { title: '分类', resultsId: 'category-results-title' },
  },
  {
    path: '/search',
    name: 'search',
    component: SearchPage,
    meta: { title: '搜索', resultsId: 'search-results-title' },
  },
  {
    // 我的页面（用户信息 + 收藏[应用/应用集] + 我的应用集，tabs 结构）
    path: '/me',
    name: 'me',
    component: () => import('../components/MyPage.vue'),
    meta: { title: '我的' },
  },
  {
    // 应用集列表页（/collections，与详情页 /collections/:id 统一路径族）
    path: '/collections',
    name: 'collections',
    component: () => import('../components/AppSetsPage.vue'),
    meta: { title: '应用集' },
  },
  {
    // 应用集详情页（按 id 路由；开放查看，可收藏别人的应用集）
    path: '/collections/:id',
    name: 'user-collection',
    component: () => import('../components/CollectionDetailPage.vue'),
    meta: { title: '应用集' },
  },
  {
    // 旧收藏页链接兼容：收藏功能已并入「我的」页面
    path: '/favorites',
    redirect: '/me',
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
  {
    // 兜底：所有未匹配路径统一进入 404 页
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundPage,
    meta: { title: '页面不存在' },
  },
];

const history = createWebHistory();
const routeScroll = createScrollMemory(history);
const router = createRouter({
  history,
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (router.currentRoute.value === to) routeScroll.scrollBehavior(to, from, savedPosition);
  },
});

// 关于页已合并至主站（flatpak.cn/about），旧链接无缝外跳，避免 404
router.beforeEach((to) => {
  if (to.path === '/about') {
    window.location.replace('https://flatpak.cn/about');
    return false;
  }
});

router.beforeResolve(routeScroll.savePosition);

router.afterEach((to, from, failure) => {
  if (failure) return;
  routeScroll.finishNavigation();

  // AppDetail 等页面会用加载到的内容更新标题。
  const title = to.meta.title || '';
  document.title = title ? `${title} - Flatpak Apps - Linux应用商店` : 'Flatpak Apps - Linux应用商店';

  // 切换页面时静默刷新登录态，同步账户中心的修改。
  if (to.path !== from.path) refreshAuth();
});

export default router;
