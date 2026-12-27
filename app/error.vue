<script setup>
import AppIcon from './components/AppIcon.vue';
import NotFoundPage from './components/NotFoundPage.vue';

const props = defineProps({
  error: {
    type: Object,
    default: () => ({ statusCode: 404 }),
  },
});

const statusCode = computed(() => Number(props.error?.statusCode) || 500);
const isNotFound = computed(() => statusCode.value === 404);
const isUnavailable = computed(() => statusCode.value === 503 || statusCode.value >= 500);

useHead({
  title: computed(() => (
    isNotFound.value
      ? '页面不存在 - Flatpak Apps - Linux应用商店'
      : isUnavailable.value
        ? '服务暂时不可用 - Flatpak Apps - Linux应用商店'
        : '出错了 - Flatpak Apps - Linux应用商店'
  )),
  meta: [
    { name: 'robots', content: 'noindex, nofollow' },
    { name: 'description', content: isNotFound.value ? '页面不存在。' : '服务暂时不可用，请稍后重试。' },
  ],
  link: [],
  script: [],
});

function retry() {
  if (import.meta.client) window.location.reload();
}
</script>

<template>
  <NuxtLayout>
    <div v-if="isNotFound" class="notfound-page">
      <NotFoundPage />
    </div>
    <div v-else class="notfound-page error-page">
      <div class="fp-lattice fp-error-panel fp-empty mx-auto text-center">
        <p class="fp-error-code mb-2" aria-hidden="true">{{ statusCode }}</p>
        <h1 class="h4 mb-2">{{ isUnavailable ? '服务暂时不可用' : '页面加载失败' }}</h1>
        <p class="fg-2 mb-4">
          {{ isUnavailable ? '公开数据服务暂时无法连接，请稍后重试。' : (error?.message || '发生未知错误。') }}
        </p>
        <div class="d-flex justify-content-center gap-2 flex-wrap">
          <button type="button" class="btn btn-solid theme-primary fp-focus" @click="retry">
            <AppIcon name="arrow-clockwise" class="me-1" aria-hidden="true" />重试
          </button>
          <NuxtLink to="/" class="btn btn-outline theme-primary fp-focus">
            <AppIcon name="house" class="me-1" aria-hidden="true" />返回首页
          </NuxtLink>
        </div>
      </div>
    </div>
  </NuxtLayout>
</template>

<style scoped>
.error-page {
  min-height: 60vh;
  display: flex;
  align-items: center;
}
</style>
