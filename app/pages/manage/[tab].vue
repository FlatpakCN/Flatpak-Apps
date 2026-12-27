<script setup>
import ManagePage from '../../components/ManagePage.vue';
import { usePageSeo } from '../../composables/usePageSeo.js';

definePageMeta({ name: 'manage' });

usePageSeo({
  title: '管理 - Flatpak Apps - Linux应用商店',
  description: '管理本机 Flatpak 应用、软件源和商店设置。',
  path: '/manage/apps',
  noindex: true,
});
</script>

<template>
  <ManagePage />
</template>
