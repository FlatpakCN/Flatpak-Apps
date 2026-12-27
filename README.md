# Flatpak Apps

面向 Linux 的 Flatpak 应用商店，支持浏览、搜索、安装与管理 Flatpak 应用。

- **Web 端**：Vue 3 + Vite + Bootstrap 5，对接 FlatpakCN 公共 API 与本地 FlatpakCN 运行时
- **桌面端**：Tauri 2（Rust）

在线地址：<https://apps.flatpak.cn>

## 功能

- **浏览**：首页精选（每日应用 / 本周精选 / 推荐 / 专题应用集）、分类筛选、搜索与全局快速搜索（`Ctrl/⌘ + K`）
- **应用详情**：截图、版本历史、收藏、评论、分享、加入应用集
- **应用集与「我的」**：社区应用集、收藏、我的评论与账号管理
- **安装与管理**：一键安装（用户级 / 系统级）、更新、卸载、权限覆盖、数据清理、清单导入导出
- **远程仓库**：Flathub 官方源与国内镜像、源测速
- **登录与通知**：Jumbotron 账号登录、站内通知
- **运行时状态**：服务连接检测、任务队列与实时日志

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3 + Vite |
| UI | Bootstrap 5.3（仅 CSS）+ @vicons/material |
| 路由 | vue-router |
| 评论渲染 | marked + highlight.js + DOMPurify |
| 桌面端 | Tauri 2（Rust） |

## 目录结构

```
├── src/
│   ├── components/        # 页面与业务组件、通用 UI（AppModal、AppCard、TermView、AppIcon 等）
│   ├── composables/       # useApi、useTaskMonitor、useDarkMode 等
│   ├── services/          # 公共 API、运行时 API、账号、SEO、主题、提示等
│   ├── router/            # 路由与滚动位置记忆
│   ├── utils/             # 评论 Markdown 渲染
│   ├── App.vue            # 布局、导航、服务状态、任务队列、通知
│   └── main.js
├── src-tauri/             # Tauri 2 桌面端
├── scripts/               # generate-static.mjs（构建后预渲染与 sitemap）、check-static.mjs（产物校验）
├── public/edge-functions/ # /app/<appId> 的边缘函数（请求时从公共 API 取数渲染）
├── docs/                  # 项目文档（management.md、bootstrap-ui.md）
├── 公共API文档.md          # 公共 API（/api/v2）文档
├── index.html             # 入口页（主题脚本、浏览器基线检测）
├── edgeone.json           # EdgeOne Pages 路由、缓存与响应头
└── .cnb.yml               # CNB 构建与部署流水线
```

## 快速开始

需要 Node.js `^20.19` 或 `>= 22.12`。

```bash
npm install
npm run dev        # 开发服务器 http://localhost:5273
npm run build      # 构建 + 预渲染 + sitemap
npm run tauri dev  # 运行桌面端（需 Rust 工具链）
```

环境变量见 `.env.example`（`VITE_API_BASE_URL`、`VITE_JUMBOTRON_ACCOUNT_URL`）；`VITE_LATEST_RUNTIME_VERSION` 由 CI 注入。开发服务器 `/api` 代理目标可用 `DEV_API_TARGET` 覆盖。

## 运行时依赖

应用管理功能依赖本机 **FlatpakCN 服务**（默认 `http://127.0.0.1:52013`），未安装时页面会提示一键安装：

```bash
curl -fsSL https://cnb.cool/FlatpakCN/Flatpakcn-service/-/git/raw/master/scripts/install.sh | sudo sh
```

服务 0.3 起除 `/api/health`、`/api/version` 外均需 Bearer 凭证，安装后执行 `sudo cat /var/lib/flatpakcn/token` 并粘贴到「管理 → 设置 → 访问凭证」。最低兼容 0.2.0，一键安装需 ≥ 0.3.0，用户级远程仓库需 ≥ 0.4.0。

## 构建与部署

- `/app/<appId>` 由 `public/edge-functions/app/[appId].js` 在请求时渲染：取公共 API 的应用详情，注入构建时嵌入的 SPA 壳；应用不存在返回 404，API 不可用时回退到构建期快照。EdgeOne 不对带点号的路径段做目录索引，静态文件无法直接命中这个地址。
- `npm run build` 会预渲染首页与分类页、为每个应用生成快照 `app-pages/<appId>/index.html`、生成 `sitemap.xml`（`PRERENDER=0` 可关闭，`STRICT_STATIC=1` 令拉取失败时构建失败）；`node scripts/check-static.mjs` 核对 sitemap 与预渲染页，并确认边缘函数的输出与快照一致。
- 页面标题 / 描述 / JSON-LD 由 `src/services/meta.js` 统一维护；`/search`、`/me`、`/manage` 等页面标记 `noindex`。
- `index.html` 内置浏览器基线检测（Chrome / Edge 138+、Firefox 147+、Safari / iOS 26+），低于基线时底部提示升级。
- CNB 流水线（`.cnb.yml`）执行 `npm ci` → `npm run build` → `edgeone pages deploy ./dist -n flatpak-apps` 发布到 EdgeOne Pages。

## 文档

- 管理页面说明：[docs/management.md](./docs/management.md)
- UI 开发约定：[docs/bootstrap-ui.md](./docs/bootstrap-ui.md)
- 公共 API：[公共API文档.md](./公共API文档.md)

## 许可

[MITNC-1.0（MIT + NO CLAUDE License）](./LICENSE)
