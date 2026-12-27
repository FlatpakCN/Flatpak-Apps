<script setup>
import { renderMarkdown } from '../utils/markdown.js';

const props = defineProps({
  placeholder: { type: String, required: true },
  disabled: Boolean,
  autofocus: Boolean,
});
const draft = defineModel({ type: String, required: true });
const host = ref(null);
const ready = ref(false);
const failed = ref(false);
const preview = ref(false);
let editor;
let input;
let observer;
let themeObserver;
let disposed = false;

function theme() {
  return document.documentElement.dataset.bsTheme === 'dark' ? 'dark' : 'classic';
}

/**
 * Vditor 会把 sv 模式下的 Tab / Shift+Tab 都拦下来。Shift+Tab 在当前行没有可退的缩进时
 * 它其实什么也不做，这里先把按键截住不再传给它，交还浏览器把焦点移到上一个控件。
 */
function onHostKeydown(event) {
  if (event.key !== 'Tab' || !event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  if (!event.target?.matches?.('textarea.vditor-sv')) return;
  const { value, selectionStart } = event.target;
  const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
  // 光标前是 \t 或 1 到 4 个空格时 Vditor 会退掉一级缩进，这种情况不拦
  if (/^(\t| {1,4})/.test(value.slice(lineStart, selectionStart))) return;
  event.stopPropagation();
}

async function initialize() {
  observer?.disconnect();
  try {
    const { loadEditor } = await import('../services/commentEditor.js');
    if (disposed) return;
    const Vditor = await loadEditor();
    if (disposed) return;
    editor = new Vditor(host.value, {
      mode: 'sv',
      cdn: window.location.origin,
      value: draft.value,
      placeholder: props.placeholder,
      theme: theme(),
      height: 190,
      icon: '',
      i18n: window.VditorI18n,
      cache: { enable: false },
      // sv 模式按 Tab 会原样插入 options.tab，而 Vditor 4.0.1 的默认配置没有这一项，
      // 不显式给值就会把 undefined 当成文字写进正文。
      tab: '\t',
      preview: { mode: 'editor', theme: { current: '' }, hljs: { enable: false } },
      toolbar: [
        'bold', 'italic', 'strike', 'inline-code', 'code', 'link',
        { name: 'image-link', tip: '插入图片链接',
          icon: '<svg><use xlink:href="#vditor-icon-upload"></use></svg>',
          click: () => editor.insertValue('![图片说明](https://)', true) },
        'quote', 'list', 'ordered-list', 'undo', 'redo',
      ],
      // getValue() 会追加换行，按实际输入框内容计数和提交。
      input: () => {
        if (input && !disposed) draft.value = input.value;
      },
      after: () => {
        if (disposed) return;
        input = host.value.querySelector('textarea.vditor-sv');
        input.maxLength = 2000;
        input.setAttribute('aria-label', props.placeholder);
        ready.value = true;
        if (props.disabled) editor.disabled();
        if (props.autofocus) editor.focus();
        themeObserver = new MutationObserver(() => editor.setTheme(theme()));
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-bs-theme'] });
      },
    });
  } catch {
    if (!disposed) failed.value = true;
  }
}

onMounted(() => {
  // 捕获阶段挂在宿主上，先于 Vditor 在输入框上的监听执行
  host.value.addEventListener('keydown', onHostKeydown, true);
  if (props.autofocus) return initialize();
  observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) initialize();
  }, { rootMargin: '400px' });
  observer.observe(host.value);
});
watch(draft, value => {
  if (input && input.value !== value) editor.setValue(value, !value);
  if (!value) preview.value = false;
});
watch(() => props.disabled, disabled => {
  if (ready.value) disabled ? editor.disabled() : editor.enable();
});
onBeforeUnmount(() => {
  disposed = true;
  host.value?.removeEventListener('keydown', onHostKeydown, true);
  observer?.disconnect();
  themeObserver?.disconnect();
  editor?.destroy();
});
</script>

<template>
  <div class="comment-composer">
    <div v-if="failed">
      <p class="small fg-2">编辑器加载失败，可直接输入 Markdown。</p>
      <textarea v-show="!preview" v-model="draft" class="form-control comment-fallback" rows="4" maxlength="2000"
        :disabled="disabled" :placeholder="placeholder" :aria-label="placeholder"></textarea>
    </div>
    <div v-else v-show="!preview" ref="host" class="comment-vditor" :aria-busy="!ready"></div>
    <div v-if="preview" class="comment-content markdown-body comment-preview" v-html="renderMarkdown(draft)"></div>
    <div class="d-flex align-items-center justify-content-between mt-1">
      <button type="button" class="btn btn-sm btn-outline theme-secondary" :aria-pressed="preview"
        :disabled="disabled || !draft.trim()" @click="preview = !preview">{{ preview ? '编辑' : '预览' }}</button>
      <span class="small" :class="draft.length > 2000 ? 'fg-danger' : 'fg-2'">{{ draft.length }} / 2000</span>
    </div>
  </div>
</template>

<style scoped>
.comment-composer { min-width: 0; }
/* 编辑态、预览态和降级输入框是同一块编辑区，统一直角 */
.comment-vditor, .comment-preview, .comment-fallback {
  min-height: 190px;
  border: 1px solid var(--fp-rule);
  border-radius: 0;
  background: var(--fp-surface);
}
.comment-vditor[aria-busy="true"]::before {
  content: '正在加载 Markdown 编辑器…';
  display: block;
  padding: 0.75rem;
  color: var(--fp-muted);
}
.comment-vditor.vditor {
  --border-color: var(--fp-rule);
  --toolbar-background-color: var(--fp-tint);
  --toolbar-icon-color: var(--fp-ink);
  --toolbar-icon-hover-color: var(--fp-accent);
  --panel-background-color: var(--fp-surface);
  --textarea-text-color: var(--fp-ink);
}
.comment-vditor:focus-within { border-color: var(--fp-accent); }
.comment-vditor :deep(.vditor-toolbar) { display: flex; flex-wrap: wrap; padding-inline: 0.25rem !important; }
.comment-vditor :deep(.vditor-toolbar__item button) { min-width: 2rem; }
/* 输入区底部内侧自带 3px 圆角，会露出一圈底色，一并拉直 */
.comment-vditor :deep(.vditor-sv) { color: var(--fp-ink); font-family: inherit; border-radius: 0; }
.comment-preview { padding: 0.75rem; overflow-wrap: anywhere; overflow: auto; }
.comment-preview :deep(img) { max-width: 100%; }
</style>
