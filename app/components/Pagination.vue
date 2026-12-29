<script setup>
import { ref } from 'vue';
import AppModal from './AppModal.vue';
import AppIcon from './AppIcon.vue';

const props = defineProps({
  page: { type: Number, required: true },
  totalPages: { type: Number, required: true },
  loading: { type: Boolean, default: false },
  /** 页码 → 路由目标。传入后页码渲染成真实 <a> 链接（SEO 友好），
      翻页由路由变化驱动；不传则退回按钮 + update:page 事件 */
  pageTo: { type: Function, default: null },
});

const emit = defineEmits(['update:page']);

function goTo(target) {
  if (!Number.isInteger(target) || target < 1 || target > props.totalPages) return;
  if (target === props.page) return;
  emit('update:page', target);
}

// 跳页对话框（点省略号或页码总数区域打开）
const dialogOpen = ref(false);
const inputPage = ref(1);
const inputError = ref('');

function openDialog() {
  inputPage.value = props.page;
  inputError.value = '';
  dialogOpen.value = true;
}

/**
 * 输入时实时过滤：只保留整数，并夹在 1 ~ totalPages 之间。
 * min/max 只约束原生上下箭头与表单校验，拦不住手动键入，所以这里再兜一层。
 */
function onPageInput(event) {
  const el = event.target;
  // 取第一段连续数字：小数（2.7 → 2）、负号（-5 → 5）、科学计数（1e3 → 1）都会被截断
  const matched = String(el.value).match(/\d+/);
  inputError.value = '';

  // 没有数字（空值、"-"、"abc" 等）：一并清掉，避免残留上一次的页码
  if (!matched) {
    inputPage.value = '';
    el.value = '';
    return;
  }

  const n = Math.min(Math.max(Number(matched[0]), 1), props.totalPages);
  inputPage.value = n;
  // 只在确实需要纠正时才回写：number 输入框被程序化赋值后光标会跳到开头，
  // 正常键入（值本来就合法）不动它，才不会出现 "2"+"7" 变成 "72" 这种情况
  if (el.value !== String(n)) el.value = String(n);
}

function confirmPage() {
  const p = Number(inputPage.value);
  if (!Number.isInteger(p) || p < 1 || p > props.totalPages) {
    inputError.value = `请输入 1 ~ ${props.totalPages} 之间的整数`;
    return;
  }
  dialogOpen.value = false;
  goTo(p);
}
</script>

<template>
  <nav v-if="loading || totalPages > 1" class="pagination app-pagination" aria-label="分页" :aria-busy="loading || undefined">
    <template v-if="loading">
      <span v-for="n in 3" :key="n" class="page-link" aria-hidden="true">
        <span class="app-skeleton pager-skeleton"></span>
      </span>
    </template>
    <template v-else>
      <!-- 上一页：禁用态渲染 span（不可点也不再是链接），到底后显示横线 -->
      <span v-if="page <= 1" class="page-link disabled" aria-disabled="true">
        <AppIcon name="dash-lg" aria-hidden="true" />
      </span>
      <router-link
        v-else-if="pageTo"
        class="page-link fp-focus"
        :to="pageTo(page - 1)"
        aria-label="上一页"
        aria-current-value="false"
      >
        <AppIcon name="chevron-left" aria-hidden="true" />
      </router-link>
      <button v-else type="button" class="page-link fp-focus" aria-label="上一页" @click="goTo(page - 1)">
        <AppIcon name="chevron-left" aria-hidden="true" />
      </button>

      <!-- 当前页：点击输入页码跳转 -->
      <button
        type="button"
        class="page-link active fp-focus" aria-current="page"
        aria-label="跳转到页码"
        title="跳转到页码"
        @click="openDialog"
      >{{ page }}</button>

      <!-- 下一页：到底后显示横线 -->
      <span v-if="page >= totalPages" class="page-link disabled" aria-disabled="true">
        <AppIcon name="dash-lg" aria-hidden="true" />
      </span>
      <router-link
        v-else-if="pageTo"
        class="page-link fp-focus"
        :to="pageTo(page + 1)"
        aria-label="下一页"
        aria-current-value="false"
      >
        <AppIcon name="chevron-right" aria-hidden="true" />
      </router-link>
      <button v-else type="button" class="page-link fp-focus" aria-label="下一页" @click="goTo(page + 1)">
        <AppIcon name="chevron-right" aria-hidden="true" />
      </button>

      <AppModal v-model="dialogOpen" headline="跳转到页码" icon="bi-hash" size="dialog-sm">
        <p class="dialog-hint">当前第 {{ page }} 页，共 {{ totalPages }} 页</p>

        <label class="form-label" for="pagination-input">页码</label>
        <input
          id="pagination-input"
          :value="inputPage"
          :class="{ 'is-invalid': inputError }"
          :aria-invalid="!!inputError"
          :aria-describedby="inputError ? 'pagination-error' : undefined"
          class="form-control"
          type="number"
          min="1"
          :max="totalPages"
          step="1"
          @input="onPageInput"
          @keyup.enter="confirmPage"
        />
        <div v-if="inputError" id="pagination-error" class="invalid-feedback" role="alert">{{ inputError }}</div>

        <template #footer>
          <button type="button" class="btn btn-outline theme-secondary" @click="dialogOpen = false">取消</button>
          <button type="button" class="btn btn-solid theme-primary" @click="confirmPage">确定</button>
        </template>
      </AppModal>
    </template>
  </nav>
</template>

<style scoped>
.app-pagination {
  position: sticky;
  bottom: var(--fp-space-3);
  z-index: 2;
  --bs-pagination-min-height: 2.625rem;
  --bs-pagination-font-size: 0.875rem;
  --bs-pagination-padding-x: 0.875rem;
  --bs-pagination-padding-y: 0.4rem;
  flex-direction: column;
  border-radius: var(--bs-pagination-border-radius);
  overflow: hidden;
  width: max-content;
  max-width: 100%;
  margin-inline-start: auto;
}

/* 移动端：横向一行，底部导航上方水平居中悬浮；固定定位独立显示，不受任务按钮影响 */
@media (max-width: 767.98px) {
  .app-pagination {
    position: fixed;
    left: 50%;
    right: auto;
    bottom: calc(var(--app-bottom-nav-height) + 1rem);
    flex-direction: row;
    margin-inline-start: 0;
    transform: translateX(-50%);
    /* 悬浮在内容之上：线条用更明显的描边色，并加一层柔和投影把分页条托起来 */
    --bs-pagination-border-color: var(--fp-rule);
    box-shadow: 0 4px 14px color-mix(in srgb, var(--fp-ink) 18%, transparent);
  }

  .app-pagination .page-link {
    min-width: 3rem;
  }

  .app-pagination .page-link + .page-link {
    margin-block-start: 0;
    margin-inline-start: calc(-1 * var(--bs-pagination-border-width));
  }
}

.page-link + .page-link {
  margin-block-start: calc(-1 * var(--bs-pagination-border-width));
}

.pager-skeleton {
  width: 1rem;
  height: 0.625rem;
}

.page-link .app-icon {
  font-size: 1rem;
}

.page-link:focus-visible {
  outline-offset: -2px;
}

.dialog-hint {
  color: var(--bs-fg-2);
  font-size: 0.875rem;
}
</style>
