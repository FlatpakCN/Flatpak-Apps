/**
 * 运行时连接状态（全局共享）
 *
 * 顶栏状态按钮、运行时状态对话框、管理页都读同一份状态，
 * 由 App.vue 在挂载时启动轮询，避免各页面重复请求。
 */
import { computed, ref } from 'vue';
import { DEFAULT_RUNTIME_API_BASE } from './config.js';
import { isLocalNetworkBlocked } from './errorText.js';
import { markAuthUnknown, probeRuntimeAuth } from './runtimeAuth.js';

/** 运行时项目仓库地址 */
export const RUNTIME_REPO_URL = 'https://cnb.cool/FlatpakCN/Flatpakcn-service';

/** 运行时 Releases 页面（「有新版本」提示的跳转目标） */
export const RUNTIME_RELEASES_URL = 'https://cnb.cool/FlatpakCN/Flatpakcn-service/-/releases';

/** 一键安装运行时的命令 */
export const RUNTIME_INSTALL_COMMAND =
  'curl -fsSL https://cnb.cool/FlatpakCN/Flatpakcn-service/-/git/raw/master/scripts/install.sh | sudo sh';

const state = ref({
  checking: true,
  ok: false,
  version: '',
  /** 连接失败且判定为浏览器拦截本地网络请求（Chrome LNA 权限被拒），用于展示授权引导 */
  blocked: false,
});

/** 是否已确认运行时不可用（检查中不算，避免首屏误判成“未安装”） */
export const runtimeKnownDown = computed(() => !state.value.checking && !state.value.ok);

// 连续失败计数：单次瞬时失败不翻转状态，避免连接状态闪烁
let consecutiveFailures = 0;
let timer = null;

export function getRuntimeBase() {
  if (typeof localStorage === 'undefined') return DEFAULT_RUNTIME_API_BASE;
  try { return localStorage.getItem('runtime_api_base') || DEFAULT_RUNTIME_API_BASE; } catch { return DEFAULT_RUNTIME_API_BASE; }
}

/**
 * 健康检查
 * @param {object} [options]
 * @param {boolean} [options.immediate] - 手动刷新时立即反馈（不受连续失败阈值限制）
 */
export async function checkRuntime({ immediate = false } = {}) {
  try {
    const base = getRuntimeBase();
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(5000) });
    const body = await res.json();
    if (body.success) {
      consecutiveFailures = 0;
      state.value.ok = true;
      try {
        const verRes = await fetch(`${base}/api/version`, { signal: AbortSignal.timeout(3000) });
        const verBody = await verRes.json();
        if (verBody.success) {
          state.value.version = verBody.data.version || '';
        }
      } catch {
        // 版本接口失败不影响连接状态
      }
      // 健康检查是公开接口，不能说明功能接口可用；再探测一次凭证状态，
      // 让顶栏与任务面板能区分「在线」与「在线但需要凭证」
      await probeRuntimeAuth();
    } else {
      consecutiveFailures += 1;
      if (immediate || consecutiveFailures >= 2) state.value.ok = false;
    }
  } catch {
    consecutiveFailures += 1;
    if (immediate || consecutiveFailures >= 2) state.value.ok = false;
  }
  state.value.checking = false;
  if (!state.value.ok) markAuthUnknown();
  // 连接失败时判定是否因浏览器拦截本地网络请求（Chrome 本地网络访问权限被拒），
  // 判定时机与 ok 翻转为 false 一致，避免瞬时失败误报
  if (state.value.ok) {
    state.value.blocked = false;
  } else if (immediate || consecutiveFailures >= 2) {
    state.value.blocked = (await isLocalNetworkBlocked()) === true;
  }
}

/** 启动轮询（幂等，重复调用不会叠加定时器） */
export function startRuntimePolling(interval = 30000) {
  stopRuntimePolling();
  checkRuntime();
  timer = setInterval(checkRuntime, interval);
}

export function stopRuntimePolling() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** 状态读取（响应式） */
export function useRuntimeStatus() {
  return state;
}
