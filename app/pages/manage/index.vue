<script setup>
definePageMeta({ name: 'manage-index' });
const route = useRoute();
await navigateTo({ path: '/manage/apps', query: route.query, hash: route.hash }, { redirectCode: 302, replace: true });
</script>

<template>
  <div />
</template>
