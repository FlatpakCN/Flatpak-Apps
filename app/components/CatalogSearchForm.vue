<script setup>
import { computed, onBeforeUnmount, onDeactivated, ref, useId, watch } from 'vue';
import { useRouter } from 'vue-router';
import StoreAppIcon from './StoreAppIcon.vue';
import { fetchSearch } from '../services/api.js';
import { appId, rankSearchMatches } from '../services/catalog.js';
import AppIcon from './AppIcon.vue';

const draft = defineModel({ type: String, required: true });
const props = defineProps({
  submitted: { type: String, default: '' },
});
const emit = defineEmits(['search', 'clear']);
const router = useRouter();

const input = ref(null);
const listId = useId();
const inputId = useId();
const focused = ref(false);
const dismissed = ref(false);
const results = ref([]);
const loading = ref(false);
const active = ref(-1);
const composing = ref(false);
const keyword = computed(() => draft.value.trim());
const expanded = computed(() => focused.value && !dismissed.value && results.value.length > 0);
let timer;
let pending;

function resetSuggestions() {
  clearTimeout(timer);
  pending?.abort();
  pending = null;
  results.value = [];
  active.value = -1;
  loading.value = false;
}

watch(draft, () => { dismissed.value = false; });
watch([keyword, focused, () => props.submitted], ([term, hasFocus, submitted]) => {
  resetSuggestions();
  if (!term || !hasFocus || term === submitted) return;
  const controller = new AbortController();
  pending = controller;
  loading.value = true;

  timer = setTimeout(async () => {
    try {
      const { list = [] } = await fetchSearch({ keyword: term, pageSize: 16 }, { signal: controller.signal });
      if (!controller.signal.aborted) results.value = rankSearchMatches(list.filter(appId), term).slice(0, 5);
    } catch {
      // The full search remains available when suggestions are unavailable.
    } finally {
      if (pending === controller) loading.value = false;
    }
  }, 220);
});

function focus() {
  input.value?.focus({ preventScroll: true });
}

function clear() {
  resetSuggestions();
  emit('clear');
  focus();
}

function submit() {
  if (!keyword.value || composing.value) return;
  dismissed.value = true;
  resetSuggestions();
  emit('search', keyword.value);
}

function openApp(app) {
  dismissed.value = true;
  resetSuggestions();
  router.push({ name: 'app-detail', params: { appId: appId(app) } });
}

function onKeydown(event) {
  if (event.isComposing || event.keyCode === 229) return;
  const count = results.value.length;
  if (event.key === 'Escape' && (expanded.value || loading.value)) {
    event.preventDefault();
    dismissed.value = true;
    resetSuggestions();
  }
  if (count && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    dismissed.value = false;
    if (event.key === 'ArrowDown') active.value = (active.value + 1) % count;
    else active.value = active.value < 0 ? count - 1 : (active.value - 1 + count) % count;
  }
  if (event.key === 'Enter' && expanded.value && active.value >= 0) {
    event.preventDefault();
    openApp(results.value[active.value]);
  }
}

function optionId(index) {
  return `${listId}-option-${index}`;
}

defineExpose({ focus, resetSuggestions });
onDeactivated(() => { focused.value = false; });
onBeforeUnmount(resetSuggestions);
</script>

<template>
  <form class="catalog-search-form" role="search" aria-label="搜索应用" @submit.prevent="submit">
    <div class="catalog-search-form__bar">
      <AppIcon name="search" class="catalog-search-form__icon" aria-hidden="true" />
      <label :for="inputId" class="visually-hidden">搜索应用名称或功能</label>
      <input
        :id="inputId"
        ref="input"
        v-model="draft"
        class="catalog-search-form__input"
        type="text"
        role="combobox"
        :aria-controls="expanded ? listId : undefined"
        :aria-activedescendant="expanded && active >= 0 ? optionId(active) : undefined"
        :aria-expanded="expanded"
        aria-autocomplete="list"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="search"
        placeholder="应用名称或功能，例如 Firefox、图像编辑"
        @focus="focused = true"
        @blur="focused = false"
        @compositionstart="composing = true"
        @compositionend="composing = false"
        @keydown="onKeydown"
      >
      <button
        v-if="draft"
        type="button"
        class="fp-icon-control fp-focus catalog-search-form__clear"
        aria-label="清空搜索"
        @click="clear"
      ><AppIcon name="x-lg" aria-hidden="true" /></button>
      <button type="submit" class="btn btn-solid theme-primary catalog-search-form__submit fp-focus">搜索</button>
    </div>
    <div v-if="expanded" class="catalog-suggest">
      <p class="catalog-suggest__heading">搜索联想</p>
      <ul :id="listId" role="listbox" aria-label="搜索联想" class="catalog-suggest__list">
        <li
          v-for="(app, index) in results"
          :id="optionId(index)"
          :key="appId(app)"
          role="option"
          :aria-selected="active === index"
          :class="{ 'is-active': active === index }"
          @mouseenter="active = index"
          @mousedown.prevent
          @click="openApp(app)"
        >
          <StoreAppIcon :icon="app.icon || ''" />
          <span class="catalog-suggest__text">
            <strong class="line-clamp-1">{{ app.name || appId(app) }}</strong>
            <span v-if="app.summary" class="line-clamp-1">{{ app.summary }}</span>
          </span>
          <AppIcon name="arrow-up-right" aria-hidden="true" />
        </li>
      </ul>
    </div>
    <span v-if="loading" class="visually-hidden" role="status">正在检索联想</span>
  </form>
</template>

<style scoped>
.catalog-search-form {
  position: relative;
  width: min(100%, 52rem);
}

.catalog-search-form__bar {
  display: flex;
  align-items: center;
  gap: var(--fp-space-2);
  min-height: 3.625rem;
  padding: 0.375rem 0.375rem 0.375rem 1rem;
  border: 1px solid var(--fp-rule);
  border-radius: var(--fp-control-radius);
  background: var(--fp-surface);
  box-shadow: inset 0 1px 3px color-mix(in srgb, var(--fp-ink) 8%, transparent);
  transition: border-color var(--fp-motion);
}

.catalog-search-form__bar:focus-within {
  border-color: var(--fp-accent);
}

.catalog-search-form__icon {
  color: var(--fp-muted);
  font-size: 1.125rem;
}

.catalog-search-form__input {
  min-width: 0;
  flex: 1;
  color: var(--fp-ink);
  background: transparent;
  border: 0;
  outline: 0;
  padding: 0.25rem 0;
  font-size: 1rem;
}

.catalog-search-form__input::placeholder {
  color: var(--fp-muted);
}

.catalog-search-form__clear {
  flex: none;
  border-color: transparent;
  font-size: 0.875rem;
  color: var(--fp-muted);
}

.catalog-search-form__submit {
  min-height: 2.75rem;
  padding-inline: 1.25rem;
  font-size: 0.875rem;
  font-weight: 620;
}

.catalog-suggest {
  position: absolute;
  z-index: 5;
  inset: calc(100% + 0.25rem) 0 auto;
  background: var(--fp-surface);
  border: 1px solid var(--fp-rule);
  border-radius: var(--fp-control-radius);
  box-shadow: var(--fp-sheet-shadow);
}

.catalog-suggest__heading {
  margin: 0;
  padding: 0.55rem var(--fp-space-3);
  color: var(--fp-muted);
  font-size: 0.75rem;
  font-weight: 650;
}

.catalog-suggest__list {
  margin: 0;
  padding: 0;
  list-style-type: none;
}

.catalog-suggest__list li {
  --store-icon-size: 2rem;
  display: flex;
  align-items: center;
  gap: var(--fp-space-2);
  min-height: 3.375rem;
  padding: 0.5rem var(--fp-space-3);
  border-top: 1px solid var(--fp-border);
  cursor: pointer;
}

.catalog-suggest__list li:is(:hover, .is-active) {
  background: var(--fp-tint);
  box-shadow: inset 2px 0 var(--fp-accent);
}

.catalog-suggest__list li > .app-icon {
  color: var(--fp-accent);
  font-size: 0.8125rem;
}

.catalog-suggest__text {
  flex: 1;
  min-width: 0;
  color: var(--fp-muted);
  font-size: 0.75rem;
}

.catalog-suggest__text strong {
  color: var(--fp-ink);
  font-size: 0.875rem;
}

@media (max-width: 479.98px) {
  .catalog-search-form__bar {
    gap: 0.375rem;
    padding-inline-start: 0.625rem;
  }

  .catalog-search-form__submit {
    padding-inline: 0.8rem;
  }

  .catalog-search-form__clear {
    width: 1.75rem;
  }
}
</style>
