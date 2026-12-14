<script setup>
/**
 * 应用权限面板（参考 Flatseal）
 *
 * 展示应用的沙箱权限（打包基线 + override 覆盖合并后的有效权限），
 * 支持切换常用访问开关（socket），修改走 flatpak override 立即生效（应用重启后应用），
 * 支持一键重置恢复打包默认权限。
 */
import { ref, computed, onMounted } from 'vue';
import { fetchPermissions, resetPermissions, setPermissionOverride } from '../services/runtimeApi.js';
import { snackbar } from '../services/toast.js';
import { friendlyErrorMessage } from '../services/errorText.js';
import AppIcon from './AppIcon.vue';

const props = defineProps({
  appId: { type: String, required: true },
  /** 应用的安装范围（列表中的 installation）：用户级独装的应用必须按 user 查询 */
  scope: { type: String, default: 'system' },
});

const loading = ref(true);
const perms = ref(null);
const saving = ref(false);
/** 读取失败时的可读说明（如应用已卸载，不作为致命错误弹提示） */
const loadError = ref('');

/** 规范化查询范围，仅接受 user/system */
function permScope() {
  return props.scope === 'user' ? 'user' : 'system';
}

/**
 * 有效权限 = 打包基线与 override 合并后的最终状态。
 * override 中以「!」开头的项（如 !x11）表示收回，会从有效列表剔除。
 */
const effective = computed(() => {
  if (!perms.value) return null;
  const b = perms.value.base, o = perms.value.overrides;
  const merge = (baseArr, ovArr) => {
    const revoke = new Set((ovArr ?? []).filter((x) => x.startsWith('!')).map((x) => x.slice(1)));
    const grant = new Set((ovArr ?? []).filter((x) => !x.startsWith('!')));
    return [...new Set([...(baseArr ?? []), ...grant])].filter((x) => !revoke.has(x));
  };
  return {
    shared: merge(b.shared, o.shared),
    sockets: merge(b.sockets, o.sockets),
    devices: merge(b.devices, o.devices),
    features: merge(b.features, o.features),
    filesystems: merge(b.filesystems, o.filesystems),
    persistent: union(b.persistent, o.persistent),
    session_bus: { ...(b.session_bus ?? {}), ...(o.session_bus ?? {}) },
    system_bus: { ...(b.system_bus ?? {}), ...(o.system_bus ?? {}) },
    env: { ...(perms.value.env ?? {}) },
  };
});

const union = (a, c) => [...new Set([...(a ?? []), ...(c ?? [])])];

/** 明细区行（分类 → 值列表） */
const permRows = computed(() => {
  const e = effective.value;
  if (!e) return {};
  return {
    共享: e.shared,
    套接字: e.sockets,
    设备: e.devices,
    功能: e.features,
    文件系统: e.filesystems,
    持久化: e.persistent,
    会话总线: Object.entries(e.session_bus).map(([k, v]) => `${k} (${v})`),
    系统总线: Object.entries(e.system_bus).map(([k, v]) => `${k} (${v})`),
    环境变量: Object.entries(e.env).map(([k, v]) => `${k}=${v}`),
  };
});

const has = (arr, key) => arr?.includes(key) ?? false;

/** 是否存在 override（用于高亮「重置权限」按钮）：overrides 任一分类非空即为 dirty */
const dirty = computed(() => {
  const o = perms.value?.overrides;
  if (!o) return false;
  return ['shared', 'sockets', 'devices', 'features', 'filesystems', 'persistent'].some((k) => (o[k] ?? []).length > 0)
    || Object.keys(o.session_bus ?? {}).length > 0
    || Object.keys(o.system_bus ?? {}).length > 0;
});

/** 常用 socket 开关（与应用体验最相关的访问权限） */
const SOCKET_TOGGLES = [
  { key: 'x11', label: 'X11 窗口' },
  { key: 'wayland', label: 'Wayland 窗口' },
  { key: 'pulseaudio', label: '声音' },
  { key: 'session-bus', label: '会话总线' },
  { key: 'pcsc', label: '智能卡' },
  { key: 'cups', label: '打印' },
];

async function load() {
  // 首次加载显示骨架屏；已有数据时（刷新/切换后重载）就地更新，避免整块闪烁
  const silent = !!perms.value;
  if (!silent) loading.value = true;
  try {
    const data = await fetchPermissions(props.appId, permScope());
    loadError.value = '';
    if (silent) {
      // 就地更新字段，Vue 复用已有 DOM，不触发重渲染闪烁
      Object.assign(perms.value, data);
    } else {
      perms.value = data;
    }
  } catch (e) {
    perms.value = null;
    if (e?.code === 404) {
      // 未安装（列表过期/已在别处卸载）：展示提示即可，不弹错误提示
      loadError.value = '该应用当前未安装（可能已被卸载），无法读取权限。';
    } else {
      loadError.value = '';
      snackbar({ message: friendlyErrorMessage(e, '读取权限失败'), placement: 'bottom' });
    }
  } finally {
    loading.value = false;
  }
}

/** 切换 socket 权限：当前允许 → 撤销 override 收回；未允许 → override 放开 */
async function toggleSocket(s) {
  if (saving.value) return;
  saving.value = true;
  try {
    const params = { app_id: props.appId, scope: permScope() };
    if (has(effective.value.sockets, s)) params.nosocket = s;
    else params.socket = s;
    await setPermissionOverride(params);
    snackbar({ message: `已${has(effective.value.sockets, s) ? '收回' : '开放'} ${s}（应用重启后生效）`, placement: 'bottom' });
    await load();
  } catch (e) {
    snackbar({ message: friendlyErrorMessage(e, '修改权限失败'), placement: 'bottom' });
  } finally {
    saving.value = false;
  }
}

/** 一键重置：恢复打包默认权限 */
async function doReset() {
  if (saving.value) return;
  saving.value = true;
  try {
    await resetPermissions(props.appId, permScope());
    snackbar({ message: '权限已重置为打包默认', placement: 'bottom' });
    await load();
  } catch (e) {
    snackbar({ message: friendlyErrorMessage(e, '重置失败'), placement: 'bottom' });
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="perm-panel d-flex flex-column gap-3">
    <div v-if="loading" class="text-center py-4">
      <div class="spinner-border text-primary" role="status">
        <span class="visually-hidden">加载中...</span>
      </div>
    </div>

    <p v-else-if="!perms" class="text-body-secondary small mb-0">{{ loadError || '无法读取权限信息。' }}</p>

    <template v-else>
      <!-- 工具行 -->
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
        <span class="small text-body-secondary">
          修改立即写入 override，应用重启后生效；重置可恢复打包默认权限。
        </span>
        <button
          type="button"
          class="btn btn-sm"
          :class="dirty ? 'btn-warning' : 'btn-outline-secondary'"
          :disabled="saving"
          title="清除全部 override，恢复应用打包时的默认权限"
          @click="doReset"
        >
          <AppIcon name="arrow-counterclockwise" class="me-1" aria-hidden="true" />重置权限
        </button>
      </div>

      <!-- 访问权限开关 -->
      <section class="perm-section">
        <h3 class="h6 fw-semibold mb-1">访问开关</h3>
        <p class="text-body-secondary small mb-2">点击切换授权状态；绿色为已授权。</p>
        <div class="d-flex flex-wrap gap-2">
          <button
            v-for="s in SOCKET_TOGGLES"
            :key="s.key"
            type="button"
            class="btn btn-sm"
            :class="has(effective.sockets, s.key) ? 'btn-success' : 'btn-outline-secondary'"
            :disabled="saving"
            :title="`切换 ${s.key} 访问权限`"
            @click="toggleSocket(s.key)"
          >
            <AppIcon
              :name="has(effective.sockets, s.key) ? 'bi-unlock-fill' : 'bi-lock'"
              class="me-1"
            />
            {{ s.label }}
          </button>
        </div>
      </section>

      <!-- 权限明细（只读展示） -->
      <section class="perm-section">
        <h3 class="h6 fw-semibold mb-2">权限明细</h3>
        <ul class="list-group list-group-flush settings-info-list">
          <li v-for="(vals, key) in permRows" :key="key" class="list-group-item d-flex px-0 bg-transparent">
            <span class="text-body-secondary settings-info-label">{{ key }}</span>
            <span class="font-monospace text-break ms-3 small">{{ vals.length ? vals.join('  ') : '—' }}</span>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.perm-section + .perm-section {
  border-top: 1px solid var(--bs-border-color);
  padding-top: 0.75rem;
}

.perm-key,
.settings-info-label {
  min-width: 5.5rem;
  flex-shrink: 0;
}
</style>
