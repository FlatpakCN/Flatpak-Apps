<script setup>
/**
 * 代码/命令展示框（语法高亮 + 一键复制）
 *
 * 样式沿用官网 Flatpak-Website 的 CodeBlock（品牌色浅底 + 等宽字体），
 * 但不使用 input 实现：以 <pre> 渲染分词后的高亮文本，避免只读输入框
 * 无法着色、且长命令无法换行/滚动的问题。
 */
import { computed, ref } from 'vue';
import AppIcon from './AppIcon.vue';

const props = defineProps({
  /** 要展示与复制的命令 */
  code: { type: String, required: true },
  /** 无障碍标签（可见的 label 由调用方提供时可不传） */
  label: { type: String, default: '' },
});
const emit = defineEmits(['copied']);

const codeEl = ref(null);
const copied = ref(false);
let timer = null;

/**
 * 命令分词：空白 | 引号字符串 | 运算符 | 长短参数 | 其他
 *
 * 识别规则面向站内实际用到的命令（flatpak install/run、curl … | sudo sh）：
 * - 行首以及管道/逻辑运算符之后的第一个词 → 命令名
 * - 命令名之后、跳过参数后的第一个词 → 子命令（install / run / sh）
 * - 反向域名形式的词 → Flatpak 应用 ID
 */
function highlight(command) {
  const re = /(\s+)|("[^"]*"|'[^']*')|(\|\||&&|[|;<>])|(-{1,2}[A-Za-z0-9][\w-]*)|(\S+)/g;
  const tokens = [];
  let expectCommand = true; // 行首 / 运算符之后
  let expectSub = false; // 命令名之后（参数不影响）
  let match;

  while ((match = re.exec(command)) !== null) {
    if (match[1]) {
      tokens.push({ type: 'space', text: match[1] });
      continue;
    }
    if (match[3]) {
      tokens.push({ type: 'operator', text: match[3] });
      expectCommand = true;
      expectSub = false;
      continue;
    }
    if (match[2]) {
      tokens.push({ type: 'string', text: match[2] });
      expectSub = false;
      continue;
    }
    if (match[4]) {
      // 参数不影响子命令判定，例如 `flatpak -v install`
      tokens.push({ type: 'flag', text: match[4] });
      continue;
    }

    const text = match[5];
    if (/^https?:\/\//.test(text)) {
      tokens.push({ type: 'url', text });
      expectSub = false;
    } else if (expectCommand) {
      tokens.push({ type: 'command', text });
      expectCommand = false;
      expectSub = true;
    } else if (expectSub) {
      tokens.push({ type: 'subcommand', text });
      expectSub = false;
    } else if (/^([a-z0-9_-]+\.)+[A-Za-z0-9_-]+$/.test(text)) {
      // 反向域名形式：Flatpak 应用 ID
      tokens.push({ type: 'appid', text });
    } else {
      tokens.push({ type: 'plain', text });
    }
  }

  return tokens;
}

const tokens = computed(() => highlight(props.code || ''));

/** 点击代码块全选，方便直接 Ctrl+C */
function selectAll() {
  const el = codeEl.value;
  const selection = window.getSelection();
  if (!el || !selection) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  selection.removeAllRanges();
  selection.addRange(range);
}

async function copyCode() {
  const code = props.code;
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    // 剪贴板不可用（非安全上下文等）时退化为选中，让用户手动复制
    selectAll();
    return;
  }

  emit('copied', code);
  copied.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    copied.value = false;
  }, 2000);
}

function onNativeCopy(event) {
  if (!event.defaultPrevented && window.getSelection()?.toString() === props.code) {
    emit('copied', props.code);
  }
}
</script>

<template>
  <div class="input-group code-input-group" @copy="onNativeCopy">
    <pre
      ref="codeEl"
      class="code-input"
      :aria-label="label || undefined"
      tabindex="0"
      @click="selectAll"
    ><code class="code-text"><span
      v-for="(token, i) in tokens"
      :key="i"
      :class="token.type === 'space' ? null : `code-tok code-tok--${token.type}`"
    >{{ token.text }}</span></code></pre>
    <button
      type="button"
      class="btn btn-outline-secondary copy-btn"
      title="复制"
      :aria-label="copied ? '已复制' : '复制'"
      @click="copyCode"
    >
      <AppIcon :name="copied ? 'bi-check-lg' : 'bi-clipboard'" />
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
  /* flex 只为把单行命令在拉伸后的高度里上下居中
     （内容盒比行盒高出的部分默认会全部落在下方） */
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  width: 1%;
  min-width: 0;
  margin: 0;
  padding: 0.375rem 0.75rem;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 0.875rem;
  line-height: 1.5;
  background-color: rgba(var(--app-primary-rgb), 0.1) !important;
  border: 1px solid var(--bs-border-color);
  border-radius: var(--bs-border-radius);
  color: var(--bs-body-color);
  overflow-x: auto;
  cursor: text;
  /* 与原生输入框/选择框一致的聚焦过渡（Bootstrap form-control 同款时序） */
  transition: border-color 0.15s ease-in-out, box-shadow 0.15s ease-in-out;
}

.code-text {
  /* 保持自然宽度，超出由外层横向滚动 */
  flex: 0 0 auto;
  font: inherit;
  color: inherit;
  white-space: pre;
}

/* 输入框式聚焦描边：<pre> 非原生输入控件，鼠标点击不触发 :focus-visible，须用 :focus */
.code-input:focus {
  outline: none;
  box-shadow: 0 0 0 0.2rem rgba(var(--app-primary-rgb), 0.15);
  border-color: var(--app-primary);
}

/* 语法高亮配色：明暗各一套（One Light / One Dark），
   不用 Bootstrap 的 *-text-emphasis —— 那套是给浅底正文用的，颜色压得很暗，
   放在品牌色浅底上发闷，而且彼此区分度不够 */
.code-input {
  --code-command: #a626a4;
  --code-subcommand: #4078f2;
  --code-appid: #50a14f;
  --code-flag: #c18401;
  --code-url: #0184bc;
  --code-operator: #e45649;
  --code-string: #50a14f;
}

[data-bs-theme='dark'] .code-input {
  --code-command: #c678dd;
  --code-subcommand: #61afef;
  --code-appid: #98c379;
  --code-flag: #e5c07b;
  --code-url: #56b6c2;
  --code-operator: #e06c75;
  --code-string: #98c379;
}

.code-tok--command {
  color: var(--code-command);
  font-weight: 600;
}

.code-tok--subcommand {
  color: var(--code-subcommand);
  font-weight: 600;
}

/* Flatpak 应用 ID：站内命令里最关键的一段 */
.code-tok--appid {
  color: var(--code-appid);
  font-weight: 600;
}

.code-tok--flag {
  color: var(--code-flag);
}

.code-tok--string {
  color: var(--code-string);
}

.code-tok--operator {
  color: var(--code-operator);
  font-weight: 600;
}

.code-tok--url {
  color: var(--code-url);
  text-decoration: underline dotted;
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
