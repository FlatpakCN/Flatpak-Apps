<script setup>
import { ref, watch } from 'vue';
import config, {
  DEFAULT_API_BASE,
  DEFAULT_RUNTIME_API_BASE,
  setApiBase,
  setTheme,
} from '../services/config.js';
import { setRuntimeBase } from '../services/runtimeApi.js';
import {
  checkRuntimeVersion,
  runtimeVersionState,
  MIN_RUNTIME_VERSION,
} from '../services/runtimeVersion.js';

import { onMounted } from 'vue';

onMounted(() => {
  // 进入设置页时刷新一次检测结果（横幅关闭后这里仍可见）
  if (runtimeVersionState.value.status === 'unknown') {
    checkRuntimeVersion();
  }
});

const apiUrl = ref(config.apiBase);

// 运行时 API 地址
const runtimeApiUrl = ref(localStorage.getItem('runtime_api_base') || DEFAULT_RUNTIME_API_BASE);

// API 地址自动保存
watch(apiUrl, (val) => {
  setApiBase(val);
});

// 运行时 API 地址自动保存
watch(runtimeApiUrl, (val) => {
  setRuntimeBase(val);
});

// 主题模式选项
const themeOptions = [
  { value: 'light', label: '浅色', icon: 'bi-sun' },
  { value: 'dark', label: '暗色', icon: 'bi-moon-stars' },
  { value: 'auto', label: '跟随系统', icon: 'bi-circle-half' },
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
  apiUrl.value = DEFAULT_API_BASE;
  setApiBase(apiUrl.value);
  runtimeApiUrl.value = DEFAULT_RUNTIME_API_BASE;
  setRuntimeBase(runtimeApiUrl.value);
  setTheme('auto');
}
</script>

<template>
  <div class="manage-settings app-page settings-wrap">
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

    <!-- 运行时版本 -->
    <div class="card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-shield-check" aria-hidden="true"></i>服务版本
        </h2>
        <p class="text-body-secondary small mb-3">
          FlatpakCN 服务的当前版本与兼容状态（最低兼容 {{ MIN_RUNTIME_VERSION }}）。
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
            class="btn btn-sm btn-outline-secondary ms-auto"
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

    <!-- API 地址设置 -->
    <div class="card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-cloud" aria-hidden="true"></i>API 地址
        </h2>
        <p class="text-body-secondary small mb-3">设置 Flathub API 的基础地址，用于获取应用数据。</p>

        <label class="form-label" for="api-base-url">Flathub API Base URL</label>
        <div class="input-group">
          <span class="input-group-text"><i class="bi bi-link-45deg" aria-hidden="true"></i></span>
          <input
            id="api-base-url"
            v-model="apiUrl"
            type="url"
            class="form-control"
            placeholder="https://api.flatpak.cn"
            autocomplete="off"
          />
        </div>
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
</style>
