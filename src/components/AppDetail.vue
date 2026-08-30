<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import '@mdui/icons/arrow-back.js';
import '@mdui/icons/content-copy.js';
import '@mdui/icons/delete.js';
import '@mdui/icons/play-arrow.js';
import '@mdui/icons/wifi-off.js';
import { setColorScheme } from 'mdui/functions/setColorScheme.js';
import { snackbar } from 'mdui/functions/snackbar.js';
import { alert } from 'mdui/functions/alert.js';
import { useAppstream } from '../composables/useApi.js';
import { resolveUrl } from '../services/config.js';
import { getIconColor } from '../services/iconColorCache.js';
import { fetchHealth, fetchInstalledList, fetchRemotes, runApp } from '../services/runtimeApi.js';
import { useTaskMonitor } from '../composables/useTaskMonitor.js';

const router = useRouter();
const route = useRoute();
const {
  data: app, loading, error, fetchDetail
} = useAppstream();
const activeScreenshot = ref(0);
const iconColor = ref('');
const commandDialogOpen = ref(false);

const appId = computed(() => route.params.appId);
const connectionOk = ref(false);
const isInstalled = ref(false);
const remotes = ref([]);
const selectedRemote = ref('flathub');

// 全局任务监视器（模块级状态，切换页面不丢失）
const { getReactiveState, startInstall, startRemove, resumeRunningTasks } = useTaskMonitor();
const taskState = computed(() => getReactiveState(appId.value));

// 安装/卸载按钮文案：任务进行中时同步显示状态与进度
const installLabel = computed(() => {
  if (!taskState.value.running) return isInstalled.value ? '卸载' : '安装';
  return isInstalled.value
    ? `卸载中 ${taskState.value.progress || ''}%`
    : `安装中 ${taskState.value.progress || ''}%`;
});

const installCommand = computed(() => `flatpak install flathub ${appId.value}`);
const runCommand = computed(() => `flatpak run ${appId.value}`);

// 一键安装运行时的命令（未连接运行时时展示）
const runtimeInstallCommand = 'curl -fsSL https://cnb.cool/FlatpakCN/Flatpak-Runtime/-/git/raw/master/scripts/install.sh | sudo sh';

async function loadApp() {
  iconColor.value = '';
  await fetchDetail(appId.value, 'zh');
  if (!error.value && app.value) {
    await extractIconColor();
    // 设置页面标题：应用名称 + 摘要
    const appTitle = app.value.name || '';
    const appSummary = app.value.summary || '';
    if (appTitle) {
      document.title = `${appTitle}${appSummary ? ` - ${appSummary}` : ''} | Flatpak Apps`;
    }
  }
  // DOM 渲染后再应用颜色到整个页面（含导航栏）
  if (iconColor.value) {
    await nextTick();
    setColorScheme(iconColor.value);
  }

  // 检查运行时连接和安装状态
  await checkConnectionAndInstallStatus();
}

async function checkConnectionAndInstallStatus() {
  connectionOk.value = false;
  isInstalled.value = false;
  try {
    await fetchHealth();
    connectionOk.value = true;
  } catch {
    connectionOk.value = false;
    return;
  }
  // 连接正常，检查当前应用是否已安装
  try {
    const data = await fetchInstalledList({ app: true });
    const list = data.apps ?? [];
    const found = Array.isArray(list)
      ? list.some(item => item.app_id === appId.value || item.name === appId.value)
      : false;
    isInstalled.value = found;
  } catch {
    isInstalled.value = false;
  }
  // 连接正常，获取远程仓库列表
  try {
    // fetchRemotes() 已通过 runtimeFetch 解包返回 body.data（即 { remotes, count }），
    // 不要再取 .data?.remotes（会得到 undefined）
    const remoteData = await fetchRemotes();
    remotes.value = remoteData.remotes ?? [];
    // 如果当前选中的仓库不在列表中，切换到第一个可用仓库
    if (remotes.value.length > 0 && !remotes.value.some(r => r.name === selectedRemote.value)) {
      selectedRemote.value = remotes.value[0].name;
    }
  } catch {
    remotes.value = [];
  }

  // 页面刷新后：从后端恢复该应用的运行中任务（安装中/卸载中），
  // 任务完成后通过回调实时刷新已安装状态，按钮自动切换为「启动 + 卸载」
  resumeRunningTasks((taskAppId, taskType, status, installed) => {
    if (taskAppId !== appId.value) return;
    if (status === 'completed') {
      isInstalled.value = installed;
      snackbar({
        message: taskType === 'install'
          ? (installed ? `已安装：${taskAppId}` : '安装未生效，请重试')
          : (installed ? '卸载未生效，请重试' : `已卸载：${taskAppId}`),
        placement: 'bottom',
      });
    } else {
      snackbar({
        message: (taskType === 'install' ? '安装' : '卸载') + '失败，请重试',
        placement: 'bottom',
      });
    }
  });
}

async function extractIconColor() {
  const iconUrl = resolvedIcon.value;
  if (!iconUrl || (!iconUrl.startsWith('http') && !iconUrl.startsWith('/'))) return;
  const color = await getIconColor(iconUrl);
  if (color) {
    iconColor.value = color;
  }
}

// 离开详情页时清除主题色
function resetColorScheme() {
  const html = document.documentElement;
  const classes = Array.from(html.classList).filter(c => c.startsWith('mdui-custom-color-scheme-'));
  classes.forEach(c => {
    html.classList.remove(c);
    document.getElementById(c)?.remove();
  });
}

onMounted(loadApp);
watch(appId, loadApp);
onUnmounted(resetColorScheme);

const resolvedIcon = computed(() => resolveUrl(app.value?.icon || ''));

const screenshots = computed(() => {
  if (!app.value?.screenshots) return [];
  return app.value.screenshots.map(s => ({
    src: resolveUrl(s.sizes?.[0]?.src || ''),
    caption: s.caption || '',
    isDefault: s.default || false,
  })).filter(s => s.src);
});

const defaultScreenshot = computed(() => {
  const def = screenshots.value.find(s => s.isDefault);
  return def || screenshots.value[0] || null;
});

const releases = computed(() => {
  if (!app.value?.releases) return [];
  return app.value.releases.slice(0, 5).map(r => ({
    version: r.version,
    date: r.timestamp ? new Date(r.timestamp * 1000).toLocaleDateString('zh-CN') : '',
    description: r.description || '',
    type: r.type || 'stable',
  }));
});

const urls = computed(() => app.value?.urls || {});

// 解析许可证名称
const licenseName = computed(() => {
  if (!app.value?.project_license) return '';
  const license = app.value.project_license;
  // LicenseRef-proprietary 显示为"私有许可证"（可能带有 =url 后缀）
  if (license === 'LicenseRef-proprietary' || license.startsWith('LicenseRef-proprietary=')) {
    return '私有许可证';
  }
  return license;
});

// 构建许可证链接
const licenseLink = computed(() => {
  if (!app.value?.project_license) return null;
  const license = app.value.project_license;
  // LicenseRef-proprietary 从字符串中提取链接（格式: LicenseRef-proprietary=https://...）
  if (license.startsWith('LicenseRef-proprietary=')) {
    const url = license.slice('LicenseRef-proprietary='.length);
    return url || null;
  }
  return app.value.urls?.license || null;
});

function goBack() {
  router.back();
  window.scrollTo(0, 0);
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    snackbar({ message: '已复制到剪贴板', placement: 'bottom' });
  });
}

async function onInstallClick() {
  // 未连接运行时时，直接打开手动安装对话框
  if (!connectionOk.value) {
    commandDialogOpen.value = true;
    return;
  }
  if (taskState.value.running) return;

  // 已安装 → 执行卸载（等待完成并验证）
  if (isInstalled.value) {
    try {
      const installed = await startRemove(appId.value);
      isInstalled.value = installed;
      snackbar({
        message: installed ? '卸载未生效，请重试' : `已卸载：${appId.value}`,
        placement: 'bottom',
      });
    } catch (e) {
      snackbar({
        message: `卸载失败：${e.message || ''}`,
        placement: 'bottom',
      });
    }
    return;
  }

  // 未安装 → 执行安装（等待完成并验证）
  try {
    const installed = await startInstall(appId.value, selectedRemote.value);
    isInstalled.value = installed;
    snackbar({
      message: installed ? `已安装：${appId.value}` : '安装未生效，请重试',
      placement: 'bottom',
    });
  } catch (e) {
    alert({
      headline: '安装失败',
      description: e.message || '请检查运行时服务是否正常运行。',
      confirmText: '知道了',
    });
  }
}

async function onRunClick() {
  try {
    await runApp(appId.value);
    snackbar({
      message: `已启动：${appId.value}`,
      placement: 'bottom',
    });
  } catch (e) {
    snackbar({
      message: `启动失败：${e.message || ''}`,
      placement: 'bottom',
    });
  }
}

function onFieldFocus(e) {
  const field = e.target;
  const input = field.shadowRoot?.querySelector('input');
  if (input) {
    requestAnimationFrame(() => input.select());
  }
}
</script>

<template>
  <div class="app-detail">
    <!-- 顶部返回栏 -->
    <div class="detail-header">
      <mdui-button-icon @click="goBack">
        <mdui-icon-arrow-back></mdui-icon-arrow-back>
      </mdui-button-icon>
      <span class="header-title">应用详情</span>
    </div>

    <!-- 加载中 -->
    <div v-if="loading" class="skeleton-wrapper">
      <div class="skeleton-card">
        <div class="skeleton-info-row">
          <div class="skeleton-icon skeleton-shimmer"></div>
          <div class="skeleton-info-body">
            <div class="skeleton-line skeleton-shimmer" style="width: 50%; height: 20px;"></div>
            <div class="skeleton-line skeleton-shimmer" style="width: 80%; height: 14px;"></div>
            <div class="skeleton-meta">
              <div class="skeleton-tag skeleton-shimmer"></div>
              <div class="skeleton-tag skeleton-shimmer"></div>
              <div class="skeleton-tag skeleton-shimmer"></div>
            </div>
          </div>
        </div>
      </div>
      <div class="skeleton-section">
        <div class="skeleton-line skeleton-shimmer" style="width: 40%; height: 18px; margin-bottom: 8px;"></div>
        <div class="skeleton-screenshot skeleton-shimmer"></div>
      </div>
      <div class="skeleton-section">
        <div class="skeleton-line skeleton-shimmer" style="width: 30%; height: 18px; margin-bottom: 8px;"></div>
        <div class="skeleton-line skeleton-shimmer" style="width: 100%; height: 14px;"></div>
        <div class="skeleton-line skeleton-shimmer" style="width: 90%; height: 14px; margin-top: 6px;"></div>
        <div class="skeleton-line skeleton-shimmer" style="width: 75%; height: 14px; margin-top: 6px;"></div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="empty-state">
      <p>{{ error }}</p>
      <mdui-button variant="tonal" @click="loadApp">重试</mdui-button>
    </div>

    <!-- 内容 -->
    <template v-else-if="app">
      <!-- 应用信息卡 -->
      <mdui-card variant="elevated" class="info-card">
        <div class="info-row">
          <div class="info-icon">
            <img v-if="resolvedIcon && (resolvedIcon.startsWith('http') || resolvedIcon.startsWith('/'))" :src="resolvedIcon" alt="" class="icon-img" />
            <mdui-icon v-else name="apps" class="icon-fallback"></mdui-icon>
          </div>
          <div class="info-body">
            <h1 class="app-name">{{ app.name }}</h1>
            <p class="app-summary">{{ app.summary }}</p>
            <div class="info-meta">
              <span v-if="app.developer_name" class="meta-tag">{{ app.developer_name }}</span>
              <span v-if="app.project_license" class="meta-tag license-meta">
                <a v-if="licenseLink" :href="licenseLink" target="_blank" rel="noopener">{{ licenseName }}</a>
                <span v-else>{{ licenseName }}</span>
              </span>
              <span v-if="app.is_free_license" class="meta-tag free-tag">免费开源</span>
              <span v-if="app.isMobileFriendly" class="meta-tag mobile-tag">移动端友好</span>
            </div>
          </div>
        </div>
        <div class="action-row">
          <!-- 已安装：直接显示启动 + 卸载按钮，无下拉 -->
          <template v-if="connectionOk && isInstalled">
            <mdui-button
              variant="tonal"
              class="run-btn"
              :loading="taskState.loading"
              :disabled="taskState.running"
              @click="onRunClick"
            >
              <mdui-icon-play-arrow slot="icon"></mdui-icon-play-arrow>
              启动
            </mdui-button>
            <mdui-button
              variant="filled"
              class="uninstall-btn"
              :loading="taskState.loading"
              :disabled="taskState.running"
              @click="onInstallClick"
            >
              {{ installLabel }}
            </mdui-button>
            <!-- 运行时已连接时也保留手动安装命令入口 -->
            <mdui-button
              variant="text"
              class="manual-install-btn"
              @click="commandDialogOpen = true"
            >
              手动安装
            </mdui-button>
          </template>
          <!-- 已连接但未安装：远程仓库选择 + 安装按钮 -->
          <template v-else-if="connectionOk">
            <div class="remote-select-row">
              <select
                v-model="selectedRemote"
                class="remote-select"
                :disabled="taskState.running"
              >
                <!-- 仓库列表为空时兜底默认源，保证安装时始终有选源提示 -->
                <option v-if="remotes.length === 0" value="flathub">flathub（默认源）</option>
                <option
                  v-for="r in remotes"
                  :key="r.name"
                  :value="r.name"
                >{{ r.name }}</option>
              </select>
              <mdui-button
                variant="filled"
                class="install-btn"
                :loading="taskState.loading"
                :disabled="taskState.running"
                @click="onInstallClick"
              >
                {{ installLabel }}
              </mdui-button>
              <!-- 运行时已连接时也保留手动安装命令入口 -->
              <mdui-button
                variant="text"
                class="manual-install-btn"
                @click="commandDialogOpen = true"
              >
                手动安装
              </mdui-button>
            </div>
          </template>
          <!-- 离线：直接按钮，点击打开手动安装对话框 -->
          <mdui-button
            v-else
            variant="filled"
            class="install-btn"
            :loading="taskState.loading"
            :disabled="taskState.running"
            @click="onInstallClick"
          >
            手动安装
          </mdui-button>
      </div>
      </mdui-card>

      <!-- 复制命令对话框 -->
      <mdui-dialog
        :open="commandDialogOpen"
        headline="手动安装"
        close-on-overlay-click
        close-on-esc
        @close="commandDialogOpen = false"
      >
        <p class="dialog-desc">在安装之前，请确保按照 Linux 发行版的设置指南进行操作</p>

        <div class="command-fields">
          <mdui-text-field
            ref="installInputRef"
            :value="installCommand"
            label="安装"
            readonly
            variant="outlined"
            autocomplete="off"
            @focus="onFieldFocus($event)"
          >
            <mdui-button-icon slot="end-icon" @click.stop="copyToClipboard(installCommand)">
              <mdui-icon-content-copy></mdui-icon-content-copy>
            </mdui-button-icon>
          </mdui-text-field>
          <mdui-text-field
            ref="runInputRef"
            :value="runCommand"
            label="运行"
            readonly
            variant="outlined"
            autocomplete="off"
            @focus="onFieldFocus($event)"
          >
            <mdui-button-icon slot="end-icon" @click="copyToClipboard(runCommand)">
              <mdui-icon-content-copy></mdui-icon-content-copy>
            </mdui-button-icon>
          </mdui-text-field>
        </div>

        <!-- 未连接运行时时的一键安装提示（运行时已存在时隐藏） -->
        <mdui-divider v-if="!connectionOk" class="install-divider"></mdui-divider>

        <div v-if="!connectionOk" class="install-section">
          <p class="install-title">尚未安装 FlatpakCN 运行时？</p>
          <p class="install-desc">在终端执行以下命令即可一键安装并开机自启：</p>
          <mdui-text-field
            class="install-cmd"
            :value="runtimeInstallCommand"
            label="安装运行时"
            readonly
            variant="outlined"
            autocomplete="off"
            @focus="onFieldFocus($event)"
          >
            <mdui-button-icon slot="end-icon" @click.stop="copyToClipboard(runtimeInstallCommand)">
              <mdui-icon-content-copy></mdui-icon-content-copy>
            </mdui-button-icon>
          </mdui-text-field>
        </div>

        <mdui-button slot="action" variant="text" @click="commandDialogOpen = false">关闭</mdui-button>
      </mdui-dialog>

      <!-- 截图 -->
      <div v-if="screenshots.length > 0" class="screenshots-section">
        <h2 class="section-title">截图</h2>
        <div class="screenshot-main">
          <img
            :src="screenshots[activeScreenshot]?.src"
            :alt="screenshots[activeScreenshot]?.caption"
            class="screenshot-img"
          />
        </div>
        <div v-if="screenshots.length > 1" class="screenshot-thumbs">
          <div
            v-for="(shot, i) in screenshots"
            :key="i"
            class="screenshot-thumb"
            :class="{ active: i === activeScreenshot }"
            @click="activeScreenshot = i"
          >
            <img :src="shot.src" :alt="shot.caption" />
          </div>
        </div>
      </div>

      <!-- 描述 -->
      <div v-if="app.description" class="section">
        <h2 class="section-title">描述</h2>
        <div class="description-content" v-html="app.description"></div>
      </div>

      <!-- 链接 -->
      <div v-if="Object.values(urls).some(v => v) || licenseLink" class="section">
        <h2 class="section-title">链接</h2>
        <div class="link-list">
          <a v-if="licenseLink" :href="licenseLink" target="_blank" rel="noopener" class="link-item">
            <mdui-icon-assignment></mdui-icon-assignment> 许可证
          </a>
          <a v-if="urls.homepage" :href="urls.homepage" target="_blank" rel="noopener" class="link-item">
            <mdui-icon-language></mdui-icon-language> 主页
          </a>
          <a v-if="urls.help" :href="urls.help" target="_blank" rel="noopener" class="link-item">
            <mdui-icon-help-outline></mdui-icon-help-outline> 帮助
          </a>
          <a v-if="urls.bugtracker" :href="urls.bugtracker" target="_blank" rel="noopener" class="link-item">
            <mdui-icon-bug-report></mdui-icon-bug-report> 问题反馈
          </a>
          <a v-if="urls.donation" :href="urls.donation" target="_blank" rel="noopener" class="link-item">
            <mdui-icon-favorite></mdui-icon-favorite> 捐赠
          </a>
          <a v-if="urls.vcs_browser" :href="urls.vcs_browser" target="_blank" rel="noopener" class="link-item">
            <mdui-icon-code></mdui-icon-code> 源码
          </a>
          <a v-if="urls.translate" :href="urls.translate" target="_blank" rel="noopener" class="link-item">
            <mdui-icon-translate></mdui-icon-translate> 翻译
          </a>
        </div>
      </div>

      <!-- 版本历史 -->
      <div v-if="releases.length > 0" class="section">
        <h2 class="section-title">版本历史</h2>
        <div class="release-list">
          <div v-for="rel in releases" :key="rel.version" class="release-item">
            <div class="release-header">
              <span class="release-version">{{ rel.version }}</span>
              <span v-if="rel.type === 'development'" class="release-badge dev">开发版</span>
              <span v-if="rel.date" class="release-date">{{ rel.date }}</span>
            </div>
            <div v-if="rel.description" class="release-desc" v-html="rel.description"></div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.app-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1200px;
  margin-left: auto;
  margin-right: auto;
  min-height: 100vh;
}

.detail-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.header-title {
  font-size: 1.25rem;
  font-weight: 500;
}

.loading-state {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

/* 骨架屏 */
.skeleton-wrapper {
  display: flex;
  flex-direction: column;
  gap: 16px;
  animation: skeleton-fade-in 0.3s ease;
}

@keyframes skeleton-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.skeleton-card {
  border-radius: 16px;
  overflow: hidden;
  background: var(--mdui-color-surface-container, #f3edf7);
  padding: 20px;
}

.skeleton-info-row {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.skeleton-icon {
  flex-shrink: 0;
  width: 64px;
  height: 64px;
  border-radius: 16px;
}

.skeleton-info-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.skeleton-line {
  border-radius: 4px;
}

.skeleton-meta {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}

.skeleton-tag {
  width: 48px;
  height: 20px;
  border-radius: 4px;
}

.skeleton-section {
  display: flex;
  flex-direction: column;
}

.skeleton-screenshot {
  width: 100%;
  height: 200px;
  border-radius: 12px;
}

@media (min-width: 768px) {
  .skeleton-screenshot {
    height: 360px;
  }
}

.skeleton-shimmer {
  background: linear-gradient(
    90deg,
    var(--mdui-color-surface-container-highest, #e6e0e9) 25%,
    var(--mdui-color-surface-container, #f3edf7) 37%,
    var(--mdui-color-surface-container-highest, #e6e0e9) 63%
  );
  background-size: 400% 100%;
  animation: shimmer 1.4s ease infinite;
}

@keyframes shimmer {
  0% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 48px 0;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.info-card {
  border-radius: 16px;
  overflow: hidden;
  background: rgb(var(--mdui-color-primary-container, 245 237 247));
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 16px;
  padding: 20px;
}

.info-row {
  display: flex;
  gap: 16px;
  align-items: center;
  flex: 1;
  min-width: 0;
}

.install-btn {
  flex-shrink: 0;
}

.action-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.remote-select-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.remote-select {
  padding: 6px 10px;
  border: 1px solid var(--mdui-color-outline, #79747e);
  border-radius: 6px;
  background: var(--mdui-color-surface-container-high, #ece6f0);
  color: var(--mdui-color-on-surface, #1d1b20);
  font-size: 0.875rem;
  cursor: pointer;
  outline: none;
}
.remote-select:focus-visible {
  border-color: var(--mdui-color-primary, #6750a4);
  box-shadow: 0 0 0 1px var(--mdui-color-primary, #6750a4);
}
.remote-select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.run-btn {
  flex-shrink: 0;
}

.uninstall-btn {
  flex-shrink: 0;
}

@media (max-width: 600px) {
  .info-card {
    flex-direction: column;
    align-items: stretch;
  }
  .install-btn {
    width: 100%;
  }
  .remote-select-row {
    flex-direction: column;
    align-items: stretch;
  }
  .remote-select-row .remote-select {
    width: 100%;
  }
  .screenshot-main {
    height: 50vw;
  }
  .screenshot-img {
    width: 100%;
    height: 100%;
  }
}

/* 命令对话框 */
.dialog-desc {
  margin: 0 0 16px;
  font-size: 0.875rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  line-height: 1.5;
}

/* 一键安装运行时提示 */
.install-divider {
  margin: 4px 0 16px;
}

.install-section {
  border-radius: 12px;
  background: var(--mdui-color-surface-container-high);
}

.install-title {
  margin: 0 0 4px;
  font-size: 0.9rem;
  font-weight: 500;
}

.install-desc {
  margin: 0 0 12px;
  font-size: 0.8rem;
  color: var(--mdui-color-on-surface-variant);
}

.install-cmd {
  width: 100%;
  font-family: 'Fira Code', 'Cascadia Code', 'JetBrains Mono', monospace;
}

.command-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.command-fields mdui-text-field {
  width: 100%;
  font-family: 'Fira Code', 'Cascadia Code', 'JetBrains Mono', monospace;
}

.info-icon {
  flex-shrink: 0;
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--mdui-color-on-primary-container, 28 27 31), 0.08);
  border-radius: 16px;
  overflow: hidden;
}

.icon-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.icon-fallback {
  font-size: 32px;
  color: rgb(var(--mdui-color-on-primary-container, var(--mdui-color-primary, #1976d2)));
}

.info-body {
  flex: 1;
  min-width: 0;
}

.app-name {
  margin: 0 0 4px 0;
  font-size: 1.25rem;
  font-weight: 600;
  color: rgb(var(--mdui-color-on-primary-container, 28 27 31));
}

.app-summary {
  margin: 0 0 8px 0;
  font-size: 0.875rem;
  color: rgb(var(--mdui-color-on-primary-container, 28 27 31));
  line-height: 1.4;
  opacity: 0.8;
}

.info-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.meta-tag {
  font-size: 0.75rem;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(128, 128, 128, 0.1);
}

.meta-tag a {
  color: var(--mdui-color-primary, #1976d2);
  text-decoration: none;
}

.meta-tag a:hover {
  text-decoration: underline;
}

.free-tag {
  background: rgba(76, 175, 80, 0.12);
  color: #2e7d32;
}

.mobile-tag {
  background: rgba(33, 150, 243, 0.12);
  color: #1565c0;
}

.section-title {
  margin: 0 0 8px 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--mdui-color-on-surface, #1c1b1f);
}

/* 截图 */
.screenshots-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.screenshot-main {
  border-radius: 12px;
  overflow: hidden;
  background: rgba(128, 128, 128, 0.05);
  height: 360px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.screenshot-img {
  height: 100%;
  width: auto;
  display: block;
  object-fit: contain;
}

.screenshot-thumbs {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 4px 0;
}

.screenshot-thumb {
  flex-shrink: 0;
  width: 80px;
  height: 45px;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
  border: 2px solid transparent;
  opacity: 0.6;
  transition: all 0.2s;
}

.screenshot-thumb.active {
  border-color: rgb(var(--mdui-color-primary, 25 118 210));
  opacity: 1;
}

.screenshot-thumb:hover {
  opacity: 0.85;
}

.screenshot-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 描述 */
.section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.description-content {
  font-size: 0.875rem;
  line-height: 1.6;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.description-content :deep(p) {
  margin: 0 0 8px 0;
}

.description-content :deep(ul) {
  margin: 0 0 8px 0;
  padding-left: 20px;
}

.description-content :deep(li) {
  margin-bottom: 4px;
}

/* 链接 */
.link-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.link-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 8px;
  background: rgba(128, 128, 128, 0.08);
  color: var(--mdui-color-primary, #1976d2);
  text-decoration: none;
  font-size: 0.875rem;
  transition: background 0.2s;
}

.link-item:hover {
  background: rgba(128, 128, 128, 0.15);
}

/* 版本历史 */
.release-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.release-item {
  padding: 12px;
  border-radius: 12px;
  background: rgba(128, 128, 128, 0.05);
}

.release-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.release-version {
  font-weight: 600;
  font-size: 0.9rem;
}

.release-badge {
  font-size: 0.7rem;
  padding: 1px 6px;
  border-radius: 4px;
}

.release-badge.dev {
  background: rgba(255, 152, 0, 0.15);
  color: #e65100;
}

.release-date {
  font-size: 0.8rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.release-desc {
  font-size: 0.8rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  line-height: 1.5;
}

.release-desc :deep(ul) {
  margin: 4px 0 0 0;
  padding-left: 16px;
}
</style>
