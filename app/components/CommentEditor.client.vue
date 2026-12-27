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
  observer?.disconnect();
  themeObserver?.disconnect();
  editor?.destroy();
});
</script>

<template>
  <div class="comment-composer">
    <div v-if="failed">
      <p class="small fg-2">编辑器加载失败，可直接输入 Markdown。</p>
      <textarea v-show="!preview" v-model="draft" class="form-control" rows="4" maxlength="2000"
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
.comment-vditor, .comment-preview {
  min-height: 190px;
  border: 1px solid var(--fp-rule);
  border-radius: var(--fp-control-radius);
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
.comment-vditor :deep(.vditor-sv) { color: var(--fp-ink); font-family: inherit; }
.comment-preview { padding: 0.75rem; overflow-wrap: anywhere; overflow: auto; }
.comment-preview :deep(img) { max-width: 100%; }
</style>
