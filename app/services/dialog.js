/**
 * 全局对话框服务（alert / confirm）
 *
 * 由 <DialogHost /> 渲染，返回 Promise：
 *   await alert({ headline: '安装失败', description: '...' })
 *   const ok = await confirm({ headline: '删除仓库', description: '...' })
 */
import { reactive } from 'vue';

const state = reactive({
  open: false,
  headline: '',
  description: '',
  confirmText: '确定',
  cancelText: '取消',
  variant: 'primary',
  showCancel: false,
  resolve: null,
});

function open(options = {}) {
  // 上一个对话框若未关闭，先按取消处理，避免 Promise 悬挂
  if (state.resolve) {
    const prev = state.resolve;
    state.resolve = null;
    prev(false);
  }

  return new Promise((resolve) => {
    state.open = true;
    state.headline = options.headline || '提示';
    state.description = options.description || '';
    state.confirmText = options.confirmText || '确定';
    state.cancelText = options.cancelText || '取消';
    state.variant = options.variant || 'primary';
    state.showCancel = options.showCancel === true;
    state.resolve = resolve;
  });
}

/** 单按钮提示框 */
export function alert(options = {}) {
  return open({ confirmText: '知道了', ...options, showCancel: false });
}

/** 双按钮确认框，resolve(true/false) */
export function confirm(options = {}) {
  return open({ ...options, showCancel: true });
}

/** 由 DialogHost 调用：结束当前对话框 */
export function settleDialog(result) {
  const resolve = state.resolve;
  state.resolve = null;
  state.open = false;
  if (resolve) resolve(result);
}

export function useDialog() {
  return state;
}
