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

usePageSeo({
  title: 'Flatpak Apps - Linux 应用商店 - 浏览与安装 Linux 应用',
  description: 'Flatpak Apps 是 Flatpak 中文社区的应用商店：按分类浏览、搜索 Linux 桌面应用，查看应用详情、截图与版本更新，并一键安装。',
  path: '/',
  jsonLd: HOME_JSONLD,
});
</script>

<template>
  <BrowsePage />
</template>
