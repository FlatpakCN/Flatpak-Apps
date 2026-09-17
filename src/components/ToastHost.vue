<script setup>
/** 全局轻提示容器：渲染 services/toast.js 中的消息队列 */
import { useToasts, dismissToast, pauseToast, resumeToast } from '../services/toast.js';

const toasts = useToasts();
</script>

<template>
  <div class="toast-host">
    <TransitionGroup name="toast">
      <div
        v-for="toast in toasts.items"
        :key="toast.id"
        class="toast show align-items-center border-0"
        :class="`text-bg-${toast.variant}`"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        @mouseenter="pauseToast(toast.id)"
        @mouseleave="resumeToast(toast.id)"
      >
        <div class="d-flex">
          <div class="toast-body">{{ toast.message }}</div>
          <button
            type="button"
            class="btn-close btn-close-white me-2 m-auto"
            aria-label="关闭"
            @click="dismissToast(toast.id)"
          ></button>
        </div>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
/* 轻提示：出现自下而上淡入，消失时淡出下沉 */
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(0.75rem);
}

/* 容器底部对齐，剩余提示会随容器高度变化平滑上移 */
.toast-move {
  transition: transform 0.22s ease;
}
</style>
