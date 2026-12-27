<script setup>
import { authState } from '../services/jumbotron.js';
import MyPage from '../components/MyPage.vue';
import { usePageSeo } from '../composables/usePageSeo.js';

definePageMeta({ name: 'me' });

usePageSeo({
  title: '我的 - Flatpak Apps - Linux应用商店',
  description: '管理收藏、应用集与评论，登录后同步到账户。',
  path: '/me',
  noindex: true,
});
</script>

<template>
  <MyPage :key="authState.user?.id ?? null" />
</template>
