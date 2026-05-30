<script setup>
import '@mdui/icons/chevron-left.js';
import '@mdui/icons/chevron-right.js';

const props = defineProps({
  page: { type: Number, required: true },
  totalPages: { type: Number, required: true },
});

const emit = defineEmits(['update:page']);

function prev() {
  if (props.page > 1) emit('update:page', props.page - 1);
}

function next() {
  if (props.page < props.totalPages) emit('update:page', props.page + 1);
}
</script>

<template>
  <div class="pagination">
    <mdui-button-icon @click="prev" :disabled="page <= 1">
      <mdui-icon-chevron-left></mdui-icon-chevron-left>
    </mdui-button-icon>
    <mdui-button variant="tonal" class="page-indicator">{{ page }} / {{ totalPages }}</mdui-button>
    <mdui-button-icon @click="next" :disabled="page >= totalPages">
      <mdui-icon-chevron-right></mdui-icon-chevron-right>
    </mdui-button-icon>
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
</style>
