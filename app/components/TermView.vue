<script setup>
/**
 * 轻量终端视图（xterm.js 的原生替代方案）
 *
 * 只覆盖本项目用到的能力：只读日志渲染。整体约 4KB，避免为日志弹窗引入
 * 200KB+ 的终端模拟器。
 *
 * - ANSI SGR：基本前景色（30-37 / 90-97）、加粗（1）、重置（0），其余码位忽略
 * - 其他 ANSI 控制序列（光标移动、擦除等）直接剥离
 * - \r 回到行首后继续覆写（真实终端语义；\r\n 换行不丢字、短覆写保留尾部）
 * - 进度刷新行合并：flatpak 在管道（非 TTY）下把 \r 刷新的进度条拆成逐行输出，
 *   后端（Flatpak-Runtime）原样透传，到前端已无 \r。用「与上一行共享长前缀 +
 *   带进度特征（百分比/速度/剩余时间）」识别同一行的刷新并原地替换，
 *   还原单行进度效果；若将来后端挂 PTY 输出真实 \r，仍走覆写路径
 * - 写入合并到 rAF 后渲染，流式日志不触发高频重排
 * - 视口停在底部时自动跟随滚动，上翻查看历史时暂停
 * - 超过 maxLines 后整批丢弃最早的行，控制内存与渲染规模
 */
import { ref, nextTick, onMounted } from 'vue';

const props = defineProps({
  /** 最多保留的行数 */
  maxLines: { type: Number, default: 2000 },
});

/** 已完成的行（转义 + 着色后的 HTML 片段） */
const lines = ref([]);
/** 当前未换行的行（同上，随写入实时更新） */
const currentLine = ref('');
const container = ref(null);

/** 当前行内容：有序片段 [{ text, cls }]，cls 为空格分隔的类名 */
let curSegs = [];
/** 当前行光标列（字符计），\r 后回到 0 进入覆写模式 */
let curCol = 0;
/** SGR 当前生效的类名栈（跨 chunk 保持，直到 0 重置） */
let activeClasses = [];
/** 跨 chunk 的不完整转义序列 */
let pendingEsc = '';

// ===== 进度刷新行合并 =====
/** 上一提交行的纯文本，用于前缀比对 */
let lastPlain = '';
/** 进度特征：百分比 / 传输速度 / 行尾剩余时间（00:12） */
const PROGRESS_RE = /\d\s*%|\d+(\.\d+)?\s*[kKM]?B\/s|字节\/s|\d{1,2}:\d{2}\s*$/;
/** 共享前缀达到该长度才视为同一行的刷新（如「正在安装 1/3…」） */
const MERGE_PREFIX_MIN = 6;

function commonPrefixLen(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i;
}

/** 批量裁剪：超过上限一整批再裁，避免流式写入时每行都触发整体位移 */
const TRIM_BATCH = 500;

const SGR_FG = {
  30: 's30', 31: 's31', 32: 's32', 33: 's33', 34: 's34', 35: 's35', 36: 's36', 37: 's37',
  90: 's90', 91: 's91', 92: 's92', 93: 's93', 94: 's94', 95: 's95', 96: 's96', 97: 's97',
};

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function segLength(segs) {
  return segs.reduce((n, s) => n + s.text.length, 0);
}

/** 把片段列表按 [start, end) 字符区间切成三段 */
function splitSegs(segs, start, end) {
  const before = [];
  const after = [];
  let offset = 0;
  for (const seg of segs) {
    const segStart = offset;
    const segEnd = offset + seg.text.length;
    offset = segEnd;
    if (segEnd <= start) {
      before.push({ ...seg });
    } else if (segStart >= end) {
      after.push({ ...seg });
    } else {
      // 与区间相交：前缀留在 before，后缀留在 after（空串自然被过滤）
      if (segStart < start) {
        before.push({ cls: seg.cls, text: seg.text.slice(0, start - segStart) });
      }
      if (segEnd > end) {
        after.push({ cls: seg.cls, text: seg.text.slice(end - segStart) });
      }
    }
  }
  return [before, after];
}

/** 追加一段带样式的文本：光标在行尾时追加，行中间时按终端语义覆写 */
function appendSeg(text, cls) {
  if (!text) return;
  const total = segLength(curSegs);
  if (curCol >= total) {
    const last = curSegs[curSegs.length - 1];
    if (last && last.cls === cls) last.text += text;
    else curSegs.push({ text, cls });
    curCol = total + text.length;
    return;
  }
  const [before, after] = splitSegs(curSegs, curCol, curCol + text.length);
  curSegs = [...before, { text, cls }, ...after];
  curCol += text.length;
}

/** 片段列表 → HTML（相邻同类片段合并，内容全部转义） */
function renderSegs(segs) {
  let html = '';
  let prevCls = null;
  let buf = '';
  const flush = () => {
    if (!buf) return;
    const safe = escapeHtml(buf);
    html += prevCls ? `<span class="${prevCls}">${safe}</span>` : safe;
    buf = '';
  };
  for (const seg of segs) {
    if (seg.cls !== prevCls) {
      flush();
      prevCls = seg.cls;
    }
    buf += seg.text;
  }
  flush();
  return html;
}

/** 应用一段 SGR 参数（如 "31" / "0;1"） */
function applySgr(paramStr) {
  for (const raw of (paramStr || '0').split(';')) {
    const code = raw === '' ? 0 : Number(raw);
    if (Number.isNaN(code)) continue;
    if (code === 0) activeClasses = [];
    else if (code === 1) activeClasses.push('s-bold');
    else if (SGR_FG[code]) activeClasses.push(SGR_FG[code]);
    // 背景色 / 下划线 / 256 色等按默认样式渲染
  }
}

function commitLine() {
  const html = renderSegs(curSegs);
  const plain = curSegs.map((s) => s.text).join('');
  // 新行与上一行共享长前缀且带进度特征 → 视为同一进度行的刷新，原地替换
  const shouldReplace =
    lines.value.length > 0 &&
    lastPlain !== '' &&
    plain !== '' &&
    PROGRESS_RE.test(plain) &&
    commonPrefixLen(plain, lastPlain) >= MERGE_PREFIX_MIN;
  if (shouldReplace) {
    lines.value[lines.value.length - 1] = html;
  } else {
    lines.value.push(html);
  }
  lastPlain = plain;
  curSegs = [];
  curCol = 0;
  if (lines.value.length > props.maxLines + TRIM_BATCH) {
    lines.value.splice(0, TRIM_BATCH);
  }
}

/** 写入一段输出（可含 ANSI 转义、\r、\n），可多次连续调用 */
function write(chunk) {
  if (!chunk) return;
  pendingEsc += chunk;

  // 末尾若是被截断的转义序列，暂存等下一个 chunk 拼上再解析
  let hold = '';
  const cut = pendingEsc.search(/\x1b(\[[0-9;]*)?$/);
  if (cut !== -1) {
    hold = pendingEsc.slice(cut);
    pendingEsc = pendingEsc.slice(0, cut);
  }

  const pattern = /\r|\n|\x1b\[([0-9;]*)([A-Za-z])/g;
  const cls = () => activeClasses.join(' ');
  let last = 0;
  let m;
  while ((m = pattern.exec(pendingEsc)) !== null) {
    appendSeg(pendingEsc.slice(last, m.index), cls());
    if (m[0] === '\n') {
      commitLine();
    } else if (m[0] === '\r') {
      curCol = 0;
    } else if (m[2] === 'm') {
      applySgr(m[1]);
    }
    last = pattern.lastIndex;
  }
  appendSeg(pendingEsc.slice(last), cls());
  pendingEsc = hold;

  currentLine.value = renderSegs(curSegs);
  scheduleFollow();
}

/** 清空全部内容（查看新任务日志时调用） */
function clear() {
  lines.value = [];
  currentLine.value = '';
  curSegs = [];
  curCol = 0;
  activeClasses = [];
  pendingEsc = '';
  lastPlain = '';
}

// ===== 自动滚动：视口在底部时跟随输出，上翻查看历史时暂停 =====
let stick = true;

function onScroll() {
  const el = container.value;
  if (!el) return;
  stick = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
}

let followQueued = false;
function scheduleFollow() {
  if (followQueued) return;
  followQueued = true;
  requestAnimationFrame(() => {
    followQueued = false;
    if (stick && container.value) {
      container.value.scrollTop = container.value.scrollHeight;
    }
  });
}

// 打开时内容置底显示（含历史日志的任务，视口直接停在最底部）
onMounted(() => {
  nextTick(() => {
    if (container.value) {
      container.value.scrollTop = container.value.scrollHeight;
    }
  });
});

defineExpose({ write, clear });
</script>

<template>
  <div ref="container" class="term-view" tabindex="0" @scroll.passive="onScroll">
    <div v-for="(line, i) in lines" :key="i" class="term-view__line" v-html="line"></div>
    <div v-if="currentLine" class="term-view__line" v-html="currentLine"></div>
  </div>
</template>

<style scoped>
.term-view {
  height: 100%;
  overflow-y: auto;
  padding: 0.5rem 0.75rem;
  background: #1e1e1e;
  color: #d4d4d4;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 13px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-all;
  overscroll-behavior: contain;
}

/* 空行也占一行高度，保证与真实终端一致 */
.term-view__line {
  min-height: 1.45em;
}

.s-bold {
  font-weight: 600;
}

/* ANSI 基本色 / 亮色（VS Code 深色主题配色） */
.s30 { color: #6a9955; }
.s31 { color: #f48771; }
.s32 { color: #23d18b; }
.s33 { color: #f5f543; }
.s34 { color: #3b8eea; }
.s35 { color: #d670d6; }
.s36 { color: #29b8db; }
.s37 { color: #e5e5e5; }
.s90 { color: #8c8c8c; }
.s91 { color: #f14c4c; }
.s92 { color: #5fd784; }
.s93 { color: #f5f543; }
.s94 { color: #61a1ff; }
.s95 { color: #e08ce0; }
.s96 { color: #4fd6e8; }
.s97 { color: #ffffff; }
</style>
