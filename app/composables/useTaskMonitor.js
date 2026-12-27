import { reactive } from 'vue';
import { matchingInstance } from '../services/appInstall.js';
import {
  fetchInstalledList,
  submitInstallTask,
  submitRemoveTask,
  fetchTaskDetail,
  fetchTasks,
} from '../services/runtimeApi.js';

/**
 * 模块级全局状态 — 跨组件生命周期持久化
 * 用 Map 跟踪每个 app 的当前任务状态，即使组件被销毁也不丢失
 */
const taskStates = new Map();

/** 模块级唯一回调：resumeRunningTasks 每次调用覆盖旧回调，避免随组件访问累积（内存泄漏） */
let resumeOnTaskEnd = null;

// 轮询退出保护：后端任务挂起/服务不可达时不允许无限轮询
const POLL_INTERVAL_MS = 1500;
const POLL_MAX_DURATION_MS = 30 * 60 * 1000; // 单任务最长轮询 30 分钟（含首次 runtime 下载）
const POLL_MAX_CONSECUTIVE_ERRORS = 5;        // 连续失败次数上限（服务离线等）

/**
 * 轮询直到任务完成
 * @param {string} taskId
 * @param {AbortSignal} signal
 * @param {object} [state] - 任务状态对象，轮询时同步 progress 供 UI 显示
 */
export async function waitForTask(taskId, signal, state) {
  if (!taskId) throw new Error('服务未返回任务编号');
  const startedAt = Date.now();
  let consecutiveErrors = 0;
  for (;;) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (Date.now() - startedAt > POLL_MAX_DURATION_MS) {
      throw new Error('任务超时：轮询超过 30 分钟仍未完成，请稍后在任务列表中查看结果');
    }
    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    let detail;
    try {
      detail = await fetchTaskDetail(taskId);
      consecutiveErrors = 0;
    } catch (e) {
      consecutiveErrors++;
      if (consecutiveErrors >= POLL_MAX_CONSECUTIVE_ERRORS) {
        throw new Error(`任务状态查询连续 ${consecutiveErrors} 次失败，已停止轮询：${e?.message || '网络错误'}`);
      }
      continue; // 偶发失败重试
    }
    // 首次安装/下载 runtime 耗时较长，实时同步进度给前端
    if (state && typeof detail?.progress === 'number') {
      state.progress = detail.progress;
    }
    const status = (detail.status || '').toLowerCase();
    if (status === 'completed' || status === 'succeeded') return 'completed';
    if (status === 'failed' || status === 'cancelled') {
      const error = new Error(detail.error_message || (status === 'cancelled' ? '任务已取消' : '任务执行失败'));
      error.detail = detail;
      throw error;
    }
    // running / pending → 继续轮询
  }
}

/**
 * 刷新当前应用在 installed list 中的状态
 */
export async function loadInstalledInstances(appId) {
  const { apps } = await fetchInstalledList({ app: true });
  return (apps || []).filter(item => item.app_id === appId);
}

async function verifyInstallation(appId, target) {
  const instances = await loadInstalledInstances(appId);
  return { instances, installed: instances.some(app => matchingInstance(app, target)) };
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
        progress: 0,      // 后端任务进度（0-100）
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
   * @param {object} [extra] - 附加字段：installation（"user"|"system"）、password（系统级提权密码）
   */
  async function startInstall(appId, remote = 'flathub', extra = {}) {
    const state = getReactiveState(appId);
    if (state.running) throw new Error('已有任务正在进行，请等待其完成'); // 忙时不返回 undefined，避免调用方把 undefined 写进 isInstalled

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
        ...extra,
      });
      const taskId = result.task_id;
      if (taskId) state.taskId = taskId;

      // 2. 轮询直到完成（实时同步进度）
      await waitForTask(taskId, signal, state);

      // 3. 验证 installed list
      return await verifyInstallation(appId, extra);
    } catch (e) {
      state.error = e.message || '安装失败';
      throw e;
    } finally {
      state.running = false;
      state.loading = false;
      state.progress = 0;
      state.abortController = null;
    }
  }

  /**
   * 为指定 app 提交卸载任务并等待完成
   * 完成后自动检查 installed list 确认状态
   * @param {string} [installation] - "user" | "system"（卸载对应范围的那一份；缺省由后端默认处理）
   * @param {string} [password] - 系统级卸载的提权密码（服务非 root 时需要）
   */
  async function startRemove(appId, installation, password, targetRef) {
    const state = getReactiveState(appId);
    if (state.running) throw new Error('已有任务正在进行，请等待其完成');

    state.running = true;
    state.loading = true;
    state.error = null;
    state.abortController = new AbortController();
    const signal = state.abortController.signal;

    try {
      // 1. 提交任务
      const result = await submitRemoveTask(appId, false, installation, password, targetRef);
      const taskId = result.task_id;
      if (taskId) state.taskId = taskId;

      // 2. 轮询直到完成（实时同步进度）
      await waitForTask(taskId, signal, state);

      // 3. 验证 installed list
      return await verifyInstallation(appId, { installation, target_ref: targetRef });
    } catch (e) {
      state.error = e.message || '卸载失败';
      throw e;
    } finally {
      state.running = false;
      state.loading = false;
      state.progress = 0;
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

  /**
   * 页面刷新/重新挂载后，从后端任务列表恢复运行中的安装/卸载任务状态，
   * 并重新启动轮询，使按钮继续显示「安装中/卸载中」，完成后通过回调通知界面。
   * @param {(appId: string, taskType: 'install'|'remove', status: 'completed'|'failed', result?: object) => void} [onTaskEnd]
   */
  async function resumeRunningTasks(onTaskEnd) {
    // 只保留最新一次注册的回调，旧的随本次调用一起被替换回收
    if (onTaskEnd) resumeOnTaskEnd = onTaskEnd;
    let tasks = [];
    try {
      const data = await fetchTasks(50);
      tasks = Array.isArray(data) ? data : (data.tasks ?? []);
    } catch {
      return; // 后端不可达时静默，保持原状态
    }

    for (const t of tasks) {
      const type = (t.task_type || '').toLowerCase();
      if (type !== 'install' && type !== 'remove') continue;
      const status = (t.status || '').toLowerCase();
      if (status !== 'running' && status !== 'pending') continue;

      const appId = t.request?.app_id;
      if (!appId) continue;

      const state = getReactiveState(appId);
      if (state.running) continue; // 已有任务在跟踪，跳过

      // 恢复为「进行中」状态，按钮回到「安装中 x%」
      state.running = true;
      state.loading = true;
      state.progress = t.progress ?? 0;
      state.taskId = t.id;
      state.error = null;
      state.abortController = new AbortController();
      const signal = state.abortController.signal;

      // 后台重新轮询（不阻塞恢复流程）
      (async () => {
        try {
          await waitForTask(t.id, signal, state);
          const result = await verifyInstallation(appId, t.request);
          resumeOnTaskEnd?.(appId, type, 'completed', result);
        } catch (e) {
          state.error = e.message || (type === 'remove' ? '卸载失败' : '安装失败');
          resumeOnTaskEnd?.(appId, type, 'failed');
        } finally {
          state.running = false;
          state.loading = false;
          state.progress = 0;
          state.abortController = null;
        }
      })();
    }
  }

  return { getReactiveState, startInstall, startRemove, cancel, resumeRunningTasks };
}
