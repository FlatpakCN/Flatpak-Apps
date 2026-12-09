<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import config, {
  DEFAULT_RUNTIME_API_BASE,
  setTheme,
} from '../services/config.js';
import { setRuntimeBase } from '../services/runtimeApi.js';
import {
  checkRuntimeVersion,
  runtimeVersionState,
  runtimeUpdateAvailable,
  LATEST_RUNTIME_VERSION,
  MIN_RUNTIME_VERSION,
} from '../services/runtimeVersion.js';
import { checkRuntime, RUNTIME_RELEASES_URL } from '../services/runtimeStatus.js';
import {
  authState as runtimeAuthState,
  RUNTIME_CREDENTIALS_ID,
  getRuntimeToken,
  markAuthUnknown,
  probeRuntimeAuth,
  setRuntimeToken,
} from '../services/runtimeAuth.js';

import AppModal from './AppModal.vue';
import RuntimeErrorMessage from './RuntimeErrorMessage.vue';
import { fetchPlatform, submitFlatpakPlatformTask, fetchTaskDetail } from '../services/runtimeApi.js';
import { snackbar } from '../services/toast.js';
import { friendlyErrorMessage } from '../services/errorText.js';

// ===== Flatpak 平台（系统 flatpak 本体）=====
const platform = ref(null); // { installed, flatpak_version, package_manager }
const platformError = ref('');
const platformBusy = ref(false);
const platformProgress = ref(0);
const platformPwdOpen = ref(false);
const platformPwd = ref('');
const platformPwdError = ref('');
const platformAction = ref('install');
let platformPoller = null;

async function loadPlatform() {
  platformError.value = '';
  try {
    platform.value = await fetchPlatform();
  } catch (e) {
    platform.value = null;
    platformError.value = friendlyErrorMessage(e, '无法获取平台状态');
  }
}

function requestPlatformAction(action) {
  platformAction.value = action;
  platformPwd.value = '';
  platformPwdError.value = '';
  platformPwdOpen.value = true;
}

async function confirmPlatformAction() {
  if (platformBusy.value || !platformPwd.value) return;
  platformBusy.value = true;
  platformPwdError.value = '';
  try {
    const result = await submitFlatpakPlatformTask(platformAction.value, platformPwd.value);
    platformPwdOpen.value = false;
    platformPwd.value = '';
    if (result.task_id) pollPlatformTask(result.task_id);
  } catch (e) {
    platformPwdError.value = e?.message || '密码错误或无法提权';
    platformBusy.value = false;
  }
}

function pollPlatformTask(taskId) {
  platformProgress.value = 0;
  platformPoller = setInterval(async () => {
    try {
      const d = await fetchTaskDetail(taskId);
      platformProgress.value = d.progress || 0;
      if (['completed', 'failed', 'cancelled'].includes((d.status || '').toLowerCase())) {
        clearInterval(platformPoller);
        platformPoller = null;
        platformBusy.value = false;
        platformProgress.value = 0;
        snackbar({
          message: d.status === 'completed' ? `Flatpak 平台${platformAction.value === 'install' ? '安装' : '更新'}完成` : '操作未完成，详情见任务日志',
          placement: 'bottom',
        });
        await loadPlatform();
      }
    } catch { /* 单次轮询失败忽略 */ }
  }, 2000);
}

onMounted(() => {
  // 进入设置页时刷新检测结果（服务连接状态决定平台/版本区块是否显示）
  checkRuntimeVersion();
  loadPlatform();
  // 健康检查是公开接口，凭证状态需要单独探测
  probeRuntimeAuth();
});

// 离开页面时停止平台任务轮询，避免后台空转
onUnmounted(() => {
  if (platformPoller) {
    clearInterval(platformPoller);
    platformPoller = null;
  }
  platformBusy.value = false;
});

// 运行时 API 地址
const runtimeApiUrl = ref(localStorage.getItem('runtime_api_base') || DEFAULT_RUNTIME_API_BASE);

// 运行时 API 地址自动保存
watch(runtimeApiUrl, (val) => {
  setRuntimeBase(val);
});

// ===== 访问凭证（服务 0.3 起除 health/version 外均要求 Bearer）=====
const tokenInput = ref('');
const tokenVisible = ref(false);
const tokenBusy = ref(false);
const tokenSaved = ref(!!getRuntimeToken());
const tokenMessage = ref('');
const tokenError = ref(false);

function maskToken(token) {
  if (!token) return '';
  if (token.length <= 10) return `${token.slice(0, 2)}…${token.slice(-2)}`;
  return `${token.slice(0, 6)}…${token.slice(-4)}`;
}

const maskedToken = computed(() => (tokenSaved.value ? maskToken(getRuntimeToken()) : ''));

const authStatusText = computed(() => {
  switch (runtimeAuthState.status) {
    case 'ok':
      return tokenSaved.value ? '凭证有效' : '已授权（服务未要求凭证）';
    case 'missing':
      return '未配置（服务要求凭证）';
    case 'invalid':
      return '凭证无效';
    default:
      return '未检测';
  }
});

const authStatusClass = computed(() => {
  if (runtimeAuthState.status === 'ok') return 'text-success-emphasis bg-success-subtle';
  if (runtimeAuthState.status === 'missing') return 'text-warning-emphasis bg-warning-subtle';
  if (runtimeAuthState.status === 'invalid') return 'text-danger-emphasis bg-danger-subtle';
  return 'text-body-secondary bg-body-tertiary';
});

async function saveToken() {
  const candidate = tokenInput.value.trim();
  if (!candidate) {
    tokenError.value = true;
    tokenMessage.value = '请输入访问凭证';
    return;
  }
  tokenBusy.value = true;
  tokenMessage.value = '';
  const status = await probeRuntimeAuth(candidate);
  tokenBusy.value = false;
  if (status === 'ok') {
    setRuntimeToken(candidate);
    tokenSaved.value = true;
    tokenInput.value = '';
    tokenError.value = false;
    tokenMessage.value = '凭证有效，已保存';
    await checkRuntime({ immediate: true });
    await loadPlatform();
    snackbar({ message: '访问凭证已保存', placement: 'bottom' });
  } else if (status === 'invalid') {
    tokenError.value = true;
    tokenMessage.value = '凭证无效，请检查后重试';
  } else {
    tokenError.value = true;
    tokenMessage.value = '无法连接 FlatpakCN 服务，请确认服务已启动且地址正确';
  }
}

async function clearToken() {
  setRuntimeToken('');
  tokenSaved.value = false;
  tokenInput.value = '';
  tokenError.value = false;
  tokenMessage.value = '已清除访问凭证';
  markAuthUnknown();
  await checkRuntime({ immediate: true });
}

// 主题模式选项
const themeOptions = [
  { value: 'light', label: '浅色', icon: 'bi-sun' },
  { value: 'dark', label: '暗色', icon: 'bi-moon-stars' },
  { value: 'auto', label: '系统', icon: 'bi-circle-half' },
];

function onThemeChange(theme) {
  setTheme(theme);
}

// 全局恢复默认
const resetConfirm = ref(false);

function resetAll() {
  if (!resetConfirm.value) {
    resetConfirm.value = true;
    setTimeout(() => { resetConfirm.value = false; }, 3000);
    return;
  }
  resetConfirm.value = false;
  runtimeApiUrl.value = DEFAULT_RUNTIME_API_BASE;
  setRuntimeBase(runtimeApiUrl.value);
  setRuntimeToken('');
  tokenSaved.value = false;
  tokenInput.value = '';
  tokenMessage.value = '';
  tokenError.value = false;
  markAuthUnknown();
  setTheme('auto');
}
</script>

<template>
  <div class="manage-settings app-page settings-wrap">
    <!-- 服务连接状态：以下两个区块依赖本地服务，未连接时隐藏并显示提示 -->
    <template v-if="runtimeVersionState.status !== 'unknown'">
      <!-- Flatpak 平台 -->
      <div class="card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-box" aria-hidden="true"></i>Flatpak 平台
        </h2>
        <p class="text-body-secondary small mb-3">系统 Flatpak 本体的安装与更新（需要提权）。</p>

        <template v-if="platform">
          <div class="d-flex align-items-center gap-2 mb-2 flex-wrap">
            <span class="fw-medium">当前状态</span>
            <span
              class="badge rounded-pill fw-normal"
              :class="platform.installed ? 'text-body-secondary bg-body-tertiary' : 'text-warning-emphasis bg-warning-subtle'"
            >
              {{ platform.installed ? `已安装 Flatpak ${platform.flatpak_version}` : '未安装 Flatpak' }}
            </span>
            <span v-if="platform.package_manager" class="text-body-secondary small">
              包管理器：{{ platform.package_manager }}
            </span>
            <button
              v-if="platform.installed"
              type="button"
              class="btn btn-sm btn-primary ms-auto"
              :disabled="platformBusy || !platform.package_manager"
              @click="requestPlatformAction('update')"
            >更新 Flatpak</button>
            <button
              v-else
              type="button"
              class="btn btn-sm btn-primary ms-auto"
              :disabled="platformBusy || !platform.package_manager"
              @click="requestPlatformAction('install')"
            >安装 Flatpak</button>
          </div>
          <div v-if="platformBusy" class="progress mb-2" style="height: 6px;">
            <div
              class="progress-bar progress-bar-striped progress-bar-animated"
              :style="{ width: `${platformProgress}%` }"
              role="progressbar"
              :aria-valuenow="platformProgress"
              aria-valuemin="0"
              aria-valuemax="100"
            ></div>
          </div>
          <p v-if="!platform.package_manager" class="small text-warning-emphasis mb-0">
            未探测到受支持的包管理器（dnf / apt / pacman / zypper），无法在线安装/更新。
          </p>
        </template>
        <p v-else-if="platformError" class="small text-warning-emphasis mb-0">
          <RuntimeErrorMessage :message="platformError" />
        </p>
        <p v-else class="small text-body-secondary mb-0">正在获取平台状态…</p>
      </div>
    </div>

    <!-- 运行时版本 -->
    <div class="card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-shield-check" aria-hidden="true"></i>服务版本
        </h2>
        <p class="text-body-secondary small mb-3">
          FlatpakCN 服务的当前版本与兼容状态（最低兼容 {{ MIN_RUNTIME_VERSION }}）。
          服务为开源软件，仅在本地监听，不会上传您的个人数据。
        </p>

        <div class="d-flex align-items-center gap-2 mb-1">
          <span class="fw-medium">当前版本</span>
          <span
            v-if="runtimeVersionState.version"
            class="badge rounded-pill fw-normal"
            :class="runtimeVersionState.status === 'outdated'
              ? 'text-warning-emphasis bg-warning-subtle'
              : 'text-body-secondary bg-body-tertiary'"
          >{{ runtimeVersionState.version }}</span>
          <span v-else class="text-body-secondary">未知</span>
          <button
            type="button"
            class="btn btn-sm btn-secondary ms-auto"
            :disabled="runtimeVersionState.status === 'checking'"
            @click="checkRuntimeVersion"
          >
            <span
              v-if="runtimeVersionState.status === 'checking'"
              class="spinner-border spinner-border-sm me-1"
              aria-hidden="true"
            ></span>
            重新检测
          </button>
        </div>

        <p v-if="runtimeVersionState.status === 'outdated'" class="small text-warning-emphasis mb-1">
          <i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>
          版本过旧，缺少安装范围与提权能力，建议更新。
          <a
            href="https://cnb.cool/FlatpakCN/Flatpakcn-service"
            target="_blank"
            rel="noopener"
          >获取新版 FlatpakCN 服务</a>
        </p>
        <p v-else-if="runtimeVersionState.status === 'checking'" class="small text-body-secondary mb-0">
          正在检测…
        </p>
        <p v-else-if="runtimeUpdateAvailable" class="small text-info-emphasis mb-1">
          <i class="bi bi-arrow-up-circle-fill me-1" aria-hidden="true"></i>
          有新版本 v{{ LATEST_RUNTIME_VERSION }} 可用，建议更新。
          <a :href="RUNTIME_RELEASES_URL" target="_blank" rel="noopener">查看更新</a>
        </p>
        <p v-else-if="runtimeVersionState.status === 'ok'" class="small text-body-secondary mb-0">
          <i class="bi bi-check-circle-fill text-success me-1" aria-hidden="true"></i>
          已是最新版本，全部功能可用<span v-if="runtimeVersionState.flatpakVersion">（Flatpak {{ runtimeVersionState.flatpakVersion }}）</span>。
        </p>
        <p v-else class="small text-body-secondary mb-0">
          <i class="bi bi-question-circle me-1" aria-hidden="true"></i>
          未连接 FlatpakCN 服务或无法识别版本号。
        </p>
      </div>
    </div>

    <!-- 访问凭证 -->
    <div :id="RUNTIME_CREDENTIALS_ID" class="card credential-card fp-focus" tabindex="-1">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-key" aria-hidden="true"></i>访问凭证
        </h2>
        <p class="text-body-secondary small mb-3">
          新版 FlatpakCN 服务除健康检查与版本外，所有接口都要求 Bearer 凭证。
          服务首次启动时会生成本机凭证，在终端执行
          <code>sudo cat /var/lib/flatpakcn/token</code>
          获取后粘贴到下方。凭证仅保存在本机浏览器中。
        </p>

        <div class="d-flex align-items-center gap-2 mb-2 flex-wrap">
          <span class="fw-medium">当前状态</span>
          <span class="badge rounded-pill fw-normal" :class="authStatusClass">{{ authStatusText }}</span>
          <span v-if="maskedToken" class="small text-body-secondary font-monospace">{{ maskedToken }}</span>
        </div>

        <label class="form-label" for="runtime-token">凭证 Token</label>
        <div class="input-group">
          <input
            id="runtime-token"
            v-model="tokenInput"
            :type="tokenVisible ? 'text' : 'password'"
            class="form-control font-monospace"
            placeholder="粘贴服务凭证"
            autocomplete="off"
            spellcheck="false"
            @keyup.enter="saveToken"
          />
          <button
            type="button"
            class="btn btn-outline-secondary"
            :aria-label="tokenVisible ? '隐藏凭证' : '显示凭证'"
            @click="tokenVisible = !tokenVisible"
          >
            <i :class="['bi', tokenVisible ? 'bi-eye-slash' : 'bi-eye']" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="tokenBusy || !tokenInput.trim()"
            @click="saveToken"
          >
            <span v-if="tokenBusy" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
            保存并验证
          </button>
        </div>
        <p v-if="tokenMessage" class="small mt-2 mb-0" :class="tokenError ? 'text-danger' : 'text-success'">
          {{ tokenMessage }}
        </p>
        <div v-if="tokenSaved" class="d-flex justify-content-end mt-2">
          <button type="button" class="btn btn-sm btn-outline-danger" @click="clearToken">
            清除凭证
          </button>
        </div>
      </div>
    </div>

    <!-- Flatpak 平台提权密码 -->
    <AppModal
      v-model="platformPwdOpen"
      :headline="`Flatpak 平台${platformAction === 'install' ? '安装' : '更新'}需要提权`"
      icon="bi-shield-lock"
      size="modal-md"
    >
      <p class="text-body-secondary small mb-2">
        通过系统包管理器{{ platformAction === 'install' ? '安装' : '更新' }} Flatpak 需要管理员权限，
        密码仅在本次操作中使用，不会被保存。
      </p>
      <input
        v-model="platformPwd"
        type="password"
        class="form-control"
        :disabled="platformBusy"
        autocomplete="current-password"
        placeholder="输入本机用户密码"
        aria-label="本机用户密码"
        @keyup.enter="confirmPlatformAction"
      />
      <div v-if="platformPwdError" class="text-danger small mt-2" role="alert">{{ platformPwdError }}</div>

      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="platformBusy" @click="platformPwdOpen = false">取消</button>
        <button type="button" class="btn btn-primary" :disabled="platformBusy || !platformPwd" @click="confirmPlatformAction">
          <span v-if="platformBusy" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
          {{ platformAction === 'install' ? '安装' : '更新' }}
        </button>
      </template>
    </AppModal>
    </template>
    <p v-else class="card">
      <span class="card-body d-flex align-items-center gap-2 text-body-secondary small mb-0">
        <i class="bi bi-plug" aria-hidden="true"></i>
        未连接 FlatpakCN 服务，无法获取平台与服务版本状态。请检查服务是否已启动，或在下方「服务地址」中修改连接地址。
      </span>
    </p>

    <!-- 外观设置 -->
    <div class="card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-palette" aria-hidden="true"></i>外观
        </h2>
        <p class="text-body-secondary small mb-3">选择应用的明暗模式</p>

        <ul class="nav nav-pills theme-switch">
          <li v-for="opt in themeOptions" :key="opt.value" class="nav-item">
            <button
              type="button"
              class="nav-link d-flex align-items-center gap-2"
              :class="{ active: config.theme === opt.value }"
              :aria-pressed="config.theme === opt.value"
              @click="onThemeChange(opt.value)"
            >
              <i :class="['bi', opt.icon]" aria-hidden="true"></i>
              {{ opt.label }}
            </button>
          </li>
        </ul>
      </div>
    </div>

    <!-- 服务地址设置 -->
    <div class="card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-hdd-network" aria-hidden="true"></i>服务地址
        </h2>
        <p class="text-body-secondary small mb-3">设置 FlatpakCN 服务的连接地址，用于管理本地 Flatpak 安装。</p>

        <label class="form-label" for="runtime-api-url">FlatpakCN 本地服务 URL</label>
        <div class="input-group">
          <span class="input-group-text"><i class="bi bi-ethernet" aria-hidden="true"></i></span>
          <input
            id="runtime-api-url"
            v-model="runtimeApiUrl"
            type="url"
            class="form-control"
            placeholder="http://127.0.0.1:52013"
            autocomplete="off"
          />
        </div>
      </div>
    </div>

    <!-- 全局恢复默认 -->
    <div class="d-flex justify-content-end">
      <button
        type="button"
        class="btn btn-danger"
        @click="resetAll"
      >
        <i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i>
        {{ resetConfirm ? '确认恢复默认？' : '恢复默认设置' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.settings-wrap {
  max-width: 600px;
}

/* 设置项卡片：与全站统一，去掉 Bootstrap 默认边框，使用统一阴影 */
.card {
  border: 0;
  box-shadow: var(--app-shadow);
}

.credential-card {
  scroll-margin-block-start: 1rem;
}

/* 外观切换：与首页/分类/管理页签保持同一套样式（Bootstrap 原生 nav-pills） */
.theme-switch {
  gap: 0.5rem;
  flex-wrap: wrap;
}

.min-w-0 {
  min-width: 0;
}
</style>
