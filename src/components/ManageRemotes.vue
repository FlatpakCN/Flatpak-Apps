<script setup>
import { ref, onMounted } from 'vue';
import '@mdui/icons/link.js';
import '@mdui/icons/link-off.js';
import '@mdui/icons/add.js';
import '@mdui/icons/delete.js';
import '@mdui/icons/refresh.js';
import { fetchRemotes, addRemote, deleteRemote } from '../services/runtimeApi.js';

const remotes = ref([]);
const loading = ref(false);
const error = ref('');

// 添加仓库对话框
const addDialog = ref(false);
const newName = ref('');
const newUrl = ref('');
const noGpgVerify = ref(false);
const adding = ref(false);

// 删除确认
const confirmDelete = ref(null);
const deleting = ref(false);

async function loadRemotes() {
  loading.value = true;
  error.value = '';
  try {
    const data = await fetchRemotes();
    remotes.value = data.remotes ?? [];
  } catch (e) {
    error.value = e.message || '加载远程仓库列表失败';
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
  addDialog.value = true;
}

async function doAdd() {
  if (!newName.value.trim() || !newUrl.value.trim()) return;
  adding.value = true;
  error.value = '';
  try {
    await addRemote({
      name: newName.value.trim(),
      url: newUrl.value.trim(),
      no_gpg_verify: noGpgVerify.value,
    });
    await loadRemotes();
    addDialog.value = false;
  } catch (e) {
    error.value = e.message || '添加远程仓库失败';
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

async function doDelete(name) {
  deleting.value = true;
  error.value = '';
  try {
    await deleteRemote(name);
    await loadRemotes();
    confirmDelete.value = null;
  } catch (e) {
    error.value = e.message || '删除远程仓库失败';
  } finally {
    deleting.value = false;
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

    <!-- 错误提示 -->
    <mdui-card v-if="error" variant="elevated" class="error-card">
      <p>{{ error }}</p>
    </mdui-card>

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
      >
        <div class="remote-card-content">
          <div class="remote-info">
            <div class="remote-name">
              <mdui-icon-link class="remote-icon"></mdui-icon-link>
              {{ remote.name }}
            </div>
            <div class="remote-url">{{ remote.url }}</div>
            <div class="remote-meta">
              <span v-if="remote.collection_id" class="meta-tag">{{ remote.collection_id }}</span>
              <span class="meta-tag">{{ remote.options }}</span>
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

.error-card {
  padding: 12px 16px;
  background: var(--mdui-color-error-container, #f9dedc);
}

.error-card p {
  margin: 0;
  color: var(--mdui-color-on-error-container, #410e0b);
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
