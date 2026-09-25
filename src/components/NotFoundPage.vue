<template>
  <div class="notfound-page text-center py-5">
    <div class="notfound-card">
      <div class="notfound-code" aria-hidden="true">404</div>
      <i class="bi bi-compass notfound-icon d-block mb-3" aria-hidden="true"></i>
      <h1 class="h5 mb-2">页面不存在</h1>
      <p class="text-body-secondary mb-4">你访问的页面可能已被移动、删除，或者地址有误</p>
      <div class="d-flex justify-content-center gap-2 flex-wrap">
        <button type="button" class="btn btn-primary" @click="goHome">
          <i class="bi bi-house me-1" aria-hidden="true"></i>返回首页
        </button>
        <button type="button" class="btn btn-outline-primary" @click="goBack">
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
/* 与应用详情 404 视图同风格：无边框卡片 + 阴影，跟随明亮/深色模式 */
.notfound-page {
  min-height: 60vh;
  display: flex;
  align-items: center;
}
.notfound-card {
  max-width: 560px;
  margin: 0 auto;
  padding: 3rem 1.5rem;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}
.notfound-code {
  font-size: clamp(3.5rem, 14vw, 5.5rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.08em;
  color: var(--bs-primary);
  opacity: 0.22;
}
.notfound-icon {
  font-size: 2.5rem;
  opacity: 0.45;
}
</style>
