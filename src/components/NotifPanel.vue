<template>
  <div class="notif-menu">
    <div class="d-flex align-items-center notif-header">
      <span class="fw-semibold">通知</span>
      <button v-if="unreadCount > 0" type="button" class="btn btn-sm btn-link text-decoration-none ms-auto p-0" @click="markAllRead">全部已读</button>
    </div>
    <NotifList @navigate="emit('navigate')" />
  </div>
</template>

<script setup>
import { unreadCount, markNotificationsRead } from '../services/notifications.js';
import NotifList from './NotifList.vue';

const emit = defineEmits(['navigate']);

function markAllRead() {
  markNotificationsRead({ all: true });
}
</script>

<style scoped>
/* 通知面板外壳（基础样式；定位由父级 class 控制） */
.notif-menu {
  width: 320px;
  max-width: calc(100vw - 2rem);
  background: var(--bs-body-bg);
  color: var(--bs-body-color);
  border-radius: 0.6rem;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25);
  overflow: hidden;
}

.notif-menu :deep(.notif-list) {
  max-height: 380px;
}

.notif-header {
  padding: 0.65rem 1rem;
  border-bottom: 1px solid var(--bs-border-color);
}
</style>
