<script setup>
import { ref, computed, onMounted } from 'vue';
import { snackbar } from '../services/toast.js';
import AppModal from './AppModal.vue';
import AppListSkeleton from './AppListSkeleton.vue';
import { fetchRemotes, addRemote, deleteRemote, modifyRemote, runSpeedTest, fetchVersion, verifyElevation } from '../services/runtimeApi.js';
import { friendlyErrorMessage } from '../services/errorText.js';

const remotes = ref([]);
const loading = ref(false);

// 添加仓库对话框
const addDialog = ref(false);
const newName = ref('');
const newUrl = ref('');
const noGpgVerify = ref(false);
const newScope = ref('');  // ''=默认, 'user', 'system'
const adding = ref(false);

/**
 * 预设推荐仓库：一键填入名称与地址。
 * 优先使用 .flatpakrepo 地址（自带 GPG 公钥与描述元数据，flatpak 原生支持）；
 * Fedora 为 OCI 源，无需 GPG。镜像源名称保持 flathub，应用元数据才能跟随；
 * 上交/中科大镜像的仓库根不含 /repo 后缀（官方 .flatpakrepo 内的 Url 指向官方源，
 * 直接添加无法走镜像），同名源已存在时点「添加」会自动改为切换其地址。
 */
const REMOTE_PRESETS = [
  { name: 'flathub', url: 'https://dl.flathub.org/repo/flathub.flatpakrepo', label: 'Flathub 官方', desc: 'Linux 应用商店事实标准，应用最全' },
  { name: 'flathub', url: 'https://mirror.sjtu.edu.cn/flathub', label: 'Flathub 上交镜像', desc: '国内直连速度快，内容与官方同步（同名源存在时点添加=切换地址）' },
  { name: 'flathub', url: 'https://mirrors.ustc.edu.cn/flathub', label: 'Flathub 中科大镜像', desc: '按需缓存镜像，未命中会回源（同名源存在时点添加=切换地址）' },
  { name: 'flathub-beta', url: 'https://dl.flathub.org/beta-repo/flathub-beta.flatpakrepo', label: 'Flathub Beta', desc: 'Flathub 测试通道，抢先体验新版本' },
  { name: 'gnome-nightly', url: 'https://nightly.gnome.org/gnome-nightly.flatpakrepo', label: 'GNOME Nightly', desc: 'GNOME 每日构建，开发调试用' },
  { name: 'kdeapps', url: 'https://distribute.kde.org/kdeapps.flatpakrepo', label: 'KDE Apps', desc: 'KDE 应用测试版' },
  { name: 'fedora', url: 'oci+https://registry.fedoraproject.org', label: 'Fedora', desc: 'Fedora 官方 OCI 源（无需 GPG）' },
];

/** 预设是否已被同名仓库添加过（列表里出现同名即视为已添加） */
function presetAdded(preset) {
  return remotes.value.some(r => r.name === preset.name);
}

/** 选择预设：填入名称与地址（镜像与官方同名，提示会覆盖判断交给 if-not-exists 语义） */
function applyPreset(preset) {
  newName.value = preset.name;
  newUrl.value = preset.url;
}

// 删除确认
const confirmDelete = ref(null);
const deleting = ref(false);

// 强制删除确认（源下有已安装应用时弹出）
const forceConfirm = ref(null);
const forceDeleting = ref(false);

/** 获取远程仓库的安装范围 */
function getScope(name) {
  const target = remotes.value.find(r => r.name === name);
  return target?.options?.includes('system') ? 'system' : target?.options?.includes('user') ? 'user' : undefined;
}

async function doDelete(name) {
  deleting.value = true;
  const scope = getScope(name);
  try {
    await deleteRemote(name, scope, false);
    await loadRemotes();
    confirmDelete.value = null;
  } catch (e) {
    // 409：源下有已安装应用，后端要求确认后强制删除 → 弹确认框列出应用
    if (e.code === 409 && e.installedApps?.length) {
      forceConfirm.value = { name, scope, apps: e.installedApps };
      confirmDelete.value = null;
    } else {
      console.error('删除远程仓库失败', e);
      snackbar({ message: friendlyErrorMessage(e, '删除远程仓库失败'), placement: 'bottom' });
    }
  } finally {
    deleting.value = false;
  }
}

async function doForceDelete() {
  if (!forceConfirm.value) return;
  forceDeleting.value = true;
  const { name, scope } = forceConfirm.value;
  try {
    await deleteRemote(name, scope, true);
    await loadRemotes();
    forceConfirm.value = null;
  } catch (e) {
    console.error('强制删除远程仓库失败', e);
    snackbar({ message: friendlyErrorMessage(e, '删除远程仓库失败'), placement: 'bottom' });
  } finally {
    forceDeleting.value = false;
  }
}

function cancelForceDelete() {
  forceConfirm.value = null;
}

// 编辑仓库
const editDialog = ref(false);
const editTarget = ref(null);
const editName = ref('');
const editUrl = ref('');
const editNoGpgVerify = ref(false);
const editScope = ref('');  // ''=默认, 'user', 'system'
const editing = ref(false);

// ===== 服务能力与系统级切换提权 =====
const runtimePrivileged = ref(false);
const switchPwdOpen = ref(false);
const switchPwd = ref('');
const switchPwdError = ref('');
const switchVerifying = ref(false);

// ============ 源测速（结果持久化 2 小时，重测覆盖） ============
const SPEEDTEST_KEY = 'remote_speedtest';
const SPEEDTEST_TTL = 2 * 60 * 60 * 1000;
const speedTesting = ref(false);
const speedResults = ref(null); // [{url, ok, ttfb_ms, bytes, speed_bps, error}]
const speedSavedAt = ref(0);

function loadCachedSpeedTest() {
  try {
    const raw = localStorage.getItem(SPEEDTEST_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.savedAt > SPEEDTEST_TTL) {
      localStorage.removeItem(SPEEDTEST_KEY);
      return;
    }
    speedResults.value = parsed.results ?? [];
    speedSavedAt.value = parsed.savedAt ?? 0;
  } catch { /* 忽略存储异常 */ }
}

function saveSpeedTest(results) {
  speedSavedAt.value = Date.now();
  try {
    localStorage.setItem(SPEEDTEST_KEY, JSON.stringify({ savedAt: speedSavedAt.value, results }));
  } catch { /* 忽略存储失败 */ }
}

/** 对全部去重后的源地址并发测速，结果落盘 */
async function doSpeedTest() {
  if (speedTesting.value) return;
  const urls = [...new Set(remotes.value.map((r) => r.url).filter((u) => u.startsWith('http') || u.startsWith('oci+')))];
  if (urls.length === 0) return;
  speedTesting.value = true;
  try {
    const results = await runSpeedTest(urls);
    speedResults.value = results;
    saveSpeedTest(results);
  } catch (e) {
    console.error('源测速失败', e);
    snackbar({ message: friendlyErrorMessage(e, '源测速失败'), placement: 'bottom' });
  } finally {
    speedTesting.value = false;
  }
}

/** 测速结果排序：可用优先，速度降序，速度相同比延迟 */
const sortedSpeedResults = computed(() => {
  const list = [...(speedResults.value ?? [])];
  list.sort((a, b) => {
    if (a.ok !== b.ok) return a.ok ? -1 : 1;
    if ((b.speed_bps || 0) !== (a.speed_bps || 0)) return (b.speed_bps || 0) - (a.speed_bps || 0);
    return (a.ttfb_ms || 0) - (b.ttfb_ms || 0);
  });
  return list;
});

/** 速度最快的可用源（打「最快」标记） */
const fastestSpeedUrl = computed(() => {
  const first = sortedSpeedResults.value.find((r) => r.ok);
  return first?.url ?? '';
});

function hostOf(url) {
  return (url || '').replace(/^oci\+/, '').replace(/^https?:\/\//, '').split('/')[0];
}

function fmtSpeed(bps) {
  if (!bps || bps <= 0) return '';
  if (bps >= 1024 * 1024) return `${(bps / 1024 / 1024).toFixed(1)} MB/s`;
  return `${Math.round(bps / 1024)} KB/s`;
}

function fmtSavedAt() {
  if (!speedSavedAt.value) return '';
  const mins = Math.max(1, Math.round((Date.now() - speedSavedAt.value) / 60000));
  return `（测于 ${mins} 分钟前，2 小时内有效）`;
}

/** 取某地址的测速结果（同名源共用同一条结果） */
function speedResultFor(url) {
  return speedResults.value?.find((r) => r.url === url) ?? null;
}

async function loadRemotes() {
  loading.value = true;
  try {
    const data = await fetchRemotes();
    remotes.value = data.remotes ?? [];
  } catch (e) {
    console.error('加载远程仓库列表失败', e);
    snackbar({ message: friendlyErrorMessage(e, '加载远程仓库列表失败'), placement: 'bottom' });
    remotes.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadRemotes();
  loadCachedSpeedTest();
  fetchVersion()
    .then((v) => { runtimePrivileged.value = !!v?.privileged; })
    .catch(() => { runtimePrivileged.value = false; });
});

function openAddDialog() {
  newName.value = '';
  newUrl.value = '';
  noGpgVerify.value = false;
  newScope.value = '';  // 默认
  addDialog.value = true;
}

/** 同名源已存在时，添加按钮变为「切换地址」（镜像预设场景） */
const addButtonText = computed(() =>
  newName.value.trim() && remotes.value.some((r) => r.name === newName.value.trim())
    ? '切换地址'
    : '添加',
);

async function doAdd() {
  if (!newName.value.trim() || !newUrl.value.trim()) return;
  adding.value = true;
  const name = newName.value.trim();
  const exists = remotes.value.some((r) => r.name === name);
  // 系统级源地址切换 + 服务非 root：需要提权密码（与卸载/安装同套流程）
  if (exists && newScope.value === 'system' && !runtimePrivileged.value) {
    switchPwd.value = '';
    switchPwdError.value = '';
    switchPwdOpen.value = true;
    adding.value = false;
    return;
  }
  try {
    if (exists) {
      // 同名源已存在（镜像预设场景）：切换其仓库地址，保留原 GPG/范围配置
      await modifyRemote({
        name,
        url: newUrl.value.trim(),
        no_gpg_verify: noGpgVerify.value,
        scope: getScope(name) ?? undefined,
      });
      snackbar({ message: `已将 ${name} 的仓库地址切换为 ${newUrl.value.trim()}`, placement: 'bottom' });
    } else {
      await addRemote({
        name,
        url: newUrl.value.trim(),
        no_gpg_verify: noGpgVerify.value,
        scope: newScope.value || undefined,
      });
    }
    await loadRemotes();
    addDialog.value = false;
  } catch (e) {
    console.error('保存远程仓库失败', e);
    snackbar({ message: friendlyErrorMessage(e, exists ? '切换仓库地址失败' : '添加远程仓库失败'), placement: 'bottom' });
  } finally {
    adding.value = false;
  }
}

/** 切换地址密码确认：先验证密码，再执行系统级 modify（带密码提权） */
async function confirmSwitch() {
  if (switchVerifying.value || !switchPwd.value) return;
  switchVerifying.value = true;
  switchPwdError.value = '';
  try {
    await verifyElevation(switchPwd.value);
    const password = switchPwd.value;
    switchPwdOpen.value = false;
    adding.value = true;
    try {
      await modifyRemote({
        name: newName.value.trim(),
        url: newUrl.value.trim(),
        no_gpg_verify: noGpgVerify.value,
        scope: newScope.value || undefined,
        password,
      });
      snackbar({ message: `已将 ${newName.value.trim()} 切换为 ${newUrl.value.trim()}`, placement: 'bottom' });
      await loadRemotes();
      addDialog.value = false;
    } catch (e) {
      snackbar({ message: friendlyErrorMessage(e, '切换仓库地址失败'), placement: 'bottom' });
    } finally {
      adding.value = false;
    }
  } catch (e) {
    switchPwdError.value = e?.message || '密码错误或无法提权';
  } finally {
    switchVerifying.value = false;
    switchPwd.value = '';
  }
}

function promptDelete(name) {
  confirmDelete.value = name;
}

function cancelDelete() {
  confirmDelete.value = null;
}

function openEditDialog(remote) {
  editTarget.value = remote;
  editName.value = remote.name || '';
  editUrl.value = remote.url || '';
  editNoGpgVerify.value = false;
  editScope.value = '';  // 默认
  editDialog.value = true;
}

async function doEdit() {
  if (!editName.value.trim() || !editUrl.value.trim()) return;
  editing.value = true;
  const oldName = editTarget.value.name;
  try {
    // 使用后端 modify 端点直接修改
    // 注意：后端 modify 只按 name 定位远程仓库、不支持改名，
    // name 必须传原名，否则改 URL 会作用到不存在的仓库
    await modifyRemote({
      name: oldName,
      url: editUrl.value.trim(),
      no_gpg_verify: editNoGpgVerify.value,
      scope: editScope.value || undefined,
    });
    await loadRemotes();
    editDialog.value = false;
    editTarget.value = null;
  } catch (e) {
    console.error('编辑远程仓库失败', e);
    snackbar({ message: friendlyErrorMessage(e, '编辑远程仓库失败'), placement: 'bottom' });
  } finally {
    editing.value = false;
  }
}
</script>

<template>
  <div class="app-page">
    <!-- 操作栏 -->
    <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">
      <h2 class="h5 mb-0">远程仓库 ({{ remotes.length }})</h2>
      <div class="btn-group">
        <button type="button" class="btn btn-success" @click="loadRemotes">
          <i class="bi bi-arrow-clockwise me-1" :class="{ spinning: loading }" aria-hidden="true"></i>
          刷新
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="speedTesting"
          @click="doSpeedTest"
        >
          <i class="bi bi-speedometer2 me-1" :class="{ spinning: speedTesting }" aria-hidden="true"></i>
          {{ speedTesting ? '测速中…' : '测速' }}
        </button>
        <button type="button" class="btn btn-primary" @click="openAddDialog">
          <i class="bi bi-plus-lg me-1" aria-hidden="true"></i>
          添加仓库
        </button>
      </div>
    </div>

    <!-- 加载中：骨架屏占位，保持与列表一致的高度 -->
    <AppListSkeleton v-if="loading" :count="3" />

    <!-- 空状态 -->
    <div v-else-if="remotes.length === 0" class="empty-state text-center py-5 text-body-secondary">
      <i class="bi bi-link-45deg d-block mb-2 fs-1 opacity-50" aria-hidden="true"></i>
      <p class="mb-1">暂无远程仓库</p>
      <p class="small opacity-75 mb-0">添加 Flatpak 远程仓库后可搜索和安装应用</p>
    </div>

    <!-- 远程仓库列表 -->
    <div v-else class="d-flex flex-column gap-2 app-remote-list">
      <div
        v-for="remote in remotes"
        :key="remote.name"
        class="card"
      >
        <div class="card-body d-flex justify-content-between align-items-center gap-3">
          <div class="d-flex flex-column gap-1 flex-grow-1 overflow-hidden">
            <div class="d-flex align-items-center gap-1 fw-medium">
              <i class="bi bi-link-45deg fs-5" aria-hidden="true"></i>
              {{ remote.name }}
            </div>
            <div class="small text-body-secondary font-monospace text-break">{{ remote.url }}</div>
            <div class="d-flex flex-wrap gap-1 mt-1">
              <template v-if="remote.options.includes('system')">
                <span class="badge text-success bg-success-subtle">system</span>
              </template>
              <template v-else-if="remote.options.includes('user')">
                <span class="badge text-primary bg-primary-subtle">user</span>
              </template>
              <span v-if="remote.collection_id" class="badge text-body-secondary bg-body-tertiary">{{ remote.collection_id }}</span>
              <span class="badge text-body-secondary bg-body-tertiary">{{ remote.options.replace(/system|user/g, '').trim() }}</span>
              <!-- 测速结果徽章（同名源共用同一条结果；结果缓存 2 小时） -->
              <template v-if="speedResultFor(remote.url)">
                <template v-if="speedResultFor(remote.url).ok">
                  <span v-if="remote.url === fastestSpeedUrl" class="badge text-success bg-success-subtle" title="当前可达的最优源">
                    <i class="bi bi-trophy me-1" aria-hidden="true"></i>最快
                  </span>
                  <span class="badge text-info bg-info-subtle">延迟 {{ speedResultFor(remote.url).ttfb_ms }} ms</span>
                  <span v-if="speedResultFor(remote.url).ping_ms" class="badge text-body-secondary bg-body-tertiary" title="ICMP 平均延迟">
                    <i class="bi bi-wifi me-1" aria-hidden="true"></i>{{ speedResultFor(remote.url).ping_ms }} ms
                  </span>
                  <span v-if="speedResultFor(remote.url).speed_bps" class="badge text-success bg-success-subtle" :title="`下载测速（${Math.round(speedResultFor(remote.url).bytes / 1024)} KB 样本）`">
                    {{ fmtSpeed(speedResultFor(remote.url).speed_bps) }}
                  </span>
                  <span v-else class="badge text-body-secondary bg-body-tertiary">仅延迟</span>
                </template>
                <span
                  v-else
                  class="badge text-danger bg-danger-subtle"
                  :title="speedResultFor(remote.url).error || '不可达'"
                >不可达</span>
              </template>
              <span v-else-if="speedTesting" class="badge text-body-secondary bg-body-tertiary">
                <i class="bi bi-speedometer2 me-1" aria-hidden="true"></i>测速中…
              </span>
            </div>
          </div>
          <div class="d-flex flex-shrink-0">
            <div v-if="confirmDelete === remote.name" class="btn-group">
              <button
                type="button"
                class="btn btn-danger app-action-btn"
                :disabled="deleting"
                @click="doDelete(remote.name)"
              >
                <span v-if="deleting" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                <i v-else class="bi bi-trash me-1" aria-hidden="true"></i>删除
              </button>
              <button type="button" class="btn btn-secondary app-action-btn" @click="cancelDelete">
                <i class="bi bi-x-lg me-1" aria-hidden="true"></i>取消
              </button>
            </div>
            <div v-else class="btn-group">
              <button
                type="button"
                class="btn btn-primary app-action-btn"
                @click="openEditDialog(remote)"
              >
                <i class="bi bi-pencil me-1" aria-hidden="true"></i>
                编辑
              </button>
              <button
                type="button"
                class="btn btn-danger app-action-btn"
                @click="promptDelete(remote.name)"
              >
                <i class="bi bi-trash me-1" aria-hidden="true"></i>
                删除
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 添加仓库对话框 -->
    <AppModal v-model="addDialog" headline="添加远程仓库" icon="bi-plus-lg" size="modal-md">
      <div class="d-flex flex-column gap-3">
        <!-- 预设推荐：点击填入名称与地址 -->
        <div>
          <label class="form-label">推荐仓库</label>
          <div class="d-flex flex-wrap gap-2">
            <button
              v-for="preset in REMOTE_PRESETS"
              :key="preset.label"
              type="button"
              class="preset-chip btn btn-sm"
              :class="presetAdded(preset) ? 'btn-secondary text-body-secondary' : 'btn-primary'"
              :title="`${preset.desc}${presetAdded(preset) ? '（同名仓库已存在）' : ''}`"
              @click="applyPreset(preset)"
            >
              <i v-if="presetAdded(preset)" class="bi bi-check-lg me-1" aria-hidden="true"></i>
              {{ preset.label }}
            </button>
          </div>
          <p class="form-text mb-0">点击推荐仓库自动填入下方名称与地址，可再修改。</p>
        </div>

        <div>
          <label class="form-label" for="add-remote-name">仓库名称</label>
          <input
            id="add-remote-name"
            v-model="newName"
            type="text"
            class="form-control"
            placeholder="例如：flathub"
          />
        </div>
        <div>
          <label class="form-label" for="add-remote-url">仓库 URL</label>
          <input
            id="add-remote-url"
            v-model="newUrl"
            type="text"
            class="form-control"
            placeholder="例如：https://dl.flathub.org/repo/"
          />
        </div>
        <div class="form-check">
          <input
            id="add-no-gpg-verify"
            v-model="noGpgVerify"
            type="checkbox"
            class="form-check-input"
          />
          <label class="form-check-label" for="add-no-gpg-verify">
            跳过 GPG 验证 (no-gpg-verify)
          </label>
        </div>
        <div class="scope-selector">
          <label class="form-label">安装范围</label>
          <div class="form-check">
            <input
              id="add-scope-default"
              v-model="newScope"
              type="radio"
              name="add-scope"
              class="form-check-input"
              value=""
            />
            <label class="form-check-label" for="add-scope-default">默认</label>
          </div>
          <div class="form-check">
            <input
              id="add-scope-user"
              v-model="newScope"
              type="radio"
              name="add-scope"
              class="form-check-input"
              value="user"
            />
            <label class="form-check-label" for="add-scope-user">用户级 (--user)</label>
          </div>
          <div class="form-check">
            <input
              id="add-scope-system"
              v-model="newScope"
              type="radio"
              name="add-scope"
              class="form-check-input"
              value="system"
            />
            <label class="form-check-label" for="add-scope-system">系统级 (--system)</label>
          </div>
        </div>
      </div>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="addDialog = false">取消</button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="adding || !newName.trim() || !newUrl.trim()"
            @click="doAdd"
          >
            <span v-if="adding" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
            {{ addButtonText }}
          </button>
      </template>
    </AppModal>

    <!-- 切换地址提权密码 -->
    <AppModal
      v-model="switchPwdOpen"
      headline="切换系统源地址需要提权"
      icon="bi-shield-lock"
      size="modal-md"
    >
      <p class="text-body-secondary small mb-2">
        修改系统级仓库地址需要验证本机用户密码（sudo），密码仅在本次操作中使用，不会被保存。
      </p>
      <input
        v-model="switchPwd"
        type="password"
        class="form-control"
        :disabled="switchVerifying"
        autocomplete="current-password"
        placeholder="输入本机用户密码"
        aria-label="本机用户密码"
        @keyup.enter="confirmSwitch"
      />
      <div v-if="switchPwdError" class="text-danger small mt-2" role="alert">{{ switchPwdError }}</div>

      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="switchVerifying" @click="switchPwdOpen = false">
          取消
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="switchVerifying || !switchPwd"
          @click="confirmSwitch"
        >
          <span v-if="switchVerifying" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
          确认切换
        </button>
      </template>
    </AppModal>

    <!-- 编辑仓库对话框 -->
    <AppModal
      v-model="editDialog"
      headline="编辑远程仓库"
      icon="bi-pencil"
      @close="editTarget = null"
    >
      <div class="d-flex flex-column gap-3">
        <div>
          <label class="form-label" for="edit-remote-name">仓库名称</label>
          <input
            id="edit-remote-name"
            v-model="editName"
            type="text"
            class="form-control"
            placeholder="例如：flathub"
          />
        </div>
        <div>
          <label class="form-label" for="edit-remote-url">仓库 URL</label>
          <input
            id="edit-remote-url"
            v-model="editUrl"
            type="text"
            class="form-control"
            placeholder="例如：https://dl.flathub.org/repo/"
          />
        </div>
        <div class="form-check">
          <input
            id="edit-no-gpg-verify"
            v-model="editNoGpgVerify"
            type="checkbox"
            class="form-check-input"
          />
          <label class="form-check-label" for="edit-no-gpg-verify">
            跳过 GPG 验证 (no-gpg-verify)
          </label>
        </div>
        <div class="scope-selector">
          <label class="form-label">安装范围</label>
          <div class="form-check">
            <input
              id="edit-scope-default"
              v-model="editScope"
              type="radio"
              name="edit-scope"
              class="form-check-input"
              value=""
            />
            <label class="form-check-label" for="edit-scope-default">不修改</label>
          </div>
          <div class="form-check">
            <input
              id="edit-scope-user"
              v-model="editScope"
              type="radio"
              name="edit-scope"
              class="form-check-input"
              value="user"
            />
            <label class="form-check-label" for="edit-scope-user">用户级 (--user)</label>
          </div>
          <div class="form-check">
            <input
              id="edit-scope-system"
              v-model="editScope"
              type="radio"
              name="edit-scope"
              class="form-check-input"
              value="system"
            />
            <label class="form-check-label" for="edit-scope-system">系统级 (--system)</label>
          </div>
        </div>
      </div>

      <template #footer>
        <button
          type="button"
          class="btn btn-secondary"
          @click="editDialog = false; editTarget = null"
        >
          取消
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="editing || !editName.trim() || !editUrl.trim()"
          @click="doEdit"
        >
          <span v-if="editing" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
          保存
        </button>
      </template>
    </AppModal>

    <!-- 强制删除确认对话框（源下有已安装应用时弹出） -->
    <AppModal
      :model-value="!!forceConfirm"
      :headline="`删除远程仓库「${forceConfirm?.name ?? ''}」`"
      icon="bi-exclamation-triangle"
      size="modal-md"
      scrollable
      @close="cancelForceDelete"
    >
      <template v-if="forceConfirm">
        <p class="mb-3">
          该源下有 <strong>{{ forceConfirm.apps.length }}</strong> 个已安装应用，
          删除源后这些应用将无法从该源更新（应用本身仍可使用）。请确认是否强制删除？
        </p>
        <div class="d-flex flex-wrap gap-2">
          <span
            v-for="app in forceConfirm.apps"
            :key="app"
            class="badge text-body-secondary bg-body-tertiary font-monospace"
          >
            {{ app }}
          </span>
        </div>
      </template>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="cancelForceDelete">取消</button>
        <button
          type="button"
          class="btn btn-danger"
          :disabled="forceDeleting"
          @click="doForceDelete"
        >
          <span v-if="forceDeleting" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
          确认强制删除
        </button>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
/* 列表卡片：对齐 AppCard 观感（无边框、圆角、常驻阴影） */
.app-remote-list .card {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

/* 卡片操作/确认按钮：与应用页操作组同高（2.25rem），带图标与文字 */
.app-action-btn {
  display: inline-flex;
  align-items: center;
  height: 2.25rem;
  padding: 0 0.625rem;
}

/* 预设推荐 chip：与表单风格一致的轻量按钮 */
.preset-chip {
  border-radius: 50rem;
}

/* 已添加的预设：降低存在感，悬浮提示里说明原因 */
.preset-chip:disabled {
  cursor: default;
}

/* 移动端：头部按钮组等宽铺满，卡片按钮组换行到卡片底部居中，文字信息保持同一行 */
@media (max-width: 767.98px) {
  /* 头部：标题独占一行，刷新按钮组落到第二行 */
  .app-page > .d-flex.justify-content-between > .btn-group {
    width: 100%;
  }

  /* 卡片：只有按钮组换行，名称/地址等文本区留在首行收缩 */
  .app-remote-list .card .card-body {
    flex-wrap: wrap;
  }

  .app-remote-list .card .flex-grow-1.overflow-hidden {
    flex: 1 1 0%;
    min-width: 0;
  }

  .app-remote-list .card .d-flex.flex-shrink-0 {
    width: 100%;
    justify-content: center;
  }
}
</style>
