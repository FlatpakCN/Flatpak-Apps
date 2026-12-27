<script setup>
definePageMeta({ name: 'filter-index' });
const route = useRoute();
await navigateTo({ path: '/filter/all', query: route.query, hash: route.hash }, { redirectCode: 302, replace: true });
</script>

<template>
  <div />
</template>
