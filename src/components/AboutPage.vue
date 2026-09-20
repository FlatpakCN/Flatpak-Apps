<script setup>
/**
 * 关于页面：介绍本站（Flatpak Apps）与 Flatpak 生态。
 * 结构融合 Flathub（用户 / 开发者 / 联系）与 FlatpakCN
 * （项目介绍 / Flatpak 项目 / 联系我们 / 版权声明）两个关于页。
 */
</script>

<template>
  <div class="about-page app-page">
    <!-- 头部 -->
    <div class="text-center py-4">
      <img src="/favicon.svg" alt="" width="64" height="64" class="mb-3" />
      <h1 class="h3 fw-bold mb-2">关于我们</h1>
      <p class="text-body-secondary mb-0 mx-auto about-lead">
        了解 Flatpak Apps —— 面向 Linux 的 Flatpak 应用商店。
      </p>
    </div>

    <!-- 项目介绍 -->
    <section class="card app-card">
      <div class="card-body">
        <h2 class="h5 fw-semibold mb-3">Flatpak Apps</h2>
        <p class="mb-2">
          Flatpak Apps 是一个专注于 Flatpak 应用分发的中文网站，致力于为中文用户提供方便、安全的应用安装体验，
          提供应用的浏览、搜索、安装与管理功能。
        </p>
        <p class="mb-0">
          本站是 Flatpak 社区的中文镜像站点，旨在降低中文用户使用 Flatpak 技术的门槛，
          让更多 Linux 用户享受到跨发行版应用分发的便利。
        </p>
      </div>
    </section>

    <!-- 关于 Flatpak 项目 -->
    <section class="card app-card">
      <div class="card-body">
        <h2 class="h5 fw-semibold mb-3">关于 Flatpak 项目</h2>
        <p class="mb-2">
          Flatpak 由独立的社区开发，由贡献者、志愿者和支持组织共同组成。
          它是一个真正的上游开源项目，致力于为所有人提供可用的技术和服务，不绑定任何单一厂商。
        </p>
        <p class="mb-2">
          我们与其他自由软件项目保持紧密联系，包括 Freedesktop 项目。
          所有代码均自由开放，无需签署贡献者协议；欢迎志愿者与支持组织以平等的合作伙伴身份加入。
        </p>
        <p class="text-body-secondary small mb-0">
          内容源自
          <a href="https://flatpak.org/about" target="_blank" rel="noopener">flatpak.org/about</a>，
          版权说明见下方「版权声明」。
        </p>
      </div>
    </section>

    <!-- 用户 -->
    <section class="card app-card">
      <div class="card-body">
        <h2 class="h5 fw-semibold mb-3">
          <i class="bi bi-person me-2 text-primary" aria-hidden="true"></i>用户
        </h2>
        <ul class="about-list mb-3">
          <li>
            <strong>海量应用，随心选择</strong> — 从您熟悉的大厂应用，到新兴的独立开发者佳作，数千款应用满足您的所需。
          </li>
          <li>
            <strong>透明安全</strong> — 清晰可见应用是否已通过开发者验证、所需权限，以及是否开源并可审计。
          </li>
          <li>
            <strong>精心策划</strong> — 通过首页轮播、每日推荐与分类精选，发现有趣且优质的应用。
          </li>
          <li>
            <strong>随处可用，设备无界</strong> — 无论您使用 Steam Deck、强大的 Linux 工作站、树莓派，还是罕见的 Linux 手机，都能获得合适的应用。
          </li>
        </ul>
        <div class="d-flex flex-wrap gap-2">
          <router-link to="/filter/all" class="btn btn-primary btn-sm">
            <i class="bi bi-grid me-1" aria-hidden="true"></i>浏览应用
          </router-link>
          <router-link to="/manage/apps" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-gear me-1" aria-hidden="true"></i>管理已安装应用
          </router-link>
        </div>
      </div>
    </section>

    <!-- 开发者 -->
    <section class="card app-card">
      <div class="card-body">
        <h2 class="h5 fw-semibold mb-3">
          <i class="bi bi-code-slash me-2 text-primary" aria-hidden="true"></i>开发者
        </h2>
        <ul class="about-list mb-3">
          <li>
            <strong>触达数百万用户</strong> — Flathub 在多个 Linux 发行版中开箱即用，拥有庞大的活跃用户群。
          </li>
          <li>
            <strong>独立透明</strong> — 一个草根开源社区，致力于提供生态系统中的精华之作。
          </li>
          <li>
            <strong>清晰的文档和指南</strong> — 详尽的打包文档、数千公开的应用清单以及庞大的社区，确保您随时都能获得帮助。
          </li>
          <li>
            <strong>原生应用商店集成</strong> — 告别网页下载；应用和自动更新直接在用户期望的原生应用商店客户端中完成。
          </li>
        </ul>
        <div class="d-flex flex-wrap gap-2">
          <a
            href="https://docs.flathub.org/docs/category/for-app-authors"
            target="_blank"
            rel="noopener"
            class="btn btn-primary btn-sm"
          >
            <i class="bi bi-box-arrow-up-right me-1" aria-hidden="true"></i>发布应用
          </a>
          <a
            href="https://cnb.cool/FlatpakCN/Flatpak-Apps"
            target="_blank"
            rel="noopener"
            class="btn btn-outline-secondary btn-sm"
          >
            <i class="bi bi-git me-1" aria-hidden="true"></i>源代码
          </a>
        </div>
      </div>
    </section>

    <!-- FlatpakCN 运行时 -->
    <section class="card app-card">
      <div class="card-body">
        <h2 class="h5 fw-semibold mb-3">
          <i class="bi bi-cpu me-2 text-primary" aria-hidden="true"></i>FlatpakCN 运行时
        </h2>
        <p class="mb-2">
          FlatpakCN 运行时是本机后台服务，为「应用管理」提供安装、卸载、更新等本地 Flatpak 操作能力，
          通过本地 HTTP API 与网页通信，自动识别架构、可注册开机自启。
        </p>
        <p class="mb-2">
          安装运行时后，您可以在本站直接管理已安装的应用与运行时：查看列表、检查更新、一键卸载、
          导出/导入应用列表等，无需命令行。
        </p>
        <p class="text-body-secondary small mb-2">
          运行时为开源软件，仅在本地监听，不会上传您的个人数据。
        </p>
        <div class="d-flex flex-wrap gap-2">
          <a
            href="https://cnb.cool/FlatpakCN/Flatpak-Runtime"
            target="_blank"
            rel="noopener"
            class="btn btn-outline-secondary btn-sm"
          >
            <i class="bi bi-git me-1" aria-hidden="true"></i>源代码仓库
          </a>
          <router-link to="/manage/settings" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-gear me-1" aria-hidden="true"></i>连接设置
          </router-link>
        </div>
      </div>
    </section>

    <!-- 相关链接 -->
    <section class="card app-card">
      <div class="card-body">
        <h2 class="h5 fw-semibold mb-3">相关链接</h2>
        <h3 class="h6 text-body-secondary mb-2">站内</h3>
        <div class="d-flex flex-wrap gap-2 mb-3">
          <router-link to="/" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-house me-1" aria-hidden="true"></i>首页
          </router-link>
          <router-link to="/filter/all" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-funnel me-1" aria-hidden="true"></i>分类筛选
          </router-link>
          <router-link to="/search" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-search me-1" aria-hidden="true"></i>搜索
          </router-link>
          <router-link to="/manage/apps" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-gear me-1" aria-hidden="true"></i>应用管理
          </router-link>
        </div>
        <h3 class="h6 text-body-secondary mb-2">站外</h3>
        <div class="d-flex flex-wrap gap-2">
          <a href="https://flatpak.cn" target="_blank" rel="noopener" class="btn btn-outline-secondary btn-sm">
            FlatpakCN 官网 <i class="bi bi-arrow-up-right ms-1" aria-hidden="true"></i>
          </a>
          <a href="https://flatpak.org/" target="_blank" rel="noopener" class="btn btn-outline-secondary btn-sm">
            Flatpak 官网 <i class="bi bi-arrow-up-right ms-1" aria-hidden="true"></i>
          </a>
          <a href="https://flathub.org/" target="_blank" rel="noopener" class="btn btn-outline-secondary btn-sm">
            Flathub <i class="bi bi-arrow-up-right ms-1" aria-hidden="true"></i>
          </a>
        </div>
      </div>
    </section>

    <!-- 联系我们 -->
    <section class="card app-card">
      <div class="card-body">
        <h2 class="h5 fw-semibold mb-3">
          <i class="bi bi-envelope me-2 text-primary" aria-hidden="true"></i>联系我们
        </h2>
        <div class="row g-3">
          <div class="col-12 col-md-6">
            <h3 class="h6 fw-semibold">问题与建议</h3>
            <p class="text-body-secondary small mb-2">
              在使用中遇到 Bug 或内容问题，欢迎到仓库提交 Issue，我们会认真对待每一条反馈。
            </p>
            <a
              href="https://cnb.cool/FlatpakCN/Flatpak-Apps"
              target="_blank"
              rel="noopener"
              class="about-link"
            >
              <i class="bi bi-git me-1" aria-hidden="true"></i>提交 Issue
            </a>
          </div>
          <div class="col-12 col-md-6">
            <h3 class="h6 fw-semibold">开发者与用户</h3>
            <p class="text-body-secondary small mb-2">
              与社区的其他成员交流使用经验、分享专业知识。
            </p>
            <a href="https://flatpak.cn" target="_blank" rel="noopener" class="about-link">
              <i class="bi bi-people me-1" aria-hidden="true"></i>FlatpakCN 社区
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- 版权声明 -->
    <section class="card app-card">
      <div class="card-body">
        <h2 class="h5 fw-semibold mb-3">版权声明</h2>
        <p class="mb-2">
          <strong>本站（Flatpak Apps）</strong>：本站原创内容（页面设计、本地化文本等）版权归本站所有，欢迎转载，但请注明出处并保留本站链接。
        </p>
        <p class="mb-2">
          <strong>应用数据（Flathub）</strong>：本站基于
          <a href="https://flathub.org/" target="_blank" rel="noopener">Flathub</a>
          的公开数据构建，应用信息、截图与图标版权归各自开发者所有。
        </p>
        <p class="mb-2">
          <strong>Flatpak 项目（flatpak.org）</strong>：本站引用的 Flatpak 官方内容版权归 Flatpak 团队所有，
          遵循
          <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>
          许可。
        </p>
        <p class="text-body-secondary small mb-0">
          如果没有更广泛的 Flatpak 与 Flathub 社区的慷慨支持，本站就不可能存在。
          我们感谢所有过去和现在的贡献者、赞助者和组织。
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* 卡片观感对齐 AppCard：无边框、圆角、常驻阴影 */
.about-page .card {
  border: 0;
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow);
}

.about-lead {
  max-width: 36rem;
}

.about-list {
  padding-left: 1.25rem;
}

.about-list li {
  margin-bottom: 0.5rem;
}

.about-link {
  color: var(--bs-link-color);
  text-decoration: none;
  font-size: 0.875rem;
}

.about-link:hover {
  text-decoration: underline;
}
</style>
