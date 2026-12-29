# UI 开发约定

Bootstrap 6.0.0-alpha.2（仅 CSS）+ `@vicons/material` 图标；模态框、Toast、抽屉、轮播等交互由 Vue 自行实现，不引入 Bootstrap JS。

## 主题

- 明暗模式：`<html data-bs-theme="light|dark">`，`theme` 支持 `light` / `dark` / `auto`（见 `app/services/theme.js`）
- 主题变量在 `app/assets/css/flatpak-theme.css`：默认画布 `#F8F3E8`、深色 `#302822`、主色 `#a44935`，同时映射 Bootstrap 6 的 `--bs-*` token（与同级官网一致）
- 强调文字用 `--fp-accent`，实体按钮用 `--fp-action` / `--fp-action-text`
- 样式文件顺序：Bootstrap CSS → `style.css`（布局、轮播、骨架屏）→ `flatpak-theme.css`（主题 token）→ `catalog.css`（页宽 `.fp-shell`、页头 `.fp-page-head`、区块标题 `.fp-section-head`、空状态 `.fp-empty`）

## Bootstrap 6

响应式工具使用 md: 与 lg: 前缀。按钮和提示框使用 theme-* 主题类。弹窗由 Vue 控制原生 dialog，样式使用 Bootstrap 6 的 dialog 组件。

- 文本框和多行输入使用 `form-control`。带图标的搜索框使用 `form-control form-adorn` 包裹 `form-adorn-icon` 与 `form-ghost`。
- 单选下拉框使用原生 `select.form-control.form-control-caret`，紧凑版增加 `form-control-sm`。支持 `base-select` 的浏览器会同步应用选项面板主题。
- 单选按钮使用 `radio`，复选框使用 `check`。输入错误使用 `is-invalid` 和关联的 `invalid-feedback`。

## 组件约定

- 图标：`<AppIcon name="…" />`，不要引入 bootstrap-icons
- 按钮：`btn-solid theme-primary` / `btn-outline theme-secondary`；卡片操作区用 `.fp-card-actions` + `.fp-card-action--success` / `.fp-card-action--danger`
- 对话框：`<AppModal v-model headline icon>`；轻提示 `snackbar()`；确认框 `confirm()` / `alert()`（`services/dialog.js`）
- 分段切换：`CatalogSegments` 或 `nav-pills`（不加 `rounded-pill`）
- 焦点样式：交互元素加 `.fp-focus`
- 空状态：`.empty-state.fp-empty` + `AppIcon`
- 骨架屏：复用 `AppCardSkeleton` / `AppListSkeleton`（`kind` 取 `apps` / `runtimes` / `remotes`），不要用居中 spinner 替换整块内容
- 轮播：`Carousel` 组件（`gallery` 模式用于应用详情截图）

## 服务端渲染约定

- 公开页面数据由 `pages` 通过 `useAsyncData` / `useFetch` 读取 Nitro `/api/public/*` 端点；页面首屏数据进入 Nuxt payload，客户端 hydration 不重复请求。
- `window` / `document` / `navigator` / `localStorage` / `matchMedia` / `DOMPurify` 只在客户端生命周期、插件或用户事件中访问；SSR 禁止访问 `127.0.0.1`。
- 登录态、收藏、通知、本机服务状态等模块级状态不在 SSR 期间修改，避免 hydration 文本不一致与跨请求污染；私有页面使用 `ssr: false` 与 noindex/private no-store。

## 注意

- 明暗适配走 `data-bs-theme` 与主题变量，不写死颜色
- 页面滚动由路由统一管理 `.main-content`
- 改动 UI 时保留原有功能入口与 `<script setup>` 中的业务逻辑、路由与存储键
