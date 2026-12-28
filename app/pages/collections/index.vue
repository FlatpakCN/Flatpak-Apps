<script setup>
import AppSetsPage from '../../components/AppSetsPage.vue';
import { usePageSeo } from '../../composables/usePageSeo.js';

definePageMeta({ name: 'collections' });

const route = useRoute();
const sort = computed(() => (route.query.sort === 'hot' ? 'hot' : 'new'));
const { data, error, refresh, pending } = await useAsyncData(
  () => `app-collections:${sort.value}`,
  () => $fetch('/api/public/collections', { query: { sort: sort.value } }),
  { server: false },
);

const collections = computed(() => data.value?.list || []);
const errorMessage = computed(() => (error.value
  ? (error.value.data?.message || error.value.message || '加载应用集失败')
  : ''));

usePageSeo({
  title: '应用集 - Flatpak Apps - Linux应用商店',
  description: 'Flatpak 应用集：由用户整理和分享的应用合集，一键查看并安装成套应用。',
  path: '/collections',
});
</script>

<template>
  <AppSetsPage
    :collections-data="collections"
    :loading="pending || (!data && !error)"
    :error="errorMessage"
    @retry="refresh()"
  />
</template>
