/**
 * 轻提示服务
 *
 * 用法保持与原 snackbar 一致：
 *   snackbar({ message: '已复制', placement: 'bottom' })
 * 由 <ToastHost /> 按消息类型应用 Bootstrap Alert 样式。
 *
 * 鼠标悬浮在提示上时会暂停自动关闭，移开后按剩余时间继续倒计时。
 */
import { reactive } from 'vue';
import { RUNTIME_CREDENTIALS_ERROR } from './errorText.js';

const state = reactive({ items: [] });

let seq = 0;

const VARIANT_BY_PLACEMENT = {
  error: 'danger',
};

/** 明显是失败类文案时用警示色，其余用品牌主色 */
const ERROR_TEXT = /失败|错误|无法|未生效|超时/;

/** 自动关闭延时（15 秒） */
const AUTO_DISMISS = 15000;

/** id -> { handle, remaining, startedAt }：记录倒计时，便于悬浮时暂停 */
const timers = new Map();

/**
 * 显示一条轻提示
 * @param {{message?:string, placement?:string, variant?:string, timeout?:number}|string} options
 * @returns {number} toast id
 */
export function snackbar(options = {}) {
  const opts = typeof options === 'string' ? { message: options } : options || {};
  const message = opts.message || '';
  if (!message) return -1;

  // 同一条提示还在显示时不重复弹出（避免失败轮询把提示刷屏）
  const existing = state.items.find((item) => item.message === message);
  if (existing) return existing.id;

  const variant =
    opts.variant ||
    VARIANT_BY_PLACEMENT[opts.placement] ||
    (message === RUNTIME_CREDENTIALS_ERROR ? 'warning' : '') ||
    (ERROR_TEXT.test(message) ? 'danger' : 'primary');

  const id = ++seq;
  state.items.push({ id, message, variant });

  const timeout = opts.timeout ?? AUTO_DISMISS;
  if (timeout > 0) scheduleDismiss(id, timeout);

  return id;
}

/** 安排自动关闭 */
function scheduleDismiss(id, timeout) {
  timers.set(id, {
    handle: setTimeout(() => dismissToast(id), timeout),
    remaining: timeout,
    startedAt: Date.now(),
  });
}

/** 鼠标移入：暂停自动关闭 */
export function pauseToast(id) {
  const timer = timers.get(id);
  if (!timer || !timer.handle) return;
  clearTimeout(timer.handle);
  timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt));
  timer.handle = null;
}

/** 鼠标移出：按剩余时间继续倒计时 */
export function resumeToast(id) {
  const timer = timers.get(id);
  if (!timer || timer.handle) return;
  timer.startedAt = Date.now();
  timer.handle = setTimeout(() => dismissToast(id), timer.remaining);
}

/** 关闭指定 toast */
export function dismissToast(id) {
  const timer = timers.get(id);
  if (timer?.handle) clearTimeout(timer.handle);
  timers.delete(id);

  const index = state.items.findIndex((item) => item.id === id);
  if (index !== -1) state.items.splice(index, 1);
}

/** 清空全部 toast */
export function clearToasts() {
  for (const timer of timers.values()) {
    if (timer.handle) clearTimeout(timer.handle);
  }
  timers.clear();
  state.items.splice(0, state.items.length);
}

export function useToasts() {
  return state;
}
