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
import { ref, watch, onMounted, onBeforeUnmount, onUnmounted, useSlots, useId } from 'vue';
import AppIcon from './AppIcon.vue';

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
const dialog = ref(null);
let openedDialog;
let previousFocus;

function close() {
  emit('update:modelValue', false);
  emit('close');
}

function onKeydown(event) {
  const dialogs = document.querySelectorAll('.app-modal.show:not(.app-modal-leave-active)');
  if (dialogs[dialogs.length - 1] !== dialog.value) return;
  if (event.key === 'Escape' && props.closeOnEsc) {
    event.stopPropagation();
    close();
  }
  if (event.key !== 'Tab') return;
  const focusable = [...dialog.value.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
    .filter(element => !element.matches(':disabled') && element.tabIndex >= 0 && element.getClientRects().length);
  const index = focusable.indexOf(document.activeElement);
  if (index < 0 || (event.shiftKey ? index === 0 : index === focusable.length - 1)) {
    event.preventDefault();
    (event.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
  }
}

function lockBody() {
  openedDialog = dialog.value;
  previousFocus = document.activeElement;
  document.body.classList.add('modal-open');
  document.addEventListener('keydown', onKeydown);
  openedDialog?.focus({ preventScroll: true });
}

function releaseBodyIfIdle() {
  if (!document.querySelector('.app-modal.show')) {
    document.body.classList.remove('modal-open');
  }
}

function unlockBody() {
  document.removeEventListener('keydown', onKeydown);
  const active = document.activeElement;
  if (openedDialog && (openedDialog.contains(active) || active === document.body) && previousFocus?.isConnected) {
    previousFocus.focus({ preventScroll: true });
  }
  openedDialog = previousFocus = null;
  releaseBodyIfIdle();
}

watch(
  () => props.modelValue,
  (open) => (open ? lockBody() : unlockBody()),
  { flush: 'post' },
);

onMounted(() => { if (props.modelValue) lockBody(); });
onBeforeUnmount(unlockBody);
onUnmounted(releaseBodyIfIdle);
</script>

<template>
  <Teleport to="body">
    <Transition name="app-modal" @after-leave="releaseBodyIfIdle">
      <div
        v-if="modelValue"
        ref="dialog"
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
                <AppIcon v-if="icon" :name="icon" />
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
    </Transition>

    <Transition name="app-modal-backdrop">
      <div v-if="modelValue" class="modal-backdrop show"></div>
    </Transition>
  </Teleport>
</template>

<!-- 渐入渐出动画：全局样式（Teleport 到 body，Transition 类不做 scoped） -->
<style>
.app-modal-enter-active,
.app-modal-leave-active {
  transition: opacity 0.2s ease;
}
.app-modal-enter-from,
.app-modal-leave-to {
  opacity: 0;
}
/* dialog 规则加 .app-modal 前缀提高优先级：
   Bootstrap 的 .modal.show .modal-dialog { transform: none }（0,3,0）会覆盖
   单类前缀（0,2,0）的位移，导致弹层滑下/上移动画失效；双类前缀同分但后加载胜出 */
.app-modal.app-modal-enter-active .modal-dialog {
  transition: transform 0.25s ease, opacity 0.2s ease;
}
/* 关闭时 dialog 与遮罩统一 0.2s，淡出 + 上移完全同步结束 */
.app-modal.app-modal-leave-active .modal-dialog {
  transition: transform 0.2s ease, opacity 0.2s ease;
}
.app-modal.app-modal-enter-from .modal-dialog {
  transform: translateY(-16px);
  opacity: 0;
}
.app-modal.app-modal-leave-to .modal-dialog {
  transform: translateY(-8px);
  opacity: 0;
}

.app-modal-backdrop-enter-active,
.app-modal-backdrop-leave-active {
  transition: opacity 0.2s ease;
}
.app-modal-backdrop-enter-from,
.app-modal-backdrop-leave-to {
  opacity: 0;
}
</style>
