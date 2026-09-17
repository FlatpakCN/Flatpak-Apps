<script setup>
/** 全局对话框容器：渲染 services/dialog.js 的 alert / confirm */
import { useDialog, settleDialog } from '../services/dialog.js';
import AppModal from './AppModal.vue';

const dialog = useDialog();
</script>

<template>
  <AppModal
    :model-value="dialog.open"
    :headline="dialog.headline"
    icon="bi-info-circle"
    size="modal-sm"
    @update:model-value="(v) => !v && settleDialog(false)"
  >
    <p class="mb-0 text-body-secondary dialog-text">{{ dialog.description }}</p>

    <template #footer>
      <button
        v-if="dialog.showCancel"
        type="button"
        class="btn btn-outline-secondary"
        @click="settleDialog(false)"
      >
        {{ dialog.cancelText }}
      </button>
      <button
        type="button"
        class="btn"
        :class="dialog.variant === 'danger' ? 'btn-danger' : 'btn-primary'"
        @click="settleDialog(true)"
      >
        {{ dialog.confirmText }}
      </button>
    </template>
  </AppModal>
</template>

<style scoped>
.dialog-text {
  white-space: pre-wrap;
  line-height: 1.6;
}
</style>
