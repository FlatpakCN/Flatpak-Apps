<script setup>
import { computed, ref } from 'vue';
import AppModal from './AppModal.vue';

const props = defineProps({
  page: { type: Number, required: true },
  totalPages: { type: Number, required: true },
  /** 加载中：显示分页骨架屏，避免分页整块消失导致高度跳动 */
  loading: { type: Boolean, default: false },
  /** 页码 → 路由目标。传入后页码渲染成真实 <a> 链接（SEO 友好），
      翻页由路由变化驱动；不传则退回按钮 + update:page 事件 */
  pageTo: { type: Function, default: null },
});

const emit = defineEmits(['update:page']);

/** 当前页左右各显示多少个页码 */
const SPAN = 2;

/**
 * 页码序列：首尾页固定显示，当前页附近取一段，中间用 null 表示省略号
 * 例：1 … 4 5 [6] 7 8 … 139
 */
const pageItems = computed(() => {
  const total = props.totalPages;
  const current = props.page;
  if (total <= 1) return [1];

  const start = Math.max(2, current - SPAN);
  const end = Math.min(total - 1, current + SPAN);

  const items = [1];
  if (start > 2) items.push(null);
  for (let i = start; i <= end; i += 1) items.push(i);
  if (end < total - 1) items.push(null);
  items.push(total);

  return items;
});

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
  <!-- 加载中：分页骨架 -->
  <nav v-if="loading" class="app-pagination" aria-busy="true">
    <div class="pagination-skeleton">
      <div v-for="n in 7" :key="n" class="app-skeleton pagination-skeleton__item"></div>
    </div>
    <span class="visually-hidden">加载中...</span>
  </nav>

  <nav v-else-if="totalPages > 1" class="app-pagination" aria-label="分页">
    <ul class="pagination mb-0 flex-wrap justify-content-center">
      <!-- 上一页：禁用态渲染 span（不可点也不再是链接） -->
      <li class="page-item" :class="{ disabled: page <= 1 }">
        <span v-if="page <= 1" class="page-link" aria-hidden="true">
          <i class="bi bi-chevron-left" aria-hidden="true"></i>
        </span>
        <router-link
          v-else-if="pageTo"
          class="page-link"
          :to="pageTo(page - 1)"
          aria-label="上一页"
        >
          <i class="bi bi-chevron-left" aria-hidden="true"></i>
        </router-link>
        <button v-else class="page-link" type="button" aria-label="上一页" @click="goTo(page - 1)">
          <i class="bi bi-chevron-left" aria-hidden="true"></i>
        </button>
      </li>

      <!-- 页码 -->
      <li
        v-for="(item, i) in pageItems"
        :key="`${item}-${i}`"
        class="page-item"
        :class="{ active: item === page }"
      >
        <!-- 省略号：点开可输入页码跳转 -->
        <button
          v-if="item === null"
          class="page-link"
          type="button"
          aria-label="跳转到页码"
          title="跳转到页码"
          @click="openDialog"
        >
          …
        </button>
        <!-- 当前页：非链接，避免指向自身 -->
        <span v-else-if="item === page" class="page-link" aria-current="page">{{ item }}</span>
        <router-link v-else-if="pageTo" class="page-link" :to="pageTo(item)">
          {{ item }}
        </router-link>
        <button
          v-else
          class="page-link"
          type="button"
          :aria-current="item === page ? 'page' : undefined"
          @click="goTo(item)"
        >
          {{ item }}
        </button>
      </li>

      <!-- 下一页 -->
      <li class="page-item" :class="{ disabled: page >= totalPages }">
        <span v-if="page >= totalPages" class="page-link" aria-hidden="true">
          <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </span>
        <router-link
          v-else-if="pageTo"
          class="page-link"
          :to="pageTo(page + 1)"
          aria-label="下一页"
        >
          <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </router-link>
        <button v-else class="page-link" type="button" aria-label="下一页" @click="goTo(page + 1)">
          <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </button>
      </li>
    </ul>

    <AppModal v-model="dialogOpen" headline="跳转到页码" icon="bi-hash" size="modal-sm">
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
        <button type="button" class="btn btn-outline-secondary" @click="dialogOpen = false">取消</button>
        <button type="button" class="btn btn-primary" @click="confirmPage">确定</button>
      </template>
    </AppModal>
  </nav>
</template>

<style scoped>
.app-pagination {
  display: flex;
  justify-content: center;
}

.page-link {
  min-width: 2.25rem;
  text-align: center;
}

/* 分页骨架：与真实分页同高 */
.pagination-skeleton {
  display: flex;
  gap: 0.25rem;
}

.pagination-skeleton__item {
  width: 2.25rem;
  height: 2.375rem;
  border-radius: 0.375rem;
}

.dialog-hint {
  color: var(--bs-secondary-color);
  font-size: 0.875rem;
}
</style>
