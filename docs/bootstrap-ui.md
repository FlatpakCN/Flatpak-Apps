# UI 开发约定（Bootstrap 5）

本项目原使用 mdui（Material Design Web Components），现已整体迁移到 **Bootstrap 5.3 + Bootstrap Icons**。
本文件记录迁移后的组件约定，新增页面请遵循同样的写法。

## 依赖与入口

- `bootstrap/dist/css/bootstrap.min.css`
- `bootstrap-icons/font/bootstrap-icons.css`
- 不使用 Bootstrap 的 JS（不引 `bootstrap` 包），模态框、Toast、折叠等交互由 Vue 自行实现。

## 主题

- 明暗模式：`<html data-bs-theme="light|dark">`，由 `src/services/theme.js` 的 `applyTheme()` 维护，
  配置项 `theme` 支持 `light` / `dark` / `auto`（auto 跟随系统）。
- 主色：**`#00449e`（FlatpakCN 品牌蓝，取自官网 Flatpak-Website）**，在 `theme.js` 的 `DEFAULT_PRIMARY`
  与 `style.css` 的 `:root --app-primary` 两处定义（改色时两处一起改）。
  `style.css` 已把 `.btn-primary`、`.form-control:focus`、`.nav-pills`、`.progress`、`.text-primary`
  等组件重定向到该变量，因此**不要直接写死 `btn-primary` 的颜色**。
- 局部着色：`applyPrimaryColor(color, el)` 可只作用于某个元素（如轮播单张幻灯片）。
- 导航栏使用 `flatpak-theme.css` 的 `--fp-surface`、`--fp-border` 和 `--fp-accent`，选中项用淡色背景。
  首页与官网共用这组样式变量，两个仓库各自构建。调整变量时同步两个仓库的 `src/flatpak-theme.css`。

## 常用颜色 / 表面变量对照

| 旧（mdui） | 新（Bootstrap） |
| --- | --- |
| `var(--mdui-color-on-surface)` | `var(--bs-body-color)` |
| `var(--mdui-color-on-surface-variant)` | `var(--bs-secondary-color)` 或 `.text-body-secondary` |
| `var(--mdui-color-surface-container-high)` | `var(--bs-secondary-bg)` / `.bg-body-tertiary` |
| `var(--mdui-color-outline-variant)` | `var(--bs-border-color)` |
| `var(--mdui-color-error)` | `var(--bs-danger)` / `.text-danger` |
| `var(--mdui-color-primary)` | `var(--app-primary)` |

## 组件映射

| 旧 mdui | 新 Bootstrap |
| --- | --- |
| `<mdui-button variant="filled">` | `<button class="btn btn-primary">` |
| `<mdui-button variant="tonal">` | `<button class="btn btn-outline-primary">` |
| `<mdui-button variant="outlined">` | `<button class="btn btn-outline-secondary">` |
| `<mdui-button variant="text">` | `<button class="btn btn-link text-decoration-none">` |
| `color="error"` / `color="warning"` | `btn-danger` / `btn-warning`，纯文字用 `text-danger` |
| `:loading="x"` | 按钮内加 `<span class="spinner-border spinner-border-sm me-2">` 并 `:disabled="x"` |
| `<mdui-button-icon>` | `<button class="btn btn-outline-secondary app-icon-btn">`（表单内可用 `btn btn-link app-icon-btn`） |
| `<mdui-card variant="elevated">` | `<div class="card"><div class="card-body">…</div></div>` |
| `<mdui-text-field label="X">` | `<label class="form-label">X</label><input class="form-control">` |
| `<mdui-text-field multiline>` | `<textarea class="form-control" rows="…">` |
| `<mdui-dialog>` | `<AppModal v-model="open" headline="…" icon="bi-…"><template #footer>…</template></AppModal>` |
| `<mdui-linear-progress>` | `<div class="progress"><div class="progress-bar" :style="{ width: p + '%' }"></div></div>` |
| `<mdui-circular-progress>` | `<div class="spinner-border text-primary" role="status"><span class="visually-hidden">加载中...</span></div>` |
| `<mdui-chip variant="filter" :selected>` | `<button class="btn" :class="selected ? 'btn-primary' : 'btn-outline-secondary'">` |
| `<mdui-tabs>` / `<mdui-tab>` | `<ul class="nav nav-pills"><li class="nav-item"><button class="nav-link">` || `<mdui-checkbox v-model="x">` | `<div class="form-check"><input class="form-check-input" type="checkbox" v-model="x" id="…"><label class="form-check-label" for="…">` |
| `<mdui-radio-group v-model="v">` + `<mdui-radio value="x">` | 一组 `<input class="form-check-input" type="radio" value="x" v-model="v" name="…">` |
| `<mdui-divider>` | `<hr class="my-3">` |
| `snackbar({ message, placement })` | 同样的调用，但改从 `../services/toast.js` 导入 |
| mdui `alert({ headline, description })` | `import { alert } from '../services/dialog.js'`，用法相同（返回 Promise） |
| mdui `confirm` | `import { confirm } from '../services/dialog.js'`，`await confirm({...})` 返回布尔值 |

## 图标对照（Bootstrap Icons）

| mdui | bootstrap-icons |
| --- | --- |
| explore | `bi-compass` |
| filter-alt | `bi-funnel` |
| manage-accounts | `bi-gear` |
| search | `bi-search` |
| search-off | `bi-search` |
| sync | `bi-arrow-repeat` |
| check-circle | `bi-check-circle` / `bi-check-circle-fill` |
| wifi-off | `bi-wifi-off` |
| close / cancel | `bi-x-lg` / `bi-x-circle` |
| refresh | `bi-arrow-clockwise` |
| download | `bi-download` |
| delete | `bi-trash` |
| delete-sweep | `bi-trash3` |
| update | `bi-arrow-up-circle` |
| link | `bi-link-45deg` |
| link-off | `bi-link-45deg`（配 `text-danger`） |
| play-arrow | `bi-play-fill` |
| tune | `bi-sliders` |
| folder-open | `bi-folder2-open` |
| build | `bi-hammer` |
| archive | `bi-archive` |
| schedule | `bi-clock` |
| error | `bi-exclamation-circle` |
| visibility | `bi-eye` |
| content-copy | `bi-clipboard` |
| info | `bi-info-circle` |
| apps-outage | `bi-grid-3x3-gap` |
| translate / language | `bi-translate` |
| settings-ethernet | `bi-ethernet` |
| chevron-left / chevron-right | `bi-chevron-left` / `bi-chevron-right` |
| arrow-back | `bi-arrow-left` |
| add | `bi-plus-lg` |
| edit | `bi-pencil` |
| check | `bi-check-lg` |
| favorite | `bi-heart` |
| code | `bi-code-slash` |
| bug-report | `bi-bug` |
| assignment | `bi-clipboard-check` |
| article | `bi-file-text` |
| help-outline | `bi-question-circle` |
| circle | `bi-circle` |
| apps | `bi-box-seam` |

## 页面结构约定

- `App.vue` 已经提供了 `<main class="main-content">` + `<div class="container-xl">` 外层容器，
  页面组件**不要**再设置 `min-height: 100vh` 或 `max-width/margin: auto`。
- 页面根元素加 `app-page` 类（纵向 flex + `gap: 1rem`）。
- 栅格使用 Bootstrap 的 `row` / `col` / `g-3`，间距使用 `g-*`、`p-*`、`m-*`、`gap-*` 工具类。
- 空状态统一写法：
  ```html
  <div class="empty-state text-center py-5">
    <i class="bi bi-grid-3x3-gap empty-icon d-block mb-2"></i>
    <p class="mb-0">暂无数据</p>
  </div>
  ```

- 骨架屏使用全局 `.app-skeleton` 类（自带微光动画）。列表/卡片加载态请直接复用现成组件，
  **不要用居中的小 spinner 替换整块内容**——那样会让页面高度骤降，切换选项卡时出现跳动：
  - `AppCardSkeleton`：多列应用卡片栅格（首页、分类、搜索页），`count` 建议与每页条数一致
  - `AppListSkeleton`：单列列表（管理页的应用 / 远程仓库），`:count` 取 3~4
  - 详情页等一次性页面：骨架结构与真实内容一一对应（图标 / 标题 / 摘要 / 标签 / 按钮、
    区块标题 / 截图 / 缩略图 / 正文行 / 链接按钮），尺寸与真实元素对齐
  - 标签页容器（如 `ManagePage`）另加 `min-height`，避免不同标签内容高度差异造成塌陷

## 动画策略

**不做全局禁用**：Bootstrap 自带的过渡（按钮、表单、导航、手风琴箭头等）与应用自己的动画都保持开启。
应用额外定义的关键帧动画：

| 用途 | 类名 | 动画 |
| --- | --- | --- |
| 内容加载骨架 | `.app-skeleton` | `app-shimmer` |
| 加载/同步图标 | `.spinning` | `app-spin` |

另外这些交互带过渡（都在组件内定义）：

| 用途 | 类名 | 过渡 |
| --- | --- | --- |
| 卡片悬浮/按下 | `.app-card` | 0.18s 背景/边框/阴影 |
| 轻提示出现消失 | `.toast-enter-active` / `.toast-leave-active` / `.toast-move` | 0.22s 淡入上浮 |
| 首页精选淡入淡出 | `.banner-fade-enter-active` / `.banner-fade-leave-active` | 0.22s opacity |
| 详情页截图轮播切换 | `.carousel-track` | 0.5s translateX |

轮播的"跨多张直接跳转"通过临时挂 `--no-transition` 类关掉过渡实现；
该类与其基础类同优先级，靠**源码顺序**（写在后面）生效，不要随意调整顺序。

滚动行为保持即时：**不加 `scroll-behavior: smooth`**；每次路由变化（含同页面内的分类 / 翻页 /
搜索词变化）都把 `.main-content` 滚回顶部，不做滚动位置记忆（见 `src/router/index.js`）。

## 轮播框

首页轮播与应用详情的截图轮播共用一套控件样式（定义在 `style.css`）：

- `.carousel-nav` / `.carousel-nav--prev` / `.carousel-nav--next`：圆形白色切换按钮
- `.carousel-dots` / `.carousel-dot`：半透明深色药丸底 + 白点，保证在浅色渐变和深色截图上都清晰

页面切换的滚动行为很简单：**每次路由变化（含同页面内的分类 / 翻页 / 搜索词变化）都把
`.main-content` 滚回顶部**，不做滚动位置记忆（见 `src/router/index.js`）。
- 选项切换（首页标签、分类、主题模式等）统一使用 Bootstrap 原生 `nav-pills`：
  外层 `ul.nav.nav-pills` 加 `gap: 0.5rem`，子项 `li.nav-item > button.nav-link`，选中项加 `.active`。
  默认即为圆角矩形（`--bs-border-radius`），不要再加 `rounded-pill`。
- 旋转图标使用全局 `.spinning` 类。
- 图标按钮使用全局 `.app-icon-btn` 类。

## 硬性要求

1. **删除所有** `import '@mdui/icons/…'`、`from 'mdui…'`、`<mdui-*>` 标签与 `--mdui-*` 变量。
2. 除 UI 结构与样式外，`<script setup>` 中的业务逻辑（请求、状态、生命周期、事件处理）必须保持不变，
   函数名、变量名、props、emits、路由跳转、存储键都不能改动。
3. 模板中保留所有原有功能入口（按钮、条件渲染分支、禁用/加载态），不做功能删减。
4. `<style scoped>` 中的样式可以重写，但禁用已废弃的 `::part()`、`--mdui-*` 变量。
