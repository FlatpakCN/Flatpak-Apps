# 管理页面功能文档

## 概述

管理页面是 Flatpak-Apps 客户端中用于管理本地 Flatpak 运行时的功能模块，包含四个标签页：

- **应用** — 查看已安装的应用列表，支持卸载、运行、查看详情
- **更新** — 检查并更新已安装的应用
- **远程仓库** — 管理 Flatpak 远程仓库（添加、编辑、删除）
- **设置** — 运行时连接配置

所有操作均通过 FlatpakCN 运行时后端的 HTTP API 完成。

应用详情页支持复制 `flatpak --user install <链接>` 和下载 `.flatpakref`。支持安装链接的本机服务可直接提交安装任务，安装范围可选用户级或系统级。Flathub 应用也可以选择本机已配置的镜像来源。

---

## 1. 已安装应用管理 (`ManageApps.vue`)

### 功能

- **加载已安装应用**：调用 `GET /api/list?app=true` 并显示本机记录的来源、分支与安装范围
- **应用图标与简介**：通过 `fetchAppstreamBatch()` 批量获取 appstream 元数据（图标 URL、本地化名称、简介）
- **卸载**：按安装范围与完整引用调用 `POST /api/tasks/remove`，任务完成后再刷新列表。选择同时清除数据时，会等同 ID 的安装实例全部移除后再清理共享数据
- **导入导出**：新清单记录来源、分支、架构与安装范围，旧清单仍按 Flathub 导入
- **运行**：调用 `POST /api/run` 直接启动应用
- **查看详情**：点击图标或应用名跳转到应用详情页
- **查看信息**：调用 `GET /api/info/<app_id>` 获取应用详细元数据，在对话框中展示

### 操作流程

```
[应用列表] → 点击 [运行] → POST /api/run → 应用启动
            → 点击 [卸载] → 确认 → POST /api/tasks/remove → 等待完成 → 刷新列表
            → 点击图标 → 跳转 /app/<app_id>
            → 点击 [信息] → GET /api/info/<app_id> → 弹出详情对话框
```

### 状态处理

- **加载中**：显示骨架屏（`.app-skeleton`）占位卡片
- **空状态**：无已安装应用时显示空状态提示
- **错误**：请求失败时顶部显示错误卡片

---

## 2. 应用更新管理 (`ManageUpdates.vue`)

### 功能

- **检查可更新应用**：通过 `GET /api/updates?scope=all` 检查两个安装范围
- **更新全部**：按各自范围通过 `POST /api/tasks/update` 更新检测到的安装实例
- **单应用更新**：提交所选应用的安装范围与完整引用

### 操作流程

```
[待更新列表] → 选择一个或全部实例 → POST /api/tasks/update → 等待完成 → 刷新列表
```

### 状态处理

- **加载中**：显示进度条
- **全部最新**：无待更新应用时显示 ✓ 图标 + "所有应用已是最新"
- **单个更新中**：通过 `Set` 跟踪每个应用的状态，`loading` 仅作用于特定按钮

---

## 3. 远程仓库管理 (`ManageRemotes.vue`)

### 功能

- **列出现有仓库**：调用 `GET /api/remotes` 获取所有远程仓库列表
- **添加仓库**：打开对话框，输入名称、URL，可选设置 GPG 验证和安装范围（user/system）
- **编辑仓库**：修改已有仓库的名称或 URL（调用 `POST /api/remotes/modify`）
- **删除仓库**：先确认，再调用 `POST /api/remotes/delete`，自动识别安装范围
- **安装范围标签**：显示 `system` 或 `user` 标签，以不同颜色区分（绿/蓝）

### 操作流程

```
[仓库列表] → 点击 [添加仓库] → 对话框填写 name + url → POST /api/remotes/add → 刷新
            → 点击 [编辑] → 修改 name/url → POST /api/remotes/modify → 刷新
            → 点击 [删除] → 确认 → POST /api/remotes/delete → 刷新
```

### 对话框字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | string | 仓库名称（必填） |
| `url` | string | 仓库 URL（必填） |
| `no_gpg_verify` | boolean | 是否跳过 GPG 验证 |
| `scope` | string | 安装范围：`user`、`system` 或不指定 |

---

## 4. 设置 (`ManageSettings.vue`)

连接设置页面，用于配置 FlatpakCN 运行时的连接参数。

---

## 5. 应用详情页远程仓库选择 (`AppDetail.vue`)

### 功能

在已连接且未安装的状态下，安装按钮左侧增加远程仓库选择器：

```
[flathub ▼] [安装]
```

- **仓库列表**：页面加载时调用 `GET /api/remotes` 获取所有可用仓库
- **默认选中**：自动选择列表中的第一个仓库（通常为 `flathub`）
- **安装传参**：点击安装时携带选中的仓库名，调用 `POST /api/install`，传入 `remote` 和 `app_id`
- **移动端适配**：屏幕宽度 ≤600px 时改为纵向堆叠布局

### 数据流

```
onMounted → checkConnection → fetchRemotes() → remotes[]
                                                      ↓
[用户选择仓库] → selectedRemote → onInstallClick → startInstall(appId, selectedRemote)
                                                      ↓
                                              POST /api/install({ remote, app_id })
```

---

## 6. API 依赖关系

| 管理功能 | 调用的后端 API |
|----------|---------------|
| 加载已安装应用 | `GET /api/list?app=true` |
| 应用图标/简介 | `fetchAppstreamBatch()`（云 API） |
| 卸载应用 | `POST /api/tasks/submit-remove` |
| 运行应用 | `POST /api/run` |
| 应用详情 | `GET /api/info/<app_id>` |
| 检查更新 | `GET /api/update` |
| 提交更新 | `POST /api/tasks/submit-update` |
| 列仓库 | `GET /api/remotes` |
| 添加仓库 | `POST /api/remotes/add` |
| 编辑仓库 | `POST /api/remotes/modify` |
| 删除仓库 | `POST /api/remotes/delete` |
| 安装应用 | `POST /api/install` |

---

## 7. 错误处理

所有管理页面统一的错误处理策略：

- 每个 API 调用包裹在 `try/catch` 中
- 错误信息通过 snackbar 轻提示展示在页面底部
- 操作按钮在请求期间保持 `loading` 状态，防止重复提交
- 空状态和错误状态互斥显示
