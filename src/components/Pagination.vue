<script setup>
import { ref } from 'vue';
import '@mdui/icons/chevron-left.js';
import '@mdui/icons/chevron-right.js';

const props = defineProps({
  page: { type: Number, required: true },
  totalPages: { type: Number, required: true },
});

const emit = defineEmits(['update:page']);

const dialogOpen = ref(false);
const inputPage = ref(1);
const inputError = ref('');

function prev() {
  if (props.page > 1) emit('update:page', props.page - 1);
}

function next() {
  if (props.page < props.totalPages) emit('update:page', props.page + 1);
}

function openDialog() {
  inputPage.value = props.page;
  inputError.value = '';
  dialogOpen.value = true;
}

function confirmPage() {
  const p = Number(inputPage.value);
  if (!Number.isInteger(p) || p < 1 || p > props.totalPages) {
    inputError.value = `请输入 1 ~ ${props.totalPages} 之间的页码`;
    return;
  }
  if (p !== props.page) {
    emit('update:page', p);
  }
  dialogOpen.value = false;
}
</script>

<template>
  <div class="pagination">
    <mdui-button-icon @click="prev" :disabled="page <= 1">
      <mdui-icon-chevron-left></mdui-icon-chevron-left>
    </mdui-button-icon>
    <mdui-button variant="tonal" class="page-indicator" @click="openDialog">
      {{ page }} / {{ totalPages }}
    </mdui-button>
    <mdui-button-icon @click="next" :disabled="page >= totalPages">
      <mdui-icon-chevron-right></mdui-icon-chevron-right>
    </mdui-button-icon>

    <!-- 跳页对话框 -->
    <mdui-dialog
      :open="dialogOpen"
      headline="跳转到页码"
      close-on-overlay-click
      @close="dialogOpen = false"
    >
      <div class="dialog-body">
        <p class="dialog-hint">当前第 {{ page }} 页，共 {{ totalPages }} 页</p>
        <div class="dialog-input-row">
          <mdui-text-field
            v-model="inputPage"
            type="number"
            min="1"
            :max="totalPages"
            label="页码"
            variant="outlined"
          ></mdui-text-field>
        </div>
        <p v-if="inputError" class="dialog-error">{{ inputError }}</p>
      </div>
      <mdui-button slot="action" variant="text" @click="dialogOpen = false">取消</mdui-button>
      <mdui-button slot="action" variant="tonal" @click="confirmPage">确定</mdui-button>
    </mdui-dialog>
  </div>
</template>

<style scoped>
.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.page-indicator {
  min-width: 80px;
}

.dialog-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dialog-hint {
  margin: 0;
  color: var(--mdui-color-on-surface-variant, #666);
  font-size: 14px;
}

.dialog-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dialog-error {
  margin: 0;
  color: var(--mdui-color-error, #b71c1c);
  font-size: 13px;
}
</style>
