<template>
  <div class="notfound-page text-center py-5">
    <div class="fp-panel fp-error-panel mx-auto">
      <p class="fp-error-code mb-2" aria-hidden="true">404</p>
      <h1 class="h4 mb-2">页面不存在</h1>
      <p class="text-body-secondary mb-4">你访问的页面可能已被移动、删除，或者地址有误</p>
      <div class="d-flex justify-content-center gap-2 flex-wrap">
        <button type="button" class="btn btn-primary fp-focus" @click="goHome">
          <i class="bi bi-house me-1" aria-hidden="true"></i>返回首页
        </button>
        <button type="button" class="btn btn-outline-primary fp-focus" @click="goBack">
          <i class="bi bi-arrow-left me-1" aria-hidden="true"></i>返回上一页
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router';

const router = useRouter();

function goHome() {
  router.push('/');
}

function goBack() {
  if (window.history.length > 1) router.back();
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
