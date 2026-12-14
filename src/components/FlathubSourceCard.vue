<script setup>
/**
 * flathub 源状态卡：识别本机 flathub 源，官方源时推荐切换国内镜像。
 *
 * 只读取 FlatpakCN 本机服务，服务离线/凭证缺失时静默隐藏；
 * 换源必须由用户确认，只改仓库地址、不删源、不重装应用。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { snackbar } from '../services/toast.js';
import { friendlyErrorMessage } from '../services/errorText.js';
import AppModal from './AppModal.vue';
import { fetchAllRemotes, fetchVersion, modifyRemote, runSpeedTest } from '../services/runtimeApi.js';
import AppIcon from './AppIcon.vue';
import {
  FLATHUB_MIRRORS,
  classifyFlathubUrl,
  flathubSources,
  mirrorInfo,
  normalizeFlathubUrl,
  remoteScope,
  sameFlathubSource,
  scopeLabel,
} from '../services/flathubSource.js';
import {
  applyRuntimeVersion,
  MIN_USER_REMOTES_VERSION,
  runtimeVersionState,
  userRemotesSupported,
} from '../services/runtimeVersion.js';

const props = defineProps({
  /** 已安装应用列表（用于判断是否有 flathub 应用、以及主要使用的安装范围） */
  apps: { type: Array, default: () => [] },
  /** 父级远程仓库变化时递增，触发重新读取源状态 */
  refreshKey: { type: Number, default: 0 },
});

const emit = defineEmits(['changed']);

const SNOOZE_KEY = 'flathub_source_snooze';
const SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;
const OFFICIAL_URL = 'https://dl.flathub.org/repo';

const remotes = ref([]);
const privileged = ref(true);
const loaded = ref(false);
const loadFailed = ref(false);
const snoozedUrl = ref('');
const snoozedUntil = ref(0);

const sources = computed(() =>
  flathubSources(remotes.value).map((r) => ({
    name: r.name,
    url: r.url,
    scope: remoteScope(r),
    key: `${remoteScope(r)}|${r.name}|${r.url}`,
  })),
);

/** 已安装的 flathub 应用按范围计数（用于判断主要使用的范围与是否需要提示） */
const appCountByScope = computed(() => {
  const counts = { user: 0, system: 0 };
  for (const app of props.apps) {
    if (app.origin !== 'flathub') continue;
    counts[app.installation === 'user' ? 'user' : 'system'] += 1;
  }
  return counts;
});
const hasFlathubApps = computed(() => appCountByScope.value.user + appCountByScope.value.system > 0);

/** 主源：应用数量多的范围优先，相同时用户级优先 */
const primarySource = computed(() => {
  if (sources.value.length === 0) return null;
  const counts = appCountByScope.value;
  return [...sources.value].sort((a, b) => {
    const diff = (counts[b.scope] || 0) - (counts[a.scope] || 0);
    if (diff !== 0) return diff;
    if (a.scope !== b.scope) return a.scope === 'user' ? -1 : 1;
    return 0;
  })[0];
});

const cardState = computed(() => {
  if (!loaded.value || loadFailed.value) return 'hidden';
  if (sources.value.length === 0) {
    if (!hasFlathubApps.value) return 'hidden';
    // 旧服务（< 0.4.0）读不到用户级源：不能断言「没有 flathub 源」
    return userRemotesSupported.value ? 'missing' : 'compat';
  }
  const kind = classifyFlathubUrl(primarySource.value?.url);
  if (kind === 'official') return 'official';
  if (kind === 'mirror') return 'mirror';
  return 'custom';
});

/** 旧版服务的兼容性提示：用户级源不可见 */
const showCompatHint = computed(
  () => loaded.value && !loadFailed.value && !userRemotesSupported.value,
);

const versionText = computed(() =>
  runtimeVersionState.value.version ? `（v${runtimeVersionState.value.version}）` : '',
);

const isSnoozed = computed(
  () =>
    !!snoozedUrl.value &&
    snoozedUrl.value === normalizeFlathubUrl(primarySource.value?.url) &&
    Date.now() < snoozedUntil.value,
);

const visible = computed(() => {
  if (cardState.value === 'hidden') return false;
  if (cardState.value === 'official' && isSnoozed.value) return false;
  return true;
});

const headline = computed(() => {
  const primary = primarySource.value;
  switch (cardState.value) {
    case 'official':
      return `正在使用 Flathub 官方源（${scopeLabel(primary.scope)}）`;
    case 'mirror':
      return `已使用国内镜像（${mirrorInfo(primary.url)?.label ?? '国内镜像'} · ${scopeLabel(primary.scope)}）`;
    case 'custom':
      return `当前使用自定义源（${hostOf(primary.url)}）`;
    case 'compat':
      return '当前服务版本较旧，无法读取用户级 flathub 源';
    case 'missing':
      return '未找到 flathub 源';
    default:
      return '';
  }
});

const detail = computed(() => {
  switch (cardState.value) {
    case 'official':
      return '国内下载可能较慢；可测速后切换到国内镜像，只改仓库地址，已安装应用不受影响。';
    case 'mirror':
      return '镜像由国内站点提供；若下载仍然较慢，可到远程仓库页重新测速或更换源。';
    case 'custom':
      return '站点无法判断该源的速度与完整性，建议在远程仓库页确认来源。';
    case 'compat':
      return `系统级未找到 flathub 源。当前服务${versionText.value}低于 ${MIN_USER_REMOTES_VERSION}，无法读取用户级源；升级后可识别用户级源，并优先使用用户级安装。`;
    case 'missing':
      return '已安装的 flathub 应用可能无法更新，请先添加一个国内镜像。';
    default:
      return '';
  }
});

const icon = computed(() => {
  switch (cardState.value) {
    case 'official':
      return 'bi-globe2';
    case 'mirror':
      return 'bi-check-circle';
    case 'compat':
      return 'bi-arrow-up-circle';
    case 'missing':
      return 'bi-exclamation-triangle';
    default:
      return 'bi-hdd-network';
  }
});

function hostOf(url) {
  return (url || '').replace(/^oci\+/, '').replace(/^https?:\/\//, '').split('/')[0];
}

function loadSnooze() {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    snoozedUrl.value = parsed?.url ?? '';
    snoozedUntil.value = parsed?.until ?? 0;
  } catch {
    /* 忽略存储异常 */
  }
}

/** 暂不提醒：同一源地址 30 天内不再出现（源地址变化后会重新提示） */
function snooze() {
  snoozedUrl.value = normalizeFlathubUrl(primarySource.value?.url);
  snoozedUntil.value = Date.now() + SNOOZE_MS;
  try {
    localStorage.setItem(
      SNOOZE_KEY,
      JSON.stringify({ url: snoozedUrl.value, until: snoozedUntil.value }),
    );
  } catch {
    /* 忽略存储失败 */
  }
}

/** 读取源列表与服务能力；失败静默隐藏，不打扰应用列表 */
async function load() {
  try {
    const [data, version] = await Promise.all([
      fetchAllRemotes(),
      fetchVersion().catch(() => null),
    ]);
    remotes.value = data.remotes ?? [];
    if (version) {
      privileged.value = !!version.privileged;
      // 复用同一次 /api/version 结果，让全局版本状态（兼容性判断）立即可用
      applyRuntimeVersion(version);
    }
    loadFailed.value = false;
  } catch {
    remotes.value = [];
    loadFailed.value = true;
  } finally {
    loaded.value = true;
  }
}

onMounted(() => {
  loadSnooze();
  load();
});

watch(() => props.refreshKey, () => {
  load();
});

// ============ 测速并切换 ============
const dialogOpen = ref(false);
const target = ref(null);
const speedResults = ref([]);
const speedTesting = ref(false);
const speedFailed = ref(false);
const selectedUrl = ref('');
const submitting = ref(false);
const needPwd = ref(false);
const pwd = ref('');
const pwdError = ref('');
const manualHint = ref('');

const candidates = computed(() => [
  { id: 'official', label: 'Flathub 官方', url: OFFICIAL_URL, note: '应用最全，国内直连可能较慢' },
  ...FLATHUB_MIRRORS.map((m) => ({ id: m.id, label: m.label, url: m.url, note: m.note })),
]);

function openSwitch(source) {
  target.value = source;
  speedResults.value = [];
  selectedUrl.value = '';
  speedFailed.value = false;
  needPwd.value = false;
  pwd.value = '';
  pwdError.value = '';
  manualHint.value = '';
  dialogOpen.value = true;
  runSpeed();
}

/** 对候选源跑一次测速（服务端有 2 小时缓存，不会每次真下载） */
async function runSpeed() {
  speedTesting.value = true;
  speedFailed.value = false;
  try {
    const results = await runSpeedTest(candidates.value.map((c) => c.url));
    speedResults.value = results ?? [];
    pickFastest();
  } catch {
    speedResults.value = [];
    speedFailed.value = true;
  } finally {
    speedTesting.value = false;
  }
}

function pickFastest() {
  const currentUrl = target.value?.url || '';
  const ok = speedResults.value.filter((r) => r.ok);
  // 优先选「与当前不同」的最快源，当前已是最快时不预选（避免无意义的切换）
  const others = ok.filter((r) => !sameFlathubSource(r.url, currentUrl));
  const pool = (others.length ? others : ok).slice().sort(
    (a, b) => (b.speed_bps || 0) - (a.speed_bps || 0) || (a.ttfb_ms || 0) - (b.ttfb_ms || 0),
  );
  selectedUrl.value = pool[0]?.url ?? '';
}

function speedResultFor(url) {
  return speedResults.value.find((r) => sameFlathubSource(r.url, url)) ?? null;
}

function speedText(url) {
  if (speedTesting.value) return '测速中…';
  const result = speedResultFor(url);
  if (!result) return speedFailed.value ? '测速失败，可直接选择' : '未测速';
  if (!result.ok) return '不可达';
  const parts = [`延迟 ${result.ttfb_ms ?? '-'} ms`];
  if (result.speed_bps) {
    parts.push(`下载 ${(result.speed_bps / 1024 / 1024).toFixed(1)} MB/s`);
  }
  return parts.join(' · ');
}

const manualCommand = computed(() => {
  if (!target.value) return '';
  const flag = target.value.scope === 'system' ? '--system' : '--user';
  const sudo = target.value.scope === 'system' && !privileged.value ? 'sudo ' : '';
  return `${sudo}flatpak remote-modify ${flag} --url=${selectedUrl.value} flathub`;
});

function onConfirm() {
  if (!selectedUrl.value || submitting.value) return;
  if (target.value?.scope === 'system' && !privileged.value) {
    needPwd.value = true;
    pwd.value = '';
    pwdError.value = '';
    return;
  }
  doSubmit('');
}

async function doSubmit(password) {
  if (!selectedUrl.value || submitting.value) return;
  submitting.value = true;
  pwdError.value = '';
  try {
    await modifyRemote({
      name: 'flathub',
      url: selectedUrl.value,
      scope: target.value?.scope || undefined,
      password: password || undefined,
    });
    snackbar({
      message: `已将 flathub（${scopeLabel(target.value.scope)}）切换到 ${selectedUrl.value}`,
      placement: 'bottom',
    });
    dialogOpen.value = false;
    needPwd.value = false;
    await load();
    emit('changed');
  } catch (e) {
    if (needPwd.value) {
      pwdError.value = friendlyErrorMessage(e, '切换失败');
    } else {
      manualHint.value = manualCommand.value;
      snackbar({ message: friendlyErrorMessage(e, '切换源失败'), placement: 'bottom' });
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div v-if="visible" class="card flathub-source-card">
    <div class="card-body d-flex flex-column gap-2">
      <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">
        <span class="fw-medium">
          <AppIcon :name="icon" class="me-1" />
          {{ headline }}
        </span>
        <div class="d-flex gap-2 flex-wrap">
          <template v-if="cardState === 'official'">
            <button type="button" class="btn btn-sm btn-primary" @click="openSwitch(primarySource)">
              <AppIcon name="speedometer2" class="me-1" aria-hidden="true" />测速并切换
            </button>
            <button type="button" class="btn btn-sm btn-outline-secondary" @click="snooze">
              暂不提醒
            </button>
          </template>
          <template v-else-if="cardState === 'missing'">
            <router-link to="/manage/remotes" class="btn btn-sm btn-primary">
              <AppIcon name="plus-lg" class="me-1" aria-hidden="true" />添加国内镜像
            </router-link>
          </template>
          <template v-else-if="cardState === 'compat'">
            <router-link to="/manage/settings" class="btn btn-sm btn-outline-primary">
              <AppIcon name="arrow-up-circle" class="me-1" aria-hidden="true" />查看更新方式
            </router-link>
          </template>
          <template v-else>
            <router-link to="/manage/remotes" class="btn btn-sm btn-outline-secondary">
              管理远程仓库
            </router-link>
          </template>
        </div>
      </div>
      <p class="small text-body-secondary mb-0">{{ detail }}</p>

      <!-- 旧版服务兼容性提示：仅能识别系统级源 -->
      <p
        v-if="cardState !== 'compat' && showCompatHint"
        class="small text-body-secondary mb-0"
      >
        当前服务{{ versionText }}低于 {{ MIN_USER_REMOTES_VERSION }}，只能识别系统级源；
        升级后可读取用户级源，并按「国内源优先、同级用户级优先」排序。
      </p>

      <!-- 同名 flathub 同时存在于多个范围：按范围分行展示，逐条切换 -->
      <div v-if="sources.length > 1" class="d-flex flex-column gap-1">
        <div
          v-for="source in sources"
          :key="source.key"
          class="d-flex align-items-center gap-2 small flex-wrap"
        >
          <span class="badge text-body-secondary bg-body-tertiary">{{ scopeLabel(source.scope) }}</span>
          <span class="font-monospace text-break">{{ source.url }}</span>
          <button
            type="button"
            class="btn btn-sm btn-outline-primary ms-auto"
            @click="openSwitch(source)"
          >
            切换
          </button>
        </div>
      </div>
    </div>

    <!-- 换源对话框：测速结果 + 风险说明 + 系统级提权 -->
    <AppModal
      v-model="dialogOpen"
      headline="切换 flathub 源"
      icon="bi-arrow-left-right"
      size="modal-md"
    >
      <template v-if="target">
        <p class="small text-body-secondary mb-2">
          当前：<span class="font-monospace text-break">{{ target.url }}</span>
          （{{ scopeLabel(target.scope) }}）
        </p>
        <p class="small text-body-secondary mb-3">
          只修改仓库地址，不删除源、不影响已安装应用。
        </p>

        <template v-if="needPwd">
          <label class="form-label" for="flathub-switch-pwd">本机用户密码</label>
          <input
            id="flathub-switch-pwd"
            v-model="pwd"
            type="password"
            class="form-control"
            autocomplete="current-password"
            placeholder="系统级源需要 sudo 提权"
            :disabled="submitting"
            @keyup.enter="doSubmit(pwd)"
          />
          <p class="form-text mb-0">密码仅在本次切换中使用，不会被保存。</p>
          <div v-if="pwdError" class="text-danger small mt-2" role="alert">{{ pwdError }}</div>
        </template>

        <div v-else class="d-flex flex-column gap-2">
          <label
            v-for="candidate in candidates"
            :key="candidate.id"
            class="flathub-source-option d-flex align-items-start gap-2 border rounded-3 p-2"
          >
            <input
              v-model="selectedUrl"
              class="form-check-input mt-1"
              type="radio"
              name="flathub-source"
              :value="candidate.url"
              :disabled="submitting"
            />
            <span class="flex-grow-1">
              <span class="fw-medium">{{ candidate.label }}</span>
              <span
                v-if="sameFlathubSource(candidate.url, target.url)"
                class="badge text-body-secondary bg-body-tertiary ms-1"
              >当前</span>
              <span class="d-block small text-body-secondary">{{ candidate.note }}</span>
              <span class="d-block small">{{ speedText(candidate.url) }}</span>
            </span>
          </label>
        </div>

        <p v-if="manualHint" class="small text-break mt-3 mb-0">
          自动修改失败，可在终端执行：
          <code class="user-select-all">{{ manualHint }}</code>
        </p>
      </template>

      <template #footer>
        <template v-if="needPwd">
          <button type="button" class="btn btn-outline-secondary" @click="needPwd = false">
            返回
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="submitting || !pwd"
            @click="doSubmit(pwd)"
          >
            <span v-if="submitting" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
            验证并切换
          </button>
        </template>
        <template v-else>
          <button type="button" class="btn btn-outline-secondary" @click="dialogOpen = false">
            取消
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="submitting || !selectedUrl || (target && sameFlathubSource(selectedUrl, target.url))"
            @click="onConfirm"
          >
            <span v-if="submitting" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
            切换到此源
          </button>
        </template>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
.flathub-source-card {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

/* 候选源行：键盘可达的整行点击区域 */
.flathub-source-option {
  cursor: pointer;
  border-color: var(--fp-border) !important;
}

.flathub-source-option:hover {
  background: var(--fp-tint);
}
</style>
