<script setup>
import { ref, watch } from 'vue';
import '@mdui/icons/link.js';
import '@mdui/icons/settings-ethernet.js';
import config, { setApiBase, setTheme } from '../services/config.js';
import { setRuntimeBase } from '../services/runtimeApi.js';

const apiUrl = ref(config.apiBase);

// 运行时 API 地址
const runtimeApiUrl = ref(localStorage.getItem('runtime_api_base') || 'http://127.0.0.1:52013');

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
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '暗色' },
  { value: 'auto', label: '跟随系统' },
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
  apiUrl.value = 'http://localhost:3000';
  setApiBase(apiUrl.value);
  runtimeApiUrl.value = 'http://127.0.0.1:52013';
  setRuntimeBase(runtimeApiUrl.value);
  setTheme('auto');
}
</script>

<template>
  <div class="manage-settings">
  <!-- 外观设置 -->
  <mdui-card variant="elevated" class="settings-card">
      <h2 class="settings-title">外观</h2>
      <p class="settings-desc">选择应用的明暗模式</p>
      <div class="theme-chips">
        <mdui-chip
          v-for="opt in themeOptions"
          :key="opt.value"
          variant="filter"
          :selected="config.theme === opt.value"
          @click="onThemeChange(opt.value)"
        >
          {{ opt.label }}
        </mdui-chip>
      </div>
    </mdui-card>

    <!-- API 地址设置 -->
    <mdui-card variant="elevated" class="settings-card">
      <h2 class="settings-title">API 地址</h2>
      <p class="settings-desc">设置 Flathub API 的基础地址，用于获取应用数据。</p>

      <mdui-text-field
        v-model="apiUrl"
        label="Flathub API Base URL"
        placeholder="https://api.flatpak.cn"
        variant="outlined"
        autocomplete="off"
        style="width: 100%"
      >
        <mdui-icon-link slot="icon"></mdui-icon-link>
      </mdui-text-field>
    </mdui-card>

    <!-- 运行时 API 地址设置 -->
    <mdui-card variant="elevated" class="settings-card">
      <h2 class="settings-title">运行时地址</h2>
      <p class="settings-desc">设置 FlatpakCN 运行时的连接地址，用于管理本地 Flatpak 安装。</p>

      <mdui-text-field
        v-model="runtimeApiUrl"
        label="Runtime API URL"
        placeholder="http://127.0.0.1:52013"
        variant="outlined"
        autocomplete="off"
        style="width: 100%"
      >
        <mdui-icon-settings-ethernet slot="icon"></mdui-icon-settings-ethernet>
      </mdui-text-field>
    </mdui-card>

    <!-- 全局恢复默认 -->
    <div class="reset-bar">
      <mdui-button
        :variant="resetConfirm ? 'filled' : 'outlined'"
        :color="resetConfirm ? 'error' : ''"
        @click="resetAll"
      >
        {{ resetConfirm ? '确认恢复默认？' : '恢复默认设置' }}
      </mdui-button>
    </div>

    <!-- 备案信息 -->
    <footer class="settings-footer">
      <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener">皖ICP备2023011518号-5</a>
      <a
        class="beian-line"
        href="https://beian.mps.gov.cn/#/query/webSearch?code=32050802012462"
        target="_blank"
        rel="noopener"
      >
        <img src="/gongan.webp" alt="公安备案" class="gongan-logo" />
        苏公网安备32050802012462号
      </a>
    </footer>
  </div>
</template>

<style scoped>
.manage-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 600px;
}

.reset-bar {
  display: flex;
  justify-content: flex-end;
}

.settings-card {
  padding: 24px;
}

.settings-title {
  margin: 0 0 4px;
  font-size: 1.125rem;
  font-weight: 500;
}

.settings-desc {
  margin: 0 0 16px;
  font-size: 0.875rem;
  color: var(--mdui-color-on-surface-variant);
}

.theme-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 备案信息（灰色小字） */
.settings-footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 20px 0 8px;
  font-size: 0.75rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  opacity: 0.65;
}

/* 备案链接：保持灰色小字样式，不显示默认链接颜色 */
.settings-footer a {
  color: inherit;
  text-decoration: none;
}

.settings-footer a:hover {
  opacity: 1;
  text-decoration: underline;
}

/* 公安备案行：logo 与文字对齐 */
.beian-line {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.gongan-logo {
  height: 16px;
  width: auto;
  vertical-align: middle;
}
</style>
