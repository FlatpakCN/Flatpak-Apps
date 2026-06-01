<script setup>
import { ref, watch } from 'vue';
import '@mdui/icons/link.js';
import '@mdui/icons/settings-ethernet.js';
import config, { setApiBase, setTheme, setColorScheme } from '../services/config.js';
import { setRuntimeBase } from '../services/runtimeApi.js';

const apiUrl = ref(config.apiBase);

// 运行时 API 地址
const runtimeApiUrl = ref(localStorage.getItem('runtime_api_base') || 'http://127.0.0.1:8080');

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

// 预设主题色（Material Design 500）
const presetColors = [
  { hex: '#9C27B0', lighter: '#E1BEE7', name: 'purple' },
  { hex: '#673AB7', lighter: '#D1C4E9', name: 'deep-purple' },
  { hex: '#3F51B5', lighter: '#C5CAE9', name: 'indigo' },
  { hex: '#2196F3', lighter: '#BBDEFB', name: 'blue' },
  { hex: '#00BCD4', lighter: '#B2EBF2', name: 'cyan' },
  { hex: '#009688', lighter: '#B2DFDB', name: 'teal' },
  { hex: '#4CAF50', lighter: '#C8E6C9', name: 'green' },
  { hex: '#FF9800', lighter: '#FFE0B2', name: 'orange' },
  { hex: '#F44336', lighter: '#FFCDD2', name: 'red' },
  { hex: '#E91E63', lighter: '#F8BBD0', name: 'pink' },
  { hex: '#FFC107', lighter: '#FFF9C4', name: 'amber' },
  { hex: '#795548', lighter: '#D7CCC8', name: 'brown' },
  { hex: '#607D8B', lighter: '#CFD8DC', name: 'blue-grey' },
];

function onThemeChange(theme) {
  setTheme(theme);
}

function onColorSelect(hex) {
  setColorScheme(hex);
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
  runtimeApiUrl.value = 'http://127.0.0.1:8080';
  setRuntimeBase(runtimeApiUrl.value);
  setTheme('auto');
  setColorScheme('#3F51B5');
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

    <!-- 主题色设置 -->
    <mdui-card variant="elevated" class="settings-card">
      <h2 class="settings-title">主题色</h2>
      <p class="settings-desc">选择应用的主题配色方案</p>
      <div class="color-options">
        <div
          v-for="color in presetColors"
          :key="color.hex"
          class="color-dot-wrapper"
          @click="onColorSelect(color.hex)"
        >
          <div
            class="color-dot"
            :class="{ 'color-dot--active': config.colorScheme === color.hex }"
            :style="{ backgroundColor: config.colorScheme === color.hex ? color.hex : color.hex, borderColor: config.colorScheme === color.hex ? color.lighter : 'transparent' }"
          ></div>
          <span class="color-name" :style="{ color: config.colorScheme === color.hex ? color.hex : '' }">{{ color.name }}</span>
        </div>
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
        placeholder="http://127.0.0.1:8080"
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

.color-options {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 16px 12px;
}

.color-dot-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}

.color-dot {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 3px solid transparent;
  transition: border-color 0.2s, transform 0.15s;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
  box-sizing: border-box;
}


.color-dot--active {
  transform: scale(1.1);
}

.color-name {
  font-size: 0.7rem;
  color: var(--mdui-color-on-surface-variant);
}
</style>
