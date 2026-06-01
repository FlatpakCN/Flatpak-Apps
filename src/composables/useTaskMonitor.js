import { reactive } from 'vue';
import {
  fetchInstalledList,
  submitInstallTask,
  submitRemoveTask,
  fetchTaskDetail,
} from '../services/runtimeApi.js';

/**
 * 模块级全局状态 — 跨组件生命周期持久化
 * 用 Map 跟踪每个 app 的当前任务状态，即使组件被销毁也不丢失
 */
const taskStates = new Map();

/**
 * 轮询直到任务完成
 */
async function pollUntilDone(taskId, signal) {
  for (;;) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    await new Promise(r => setTimeout(r, 1500));
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const detail = await fetchTaskDetail(taskId);
    const status = (detail.status || '').toLowerCase();
    if (status === 'completed' || status === 'succeeded') return 'completed';
    if (status === 'failed' || status === 'cancelled') throw new Error(`任务 ${status}`);
    // running / pending → 继续轮询
  }
}

/**
 * 刷新当前应用在 installed list 中的状态
 */
async function refreshInstalledStatus(appId) {
  try {
    const data = await fetchInstalledList({ app: true });
    const list = data.apps ?? [];
    return Array.isArray(list)
      ? list.some(item => item.app_id === appId || item.name === appId)
      : false;
  } catch {
    return false;
  }
}

/**
 * 全局任务监视器 — 安装/卸载任务的生命周期管理
 *
 * 返回的函数作用域内创建的对象会引用模块级 Map，因此每次调用
 * useTaskMonitor() 都共享同一个状态池。
 */
export function useTaskMonitor() {
  function getReactiveState(appId) {
    if (!taskStates.has(appId)) {
      taskStates.set(appId, reactive({
        running: false,   // 是否有任务正在运行
        loading: false,   // 是否处于「等待 + 验证中」的完整流程
        taskId: null,
        error: null,
        abortController: null,
      }));
    }
    return taskStates.get(appId);
  }

  /**
   * 为指定 app 提交安装任务并等待完成
   * 完成后自动检查 installed list 确认状态
   */
  async function startInstall(appId, remote = 'flathub') {
    const state = getReactiveState(appId);
    if (state.running) return; // 已有任务在进行

    state.running = true;
    state.loading = true;
    state.error = null;
    state.abortController = new AbortController();
    const signal = state.abortController.signal;

    try {
      // 1. 提交任务
      const result = await submitInstallTask({
        remote,
        app_id: appId,
        non_interactive: true,
      });
      const taskId = result.task_id;
      if (taskId) state.taskId = taskId;

      // 2. 轮询直到完成
      await pollUntilDone(taskId, signal);

      // 3. 验证 installed list
      const installed = await refreshInstalledStatus(appId);

      return installed;
    } catch (e) {
      state.error = e.message || '安装失败';
      throw e;
    } finally {
      state.running = false;
      state.loading = false;
      state.abortController = null;
    }
  }

  /**
   * 为指定 app 提交卸载任务并等待完成
   * 完成后自动检查 installed list 确认状态
   */
  async function startRemove(appId) {
    const state = getReactiveState(appId);
    if (state.running) return;

    state.running = true;
    state.loading = true;
    state.error = null;
    state.abortController = new AbortController();
    const signal = state.abortController.signal;

    try {
      // 1. 提交任务
      const result = await submitRemoveTask(appId);
      const taskId = result.task_id;
      if (taskId) state.taskId = taskId;

      // 2. 轮询直到完成
      await pollUntilDone(taskId, signal);

      // 3. 验证 installed list
      const installed = await refreshInstalledStatus(appId);

      return installed;
    } catch (e) {
      state.error = e.message || '卸载失败';
      throw e;
    } finally {
      state.running = false;
      state.loading = false;
      state.abortController = null;
    }
  }

  /**
   * 取消正在运行的任务（不会取消后端任务，只是停止前端轮询）
   */
  function cancel(appId) {
    const state = taskStates.get(appId);
    if (state?.abortController) {
      state.abortController.abort();
      state.running = false;
      state.loading = false;
    }
  }

  return { getReactiveState, startInstall, startRemove, cancel };
}
