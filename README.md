# Flatpak Apps

面向 Linux 的 Flatpak 应用商店，支持浏览、搜索、安装与管理 Flatpak 应用。

- **Web 端**：Vue 3 + Vite + Bootstrap 5，对接 FlatpakCN 公共 API 与本地 FlatpakCN 运行时
- **桌面端**：Tauri 2（Rust）封装，可打包为原生桌面应用

在线地址：<https://apps.flatpak.cn>

## 功能特性

- **浏览应用**：首页轮播与精选应用卡片，直达 Flatpak 应用商店
- **分类筛选**：按分类浏览应用（`/filter/:category`）
- **搜索**：多条件搜索应用（`/search`）
- **应用详情**：查看应用完整信息并一键安装（`/app/:appId`）
- **应用管理**：已安装应用的卸载、更新、运行与权限覆盖（`/manage/apps`）
- **远程仓库管理**：添加 / 删除 Flathub 等远程仓库（`/manage/remotes`）
- **设置**：API 地址、主题模式与主题色配置（`/manage/settings`）
- **运行时状态浮窗**：实时健康检查、任务队列进度（轮询刷新）、xterm 终端实时日志（WebSocket）
- **非 Linux 系统提示**：自动检测不支持的系统环境并给出提示

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3（`<script setup>`）+ Vite |
| UI | Bootstrap 5.3 + Bootstrap Icons（明暗模式基于 `data-bs-theme`） |
| 路由 | vue-router |
| 终端 | @xterm/xterm（任务实时日志） |
| 桌面端 | Tauri 2（Rust） |

## 目录结构

```
├── src/
│   ├── components/        # 页面与业务组件（Browse / Filter / Manage / AppDetail 等）
│   │                      # 以及通用 UI：AppModal（模态框）、ToastHost、DialogHost、AppCard、Pagination
│   ├── composables/       # 组合式函数（useApi、useTaskMonitor）
│   ├── services/          # 服务层（api、auth、config、theme、toast、dialog、runtimeApi、errorText 等）
│   ├── router/            # 路由与页面标题
│   ├── App.vue            # 应用布局、导航、运行时状态浮窗、任务队列、终端日志
│   └── main.js
├── src-tauri/             # Tauri 2 桌面端（Rust）
├── public/                # 静态资源
├── docs/                  # 项目文档（含 UI 开发约定 docs/bootstrap-ui.md）
├── 公共API文档.md          # 后端公共 API 接口文档（/api/v2）
└── edgeone.json           # EdgeOne Pages 路由与缓存配置
```

## 快速开始

```bash
npm install        # 安装依赖
npm run dev        # 启动开发服务器
npm run build      # 构建生产包
npm run preview    # 预览构建产物
npm run tauri dev  # 运行 Tauri 桌面端（需 Rust 工具链）
```

## 运行时依赖

应用管理功能（安装、卸载、更新、运行等）依赖本机 **FlatpakCN 服务**（默认地址 `http://127.0.0.1:52013`）。未安装时页面会提示一键安装：

```bash
curl -fsSL https://cnb.cool/FlatpakCN/Flatpakcn-service/-/git/raw/master/scripts/install.sh | sudo sh
```

服务 0.3 起除 `/api/health`、`/api/version` 外所有接口都要求 **Bearer 凭证**。凭证由服务首次启动时生成，安装脚本默认放在 `/var/lib/flatpakcn/token`：

```bash
sudo cat /var/lib/flatpakcn/token
```

将输出粘贴到本站「管理 → 设置 → 访问凭证」保存即可（仅保存在本机浏览器 localStorage）；任务日志 WebSocket 会自动以 `?token=` 携带凭证。

## API

- **公共 API**：应用数据来自 `https://api.flatpak.cn`（`/api/v2`），接口约定详见 [公共API文档.md](./公共API文档.md)
- **运行时 API**：本机管理接口 `http://127.0.0.1:52013`（健康检查、任务队列、终端日志 WebSocket），除健康检查与版本外均需 `Authorization: Bearer <token>`

## Jumbotron 账号登录

「我的」页面和社区登录入口通过 FlatpakCN 业务 API 发起 OIDC 登录。业务 API 接收回调并建立 Flatpak Apps 会话，供收藏、评论、应用集和通知使用。退出 Flatpak Apps 后，Jumbotron 账号中心的会话仍有效。

网页端使用 `VITE_API_BASE_URL` 选择业务 API，使用 `VITE_JUMBOTRON_ACCOUNT_URL` 跳转账号管理。生产默认值分别为 `https://api.flatpak.cn` 和 `https://auth.jumbotron.cn/`。本地联调时，业务 API 的 `JUMBOTRON_WEB_ORIGIN` 需与网页地址一致，`JUMBOTRON_CALLBACK_URL` 需与账号中心登记的回调一致。OIDC 客户端密钥只配置在服务端。

## 部署

由 CNB 流水线（`.cnb.yml`）自动构建并部署到腾讯云 EdgeOne Pages（`flathub-website`），SPA 路由回退与静态资源缓存由 `edgeone.json` 配置。

## 许可

[MITNC-1.0（MIT + NO CLAUDE License）](./LICENSE)
