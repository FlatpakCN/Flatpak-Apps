# Flatpak Apps

面向 Linux 的 Flatpak 应用商店，支持浏览、搜索、安装与管理 Flatpak 应用。

- **Web 端**：Nuxt 4（Vue 3 + Nitro SSR）+ Bootstrap 6.0.0-alpha.2（仅 CSS）+ @vicons/material，对接 FlatpakCN 公共 API 与本地 FlatpakCN 服务
- **桌面端**：已移除 Tauri 2 相关依赖、源码、配置与逻辑，仅保留网页端
- **在线地址**：<https://apps.flatpak.cn>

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
| 应用框架 | Nuxt 4.7.1（Vue 3 + Nitro，SSR / 混合渲染 / SEO） |
| UI | Bootstrap 6.0.0-alpha.2（仅 CSS）+ @vicons/material |
| 路由与数据 | Nuxt 文件路由、useAsyncData / useFetch、服务端公开数据层与 SWR 缓存 |
| 评论与内容 | Vditor 4（Markdown 编辑）+ marked + highlight.js + DOMPurify（评论预览与展示）+ sanitize-html（SSR 净化） |
| 构建 | `nuxt build`（无全量静态生成、无构建期应用数据抓取） |
| 部署 | EdgeOne Makers（`@edgeone/makers` + `@edgeone/nuxt-pages` 适配器） |

## 目录结构

```
├── app/
│   ├── assets/css/        # 站点布局、主题和目录组件样式
│   ├── components/        # 页面与业务组件、通用 UI（AppModal、AppCard、TermView、AppIcon 等）
│   ├── composables/       # usePageSeo、useApi、useTaskMonitor、useDarkMode 等
│   ├── layouts/           # 默认布局（导航、页脚、通知、任务抽屉、本地服务状态）
│   ├── pages/             # Nuxt 文件路由（含 /app/[appId]、/filter/[category] 等）
│   ├── plugins/           # 主题初始化、统计脚本、滚动位置记忆
│   ├── services/          # 公共 API、运行时 API、账号、主题、提示、可配置数据读取
│   ├── utils/             # Markdown 渲染、sanitize-html 净化、hljs 样式
│   └── error.vue          # 404 / 503 错误页（保留原错误 UI）
├── server/
│   ├── api/public/        # Nitro 公共数据端点（应用、首页、目录、搜索、应用集、浏览计数）
│   ├── middleware/        # 全局安全头与私有页面响应头
│   ├── plugins/           # 统一错误响应头（503 Retry-After、no-store、noindex）
│   ├── routes/sitemap.xml.ts # 按需生成 Sitemap（分页读取公开 ID、缓存、失败 503）
│   └── utils/             # 固定上游读取、错误分类、SWR 缓存、可替换 PublicDataSource
├── public/                # favicon.svg、robots.txt、ads.txt 等静态文件
├── tests/                 # 模拟上游/本机服务、HTTP 烟雾、缓存、浏览器与集成测试
├── docs/                  # bootstrap-ui.md、management.md、nuxt-rewrite.md
├── edgeone.json           # EdgeOne 响应头（已移除旧 SPA 重写）
├── nuxt.config.ts         # Nuxt 配置、SEO 默认 head、routeRules、运行时配置
├── .cnb.yml               # CNB 构建与 EdgeOne Makers 部署流水线
└── .env.example           # 环境变量示例
```

## 路由与渲染策略

| URL | 行为 |
|---|---|
| `/`、`/filter/:category`、`/collections` | 服务端输出页面框架和 SEO 信息，浏览器请求 API 加载各栏目。首页直连配置的 /api/v2，分类和应用集使用 /api/public |
| `/app/:appId` | 公开 SSR，保留应用 ID 点号、大小写、下划线、连字符；HTML SWR 3600s，数据缓存默认 300s |
| `/filter` | 302 跳转 `/filter/all`，保留查询参数与浏览器端 hash |
| `/favorites` | 跳转 `/me` |
| `/manage` | 跳转 `/manage/apps` |
| `/collections/:id` | 客户端请求公开 API 并在登录后刷新私有状态，noindex、`private, no-store`，不缓存私有内容 |
| `/search` | 客户端请求搜索 API，noindex、`private, no-store` |
| `/me`、`/manage/:tab` | 客户端个人功能（`ssr: false`），noindex、`private, no-store` |
| 未匹配路由、不存在的应用、非法应用 ID | 真实 HTTP 404、noindex、保留原错误页 |
| 应用详情上游超时 / 5xx / 响应损坏（无有效旧缓存） | 真实 HTTP 503 + `Retry-After`，不缓存、不当作 404 或首页 |

服务端只访问环境变量配置的固定上游（`API_BASE_URL` / `NUXT_API_BASE`，默认 `https://api.flatpak.cn`），不读取浏览器输入的地址，不转发 Cookie。浏览器端的自定义镜像设置（localStorage `api_base`）仍保留，并在 hydration 完成后恢复，避免与公共 SSR 缓存混用；SSR 首帧始终与服务器配置一致。

分类分页链接和越界提示在浏览器收到 API 结果后显示。第 2 页起的 canonical 保留页码，过滤和排序变体使用 `noindex, follow`。Sitemap 发布校验通过的完整公开目录，冷启动读取失败时返回 503 和 `Retry-After`。

## 公开数据源与缓存

- `server/utils/dataSource/types.ts` 定义 `PublicDataSource` 接口，`publicApi.ts` 为第一阶段实现（复用现有 `/api/v2` 公共 API）。
- 预留 `edgeone-postgres.ts` 占位实现与 `PUBLIC_DATA_SOURCE=edgeone-postgres` 选择开关；接入后页面、Sitemap、SEO 无需改动，不把公共访问直连 MySQL。
- 详情读取固定请求 `/api/v2/appstream/{encodedId}?locale=zh&countView=0`，使用 Nitro `cachedFunction` SWR 缓存（默认详情 300s、列表/集合 120s、搜索 60s），成功结果才缓存，过期先返回旧值并后台刷新，刷新失败仍有有效旧缓存时继续返回旧值。
- 应用详情 HTML 通过 Nuxt `routeRules` 启用 1 小时 SWR（`/app/**`）。其他页面不使用 HTML SWR。
- 真实浏览统计：现有后端协议只有详情接口带 `countView` 时会自增；客户端在页面展示后单独 `POST /api/public/apps/:appId/view` 触发一次计数（上游调用不带 `countView=0`），SSR/缓存读取始终保持 `countView=0`，不会双计；无 JS 的访问不计入浏览统计（现有接口无独立计数端点的取舍）。
- Sitemap：分页调用 `/api/v2/appstream?filter=apps&sort=name`（不传 `detail=1`），按 `total` 结束、去重、校验完整性、限制重试 3 次、XML 转义；成功结果缓存 1 小时，失败不发布空/残缺清单并返回 503；无可靠更新时间时省略 `lastmod`。

## 快速开始

需要 Node.js `^22.22.3` 或 `^24.15.0` 或 `>=26.0.0`（Nuxt 4.7.1 engines）。

```bash
npm ci
npm run dev        # 开发服务器 http://localhost:5273
npm run build      # 生产构建（nuxt build，产物 .output）
npm run start      # 生产模式启动 node .output/server/index.mjs
npm run preview    # Nuxt preview
```

环境变量见 `.env.example`：`VITE_API_BASE_URL`、`VITE_JUMBOTRON_ACCOUNT_URL`、`VITE_LATEST_RUNTIME_VERSION`、`DEV_API_TARGET`；服务端变量 `API_BASE_URL`、`UPSTREAM_TIMEOUT_MS`、`PUBLIC_DATA_SOURCE`、`SITE_ORIGIN` 及缓存 TTL。开发服务器端口 5273；`/api/v2` 开发代理目标可用 `DEV_API_TARGET` 覆盖。

## 测试

```bash
npm test                 # HTTP 烟雾 + 数据缓存过期测试（自动启动模拟上游与生产服务）
npm run test:browser     # 自启动 fixture：hydration / 路由切换 / 主题 / 404 / 36 张明暗截图矩阵
npm run test:integration # 模拟本机 FlatpakCN 服务：安装/卸载写操作、收藏、评论、应用集、搜索
```

浏览器测试使用 `playwright-core` + 本机 Edge（Windows 默认路径）；模拟上游/本机服务均在测试进程内启动，不访问真实公共 API、不调用真实 flatpak、不安装或卸载用户软件。截图输出到 `tests/screenshots/`。

## 运行时依赖

应用管理功能依赖本机 **FlatpakCN 服务**（默认 `http://127.0.0.1:52013`），未安装时页面会提示一键安装：

```bash
curl -fsSL https://cnb.cool/FlatpakCN/Flatpakcn-service/-/git/raw/master/scripts/install.sh | sudo sh
```

服务 0.3 起除 `/api/health`、`/api/version` 外均需 Bearer 凭证，安装后执行 `sudo cat /var/lib/flatpakcn/token` 并粘贴到「管理 → 设置 → 访问凭证」。最低兼容 0.2.0，一键安装需 ≥ 0.3.0，用户级远程仓库需 ≥ 0.4.0。

所有 `127.0.0.1` 请求只发生在客户端生命周期（`onMounted`、用户操作、轮询），SSR 阶段不访问本机服务；公开 HTML 与 Nuxt payload 不包含登录身份、收藏、令牌或本机状态。

## 评论编辑

登录用户滚动到评论区附近时，浏览器按需加载本站打包的 Vditor 和 Lute。评论和回复共用解析器，分别管理草稿，不写入浏览器本地缓存。编辑器使用 Markdown 源码模式，预览与评论列表共用渲染器，限制为 2000 字符。图片通过链接插入。编辑器资源加载失败时可直接输入 Markdown。

## 登录联调

后台的 `JUMBOTRON_WEB_ORIGIN` 决定登录后的回跳站点，也用于校验退出登录、收藏和评论等写请求的来源。默认值为 `https://apps.flatpak.cn`。本地预览能查询匿名会话，完整登录联调需使用匹配的前端域名和后台环境。运行 `npm run test:integration` 可通过模拟账号与本机服务检查相关流程。

## 构建与部署（EdgeOne Makers）

- `npm run build` 仅执行 `nuxt build`，不运行 `nuxt generate`、不遍历全量应用、无构建期应用目录 API 请求；产物 `.output/` 包含 Node 服务端与静态资源，可直接 `npm run start` 验证。
- EdgeOne Makers 使用 Nuxt 适配器（`@edgeone/nuxt-pages`，由 `@edgeone/makers` 自动注入）：`npx --yes @edgeone/makers@1.0.5 build` 会在本地执行 `nuxt build` 并生成 `.edgeone/`，其中包含 `assets/` 静态资源与 `cloud-functions/ssr-node/` 服务端函数（`handler.js`、`index.mjs`、`package.json`）。已在本地验证该产物结构；平台实际发布使用 `@edgeone/makers deploy`，未在本地执行生产部署。
- `.cnb.yml` 流水线：安装依赖 → 注入最新 FlatpakCN 服务版本并执行 `makers build` → 校验 `.edgeone` 服务端函数与静态资源 → 使用 vault 导入的 `EO_SECRET` 执行 `makers deploy ./.edgeone -n flatpak-apps`。不再发布旧的 `./dist` 静态目录，未新增任何 CNB 定时任务。
- `edgeone.json` 管理静态资源缓存、私有页索引策略和安全响应头。Sitemap 由 Nitro 根据生成结果设置缓存头。
- 在 `makers build` 后运行 `node scripts/edgeone-verify.mjs`。CNB 已包含该步骤。当前适配器可能生成空 ISR 清单，脚本会从 `scripts/public-pages.mjs` 补齐四条公开路由，再调用产物中的缓存函数验证成功页、错误页、私有响应及 Cookie 隔离。验证失败会阻止发布。
- EdgeOne 预览环境仍需核对实际 CDN 命中、分页缓存隔离和 404/503 状态透传。

## 文档

- 管理页面说明：[docs/management.md](./docs/management.md)
- UI 开发约定：[docs/bootstrap-ui.md](./docs/bootstrap-ui.md)
- Nuxt 重构任务书：[docs/nuxt-rewrite.md](./docs/nuxt-rewrite.md)
- 公共 API：[公共API文档.md](./公共API文档.md)

## 许可

[MITNC-1.0（MIT + NO CLAUDE License）](./LICENSE)
