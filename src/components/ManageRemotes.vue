<script setup>
import { ref, onMounted } from 'vue';
import { snackbar } from '../services/toast.js';
import AppModal from './AppModal.vue';
import AppListSkeleton from './AppListSkeleton.vue';
import { fetchRemotes, addRemote, deleteRemote, modifyRemote } from '../services/runtimeApi.js';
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
 * Fedora 为 OCI 源，无需 GPG。镜像源名称保持 flathub，应用元数据才能跟随。
 */
const REMOTE_PRESETS = [
  { name: 'flathub', url: 'https://dl.flathub.org/repo/flathub.flatpakrepo', label: 'Flathub 官方', desc: 'Linux 应用商店事实标准，应用最全' },
  { name: 'flathub', url: 'https://mirror.sjtu.edu.cn/flathub/flathub.flatpakrepo', label: 'Flathub 上交镜像', desc: '国内直连速度快，内容与官方同步' },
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

onMounted(loadRemotes);

function openAddDialog() {
  newName.value = '';
  newUrl.value = '';
  noGpgVerify.value = false;
  newScope.value = '';  // 默认
  addDialog.value = true;
}

async function doAdd() {
  if (!newName.value.trim() || !newUrl.value.trim()) return;
  adding.value = true;
  try {
    await addRemote({
      name: newName.value.trim(),
      url: newUrl.value.trim(),
      no_gpg_verify: noGpgVerify.value,
      scope: newScope.value || undefined,
    });
    await loadRemotes();
    addDialog.value = false;
  } catch (e) {
    console.error('添加远程仓库失败', e);
    snackbar({ message: friendlyErrorMessage(e, '添加远程仓库失败'), placement: 'bottom' });
  } finally {
    adding.value = false;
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
    await modifyRemote({
      name: oldName,
      url: editName.value !== oldName ? editUrl.value.trim() : editUrl.value.trim(),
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
        <div class="card-body d-flex justify-content-between align-items-start gap-3">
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
    <AppModal v-model="addDialog" headline="添加远程仓库" icon="bi-plus-lg" size="modal-lg">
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
          添加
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
      size="modal-lg"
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
</style>
