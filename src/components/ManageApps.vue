<script setup>
import '@mdui/icons/apps-outage.js'
</script>

<template>
  <div class="manage-apps">
    <div class="empty-state">
      <mdui-icon-apps-outage style="font-size: 48px; opacity: 0.4"></mdui-icon-apps-outage>
      <p>暂无已安装的应用</p>
    </div>
  </div>
</template>

<style scoped>
.manage-apps {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  gap: 16px;
}

.empty-state p {
  color: var(--mdui-color-on-surface-variant);
  font-size: 14px;
  text-align: center;
}
</style>
