<script setup>
import SearchPage from '../components/SearchPage.vue';
import { usePageSeo } from '../composables/usePageSeo.js';

definePageMeta({ name: 'search' });

const route = useRoute();
const keyword = computed(() => typeof route.query.keyword === 'string' ? route.query.keyword.trim() : '');
const category = computed(() => typeof route.query.category === 'string' ? route.query.category.toLowerCase() : '');
const page = computed(() => {
  const value = Number(route.query.page);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
});

const emptyContent = { list: [], total: 0, page: 1, pageSize: 42 };

const [{ data: result, error, refresh, pending }, { data: meta }] = await Promise.all([
  useAsyncData(
    () => `search-results:${keyword.value}:${category.value}:${page.value}`,
    () => $fetch('/api/public/search', {
      query: { keyword: keyword.value, category: category.value, page: page.value },
    }),
    { server: false },
  ),
  useAsyncData('search-meta', () => $fetch('/api/public/search-meta'), { server: false }),
]);

await usePageCorrection(() => !pending.value && !error.value && result.value?.content, page);

const content = computed(() => result.value?.content || emptyContent);
const errorMessage = computed(() => (error.value
  ? (error.value.data?.message || error.value.message || '搜索暂时不可用')
  : ''));

usePageSeo({
  title: '搜索 - Flatpak Apps - Linux应用商店',
  description: '搜索 Flatpak 应用。',
  path: '/search',
  noindex: true,
});
</script>

<template>
  <SearchPage
    :content-data="content"
    :available-categories="meta?.categories || []"
    :popular-apps="meta?.popular || []"
    :loading="pending || (!result && !error)"
    :error="errorMessage"
    @retry="refresh()"
  />
</template>
