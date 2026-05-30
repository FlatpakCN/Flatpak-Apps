<script setup>
import '@mdui/icons/update-disabled.js';
</script>

<template>
  <div class="manage-updates">
    <div class="empty-state">
      <mdui-icon-update-disabled class="empty-icon"></mdui-icon-update-disabled>
      <p>暂无可用更新</p>
    </div>
  </div>
</template>

<style scoped>
.manage-updates {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 0;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.empty-icon {
  font-size: 48px;
  opacity: 0.4;
}
</style>
