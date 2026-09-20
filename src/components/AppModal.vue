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
import { watch, onBeforeUnmount, useSlots, useId } from 'vue';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  headline: { type: String, default: '' },
  /** Bootstrap Icons 类名，例如 'bi-info-circle' */
  icon: { type: String, default: '' },
  /** '' | 'modal-sm' | 'modal-lg' | 'modal-xl' */
  size: { type: String, default: '' },
  /** 附加到 .modal-dialog 的自定义类（弹窗尺寸/高度等定制入口） */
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

function close() {
  emit('update:modelValue', false);
  emit('close');
}

function onKeydown(event) {
  if (event.key === 'Escape' && props.closeOnEsc) {
    event.stopPropagation();
    close();
  }
}

function lockBody() {
  document.body.classList.add('modal-open');
  document.addEventListener('keydown', onKeydown);
}

function unlockBody() {
  document.removeEventListener('keydown', onKeydown);
  if (!document.querySelector('.app-modal.show')) {
    document.body.classList.remove('modal-open');
  }
}

watch(
  () => props.modelValue,
  (open) => (open ? lockBody() : unlockBody()),
);

onBeforeUnmount(unlockBody);
</script>

<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="modal app-modal show d-block"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      @click.self="closeOnOverlayClick && close()"
    >
      <div
        class="modal-dialog"
        :class="[size, dialogClass, { 'modal-dialog-centered': centered, 'modal-dialog-scrollable': scrollable }]"
      >
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title d-flex align-items-center gap-2 text-break" :id="titleId">
              <i v-if="icon" :class="['bi', icon]"></i>
              <slot name="headline">{{ headline }}</slot>
            </h5>
            <button
              v-if="!hideClose"
              type="button"
              class="btn-close"
              aria-label="关闭"
              @click="close"
            ></button>
          </div>

          <div class="modal-body">
            <slot />
          </div>

          <div v-if="slots.footer" class="modal-footer">
            <slot name="footer" />
          </div>
        </div>
      </div>
    </div>

    <div v-if="modelValue" class="modal-backdrop show"></div>
  </Teleport>
</template>
