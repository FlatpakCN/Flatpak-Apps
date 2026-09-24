<template>
  <div class="notif-menu">
    <div class="d-flex align-items-center notif-header">
      <span class="fw-semibold">通知</span>
      <button v-if="unreadCount > 0" type="button" class="btn btn-sm btn-link text-decoration-none ms-auto p-0" @click="markAllRead">全部已读</button>
    </div>
    <div class="notif-list">
      <template v-if="notifications.length > 0">
        <button
          v-for="n in notifications"
          :key="n.id"
          type="button"
          class="notif-item"
          :class="{ 'is-unread': !n.isRead }"
          @click="openNotification(n)"
        >
          <img v-if="n.actor?.avatar" :src="n.actor.avatar" alt="" class="notif-avatar">
          <i v-else :class="['bi', n.type === 'mention' ? 'bi-at' : 'bi-chat-left-text', 'notif-icon']" aria-hidden="true"></i>
          <div class="notif-body">
            <div class="notif-text">
              <strong>{{ n.actor?.displayName || '有人' }}</strong>{{ n.type === 'mention' ? ' 在评论中提到了你' : ' 回复了你的评论' }}
            </div>
            <div class="notif-excerpt text-truncate">{{ n.excerpt }}</div>
            <div class="notif-meta">
              <span>{{ targetLabel(n.targetType) }}</span>
              <span class="ms-auto">{{ timeAgo(n.createdAt) }}</span>
            </div>
          </div>
          <span v-if="!n.isRead" class="notif-dot" title="未读"></span>
        </button>
      </template>
      <div v-else class="text-center text-body-secondary py-4 small">
        {{ notificationsLoaded ? '暂无通知' : '加载中...' }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router';
import { unreadCount, notifications, notificationsLoaded, markNotificationsRead } from '../services/notifications.js';

const emit = defineEmits(['navigate']);

const router = useRouter();

function markAllRead() {
  markNotificationsRead({ all: true });
}

const NOTIF_TARGET_LABELS = { distro: '发行版配置', docs: '文档', app: '应用' };
function targetLabel(type) {
  return NOTIF_TARGET_LABELS[type] || '评论';
}

/** 通知跳转地址：app 站内路由；distro/docs 跳主站 */
function notificationLink(n) {
  if (!n.targetType || !n.targetKey) return null;
  if (n.targetType === 'app') return `/app/${encodeURIComponent(n.targetKey)}`;
  if (n.targetType === 'distro') return `https://flatpak.cn/distro/${encodeURIComponent(n.targetKey)}`;
  if (n.targetType === 'docs') return `https://flatpak.cn/docs/${encodeURIComponent(n.targetKey)}`;
  return null;
}

function timeAgo(dateStr) {
  const t = new Date(dateStr).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.floor((Date.now() - t) / 1000);
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} 天前`;
  return new Date(dateStr).toLocaleDateString('zh-CN');
}

function openNotification(n) {
  if (!n.isRead) markNotificationsRead({ ids: [n.id] });
  const link = notificationLink(n);
  if (link) {
    if (link.startsWith('http')) {
      window.open(link, '_blank');
    } else {
      router.push(link);
    }
  }
  emit('navigate');
}
</script>

<style scoped>
/* 通知面板基础样式（定位由父级 class 控制：桌面下拉 / 移动端悬浮） */
.notif-menu {
  width: 320px;
  max-width: calc(100vw - 2rem);
  background: var(--bs-body-bg);
  color: var(--bs-body-color);
  border-radius: 0.6rem;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25);
  overflow: hidden;
}

.notif-header {
  padding: 0.65rem 1rem;
  border-bottom: 1px solid var(--bs-border-color);
}

.notif-list {
  max-height: 380px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.notif-item {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  width: 100%;
  padding: 0.65rem 1rem;
  background: none;
  border: none;
  border-bottom: 1px solid var(--bs-border-color);
  text-align: left;
  font-size: 0.875rem;
  color: var(--bs-body-color);
}
.notif-item:last-child {
  border-bottom: none;
}
.notif-item:hover {
  background: var(--bs-tertiary-bg);
}
.notif-item.is-unread {
  background: var(--bs-secondary-bg);
}

.notif-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
  margin-top: 2px;
  background: var(--bs-secondary-bg);
}

.notif-icon {
  font-size: 1.25rem;
  color: var(--bs-secondary-color);
  flex-shrink: 0;
  margin-top: 2px;
}

.notif-body {
  flex: 1 1 auto;
  min-width: 0;
}
.notif-text {
  line-height: 1.4;
}
.notif-excerpt {
  color: var(--bs-secondary-color);
  margin-top: 2px;
}
.notif-meta {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--bs-tertiary-color);
  font-size: 0.75rem;
  margin-top: 4px;
}

.notif-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #dc3545;
  flex-shrink: 0;
  margin-top: 6px;
}

@media (max-width: 575.98px) {
  .notif-list {
    max-height: min(50vh, 380px);
  }
}
</style>
