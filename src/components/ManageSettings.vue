<script setup>
import { ref, watch } from 'vue';
import config, {
  DEFAULT_API_BASE,
  DEFAULT_RUNTIME_API_BASE,
  setApiBase,
  setTheme,
} from '../services/config.js';
import { setRuntimeBase } from '../services/runtimeApi.js';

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

    <!-- 运行时 API 地址设置 -->
    <div class="card">
      <div class="card-body">
        <h2 class="h6 fw-semibold mb-1 d-flex align-items-center gap-2">
          <i class="bi bi-hdd-network" aria-hidden="true"></i>运行时地址
        </h2>
        <p class="text-body-secondary small mb-3">设置 FlatpakCN 运行时的连接地址，用于管理本地 Flatpak 安装。</p>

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
