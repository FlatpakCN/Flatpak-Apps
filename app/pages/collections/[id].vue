<script setup>
import CollectionDetailPage from '../../components/CollectionDetailPage.vue';
import { usePageSeo } from '../../composables/usePageSeo.js';

definePageMeta({ name: 'user-collection' });

const route = useRoute();
const id = computed(() => {
  const value = route.params.id;
  return Array.isArray(value) ? value[0] : String(value || '');
});

const { data, error, refresh } = await useAsyncData(
  () => `collection-detail:${id.value}`,
  () => $fetch(`/api/public/collections/${encodeURIComponent(id.value)}`),
);

const status = computed(() => Number(error.value?.statusCode || error.value?.statusCode || 503));
if (import.meta.server && error.value) {
  const event = useRequestEvent();
  if (status.value === 404) {
    event.node.res.statusCode = 404;
  } else {
    event.node.res.statusCode = 503;
    event.node.res.setHeader('Retry-After', '60');
  }
  event.node.res.setHeader('Cache-Control', 'no-store, max-age=0');
}

const errorMessage = computed(() => (error.value
  ? (error.value.data?.message || error.value.message || '应用集不存在或已被删除')
  : ''));
const collection = computed(() => data.value?.collection || null);
const appCount = computed(() => data.value?.list?.length || 0);

usePageSeo(() => {
  if (!collection.value) {
    return {
      title: '应用集 - Flatpak Apps - Linux应用商店',
      description: 'Flatpak 应用集详情。',
      path: `/collections/${id.value}`,
      noindex: true,
    };
  }
  return {
    title: `${collection.value.name} - 应用集 - Flatpak Apps - Linux应用商店`,
    description: `Flatpak 应用集「${collection.value.name}」：共 ${appCount.value} 款应用，由用户整理分享。`,
    path: `/collections/${id.value}`,
    noindex: true,
  };
});
</script>

<template>
  <CollectionDetailPage
    :initial-data="error ? null : data"
    :initial-error="errorMessage"
    @retry="refresh()"
  />
</template>
