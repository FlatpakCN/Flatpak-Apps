<script setup>
import { ref, computed, watch } from 'vue';
import config, {
  DEFAULT_RUNTIME_API_BASE,
  setTheme,
} from '../services/config.js';
import { setRuntimeBase } from '../services/runtimeApi.js';
import {
  checkRuntimeVersion,
  runtimeVersionState,
  MIN_RUNTIME_VERSION,
} from '../services/runtimeVersion.js';

import { onMounted } from 'vue';
import AppModal from './AppModal.vue';
import { fetchPlatform, submitFlatpakPlatformTask, fetchTaskDetail } from '../services/runtimeApi.js';
import { friendlyErrorMessage } from '../services/errorText.js';
import { snackbar } from '../services/toast.js';
import { authState, signIn, signOut, updateAccountProfile, uploadAvatarData } from '../services/logto.js';

// ===== Jumbotron 账号（Logto OIDC） =====
function onSignIn() {
  // 跳转 Logto 托管登录页，完成后自动回到当前页
  signIn().catch((e) => snackbar({ message: e?.message || '登录暂不可用', placement: 'bottom' }));
}

function onSignOut() {
  // 结束 Logto 会话并回跳站点首页
  signOut().catch((e) => snackbar({ message: e?.message || '退出失败', placement: 'bottom' }));
}

// ===== 账号资料（昵称/头像站内编辑，经后端写回 Jumbotron 账号） =====
const nameInput = ref('');
const nameBusy = ref(false);
const avatarBusy = ref(false);
const avatarInput = ref(null);

// 与 Jumbotron 账号资料对比，未改动时禁用保存按钮
const nameDirty = computed(
  () => (nameInput.value || '').trim() !== (authState.value.user?.name || '')
);

// 用户资料变化（含重新登录）时同步输入框
watch(() => authState.value.user?.name, (val) => { nameInput.value = val || ''; }, { immediate: true });

// 把接口返回的资料写回全局登录态（账号卡/评论区立即生效）
function applyProfile(profile) {
  if (!profile) return;
  const user = authState.value.user;
  if (!user) return;
  if (profile.displayName != null) user.name = profile.displayName;
  if (profile.avatar != null) {
    user.avatar = profile.avatar;
    user.picture = profile.avatar;
  }
}

function pickAvatar() {
  avatarInput.value?.click();
}

function onAvatarChange(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
    snackbar({ message: '仅支持 PNG / JPG / WebP / GIF 图片', placement: 'bottom' });
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    snackbar({ message: '图片不能超过 2MB', placement: 'bottom' });
    return;
  }
  const reader = new FileReader();
  reader.onload = async () => {
    avatarBusy.value = true;
    try {
      // 先把图片转存到 COS，再写入 Jumbotron 账号资料
      const url = await uploadAvatarData(String(reader.result));
      applyProfile(await updateAccountProfile({ avatar: url }));
      snackbar({ message: '头像已更新', placement: 'bottom' });
    } catch (err) {
      snackbar({ message: err?.message || '头像上传失败', placement: 'bottom' });
    } finally {
      avatarBusy.value = false;
    }
  };
  reader.onerror = () => snackbar({ message: '读取图片失败', placement: 'bottom' });
  reader.readAsDataURL(file);
}

async function saveNickname() {
  const displayName = nameInput.value.trim();
  if (nameBusy.value || displayName === (authState.value.user?.name || '')) return;
  nameBusy.value = true;
  try {
    applyProfile(await updateAccountProfile({ displayName }));
    snackbar({ message: '昵称已保存', placement: 'bottom' });
  } catch (err) {
    snackbar({ message: err?.message || '保存失败', placement: 'bottom' });
  } finally {
    nameBusy.value = false;
  }
}

/**
 * 前往 Jumbotron 账户中心的特定流程页
 * 携带 redirect 参数：操作成功后自动返回本页（整页加载会重新拉取登录态）
 */
function openAccountCenter(path) {
  const back = window.location.origin + window.location.pathname;
  window.open(`https://auth.jumbotron.cn${path}?redirect=${encodeURIComponent(back)}`, '_blank', 'noopener');
}

// ===== Flatpak 平台（系统 flatpak 本体）=====
const platform = ref(null); // { installed, flatpak_version, package_manager }
const platformBusy = ref(false);
const platformProgress = ref(0);
const platformPwdOpen = ref(false);
const platformPwd = ref('');
const platformPwdError = ref('');
const platformAction = ref('install');
let platformPoller = null;

async function loadPlatform() {
  try {
    platform.value = await fetchPlatform();
  } catch {
    platform.value = null;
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
});

// 运行时 API 地址
const runtimeApiUrl = ref(localStorage.getItem('runtime_api_base') || DEFAULT_RUNTIME_API_BASE);

// 运行时 API 地址自动保存
watch(runtimeApiUrl, (val) => {
  setRuntimeBase(val);
});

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
  setTheme('auto');
}
</script>

<template>
  <div class="manage-settings app-page settings-wrap">
    <!-- 账号（Jumbotron 账号登录） -->
    <div class="card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-person-badge" aria-hidden="true"></i>账号
        </h2>
        <p class="text-body-secondary small mb-3">通过 Jumbotron 账号登录 FlatpakCN，同步你的身份与权限。</p>

        <template v-if="authState.authenticated && authState.user">
          <div class="d-flex align-items-center gap-3">
            <button
              type="button"
              class="avatar-edit-btn position-relative"
              :disabled="avatarBusy"
              aria-label="更换头像"
              title="更换头像"
              @click="pickAvatar"
            >
              <img v-if="authState.user.avatar" :src="authState.user.avatar" alt="" class="account-avatar">
              <i v-else class="bi bi-person-circle fs-3 text-primary" aria-hidden="true"></i>
              <span class="avatar-cam" aria-hidden="true">
                <span v-if="avatarBusy" class="spinner-border spinner-border-sm"></span>
                <i v-else class="bi bi-camera-fill"></i>
              </span>
            </button>
            <input
              ref="avatarInput"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              class="d-none"
              @change="onAvatarChange"
            >
            <div class="min-w-0 flex-grow-1">
              <div class="fw-medium text-truncate">{{ authState.user.name || authState.user.username }}</div>
              <div v-if="authState.user.email" class="small text-body-secondary text-truncate">
                {{ authState.user.email }}
              </div>
            </div>
            <button
              type="button"
              class="btn btn-sm btn-outline-danger flex-shrink-0"
              @click="onSignOut"
            >
              <i class="bi bi-box-arrow-right me-1" aria-hidden="true"></i>退出登录
            </button>
          </div>
          <!-- 个人资料：昵称/头像站内编辑，经后端写回 Jumbotron 账号 -->
          <div class="mt-3">
            <div class="small fw-medium mb-1">个人资料</div>
            <p class="text-body-secondary small mb-2">昵称与头像保存到 Jumbotron 账号，其他站点会自动同步。</p>
            <div class="d-flex gap-2">
              <input
                v-model="nameInput"
                type="text"
                class="form-control"
                maxlength="40"
                placeholder="输入昵称"
                aria-label="昵称"
                @keyup.enter="saveNickname"
              >
              <button
                type="button"
                class="btn btn-sm btn-outline-primary flex-shrink-0"
                :disabled="nameBusy || !nameDirty"
                @click="saveNickname"
              >
                <span v-if="nameBusy" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                保存
              </button>
            </div>
          </div>
          <!-- 账号安全 -->
          <div class="mt-3 pt-3 border-top">
            <div class="small fw-medium mb-1">账号安全</div>
            <p class="text-body-secondary small mb-2">密码等安全设置由 Jumbotron 账号统一托管，前往账户中心修改。</p>
            <button type="button" class="btn btn-sm btn-outline-secondary" @click="openAccountCenter('/account/password')">
              <i class="bi bi-shield-lock me-1" aria-hidden="true"></i>修改密码
            </button>
          </div>
        </template>
        <button
          v-else
          type="button"
          class="btn btn-primary"
          @click="onSignIn"
        >
          <i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>使用 Jumbotron 账号登录 / 注册
        </button>
      </div>
    </div>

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
            href="https://cnb.cool/FlatpakCN/Flatpak-Runtime"
            target="_blank"
            rel="noopener"
          >获取新版 FlatpakCN 服务</a>
        </p>
        <p v-else-if="runtimeVersionState.status === 'ok'" class="small text-body-secondary mb-0">
          <i class="bi bi-check-circle-fill text-success me-1" aria-hidden="true"></i>
          版本兼容，全部功能可用<span v-if="runtimeVersionState.flatpakVersion">（Flatpak {{ runtimeVersionState.flatpakVersion }}）</span>。
        </p>
        <p v-else-if="runtimeVersionState.status === 'checking'" class="small text-body-secondary mb-0">
          正在检测…
        </p>
        <p v-else class="small text-body-secondary mb-0">
          <i class="bi bi-question-circle me-1" aria-hidden="true"></i>
          未连接 FlatpakCN 服务或无法识别版本号。
        </p>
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

        <label class="form-label" for="runtime-api-url">Runtime API URL</label>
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

/* 外观切换：与首页/分类/管理页签保持同一套样式（Bootstrap 原生 nav-pills） */
.theme-switch {
  gap: 0.5rem;
  flex-wrap: wrap;
}

.min-w-0 {
  min-width: 0;
}

/* 账号头像（跟随 Jumbotron 账号资料） */
.account-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

/* 头像编辑按钮（相机角标提示可更换） */
.avatar-edit-btn {
  padding: 0;
  border: 0;
  background: none;
  line-height: 0;
  border-radius: 50%;
}
.avatar-edit-btn:disabled {
  cursor: default;
}
.avatar-cam {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--bs-primary);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  box-shadow: 0 0 0 2px var(--bs-body-bg);
}
</style>
