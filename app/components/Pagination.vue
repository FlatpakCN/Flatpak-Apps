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
  <nav v-if="loading || totalPages > 1" class="app-pagination fp-lattice" aria-label="分页" :aria-busy="loading || undefined">
    <template v-if="loading">
      <span v-for="n in 3" :key="n" class="pager-link" aria-hidden="true">
        <span class="app-skeleton pager-skeleton"></span>
      </span>
    </template>
    <template v-else>
      <!-- 上一页：禁用态渲染 span（不可点也不再是链接），到底后显示横线 -->
      <span v-if="page <= 1" class="pager-link is-disabled" aria-disabled="true">
        <AppIcon name="dash-lg" aria-hidden="true" />
      </span>
      <router-link
        v-else-if="pageTo"
        class="pager-link fp-focus"
        :to="pageTo(page - 1)"
        aria-label="上一页"
        aria-current-value="false"
      >
        <AppIcon name="chevron-left" aria-hidden="true" />
      </router-link>
      <button v-else type="button" class="pager-link fp-focus" aria-label="上一页" @click="goTo(page - 1)">
        <AppIcon name="chevron-left" aria-hidden="true" />
      </button>

      <!-- 当前页：点击输入页码跳转 -->
      <button
        type="button"
        class="pager-link is-active fp-focus"
        aria-label="跳转到页码"
        title="跳转到页码"
        @click="openDialog"
      >{{ page }}</button>

      <!-- 下一页：到底后显示横线 -->
      <span v-if="page >= totalPages" class="pager-link is-disabled" aria-disabled="true">
        <AppIcon name="dash-lg" aria-hidden="true" />
      </span>
      <router-link
        v-else-if="pageTo"
        class="pager-link fp-focus"
        :to="pageTo(page + 1)"
        aria-label="下一页"
        aria-current-value="false"
      >
        <AppIcon name="chevron-right" aria-hidden="true" />
      </router-link>
      <button v-else type="button" class="pager-link fp-focus" aria-label="下一页" @click="goTo(page + 1)">
        <AppIcon name="chevron-right" aria-hidden="true" />
      </button>

      <AppModal v-model="dialogOpen" headline="跳转到页码" icon="bi-hash" size="dialog-sm">
        <p class="dialog-hint">当前第 {{ page }} 页，共 {{ totalPages }} 页</p>

        <label class="form-label" for="pagination-input">页码</label>
        <input
          id="pagination-input"
          :value="inputPage"
          class="form-control"
          type="number"
          min="1"
          :max="totalPages"
          step="1"
          @input="onPageInput"
          @keyup.enter="confirmPage"
        />
        <div v-if="inputError" class="invalid-feedback d-block">{{ inputError }}</div>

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
  display: flex;
  flex-direction: column;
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
    --fp-cell-line: var(--fp-rule);
    box-shadow: 0 4px 14px color-mix(in srgb, var(--fp-ink) 18%, transparent);
  }

  .app-pagination .pager-link {
    min-width: 3rem;
  }

  /* 横向排列：分隔线从顶部改到左侧 */
  .app-pagination .pager-link + .pager-link {
    border-top: 0;
    border-left: 1px solid var(--fp-guide);
  }

  /* 选中态的强调线跟着改到底部（伪元素，压在外框线之上） */
  .app-pagination .pager-link.is-active::before {
    inset: auto 0 0;
    width: auto;
    height: 2px;
  }
}

/* 与侧边分类筛选同款列表项：行高、内边距、分隔线、悬停与选中态 */
.pager-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--fp-space-2);
  min-height: 2.625rem;
  padding: 0.4rem 0.875rem;
  border: 0;
  background: transparent;
  color: var(--fp-ink);
  font-size: 0.875rem;
  line-height: 1.35;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color var(--fp-motion);
  /* 移动端点击时不保留系统高亮，避免切换后按钮看起来仍是按下态 */
  -webkit-tap-highlight-color: transparent;
}

.pager-link + .pager-link {
  border-top: 1px solid var(--fp-guide);
}

.pager-skeleton {
  width: 1rem;
  height: 0.625rem;
}

.pager-link .app-icon {
  color: var(--fp-accent);
  font-size: 1rem;
}

/* 触摸设备没有真正的悬停：只在支持悬停的设备上给悬停底色，
   否则点过的按钮会一直保持高亮，看起来像切换后选中态没恢复 */
@media (hover: hover) {
  a.pager-link:hover,
  button.pager-link:hover {
    background: var(--fp-tint);
  }
}

.pager-link.is-active {
  position: relative;
  font-weight: 650;
  background: var(--fp-tint);
}

/* 选中强调线用伪元素绘制：外框的 1px 线条会盖住内阴影，导致底部边框像被遮挡 */
.pager-link.is-active::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  z-index: 2;
  width: 2px;
  background: var(--fp-accent);
}

.pager-link.is-disabled {
  color: var(--fp-muted);
  cursor: default;
}

.pager-link.is-disabled .app-icon {
  color: var(--fp-muted);
  opacity: 0.5;
}

.pager-link:focus-visible {
  outline-offset: -2px;
}

.dialog-hint {
  color: var(--bs-fg-2);
  font-size: 0.875rem;
}
</style>
