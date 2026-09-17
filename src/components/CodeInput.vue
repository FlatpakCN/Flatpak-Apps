<script setup>
/**
 * 代码输入框（只读命令 + 一键复制）
 * 样式与官网 Flatpak-Website 的 CodeBlock 保持一致。
 */
import { ref } from 'vue';

const props = defineProps({
  /** 要展示与复制的命令 */
  code: { type: String, required: true },
  /** 无障碍标签（可见的 label 由调用方提供时可不传） */
  label: { type: String, default: '' },
});

const inputEl = ref(null);
const copied = ref(false);
let timer = null;

/** 点击输入框时全选，方便直接 Ctrl+C */
function selectAll() {
  inputEl.value?.select();
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(props.code);
  } catch {
    // 剪贴板不可用（非安全上下文等）时退化为选中，让用户手动复制
    inputEl.value?.focus();
    inputEl.value?.select();
    return;
  }

  copied.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    copied.value = false;
  }, 2000);
}
</script>

<template>
  <div class="input-group code-input-group">
    <input
      ref="inputEl"
      type="text"
      class="form-control code-input"
      :value="code"
      :aria-label="label || undefined"
      readonly
      autocomplete="off"
      @click="selectAll"
    />
    <button
      type="button"
      class="btn btn-outline-secondary copy-btn"
      title="复制"
      :aria-label="copied ? '已复制' : '复制'"
      @click="copyCode"
    >
      <i :class="copied ? 'bi bi-check-lg' : 'bi bi-clipboard'" aria-hidden="true"></i>
      <span class="copy-text">{{ copied ? '已复制' : '复制' }}</span>
    </button>
  </div>
</template>

<style scoped>
/* 与官网 CodeBlock 一致：品牌色浅底 + 等宽字体，聚焦时品牌色描边 */
.code-input-group {
  max-width: 100%;
}

.code-input {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 0.875rem;
  background-color: rgba(var(--app-primary-rgb), 0.1) !important;
  border: 1px solid var(--bs-border-color);
  cursor: text;
  color: var(--bs-body-color);
  white-space: nowrap;
  overflow-x: auto;
}

.code-input:focus {
  outline: none;
  box-shadow: 0 0 0 0.2rem rgba(var(--app-primary-rgb), 0.15);
  border-color: var(--app-primary);
}

.copy-btn {
  border-color: var(--bs-border-color);
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.copy-btn:hover {
  background-color: var(--app-primary);
  color: var(--app-primary-contrast);
  border-color: var(--app-primary);
}

.copy-text {
  font-size: 0.8rem;
}
</style>
