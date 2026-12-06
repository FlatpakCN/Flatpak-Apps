<script setup>
/** 站点公告横幅（后端维护告知等）：位置与样式对齐 App.vue 的「服务版本过旧」横幅 */
import { ref } from 'vue';
import { siteNotice, siteNoticeActive } from '../services/notice.js';

// 关闭仅在本次会话内有效（与版本过旧横幅一致）：刷新后重新提示
const dismissed = ref(false);
</script>

<template>
  <div
    v-if="siteNoticeActive && !dismissed"
    class="alert alert-warning rounded-0 mb-0 d-flex align-items-center justify-content-center gap-2 py-2 small"
    role="status"
  >
    <i class="bi bi-exclamation-triangle-fill flex-shrink-0 site-notice-icon" aria-hidden="true"></i>
    <span>{{ siteNotice.text }}</span>
    <button type="button" class="btn-close flex-shrink-0" aria-label="关闭公告" @click="dismissed = true"></button>
  </div>
</template>

<style scoped>
/* 图标对齐首行文字：文案在窄屏折行时不会悬在多行文字的垂直中间
   （图标继承 .small 的行高，高度与首行行框一致，无需额外补偿） */
.site-notice-icon {
  align-self: flex-start;
}
</style>
