<template>
  <div class="comments">
    <div class="comments-header d-flex align-items-center justify-content-between">
      <h2 class="h6 fw-semibold mb-0">评论 <span v-if="!loading && total > 0" class="fg-2 comments-count">({{ total }})</span></h2>
      <span v-if="!authState.ready" class="fg-2 small">检测登录中...</span>
    </div>

    <!-- 发表框（仅登录用户可见） -->
    <div v-if="authState.ready && authState.authenticated" class="comments-editor">
      <CommentEditor :key="authState.user?.id" v-model="draft" :disabled="submitting"
        placeholder="发表你的评论…（支持 Markdown）" />
      <div class="d-flex justify-content-end mt-2">
        <button type="button" class="btn btn-sm btn-solid theme-primary" :disabled="submitting || !draft.trim() || draft.length > 2000" @click="submit()">
          <span v-if="submitting" class="spinner-border spinner-sm me-1"></span>
          发表评论
        </button>
      </div>
    </div>

    <!-- 未登录引导（游客只读） -->
    <div v-else-if="authState.ready" class="comments-login-hint">
      <a href="#" @click.prevent="signIn">登录 Jumbotron 账号</a> 后发表评论
    </div>

    <!-- 评论列表 -->
    <div v-if="loading" class="comments-list" aria-busy="true">
      <span class="visually-hidden" role="status">正在加载评论</span>
      <div v-for="index in 2" :key="index" class="comment-item" aria-hidden="true">
        <div class="d-flex align-items-center gap-2 mb-1">
          <span class="comment-avatar app-skeleton"></span>
          <span class="app-skeleton comment-skeleton-author"></span>
          <span class="app-skeleton comment-skeleton-time"></span>
        </div>
        <div class="comment-content comment-skeleton-content">
          <div class="app-skeleton"></div>
        </div>
      </div>
    </div>
    <div v-else-if="comments.length === 0" class="comments-empty fg-2">
      暂无评论，快来抢沙发吧
    </div>
    <template v-else>
      <div class="comments-list">
        <div v-for="comment in comments" :key="comment.id" class="comment-item">
          <div class="d-flex align-items-center gap-2 mb-1">
            <img
              v-if="showAvatarImage(comment.author)"
              :src="avatarUrl(comment.author.avatar)"
              :alt="comment.author.displayName"
              class="comment-avatar"
              @error="avatarBroken(comment.author)"
            >
            <span
              v-else
              class="comment-avatar comment-avatar-fallback"
              :style="{ background: avatarColor(comment.author) }"
              aria-hidden="true"
            >{{ avatarInitial(comment.author) }}</span>
            <span class="comment-author">{{ comment.author.displayName }}</span>
            <span v-if="comment.author.isAdmin" class="comment-admin-badge">管理员</span>
            <span v-if="comment.isPinned" class="comment-pin-badge">置顶</span>
            <span class="comment-time fg-2">{{ formatTime(comment.createdAt) }}</span>
          </div>
          <div class="comment-content markdown-body" v-html="renderMarkdown(comment.content)"></div>
          <!-- 回复按钮（仅登录用户，弹出模态框） -->
          <div v-if="authState.ready && authState.authenticated" class="mt-1">
            <a href="#" class="comment-reply-link" @click.prevent="startReply(comment)">回复</a>
          </div>

          <!-- 一级回复 -->
          <div v-if="comment.replies.length" class="comment-replies">
            <div v-for="reply in comment.replies" :key="reply.id" class="comment-item reply">
              <div class="d-flex align-items-center gap-2 mb-1">
                <img
                  v-if="showAvatarImage(reply.author)"
                  :src="avatarUrl(reply.author.avatar)"
                  :alt="reply.author.displayName"
                  class="comment-avatar"
                  @error="avatarBroken(reply.author)"
                >
                <span
                  v-else
                  class="comment-avatar comment-avatar-fallback"
                  :style="{ background: avatarColor(reply.author) }"
                  aria-hidden="true"
                >{{ avatarInitial(reply.author) }}</span>
                <span class="comment-author">{{ reply.author.displayName }}</span>
                <span v-if="reply.author.isAdmin" class="comment-admin-badge">管理员</span>
                <span class="comment-time fg-2">{{ formatTime(reply.createdAt) }}</span>
              </div>
              <div class="comment-content markdown-body" v-html="renderMarkdown(reply.content)"></div>
              <div v-if="authState.ready && authState.authenticated" class="mt-1">
                <a href="#" class="comment-reply-link" @click.prevent="startReply(comment)">回复</a>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 加载更多 -->
      <div v-if="hasMore" class="text-center mt-3">
        <button type="button" class="btn btn-sm btn-outline theme-primary" :disabled="loadingMore" @click="loadMore">
          <span v-if="loadingMore" class="spinner-border spinner-sm me-1"></span>
          加载更多评论
        </button>
      </div>
    </template>

    <!-- 回复模态框（楼层内回复） -->
    <Teleport to="body">
      <div v-if="replyTarget" class="cm-overlay" @click.self="closeReply">
        <div class="cm-dialog comments">
          <div class="cm-header d-flex align-items-center justify-content-between">
            <span class="cm-title">回复 <strong>@{{ replyTarget.author.displayName }}</strong></span>
            <button type="button" class="btn-close fp-close-compact" aria-label="关闭" @click="closeReply"></button>
          </div>
          <div class="cm-body">
            <CommentEditor v-model="replyDraft" :disabled="submitting" autofocus
              :placeholder="'回复 @' + replyTarget.author.displayName + '…（支持 Markdown）'" />
          </div>
          <div class="cm-footer d-flex justify-content-end gap-2">
            <button type="button" class="btn btn-sm btn-outline theme-secondary" :disabled="submitting" @click="closeReply">取消</button>
            <button type="button" class="btn btn-sm btn-solid theme-primary" :disabled="submitting || !replyDraft.trim() || replyDraft.length > 2000" @click="submit(true)">
              <span v-if="submitting" class="spinner-border spinner-sm me-1"></span>
              回复
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { snackbar } from '../services/toast.js';
import { resolveApiBase, resolveUrl } from '../services/config.js';
import { authState, signIn, ensureBackendSession } from '../services/jumbotron.js';
import { renderMarkdown } from '../utils/markdown.js';

// ===== 头像展示 =====
// 相对路径头像（/uploads/...）需补全 API 域名
function avatarUrl(avatar) {
  return resolveUrl(avatar);
}

// 无头像/加载失败时的首字占位：取显示名首个字符（emoji/中文/字母均可）
function avatarInitial(author) {
  const name = String(author?.displayName || author?.username || '?').trim();
  return [...name][0] || '?';
}

// 占位背景色：按 user id 稳定散列到一组品牌友好色（同一用户永远同色）
const AVATAR_PALETTE = [
  '#4f6ef7', '#00a2ae', '#7c5cd6', '#e0699e', '#d9822b',
  '#4caf7d', '#5b8def', '#c25e5e', '#8a8f3a', '#3aa4c9',
];
function avatarColor(author) {
  const id = Number(author?.id) || 0;
  return AVATAR_PALETTE[Math.abs(id) % AVATAR_PALETTE.length];
}

// 头像图加载失败的记录（按 author.id），失败后回退首字占位
const brokenAvatars = ref(new Set());
function avatarBroken(author) {
  const set = new Set(brokenAvatars.value);
  set.add(author?.id);
  brokenAvatars.value = set;
}
function showAvatarImage(author) {
  return !!author?.avatar && !brokenAvatars.value.has(author.id);
}

const props = defineProps({
  /** 评论对象类型：distro / docs / app */
  targetType: { type: String, required: true },
  /** 评论对象标识：发行版名 / 文档 ID / 应用包名 */
  targetKey: { type: String, required: true },
});

const comments = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = 10;
const loading = ref(true);
const loadingMore = ref(false);
const submitting = ref(false);

// 主编辑器（仅顶层评论）
const draft = ref('');

// 回复模态框
const replyTarget = ref(null);
const replyDraft = ref('');

const hasMore = computed(() => comments.value.length < total.value);

watch(() => authState.value.user?.id, () => {
  draft.value = '';
  replyDraft.value = '';
  replyTarget.value = null;
});

async function fetchComments(targetPage) {
  const base = resolveApiBase().replace(/\/+$/, '');
  const res = await fetch(
    `${base}/api/v2/comments?targetType=${encodeURIComponent(props.targetType)}&targetKey=${encodeURIComponent(props.targetKey)}&page=${targetPage}&pageSize=${pageSize}`
  );
  if (!res.ok) throw new Error('加载评论失败');
  const json = await res.json();
  const data = json?.data || {};
  return { list: data.list || [], total: data.total || 0 };
}

// 竞态守卫：切换应用时两次 load 并发，旧应用慢响应晚到不得写成新应用的评论
let loadSeq = 0;

async function load() {
  const seq = ++loadSeq;
  loading.value = true;
  page.value = 1;
  try {
    const { list, total: t } = await fetchComments(1);
    if (seq !== loadSeq) return;
    comments.value = list;
    total.value = t;
  } catch {
    if (seq !== loadSeq) return;
    comments.value = [];
    total.value = 0;
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

async function loadMore() {
  const seq = loadSeq;
  loadingMore.value = true;
  try {
    const next = page.value + 1;
    const { list } = await fetchComments(next);
    if (seq !== loadSeq) return;
    comments.value.push(...list);
    page.value = next;
  } catch {
    // 加载失败保持原状
  } finally {
    if (seq === loadSeq) loadingMore.value = false;
  }
}

function startReply(comment) {
  if (submitting.value) return;
  replyTarget.value = comment;
  replyDraft.value = '';
}

function closeReply() {
  if (!submitting.value) replyTarget.value = null;
}

async function submit(isReply = false) {
  const value = isReply ? replyDraft.value : draft.value;
  const content = value.trim();
  const parentId = isReply ? replyTarget.value?.id : undefined;
  if (!content || value.length > 2000 || submitting.value || (isReply && parentId == null)) return;
  const userId = authState.value.user?.id;
  const { targetType, targetKey } = props;
  submitting.value = true;
  try {
    if (!await ensureBackendSession() || userId == null || userId !== authState.value.user?.id) {
      throw new Error('登录会话已变更，请重新登录后重试');
    }
    const base = resolveApiBase().replace(/\/+$/, '');
    const res = await fetch(base + '/api/v2/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ targetType, targetKey, content, parentId }),
    });
    const json = await res.json();
    if (!res.ok || json.code !== 0) throw new Error(json?.message || '发表失败');
    if (userId !== authState.value.user?.id) return;
    if (isReply) {
      replyTarget.value = null;
      replyDraft.value = '';
    } else {
      draft.value = '';
    }
    snackbar({ message: isReply ? '回复已发表' : '评论已发表', placement: 'bottom' });
    await load();
  } catch (err) {
    snackbar({ message: err.message || '发表失败，请稍后重试', placement: 'bottom' });
  } finally {
    submitting.value = false;
  }
}

// Esc 关闭模态框
function onKeydown(e) {
  if (e.key === 'Escape' && replyTarget.value) closeReply();
}
onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));

function formatTime(value) {
  if (!value) return '';
  const d = new Date(value);
  const diff = Date.now() - d.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  return d.toLocaleDateString('zh-CN');
}

// 评论仅在客户端加载（公开 SSR 不携带 Cookie，也不应在 hydration 后重复请求）。
// 应用详情路由切换会重新挂载页面，onMounted 只拉取一次新目标的评论。
onMounted(() => {
  if (import.meta.client) load();
});
</script>

<style scoped>
.comments-header {
  margin-bottom: var(--fp-space-2);
}

.comments-count {
  font-size: 0.85rem;
  font-weight: 400;
}

.comments-editor {
  margin-bottom: 1.25rem;
}

/* ===== 模态框 ===== */
.cm-overlay {
  position: fixed;
  inset: 0;
  z-index: 1055;
  background: color-mix(in srgb, var(--fp-ink) 55%, transparent);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 3.5rem 1rem 1.5rem;
  overflow-y: auto;
}

.cm-dialog {
  background: var(--fp-surface);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-panel-radius);
  width: 100%;
  max-width: 640px;
  min-width: 0;
  box-shadow: var(--fp-sheet-shadow);
  animation: cm-in 0.15s ease-out;
}

@keyframes cm-in {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.cm-header {
  padding: 0.8rem 1rem;
  border-bottom: 1px solid var(--fp-guide);
}

.cm-title {
  font-size: 0.95rem;
}

.cm-body {
  padding: 0.75rem 1rem 0.25rem;
}

.cm-footer {
  padding: 0.5rem 1rem 0.9rem;
}

/* ===== 未登录引导 / 列表 ===== */
.comments-login-hint {
  background: var(--fp-tint);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-control-radius);
  padding: 0.75rem 1rem;
  font-size: 0.9rem;
  margin-bottom: 1.25rem;
}

.comments-empty {
  text-align: center;
  padding: 2rem 0;
  font-size: 0.9rem;
}

.comments-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.comment-item {
  border-bottom: 1px solid var(--fp-guide);
  padding-bottom: 0.75rem;
}

.comment-author {
  font-weight: 600;
  font-size: 0.9rem;
}

/* 评论者头像（跟随 Jumbotron 账号资料） */
.comment-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

/* 无头像用户的首字占位（颜色按用户 id 稳定分配） */
.comment-avatar-fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1;
  user-select: none;
}

/* 管理员徽标（昵称后） */
.comment-admin-badge {
  font-size: 0.7rem;
  padding: 0.1rem 0.45rem;
  border-radius: var(--fp-control-radius);
  color: var(--fp-accent);
  background: var(--fp-tint);
  border: 1px solid var(--fp-rule);
  font-weight: 600;
  flex-shrink: 0;
}

/* 置顶徽标：与主按钮同色，便于一眼识别 */
.comment-pin-badge {
  font-size: 0.7rem;
  padding: 0.1rem 0.45rem;
  border-radius: var(--fp-control-radius);
  color: var(--fp-action-text);
  background: var(--fp-action);
  font-weight: 600;
  flex-shrink: 0;
}

.comment-time {
  font-size: 0.8rem;
}

.comments :deep(.comment-content) {
  font-size: 0.925rem;
  line-height: 1.6;
  word-break: break-word;
}

.comment-skeleton-author,
.comment-skeleton-time {
  height: 0.75rem;
}

.comment-skeleton-author {
  width: 4.5rem;
}

.comment-skeleton-time {
  width: 3.5rem;
}

.comment-skeleton-content {
  display: flex;
  align-items: center;
  min-height: 1.6em;
}

.comment-skeleton-content .app-skeleton {
  width: 72%;
  height: 0.75rem;
}

/* ===== Markdown 内容样式（v-html 渲染，需 :deep 穿透） ===== */

/* 图片：限制尺寸避免撑爆版面，点击可看原图 */
.comments :deep(.comment-content img) {
  max-width: 100%;
  max-height: 320px;
  width: auto;
  border-radius: var(--fp-panel-radius);
  border: 1px solid var(--fp-border);
  cursor: zoom-in;
}

/* 行内代码 */
.comments :deep(.comment-content code) {
  background: var(--fp-tint);
  border-radius: var(--fp-control-radius);
  padding: 0.1em 0.4em;
  font-size: 0.85em;
}

/* 代码块 */
.comments :deep(.comment-content pre) {
  background: var(--fp-canvas);
  border: 1px solid var(--fp-border);
  border-radius: var(--fp-panel-radius);
  padding: 0.75rem 1rem;
  overflow-x: auto;
  font-size: 0.85rem;
  line-height: 1.5;
  margin: 0.5rem 0;
}

.comments :deep(.comment-content pre code) {
  background: transparent;
  padding: 0;
  font-size: inherit;
}

/* 引用 */
.comments :deep(.comment-content blockquote) {
  border-left: 3px solid var(--fp-accent);
  background: var(--fp-tint);
  margin: 0.5rem 0;
  padding: 0.35rem 0.9rem;
  border-radius: 0 var(--fp-control-radius) var(--fp-control-radius) 0;
  color: var(--fp-muted);
}

/* 表格 */
.comments :deep(.comment-content table) {
  border-collapse: collapse;
  margin: 0.5rem 0;
  font-size: 0.875rem;
  display: block;
  overflow-x: auto;
}

.comments :deep(.comment-content th),
.comments :deep(.comment-content td) {
  border: 1px solid var(--fp-border);
  padding: 0.35rem 0.7rem;
}

.comments :deep(.comment-content th) {
  background: var(--fp-tint);
}

/* 其他块级元素间距 */
.comments :deep(.comment-content p) {
  margin-bottom: 0.4rem;
}

.comments :deep(.comment-content p:last-child) {
  margin-bottom: 0;
}

.comments :deep(.comment-content ul),
.comments :deep(.comment-content ol) {
  margin: 0.4rem 0;
  padding-left: 1.4rem;
}

.comment-reply-link {
  font-size: 0.8rem;
  text-decoration: none;
}

.comment-reply-link:hover {
  text-decoration: underline;
}

.comment-replies {
  margin-top: 0.75rem;
  margin-left: 1.25rem;
  padding-left: 0.75rem;
  border-left: 1px solid var(--fp-guide);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.comment-item.reply {
  border-bottom: none;
  padding-bottom: 0;
}
</style>
