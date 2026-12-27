<template>
  <div class="notfound-page">
    <div class="fp-lattice fp-error-panel fp-empty mx-auto">
      <p class="fp-error-code mb-2" aria-hidden="true">404</p>
      <h1 class="h4 mb-2">页面不存在</h1>
      <p class="fg-2 mb-4">请检查网址，也可以返回首页继续浏览。</p>
      <div class="d-flex justify-content-center gap-2 flex-wrap">
        <button type="button" class="btn btn-solid theme-primary fp-focus" @click="goHome">
          <AppIcon name="house" class="me-1" aria-hidden="true" />返回首页
        </button>
        <button type="button" class="btn btn-outline theme-primary fp-focus" @click="goBack">
          <AppIcon name="arrow-left" class="me-1" aria-hidden="true" />返回上一页
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router';
import AppIcon from './AppIcon.vue';

const router = useRouter();

function goHome() {
  router.push('/');
}

function goBack() {
  if (window.history.state?.back) router.back();
  else router.push('/');
}
</script>

<style scoped>
.notfound-page {
  min-height: 60vh;
  display: flex;
  align-items: center;
}
</style>
