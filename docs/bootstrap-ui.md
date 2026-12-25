# UI 开发约定

Bootstrap 5.3（仅 CSS）+ `@vicons/material` 图标；模态框、Toast、抽屉、轮播等交互由 Vue 自行实现，不引入 Bootstrap JS。

## 主题

- 明暗模式：`<html data-bs-theme="light|dark">`，`theme` 支持 `light` / `dark` / `auto`（见 `src/services/theme.js`）
- 主题变量在 `src/flatpak-theme.css`：默认画布 `#F8F3E8`、深色 `#302822`、主色 `#a44935`，并映射 Bootstrap 的 `--bs-*` 变量
- 强调文字用 `--fp-accent`，实体按钮用 `--fp-action` / `--fp-action-text`
- 样式文件：`style.css`（布局、轮播、骨架屏）、`catalog.css`（页宽 `.fp-shell`、页头 `.fp-page-head`、区块标题 `.fp-section-head`、空状态 `.fp-empty`）

## 组件约定

- 图标：`<AppIcon name="…" />`，不要引入 bootstrap-icons
- 按钮：`btn btn-primary` / `btn btn-outline-secondary`；卡片操作区用 `.fp-card-actions` + `.fp-card-action--success` / `.fp-card-action--danger`
- 对话框：`<AppModal v-model headline icon>`；轻提示 `snackbar()`；确认框 `confirm()` / `alert()`（`services/dialog.js`）
- 分段切换：`CatalogSegments` 或 `nav-pills`（不加 `rounded-pill`）
- 焦点样式：交互元素加 `.fp-focus`
- 空状态：`.empty-state.fp-empty` + `AppIcon`
- 骨架屏：复用 `AppCardSkeleton` / `AppListSkeleton`（`kind` 取 `apps` / `runtimes` / `remotes`），不要用居中 spinner 替换整块内容
- 轮播：`Carousel` 组件（`gallery` 模式用于应用详情截图）

## 注意

- 明暗适配走 `data-bs-theme` 与主题变量，不写死颜色
- 页面滚动由路由统一管理 `.main-content`
- 改动 UI 时保留原有功能入口与 `<script setup>` 中的业务逻辑、路由与存储键
