<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import config, {
  DEFAULT_RUNTIME_API_BASE,
  setTheme,
} from '../services/config.js';
import { fetchHealth, fetchPlatform, fetchTaskDetail, setRuntimeBase, submitFlatpakPlatformTask } from '../services/runtimeApi.js';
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
  getRuntimeBase,
  markAuthUnknown,
  probeRuntimeAuth,
  setRuntimeToken,
} from '../services/runtimeAuth.js';

import AppModal from './AppModal.vue';
import RuntimeErrorMessage from './RuntimeErrorMessage.vue';
import { snackbar } from '../services/toast.js';
import { friendlyErrorMessage } from '../services/errorText.js';
import AppIcon from './AppIcon.vue';

// ===== Flatpak 平台（系统 flatpak 本体）=====
const platform = ref(null); // { installed, flatpak_version, package_manager }
const platformError = ref('');
const platformBusy = ref(false);
const platformProgress = ref(0);
const platformPwdOpen = ref(false);
const platformPwd = ref('');
const platformPwdError = ref('');
const platformAction = ref('install');
const credentialChecking = ref(true);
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
  try { runtimeApiUrl.value = localStorage.getItem('runtime_api_base') || DEFAULT_RUNTIME_API_BASE; } catch { /* 忽略 */ }
  checkRuntimeVersion();
  loadPlatform();
  // 健康检查是公开接口，凭证状态需要单独探测
  probeRuntimeAuth().finally(() => { credentialChecking.value = false; });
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
const runtimeApiUrl = ref(DEFAULT_RUNTIME_API_BASE);
const connectionChecking = ref(false);



async function testRuntimeConnection() {
  if (connectionChecking.value || tokenBusy.value) return;
  const base = runtimeApiUrl.value;
  let address;
  try {
    address = new URL(base);
  } catch {
    address = null;
  }
  if (!address || !['http:', 'https:'].includes(address.protocol) || address.username || address.password || address.search || address.hash) {
    snackbar({ message: '请输入有效的 HTTP 或 HTTPS 服务地址。', variant: 'danger' });
    return;
  }

  connectionChecking.value = true;
  try {
    await fetchHealth({ base: address.href, timeoutMs: 8000 });
    if (runtimeApiUrl.value === base) {
      const next = address.href.replace(/\/+$/, '');
      const changed = next !== getRuntimeBase().replace(/\/+$/, '');
      if (changed) {
        resetCredential();
        setRuntimeBase(next);
        runtimeApiUrl.value = next;
        markAuthUnknown();
        await checkRuntime({ immediate: true });
        await loadPlatform();
      }
      snackbar({ message: changed ? '地址已保存，请为新服务配置凭证。' : '连接成功，FlatpakCN 服务响应正常。', variant: 'success' });
    }
  } catch (error) {
    if (runtimeApiUrl.value !== base) return;
    let message = error.message;
    if (error.name === 'AbortError') {
      message = '连接超时，请检查服务是否已启动。';
    } else if (error instanceof TypeError) {
      message = '无法连接到 FlatpakCN 服务，请检查地址和运行状态。';
    } else if (error instanceof SyntaxError) {
      message = '地址已响应，但未返回有效的 FlatpakCN 健康检查结果。';
    }
    snackbar({ message, variant: 'danger' });
  } finally {
    connectionChecking.value = false;
  }
}

// ===== 访问凭证（服务 0.3 起除 health/version 外均要求 Bearer）=====
const tokenInput = ref('');
const tokenVisible = ref(false);
const tokenBusy = ref(false);
const maskedToken = ref(maskToken(getRuntimeToken()));
const tokenSaved = computed(() => !!maskedToken.value);
const tokenMessage = ref('');
const tokenError = ref(false);

function maskToken(token) {
  if (!token) return '';
  if (token.length <= 10) return `${token.slice(0, 2)}…${token.slice(-2)}`;
  return `${token.slice(0, 6)}…${token.slice(-4)}`;
}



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
  if (runtimeAuthState.status === 'ok') return 'fg-emphasis-success bg-subtle-success';
  if (runtimeAuthState.status === 'missing') return 'fg-emphasis-warning bg-subtle-warning';
  if (runtimeAuthState.status === 'invalid') return 'fg-emphasis-danger bg-subtle-danger';
  return 'fg-2 bg-2';
});

async function saveToken() {
  if (tokenBusy.value || connectionChecking.value) return;
  const base = getRuntimeBase();
  if (runtimeApiUrl.value.replace(/\/+$/, '') !== base.replace(/\/+$/, '')) {
    tokenError.value = true;
    tokenMessage.value = '请先测试并保存服务地址';
    return;
  }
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
  if (base !== getRuntimeBase() || tokenInput.value.trim() !== candidate) return;
  if (status === 'ok') {
    const persisted = setRuntimeToken(candidate);
    maskedToken.value = maskToken(candidate);
    tokenInput.value = '';
    tokenError.value = false;
    tokenMessage.value = persisted ? '凭证有效，已保存' : '浏览器无法保存凭证，仅当前页面有效';
    await checkRuntime({ immediate: true });
    await loadPlatform();
    snackbar({ message: tokenMessage.value, placement: 'bottom' });
  } else if (status === 'invalid') {
    tokenError.value = true;
    tokenMessage.value = '凭证无效，请检查后重试';
  } else {
    tokenError.value = true;
    tokenMessage.value = '无法连接 FlatpakCN 服务，请确认服务已启动且地址正确';
  }
}

function resetCredential() {
  setRuntimeToken('');
  maskedToken.value = '';
  tokenInput.value = '';
  tokenError.value = false;
  tokenMessage.value = '';
}

async function clearToken() {
  resetCredential();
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
  maskedToken.value = '';
  tokenInput.value = '';
  tokenMessage.value = '';
  tokenError.value = false;
  markAuthUnknown();
  setTheme('auto');
}
</script>

<template>
  <div class="manage-settings settings-wrap fp-lattice">
    <!-- 服务连接状态：以下两个区块依赖本地服务，未连接时隐藏并显示提示 -->
    <template v-if="runtimeVersionState.status !== 'unknown'">
      <!-- Flatpak 平台 -->
      <div class="card fp-action-card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <AppIcon name="box" aria-hidden="true" />Flatpak 平台
        </h2>
        <p class="fg-2 small mb-3">系统 Flatpak 本体的安装与更新（需要提权）。</p>

        <template v-if="platform">
          <div class="d-flex align-items-center gap-2 mb-2 flex-wrap">
            <span class="fw-medium">当前状态</span>
            <span
              class="badge rounded-pill fw-normal"
              :class="platform.installed ? 'fg-2 bg-2' : 'fg-emphasis-warning bg-subtle-warning'"
            >
              {{ platform.installed ? `已安装 Flatpak ${platform.flatpak_version}` : '未安装 Flatpak' }}
            </span>
            <span v-if="platform.package_manager" class="fg-2 small">
              包管理器：{{ platform.package_manager }}
            </span>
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
          <p v-if="!platform.package_manager" class="small fg-emphasis-warning mb-0">
            未探测到受支持的包管理器（dnf / apt / pacman / zypper），无法在线安装/更新。
          </p>
        </template>
        <p v-else-if="platformError" class="small fg-emphasis-warning mb-0">
          <RuntimeErrorMessage :message="platformError" />
        </p>
        <div v-else class="d-flex align-items-center gap-2 mb-2 flex-wrap" role="status">
          <span class="fw-medium">当前状态</span>
          <span class="app-skeleton settings-skel-badge settings-skel-badge--platform" aria-hidden="true"></span>
          <span class="app-skeleton settings-skel-manager" aria-hidden="true"></span>
          <span class="visually-hidden">正在获取平台状态</span>
        </div>
      </div>
      <div v-if="platform || !platformError" class="fp-card-actions" role="group" aria-label="Flatpak 平台操作">
        <button
          v-if="platform"
          type="button"
          class="btn fp-card-action--success"
          :disabled="platformBusy || !platform.package_manager"
          @click="requestPlatformAction(platform.installed ? 'update' : 'install')"
        >
          <AppIcon :name="platform.installed ? 'arrow-up-circle' : 'download'" aria-hidden="true" />
          <span>{{ platform.installed ? '更新 Flatpak' : '安装 Flatpak' }}</span>
        </button>
        <span v-else class="btn" aria-hidden="true">
          <span class="app-skeleton settings-skel-action"></span>
        </span>
      </div>
    </div>

    <!-- 运行时版本 -->
    <div class="card fp-action-card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <AppIcon name="shield-check" aria-hidden="true" />服务版本
        </h2>
        <p class="fg-2 small mb-3">
          FlatpakCN 服务的当前版本与兼容状态（最低兼容 {{ MIN_RUNTIME_VERSION }}）。
          服务为开源软件，仅在本地监听，不会上传您的个人数据。
        </p>

        <div class="d-flex align-items-center gap-2 mb-1">
          <span class="fw-medium">当前版本</span>
          <span
            v-if="runtimeVersionState.version"
            class="badge rounded-pill fw-normal"
            :class="runtimeVersionState.status === 'outdated'
              ? 'fg-emphasis-warning bg-subtle-warning'
              : 'fg-2 bg-2'"
          >{{ runtimeVersionState.version }}</span>
          <span v-else-if="runtimeVersionState.status === 'checking'" class="app-skeleton settings-skel-badge" aria-hidden="true"></span>
          <span v-else class="fg-2">未知</span>
        </div>

        <p v-if="runtimeVersionState.status === 'outdated'" class="small fg-emphasis-warning mb-1">
          <AppIcon name="exclamation-triangle-fill" class="me-1" aria-hidden="true" />
          版本过旧，缺少安装范围与提权能力，建议更新。
          <a
            href="https://cnb.cool/FlatpakCN/Flatpakcn-service"
            target="_blank"
            rel="noopener"
          >获取新版 FlatpakCN 服务</a>
        </p>
        <p v-else-if="runtimeVersionState.status === 'checking'" class="small fg-2 mb-0" role="status">
          <span class="app-skeleton settings-skel-note" aria-hidden="true"></span>
          <span class="visually-hidden">正在检测服务版本</span>
        </p>
        <p v-else-if="runtimeUpdateAvailable" class="small fg-emphasis-info mb-1">
          <AppIcon name="arrow-up-circle-fill" class="me-1" aria-hidden="true" />
          有新版本 v{{ LATEST_RUNTIME_VERSION }} 可用，建议更新。
          <a :href="RUNTIME_RELEASES_URL" target="_blank" rel="noopener">查看更新</a>
        </p>
        <p v-else-if="runtimeVersionState.status === 'ok'" class="small fg-2 mb-0">
          <AppIcon name="check-circle-fill" class="fg-success me-1" aria-hidden="true" />
          已是最新版本，全部功能可用<span v-if="runtimeVersionState.flatpakVersion">（Flatpak {{ runtimeVersionState.flatpakVersion }}）</span>。
        </p>
        <p v-else class="small fg-2 mb-0">
          <AppIcon name="question-circle" class="me-1" aria-hidden="true" />
          未连接 FlatpakCN 服务或无法识别版本号。
        </p>
      </div>
      <div class="fp-card-actions" role="group" aria-label="服务版本操作">
        <button type="button" class="btn" :disabled="runtimeVersionState.status === 'checking'" @click="checkRuntimeVersion">
          <span v-if="runtimeVersionState.status === 'checking'" class="spinner-border spinner-sm" aria-hidden="true"></span>
          <AppIcon v-else name="arrow-clockwise" aria-hidden="true" />
          <span>重新检测</span>
        </button>
      </div>
    </div>

    <!-- 访问凭证 -->
    <div :id="RUNTIME_CREDENTIALS_ID" class="card credential-card fp-focus fp-action-card" tabindex="-1">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <AppIcon name="key" aria-hidden="true" />访问凭证
        </h2>
        <p class="fg-2 small mb-3">
          新版 FlatpakCN 服务除健康检查与版本外，所有接口都要求 Bearer 凭证。
          服务首次启动时会生成本机凭证，在终端执行
          <code>sudo cat /var/lib/flatpakcn/token</code>
          获取后粘贴到下方。凭证仅保存在本机浏览器中。
        </p>

        <div class="d-flex align-items-center gap-2 mb-2 flex-wrap">
          <span class="fw-medium">当前状态</span>
          <span v-if="credentialChecking && !runtimeAuthState.checked" role="status">
            <span class="app-skeleton settings-skel-badge settings-skel-badge--credential" aria-hidden="true"></span>
            <span class="visually-hidden">正在检测访问凭证</span>
          </span>
          <span v-else class="badge rounded-pill fw-normal" :class="authStatusClass">{{ authStatusText }}</span>
          <span v-if="maskedToken" class="small fg-2 font-monospace">{{ maskedToken }}</span>
        </div>

        <label class="form-label" for="runtime-token">凭证 Token</label>
        <input
          id="runtime-token"
          :disabled="tokenBusy || connectionChecking"
          v-model="tokenInput"
          :type="tokenVisible ? 'text' : 'password'"
          class="form-control font-monospace"
          placeholder="粘贴服务凭证"
          autocomplete="off"
          spellcheck="false"
          @keyup.enter="saveToken"
        />
        <p v-if="tokenMessage" class="small mt-2 mb-0" :class="tokenError ? 'fg-danger' : 'fg-success'">
          {{ tokenMessage }}
        </p>
      </div>
      <div class="fp-card-actions" role="group" aria-label="访问凭证操作">
        <button type="button" class="btn" aria-controls="runtime-token" @click="tokenVisible = !tokenVisible">
          <AppIcon :name="tokenVisible ? 'eye-slash' : 'eye'" aria-hidden="true" />
          <span>{{ tokenVisible ? '隐藏凭证' : '显示凭证' }}</span>
        </button>
        <button type="button" class="btn fp-card-action--success" :disabled="tokenBusy || !tokenInput.trim()" @click="saveToken">
          <span v-if="tokenBusy" class="spinner-border spinner-sm" aria-hidden="true"></span>
          <AppIcon v-else name="check2" aria-hidden="true" />
          <span>保存并验证</span>
        </button>
        <button v-if="tokenSaved" type="button" class="btn fp-card-action--danger" @click="clearToken">
          <AppIcon name="trash" aria-hidden="true" />
          <span>清除凭证</span>
        </button>
      </div>
    </div>

    <!-- Flatpak 平台提权密码 -->
    <AppModal
      v-model="platformPwdOpen"
      :headline="`Flatpak 平台${platformAction === 'install' ? '安装' : '更新'}需要提权`"
      icon="bi-shield-lock"
      size="fp-dialog-medium"
    >
      <p class="fg-2 small mb-2">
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
      <div v-if="platformPwdError" class="fg-danger small mt-2" role="alert">{{ platformPwdError }}</div>

      <template #footer>
        <button type="button" class="btn btn-solid theme-secondary" :disabled="platformBusy" @click="platformPwdOpen = false">取消</button>
        <button type="button" class="btn btn-solid theme-primary" :disabled="platformBusy || !platformPwd" @click="confirmPlatformAction">
          <span v-if="platformBusy" class="spinner-border spinner-sm me-1" aria-hidden="true"></span>
          {{ platformAction === 'install' ? '安装' : '更新' }}
        </button>
      </template>
    </AppModal>
    </template>
    <p v-else class="card settings-offline">
      <span class="card-body d-flex align-items-center gap-2 fg-2 small mb-0">
        <AppIcon name="plug" aria-hidden="true" />
        未连接 FlatpakCN 服务，无法获取平台与服务版本状态。请检查服务是否已启动，或在下方「服务地址」中修改连接地址。
      </span>
    </p>

    <!-- 外观设置 -->
    <div class="card fp-action-card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <AppIcon name="palette" aria-hidden="true" />外观
        </h2>
        <p class="fg-2 small mb-0">选择应用的明暗模式</p>
      </div>
      <div class="fp-card-actions" role="group" aria-label="外观模式">
        <button
          v-for="opt in themeOptions"
          :key="opt.value"
          type="button"
          class="btn"
          :class="{ active: config.theme === opt.value }"
          :aria-pressed="config.theme === opt.value"
          @click="onThemeChange(opt.value)"
        >
          <AppIcon :name="opt.icon" aria-hidden="true" />
          <span>{{ opt.label }}</span>
        </button>
      </div>
    </div>

    <!-- 服务地址设置 -->
    <div class="card fp-action-card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <AppIcon name="hdd-network" aria-hidden="true" />服务地址
        </h2>
        <p class="fg-2 small mb-3">设置 FlatpakCN 服务的连接地址，用于管理本地 Flatpak 安装。</p>

        <label class="form-label" for="runtime-api-url">FlatpakCN 本地服务 URL</label>
        <div class="input-group">
          <span class="input-group-text"><AppIcon name="ethernet" aria-hidden="true" /></span>
          <input
            id="runtime-api-url"
            :disabled="connectionChecking || tokenBusy"
            v-model.trim="runtimeApiUrl"
            type="url"
            class="form-control"
            placeholder="http://127.0.0.1:52013"
            autocomplete="off"
            @keyup.enter="testRuntimeConnection"
          />
        </div>
        <p class="small fg-2 mt-2 mb-0">更换服务地址会清除原有访问凭证。</p>
      </div>
      <div class="fp-card-actions" role="group" aria-label="服务地址操作">
        <button type="button" class="btn" :disabled="connectionChecking || tokenBusy" @click="testRuntimeConnection">
          <span v-if="connectionChecking" class="spinner-border spinner-sm" aria-hidden="true"></span>
          <AppIcon v-else name="plug" aria-hidden="true" />
          <span>{{ connectionChecking ? '检测中…' : '测试并保存地址' }}</span>
        </button>
      </div>
    </div>

    <!-- 全局恢复默认 -->
    <div class="settings-reset fp-card-actions">
      <button
        type="button"
        class="btn fp-card-action--danger"
        :class="{ active: resetConfirm }"
        @click="resetAll"
      >
        <AppIcon name="arrow-counterclockwise" aria-hidden="true" />
        <span>{{ resetConfirm ? '确认恢复默认？' : '恢复默认设置' }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.settings-wrap {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}

.settings-wrap > .card {
  min-width: 0;
  margin: 0;
  border: 0;
  border-inline-end: 1px solid var(--fp-border);
  border-block-end: 1px solid var(--fp-border);
  border-radius: 0;
}

.settings-wrap > .card .card-body {
  padding: var(--fp-space-4);
  overflow-wrap: anywhere;
}

.settings-skel-badge,
.settings-skel-manager,
.settings-skel-note {
  display: inline-block;
  vertical-align: middle;
}

.settings-skel-badge {
  width: 5.5rem;
  height: 1.125rem;
  border-radius: 50rem;
}

.settings-skel-badge--platform {
  width: 8.375rem;
}

.settings-skel-badge--credential {
  width: 8rem;
}

.settings-skel-manager {
  width: 5.75rem;
  height: 0.625rem;
}

.settings-skel-note {
  width: min(70%, 16rem);
  height: 0.75rem;
}

.settings-skel-action {
  width: 1.25rem;
  height: 1.25rem;
}

.credential-card,
.settings-offline,
.settings-reset {
  grid-column: 1 / -1;
}

@media (min-width: 768px) {
  .settings-reset {
    justify-self: end;
  }
}

@media (min-width: 900px) {
  .settings-wrap {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.credential-card {
  scroll-margin-block-start: 1rem;
}

.min-w-0 {
  min-width: 0;
}
</style>
