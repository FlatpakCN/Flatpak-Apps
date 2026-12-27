<script setup>
definePageMeta({ name: 'browse' });
import BrowsePage from '../components/BrowsePage.vue';
import { usePageSeo, SITE_NAME, SITE_ORIGIN } from '../composables/usePageSeo.js';

const HOME_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  url: `${SITE_ORIGIN}/`,
  inLanguage: 'zh-CN',
  potentialAction: {
    '@type': 'SearchAction',
    target: `${SITE_ORIGIN}/search?keyword={search_term_string}`,
    'query-input': 'required name=search_term_string',
  },
};

const route = useRoute();
const tab = computed(() => (typeof route.query.tab === 'string' ? route.query.tab : 'hot'));
const page = computed(() => {
  const value = Number(route.query.page);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
});

const { data, error, refresh } = await useAsyncData(
  () => `home-data:${tab.value}:${page.value}`,
  () => $fetch('/api/public/home', { query: { tab: tab.value, page: page.value } }),
);

if (error.value || !data.value) {
  const status = Number(error.value?.statusCode || 503);
  if (import.meta.server) {
    const event = useRequestEvent();
    event.node.res.setHeader('Retry-After', '60');
    event.node.res.setHeader('Cache-Control', 'no-store, max-age=0');
    event.node.res.statusCode = status === 404 ? 404 : 503;
  }
  throw createError({
    statusCode: status === 404 ? 404 : 503,
    statusMessage: status === 404 ? 'Not Found' : 'Service Unavailable',
    message: '首页内容暂时无法加载，请稍后重试',
    fatal: true,
  });
}

usePageSeo({
  title: 'Flatpak Apps - Linux 应用商店 - 浏览与安装 Linux 应用',
  description: 'Flatpak Apps 是 Flatpak 中文社区的应用商店：按分类浏览、搜索 Linux 桌面应用，查看应用详情、截图与版本更新，并一键安装。',
  path: '/',
  jsonLd: HOME_JSONLD,
});
</script>

<template>
  <BrowsePage :initial="data" />
</template>
