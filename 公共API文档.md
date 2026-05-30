# 公共 API 接口文档

> 基础路径：`/api/v2`
> 所有接口统一响应格式，详见[通用约定](#通用约定)

---

## 目录

| # | 接口 | 方法 | 路径 | 说明 |
|---|------|------|------|------|
| 1 | [应用列表](#1-应用列表) | GET | `/api/v2/appstream` | 获取所有应用 ID 列表（分页） |
| 2 | [应用详情](#2-应用详情) | GET | `/api/v2/appstream/:app_id` | 获取单个应用完整详情 |
| 3 | [应用搜索](#3-应用搜索) | GET | `/api/v2/search` | 多条件搜索应用 |
| 4 | [分类列表](#4-分类列表) | GET | `/api/v2/collection/category` | 获取所有应用分类 |
| 5 | [分类应用](#5-分类应用) | GET | `/api/v2/collection/category/:category` | 按分类查询应用 |
| 6 | [收藏集](#6-收藏集) | GET | `/api/v2/collection/:type` | 获取各类收藏集（热门/趋势等） |
| 7 | [每日精选](#7-每日精选) | GET | `/api/v2/app-picks/app-of-the-day` | 每日精选应用 |
| 8 | [每周精选](#8-每周精选) | GET | `/api/v2/app-picks/apps-of-the-week` | 每周精选应用列表 |

---

## 通用约定

### 统一响应格式

```json
{
  "code": 0,
  "message": "ok",
  "data": { ... }
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `code` | int | `0` 成功，其他值表示错误 |
| `message` | string | `"ok"` 成功，失败时返回错误描述 |
| `data` | object/array/null | 响应数据 |

### 错误响应

```json
{
  "code": -1,
  "message": "错误描述",
  "data": null
}
```

| HTTP 状态码 | 常见场景 |
|:-----------:|----------|
| 400 | 参数校验失败（无效的收藏集类型等） |
| 404 | 数据不存在（尚未同步、应用不存在等） |
| 500 | 服务器内部错误 |

### 分页参数约定

| 参数 | 类型 | 默认值 | 最大值 | 说明 |
|------|------|--------|--------|------|
| `page` | int | 1 | — | 页码，小于 1 时自动修正为 1 |
| `pageSize` / `hitsPerPage` | int | 因接口而异 | 500 | 每页条数，超 500 时截断为 500 |

---

## 1. 应用列表

> 获取所有应用的 ID 列表（分页），支持按类型过滤和排序。

```
GET /api/v2/appstream
```

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|:----:|--------|------|
| `filter` | string | 否 | `apps` | 应用类型过滤，默认过滤掉非应用类型。可选值参考应用 type 字段 |
| `sort` | string | 否 | `name` | 排序方式：`name`（按名称）、`created-at`（按创建时间）、`last-updated-at`（按更新时间） |
| `page` | int | 否 | `1` | 页码 |
| `pageSize` | int | 否 | `100` | 每页条数，上限 500 |

### 响应示例

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "list": ["org.gimp.GIMP", "org.videolan.VLC", "org.mozilla.firefox"],
    "total": 1560,
    "page": 1,
    "pageSize": 100
  }
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `list` | string[] | 应用 ID 数组 |
| `total` | int | 符合条件的应用总数 |
| `page` | int | 当前页码 |
| `pageSize` | int | 实际返回条数 |

---

## 2. 应用详情

> 获取单个应用的完整详情，优先返回本地化字段，兜底原始英文数据。

```
GET /api/v2/appstream/:app_id
```

### 路径参数

| 参数 | 类型 | 说明 |
|------|------|------|
| `app_id` | string | 应用 ID，如 `org.gimp.GIMP` |

### 响应示例

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "type": "desktop-application",
    "id": "org.gimp.GIMP",
    "name": "GIMP",
    "summary": "GNU 图像处理程序",
    "description": "GIMP 是一个跨平台的图像编辑器……",
    "developer_name": "The GIMP Team",
    "project_license": "GPL-3.0+",
    "icon": "/uploads/logos/org.gimp.GIMP.png",
    "icons": [
      {
        "url": "/uploads/logos/org.gimp.GIMP.png",
        "width": 128,
        "height": 128,
        "scale": 1,
        "type": "remote"
      }
    ],
    "screenshots": [
      {
        "sizes": [
          {
            "src": "/uploads/screenshots/org.gimp.GIMP/screenshot-1.png",
            "scale": "1x",
            "width": "1280",
            "height": "720"
          }
        ],
        "caption": "",
        "default": false
      }
    ],
    "releases": [
      {
        "version": "2.10.32",
        "release_date": "2023-08-15",
        "description": "Bug fixes"
      }
    ],
    "urls": {
      "homepage": "https://www.gimp.org",
      "donation": "https://donate.gimp.org"
    },
    "categories": ["Graphics", "Photography"],
    "keywords": ["image", "editor", "photo"],
    "is_free_license": true,
    "isMobileFriendly": false,
    "is_eol": false
  }
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `type` | string | 应用类型，如 `desktop-application` / `console-application` / `addon` |
| `id` | string | 应用 ID |
| `name` | string | 应用名称（优先返回中文，兜底英文） |
| `summary` | string | 简短描述（优先中文） |
| `description` | string | 详细描述（优先中文） |
| `developer_name` | string | 开发者名称 |
| `project_license` | string | 项目许可证 |
| `icon` | string/null | 本地 LOGO 相对路径，无本地资源时为 `null` |
| `icons` | object[] | 标准图标数组（兼容 Flathub 格式） |
| `screenshots` | object[] | 截图数组（优先本地截图，过滤隐藏，追加自定义上传） |
| `releases` | object[] | 版本发布记录 |
| `urls` | object | 链接：`homepage` / `donation` / `help` / `translate` 等 |
| `categories` | string[] | 分类列表（优先中文分类） |
| `keywords` | string[] | 关键词标签 |
| `is_free_license` | bool | 是否自由许可 |
| `isMobileFriendly` | bool | 是否适配移动端 |
| `is_eol` | bool | 是否已停止维护 |

### 异常响应

| HTTP 状态码 | message | 说明 |
|:-----------:|---------|------|
| 404 | 应用不存在 | 应用 ID 不存在或已被隐藏 |
| 500 | 获取应用详情失败 | 服务器内部错误 |

---

## 3. 应用搜索

> 多条件搜索应用，返回本地化后的应用摘要列表。

```
GET /api/v2/search
```

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|:----:|--------|------|
| `keyword` | string | 否 | — | 名称/摘要关键词（模糊匹配中英文） |
| `category` | string | 否 | — | 分类筛选（模糊匹配） |
| `keyword_tag` | string | 否 | — | 关键词标签筛选 |
| `developer` | string | 否 | — | 开发者名称筛选（模糊匹配） |
| `type` | string | 否 | — | 应用类型精确匹配：`desktop-application` / `console-application` / `addon` 等 |
| `license` | string | 否 | — | 许可证关键词筛选（模糊匹配） |
| `mobile` | string | 否 | — | 移动端适配：`true` / `false` |
| `free` | string | 否 | — | 自由许可：`true` / `false` |
| `eol` | string | 否 | — | 停止维护：`true` / `false` |
| `page` | int | 否 | `1` | 页码 |
| `pageSize` | int | 否 | `20` | 每页条数，上限 500 |
| `sort` | string | 否 | `name` | 排序方式：`name`（按名称）、`created`（按创建时间）、`updated`（按更新时间） |

### 响应示例

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "list": [
      {
        "id": "org.gimp.GIMP",
        "name": "GIMP",
        "summary": "GNU 图像处理程序",
        "developer_name": "The GIMP Team",
        "type": "desktop-application",
        "project_license": "GPL-3.0+",
        "categories": ["Graphics", "Photography"],
        "keywords": ["image", "editor", "photo"],
        "is_free_license": true,
        "isMobileFriendly": false,
        "is_eol": false,
        "is_recommended": true
      }
    ],
    "total": 42,
    "page": 1,
    "pageSize": 20
  }
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `list` | object[] | 应用摘要列表 |
| ├ `id` | string | 应用 ID |
| ├ `name` | string | 应用名称（优先中文） |
| ├ `summary` | string | 简短描述（优先中文） |
| ├ `developer_name` | string | 开发者名称 |
| ├ `type` | string | 应用类型 |
| ├ `project_license` | string | 许可证 |
| ├ `categories` | string[] | 分类列表 |
| ├ `keywords` | string[] | 关键词 |
| ├ `is_free_license` | bool | 是否自由许可 |
| ├ `isMobileFriendly` | bool | 是否适配移动端 |
| ├ `is_eol` | bool | 是否停止维护 |
| └ `is_recommended` | bool | 是否被管理员推荐 |
| `total` | int | 搜索结果总数 |
| `page` | int | 当前页码 |
| `pageSize` | int | 当前页大小 |

---

## 4. 分类列表

> 获取所有应用分类（来自 Flathub 同步缓存）。

```
GET /api/v2/collection/category
```

### 响应示例

```json
{
  "code": 0,
  "message": "ok",
  "data": [
    "AudioVideo",
    "Development",
    "Education",
    "Game",
    "Graphics",
    "Network",
    "Office",
    "Science",
    "System",
    "Utility"
  ]
}
```

### 说明

- 返回值为字符串数组，直接列出所有可用分类
- 数据来自 `api_cache` 表的同步缓存，未同步时返回 404

---

## 5. 分类应用

> 按分类查询应用列表，返回 Flathub 兼容格式。

```
GET /api/v2/collection/category/:category
```

### 路径参数

| 参数 | 类型 | 说明 |
|------|------|------|
| `category` | string | 分类名称，如 `Game` / `Graphics`，不区分大小写 |

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|:----:|--------|------|
| `page` | int | 否 | `1` | 页码 |
| `hitsPerPage` | int | 否 | `25` | 每页条数，上限 500 |

### 响应示例

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "hits": [
      {
        "name": "GIMP",
        "keywords": ["image", "editor", "photo"],
        "summary": "GNU 图像处理程序",
        "description": "GIMP 是一个跨平台的图像编辑器……",
        "id": "org.gimp.GIMP",
        "type": "desktop-application",
        "project_license": "GPL-3.0+",
        "is_free_license": true,
        "app_id": "org.gimp.GIMP",
        "icon": "/uploads/logos/org.gimp.GIMP.png",
        "main_categories": "Graphics",
        "developer_name": "The GIMP Team",
        "isMobileFriendly": false,
        "_localized": true
      }
    ],
    "query": "Graphics",
    "processingTimeMs": 0,
    "hitsPerPage": 25,
    "page": 1,
    "totalPages": 3,
    "totalHits": 62
  }
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `hits` | object[] | 应用列表（兼容 Flathub 搜索命中格式） |
| ├ `id` / `app_id` | string | 应用 ID |
| ├ `name` | string | 应用名称（优先中文） |
| ├ `summary` / `description` | string | 描述（优先中文） |
| ├ `icon` | string/null | 本地 LOGO 路径 |
| ├ `main_categories` | string | 主分类（优先中文分类名） |
| ├ `type` | string | 应用类型 |
| ├ `developer_name` | string | 开发者 |
| ├ `project_license` | string | 许可证 |
| ├ `keywords` | string[] | 关键词 |
| ├ `is_free_license` | bool | 是否自由许可 |
| ├ `isMobileFriendly` | bool | 是否适配移动端 |
| └ `_localized` | bool | 标记已进行本地化处理 |
| `query` | string | 查询的分类 |
| `processingTimeMs` | int | 处理耗时（固定返回 `0`） |
| `hitsPerPage` | int | 每页条数 |
| `page` | int | 当前页码 |
| `totalPages` | int | 总页数 |
| `totalHits` | int | 总命中数 |

---

## 6. 收藏集

> 获取缓存的 Flathub 收藏集数据，自动注入本地化信息。

```
GET /api/v2/collection/:type
```

### 路径参数

| 参数 | 类型 | 可选值 | 说明 |
|------|------|--------|------|
| `type` | string | `popular` / `trending` / `recently-added` / `recently-updated` / `mobile` | 收藏集类型 |

### 查询参数

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|:----:|--------|------|
| `page` | int | 否 | `1` | 页码 |
| `pageSize` | int | 否 | `20` | 每页条数，上限 500 |

### 响应格式说明

响应格式取决于缓存数据的原始结构，当前 `data` 可能为：

- **纯数组**（`raw_data` 直接是数组）：返回本地化后的应用对象数组
- **`{ hits: [...] }`**：返回结构不变，`hits` 数组本地化
- **`{ apps: [...] }`**：返回结构不变，`apps` 数组本地化

### 响应示例（纯数组格式）

```json
{
  "code": 0,
  "message": "ok",
  "data": [
    {
      "app_id": "org.gimp.GIMP",
      "name": "GIMP",
      "summary": "GNU 图像处理程序",
      "description": "GIMP 是一个跨平台的图像编辑器……",
      "icon": "/uploads/logos/org.gimp.GIMP.png",
      "screenshots": [ ... ],
      "main_categories": ["Graphics"],
      "_localized": true
    }
  ]
}
```

### 响应示例（hits 格式）

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "hits": [ ... ],
    "query": "popular",
    "processingTimeMs": 0,
    "hitsPerPage": 20,
    "page": 1,
    "totalPages": 5,
    "totalHits": 100
  }
}
```

### 每个应用对象的注入字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | string | 名称（覆盖原始英文，优先中文） |
| `summary` | string | 摘要（覆盖原始，优先中文） |
| `description` | string | 描述（覆盖原始，优先中文） |
| `main_categories` | string[] | 中文分类（追加，取决于是否有本地化数据） |
| `screenshots` | object[] | 截图（追加，取决于是否有本地化数据） |
| `icon` | string | LOGO（替换为本地路径，取决于是否有本地资源） |
| `_localized` | bool | 固定为 `true`，标记已本地化 |

### 错误响应

| HTTP 状态码 | message | 说明 |
|:-----------:|---------|------|
| 400 | 无效的收藏集类型: xxx | `type` 参数不在合法列表中 |
| 404 | 收藏集数据尚未同步 | 该类型数据尚未从 Flathub 同步 |

---

## 7. 每日精选

> 返回每日精选应用，兼容 Flathub 原生格式，优先本地化。

```
GET /api/v2/app-picks/app-of-the-day[/:date]
```

### 路径参数

| 参数 | 类型 | 必填 | 说明 |
|------|------|:----:|------|
| `date` | string | 否 | 日期，当前版本忽略日期参数，返回最新每日精选 |

### 响应示例

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "app_id": "org.gimp.GIMP",
    "name": "GIMP",
    "summary": "GNU 图像处理程序",
    "description": "GIMP 是一个跨平台的图像编辑器……",
    "icon": "/uploads/logos/org.gimp.GIMP.png",
    "screenshots": [ ... ],
    "_localized": true
  }
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `app_id` | string | 应用 ID |
| `name` | string | 应用名称（优先中文） |
| `summary` | string | 简短描述（优先中文） |
| `description` | string | 详细描述（优先中文） |
| `icon` | string/null | 本地 LOGO 路径 |
| `screenshots` | object[] | 截图数组（过滤隐藏，追加自定义） |
| `_localized` | bool | 标记已本地化处理 |

### 错误响应

| HTTP 状态码 | message | 说明 |
|:-----------:|---------|------|
| 404 | App Pick 数据尚未同步 | 每日精选尚未从 Flathub 同步 |

---

## 8. 每周精选

> 返回每周精选应用列表，兼容 Flathub 原生格式，优先本地化。
> 支持管理员自定义应用列表（通过 `app_picks_localized` 配置）。

```
GET /api/v2/app-picks/apps-of-the-week[/:date]
GET /api/v2/app-picks/app-of-the-week[/:date]
```

### 路径参数

| 参数 | 类型 | 必填 | 说明 |
|------|------|:----:|------|
| `date` | string | 否 | 日期，当前版本忽略日期参数，返回最新每周精选 |

### 响应示例

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "apps": [
      {
        "app_id": "org.gimp.GIMP",
        "position": 1,
        "isFullscreen": false,
        "name": "GIMP",
        "summary": "GNU 图像处理程序",
        "icon": "/uploads/logos/org.gimp.GIMP.png",
        "screenshots": [ ... ]
      }
    ],
    "title": "本周推荐",
    "subtitle": "精选开源应用",
    "description": "每周精选优质开源应用",
    "_localized": true
  }
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `apps` | object[] | 应用列表 |
| ├ `app_id` | string | 应用 ID |
| ├ `position` | int | 排序位置 |
| ├ `isFullscreen` | bool | 是否全屏展示 |
| ├ `name` | string | 应用名称（优先中文） |
| ├ `summary` | string | 简短描述（优先中文） |
| ├ `icon` | string/null | 本地 LOGO 路径 |
| └ `screenshots` | object[] | 截图数组（过滤隐藏，追加自定义） |
| `title` | string | 标题（管理员自定义中文标题，可选） |
| `subtitle` | string | 副标题（管理员自定义，可选） |
| `description` | string | 描述（管理员自定义，可选） |
| `_localized` | bool | 标记已本地化处理 |

### 应用选取逻辑

1. 如果 `app_picks_localized` 表中存在管理员自定义的 `app_ids` 数组 → 使用自定义列表
2. 否则 → 使用 Flathub 同步缓存的原始 `apps` 列表
3. 每个应用注入本地化名称/摘要/LOGO/截图

### 错误响应

| HTTP 状态码 | message | 说明 |
|:-----------:|---------|------|
| 404 | App Pick 数据尚未同步 | 每周精选尚未从 Flathub 同步 |

---

## 附录：错误码总表

| code | 说明 |
|:----:|------|
| `0` | 成功 |
| `-1` | 通用服务器错误 |
| `400` | 请求参数错误（无业务错误码时 `code` 为 `-1`） |

## 附录：数据来源

| 数据表 | 用途 |
|--------|------|
| `apps_original` | 原始 Flathub 应用数据（含 `metadata` JSONB 字段存本地化图片路径） |
| `apps_localized` | 本地化文本（中文名/描述/分类/截图管理） |
| `collection_cache` | Flathub 收藏集缓存 |
| `app_picks` | 每日/每周精选缓存 |
| `app_picks_localized` | 本地化管理的人工精选配置 |
| `api_cache` | 分类列表缓存 |
