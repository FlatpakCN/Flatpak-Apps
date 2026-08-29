<script setup>
import { ref, onMounted } from 'vue';
import { snackbar } from 'mdui/functions/snackbar.js';
import '@mdui/icons/link.js';
import '@mdui/icons/link-off.js';
import '@mdui/icons/add.js';
import '@mdui/icons/delete.js';
import '@mdui/icons/edit.js';
import '@mdui/icons/check.js';
import '@mdui/icons/refresh.js';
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
  <div class="manage-remotes">
    <!-- 操作栏 -->
    <div class="remotes-header">
      <h2>远程仓库 ({{ remotes.length }})</h2>
      <div class="header-actions">
        <mdui-button variant="outlined" @click="loadRemotes">
          <mdui-icon-refresh slot="icon"></mdui-icon-refresh>
          刷新
        </mdui-button>
        <mdui-button variant="tonal" @click="openAddDialog">
          <mdui-icon-add slot="icon"></mdui-icon-add>
          添加仓库
        </mdui-button>
      </div>
    </div>

    <!-- 加载中 -->
    <div v-if="loading" class="loading-state">
      <mdui-linear-progress></mdui-linear-progress>
    </div>

    <!-- 空状态 -->
    <div v-else-if="remotes.length === 0" class="empty-state">
      <mdui-icon-link-off class="empty-icon"></mdui-icon-link-off>
      <p>暂无远程仓库</p>
      <p class="empty-hint">添加 Flatpak 远程仓库后可搜索和安装应用</p>
    </div>

    <!-- 远程仓库列表 -->
    <div v-else class="remotes-list">
      <mdui-card
        v-for="remote in remotes"
        :key="remote.name"
        variant="elevated"
        class="remote-card"
        clickable
      >
        <div class="remote-card-content">
          <div class="remote-info">
            <div class="remote-name">
              <mdui-icon-link class="remote-icon"></mdui-icon-link>
              {{ remote.name }}
            </div>
            <div class="remote-url">{{ remote.url }}</div>
            <div class="remote-meta">
              <template v-if="remote.options.includes('system')">
                <span class="meta-tag scope-system">system</span>
              </template>
              <template v-else-if="remote.options.includes('user')">
                <span class="meta-tag scope-user">user</span>
              </template>
              <span v-if="remote.collection_id" class="meta-tag">{{ remote.collection_id }}</span>
              <span class="meta-tag">{{ remote.options.replace(/system|user/g, '').trim() }}</span>
            </div>
          </div>
          <div class="remote-actions">
            <template v-if="confirmDelete === remote.name">
              <mdui-button variant="text" @click="cancelDelete">取消</mdui-button>
              <mdui-button
                variant="text"
                color="error"
                :loading="deleting"
                @click="doDelete(remote.name)"
              >
                确认删除
              </mdui-button>
            </template>
            <template v-else>
              <mdui-button
                variant="text"
                @click="openEditDialog(remote)"
              >
                <mdui-icon-edit slot="icon"></mdui-icon-edit>
                编辑
              </mdui-button>
              <mdui-button
                variant="text"
                color="error"
                @click="promptDelete(remote.name)"
              >
                <mdui-icon-delete slot="icon"></mdui-icon-delete>
                删除
              </mdui-button>
            </template>
          </div>
        </div>
      </mdui-card>
    </div>

    <!-- 添加仓库对话框 -->
    <mdui-dialog v-if="addDialog" open @close="addDialog = false">
      <div class="dialog-content">
        <h3>添加远程仓库</h3>
        <mdui-text-field
          v-model="newName"
          variant="filled"
          label="仓库名称"
          placeholder="例如：flathub"
          class="dialog-field"
        ></mdui-text-field>
        <mdui-text-field
          v-model="newUrl"
          variant="filled"
          label="仓库 URL"
          placeholder="例如：https://dl.flathub.org/repo/"
          class="dialog-field"
        ></mdui-text-field>
        <mdui-checkbox v-model="noGpgVerify">
          跳过 GPG 验证 (no-gpg-verify)
        </mdui-checkbox>
        <div class="scope-selector">
          <label class="scope-label">安装范围</label>
          <mdui-radio-group v-model="newScope">
            <mdui-radio value="">默认</mdui-radio>
            <mdui-radio value="user">用户级 (--user)</mdui-radio>
            <mdui-radio value="system">系统级 (--system)</mdui-radio>
          </mdui-radio-group>
        </div>
      </div>
      <div class="dialog-actions">
        <mdui-button @click="addDialog = false">取消</mdui-button>
        <mdui-button
          variant="tonal"
          :loading="adding"
          :disabled="!newName.trim() || !newUrl.trim()"
          @click="doAdd"
        >
          添加
        </mdui-button>
      </div>
    </mdui-dialog>

    <!-- 编辑仓库对话框 -->
    <mdui-dialog v-if="editDialog" open @close="editDialog = false; editTarget = null">
      <div class="dialog-content">
        <h3>编辑远程仓库</h3>
        <mdui-text-field
          v-model="editName"
          variant="filled"
          label="仓库名称"
          placeholder="例如：flathub"
          class="dialog-field"
        ></mdui-text-field>
        <mdui-text-field
          v-model="editUrl"
          variant="filled"
          label="仓库 URL"
          placeholder="例如：https://dl.flathub.org/repo/"
          class="dialog-field"
        ></mdui-text-field>
        <mdui-checkbox v-model="editNoGpgVerify">
          跳过 GPG 验证 (no-gpg-verify)
        </mdui-checkbox>
        <div class="scope-selector">
          <label class="scope-label">安装范围</label>
          <mdui-radio-group v-model="editScope">
            <mdui-radio value="">不修改</mdui-radio>
            <mdui-radio value="user">用户级 (--user)</mdui-radio>
            <mdui-radio value="system">系统级 (--system)</mdui-radio>
          </mdui-radio-group>
        </div>
      </div>
      <div class="dialog-actions">
        <mdui-button @click="editDialog = false; editTarget = null">取消</mdui-button>
        <mdui-button
          variant="tonal"
          :loading="editing"
          :disabled="!editName.trim() || !editUrl.trim()"
          @click="doEdit"
        >
          保存
        </mdui-button>
      </div>
    </mdui-dialog>

    <!-- 强制删除确认对话框（源下有已安装应用时弹出） -->
    <mdui-dialog v-if="forceConfirm" open @close="cancelForceDelete">
      <div class="dialog-content">
        <h3>删除远程仓库「{{ forceConfirm.name }}」</h3>
        <p class="force-delete-warn">
          该源下有 <strong>{{ forceConfirm.apps.length }}</strong> 个已安装应用，
          删除源后这些应用将无法从该源更新（应用本身仍可使用）。请确认是否强制删除？
        </p>
        <div class="installed-apps-list">
          <mdui-chip
            v-for="app in forceConfirm.apps"
            :key="app"
            variant="assist"
          >
            {{ app }}
          </mdui-chip>
        </div>
      </div>
      <div class="dialog-actions">
        <mdui-button @click="cancelForceDelete">取消</mdui-button>
        <mdui-button
          variant="filled"
          color="error"
          :loading="forceDeleting"
          @click="doForceDelete"
        >
          确认强制删除
        </mdui-button>
      </div>
    </mdui-dialog>
  </div>
</template>

<style scoped>
.manage-remotes {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.remotes-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.remotes-header h2 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 500;
}

.header-actions {
  display: flex;
  gap: 8px;
}

.loading-state {
  padding: 16px 0;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 0;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.empty-icon {
  font-size: 48px;
  opacity: 0.4;
}

.empty-hint {
  font-size: 0.85rem;
  opacity: 0.7;
}

.remotes-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.remote-card {
  padding: 16px;
}

.remote-card-content {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.remote-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.remote-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 1rem;
  font-weight: 500;
}

.remote-icon {
  font-size: 20px;
}

.remote-url {
  font-size: 0.8rem;
  color: var(--mdui-color-on-surface-variant, #49454f);
  font-family: monospace;
}

.remote-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.meta-tag {
  font-size: 0.7rem;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--mdui-color-surface-container-high, #ece6f0);
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.scope-system {
  background: #e8f5e9;
  color: #2e7d32;
}

.scope-user {
  background: #e3f2fd;
  color: #1565c0;
}

.scope-selector {
  margin-top: 12px;
}

.scope-label {
  display: block;
  font-size: 0.85rem;
  font-weight: 500;
  margin-bottom: 4px;
  color: var(--mdui-color-on-surface-variant, #49454f);
}

.remote-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.dialog-content {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dialog-content h3 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 500;
}

.dialog-field {
  width: 100%;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 8px 16px 16px;
}
</style>
