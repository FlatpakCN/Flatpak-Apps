import { createRouter, createWebHistory } from 'vue-router';
// 首页保持同步加载（落地页要最快出内容），其余页面按需分包
import BrowsePage from '../components/BrowsePage.vue';
import { LOGTO_CALLBACK_PATH, refreshAuth } from '../services/logto.js';
import { saveScrollPosition } from '../services/scrollMemory.js';
import { RUNTIME_CREDENTIALS_ID, RUNTIME_CREDENTIALS_ROUTE } from '../services/runtimeAuth.js';

const FilterPage = () => import('../components/FilterPage.vue');
const ManagePage = () => import('../components/ManagePage.vue');
const AppDetail = () => import('../components/AppDetail.vue');
const AuthCallback = () => import('../components/AuthCallback.vue');
const NotFoundPage = () => import('../components/NotFoundPage.vue');

const routes = [
  {
    path: '/',
    name: 'browse',
    component: BrowsePage,
    meta: { title: '浏览' },
  },
  {
    // Logto 登录回调（路径由 services/logto.js 统一定义）
    path: LOGTO_CALLBACK_PATH,
    name: 'auth-callback',
    component: AuthCallback,
    meta: { title: '登录' },
  },
  {
    path: '/filter',
    // 函数式重定向：保留 query（如 keyword_tag 标签筛选参数）
    // 字符串重定向会丢弃 query，导致详情页点标签后筛选参数丢失
    redirect: (to) => ({ path: '/filter/all', query: to.query }),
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

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to) {
    if (to.path + to.hash !== RUNTIME_CREDENTIALS_ROUTE) return;
    const credentials = document.getElementById(RUNTIME_CREDENTIALS_ID);
    credentials?.scrollIntoView({ block: 'start' });
    credentials?.focus({ preventScroll: true });
  },
});

// 关于页已合并至主站（flatpak.cn/about），旧链接无缝外跳，避免 404
router.beforeEach((to) => {
  if (to.path === '/about') {
    window.location.replace('https://flatpak.cn/about');
    return false;
  }
});

// 每次切换路由（含同页面内的分类 / 翻页 / 搜索词变化）都把内容区滚回顶部。
// 滚动容器是 .main-content 而不是 window，所以在这里手动处理。
// 例外：首页内的导航（切换热门/飙升等标签、加载更多、前进后退）不回顶——
// 切标签有等高骨架屏过渡，把用户拉回顶部反而打断浏览位置。
// 列表页（首页/筛选/搜索）重置前先把位置按路径记入 scrollMemory，
// 这些页面被 keep-alive 缓存，返回时由 onActivated 恢复。
router.afterEach((to, from) => {
  const isHomeInnerNavigation = to.path === from.path && to.path === '/';
  if (!isHomeInnerNavigation) {
    const el = document.querySelector('.main-content');
    if (el) {
      saveScrollPosition(from.path, el.scrollTop);
      el.scrollTop = 0;
    }
  }
});

// 全局路由守卫：设置页面标题（AppDetail 等会动态覆盖）
router.afterEach((to) => {
  const title = to.meta?.title || '';
  document.title = title ? `${title} - Flatpak Apps - Linux应用商店` : 'Flatpak Apps - Linux应用商店';
});

// 切换页面时静默刷新登录态（在账户中心修改昵称/密码后切页即可同步，失败不闪断）
router.afterEach((to, from) => {
  if (to.path !== from.path) refreshAuth(true);
});

export default router;
