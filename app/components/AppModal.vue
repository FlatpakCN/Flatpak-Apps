<script setup>
/**
 * 基础模态框
 *
 * 不依赖 Bootstrap 的 JS：直接使用模态框的静态结构 + Vue 控制显隐，
 * 避免 Bootstrap data-api 与 Vue 渲染冲突。
 *
 * 插槽：
 *   default  —— 正文
 *   headline —— 自定义标题内容（默认显示 headline 属性）
 *   footer   —— 底部按钮区
 */
import { ref, watch, onMounted, onBeforeUnmount, useSlots, useId } from 'vue';
import AppIcon from './AppIcon.vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  headline: { type: String, default: '' },
  /** Bootstrap Icons 类名，例如 'bi-info-circle' */
  icon: { type: String, default: '' },
  /** '' | 'dialog-sm' | 'dialog-lg' | 'dialog-xl' */
  size: { type: String, default: '' },
  /** 附加到 dialog 的自定义类（弹窗尺寸/高度等定制入口） */
  dialogClass: { type: String, default: '' },
  scrollable: { type: Boolean, default: false },
  centered: { type: Boolean, default: true },
  closeOnOverlayClick: { type: Boolean, default: true },
  closeOnEsc: { type: Boolean, default: true },
  /** 隐藏右上角关闭按钮 */
  hideClose: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'close']);
const slots = useSlots();

/** 对话框的可访问名称指向标题（aria-dialog-name 审计项） */
const titleId = useId();
const dialog = ref(null);

function close() {
  emit('update:modelValue', false);
  emit('close');
}

function syncDialog() {
  const element = dialog.value;
  if (!element) return;
  if (props.modelValue && !element.open) element.showModal();
  if (!props.modelValue && element.open) element.close();
}

function onCancel(event) {
  event.preventDefault();
  if (props.closeOnEsc) close();
}

function onBackdropClick(event) {
  if (!props.closeOnOverlayClick) return;
  const rect = dialog.value.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) close();
}

watch(() => props.modelValue, syncDialog, { flush: 'post' });
onMounted(syncDialog);
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="dialog fp-dialog"
      :class="[size, dialogClass, { 'dialog-scrollable': scrollable, 'fp-dialog-top': !centered }]"
      :aria-labelledby="titleId"
      @cancel="onCancel"
      @click.self="onBackdropClick"
    >
      <header class="dialog-header d-flex justify-content-between gap-2">
        <h2 class="dialog-title h5 d-flex align-items-center gap-2 text-break" :id="titleId">
          <AppIcon v-if="icon" :name="icon" />
          <slot name="headline">{{ headline }}</slot>
        </h2>
        <button v-if="!hideClose" type="button" class="btn-close" aria-label="关闭" @click="close" />
      </header>
      <div v-if="modelValue" class="dialog-body"><slot /></div>
      <footer v-if="modelValue && slots.footer" class="dialog-footer">
        <slot name="footer" />
      </footer>
    </dialog>
  </Teleport>
</template>

<style>
.fp-dialog {
  --bs-dialog-border-radius: var(--fp-panel-radius);
  --bs-dialog-border-color: var(--fp-border);
  --bs-dialog-backdrop-blur: 0px;
}
.fp-dialog-medium { --bs-dialog-width: 560px; }
.fp-dialog-top { margin-block-start: var(--bs-dialog-margin); }
.fp-dialog:not(.dialog-scrollable) .dialog-body { overflow-y: auto; }
html:has(dialog.fp-dialog[open]) { overflow: hidden; }
</style>
