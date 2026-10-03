<script setup>
/** 底部页脚：品牌、站内导航、相关链接、友情链接与备案信息 */

const navLinks = [
  { label: '浏览应用', icon: 'bi-compass', to: '/' },
  { label: '分类筛选', icon: 'bi-funnel', to: '/filter/all' },
  { label: '搜索', icon: 'bi-search', to: '/search' },
  { label: '我的', icon: 'bi-person', to: '/me' },
  { label: '应用管理', icon: 'bi-gear', to: '/manage/apps' },
  // 关于页已合并至主站，此处外链跳转
  { label: '关于本站', icon: 'bi-info-circle', href: 'https://flatpak.cn/about', external: true },
];

const relatedLinks = [
  { label: 'FlatpakCN 官网', icon: 'bi-arrow-up-right', href: 'https://flatpak.cn', external: true },
  { label: 'Flatpak 官网', icon: 'bi-arrow-up-right', href: 'https://flatpak.org/', external: true },
  { label: 'Flathub', icon: 'bi-arrow-up-right', href: 'https://flathub.org/', external: true },
  { label: '云原生构建（CNB）', icon: 'bi-git', href: 'https://cnb.cool/FlatpakCN/Flatpak-Apps', external: true },
  { label: '隐私政策', icon: 'bi-shield-lock', href: 'https://flatpak.cn/privacy', external: true },
];

// 新增友链按此格式追加：{ name: 站点名称, url: 网址, icon: Bootstrap 图标类名 }
const friendLinks = [
  { name: 'Getdesk.top', url: 'https://getdesk.top', icon: 'bi-display' },
];

const beian = {
  icp: '皖ICP备2023011518号-5',
  icpLink: 'https://beian.miit.gov.cn',
  gongan: '苏公网安备32050802012462号',
  gonganLink: 'https://beian.mps.gov.cn/#/query/webSearch?code=32050802012462',
};
</script>

<template>
  <footer class="app-footer">
    <div class="footer-watermark" aria-hidden="true"></div>

    <div class="container-xl position-relative">
      <div class="row g-4">
        <!-- 品牌：左侧占更大比例 -->
        <div class="col-12 col-md-6 col-lg-4 text-center text-md-start">
          <div class="d-flex align-items-center justify-content-center justify-content-md-start gap-2 fw-bold footer-brand">
            <img src="/logo-white.svg" alt="Flatpak" height="36" />
            Flatpak Apps
          </div>
          <p class="footer-desc mb-0">
            Linux 应用商店，浏览、搜索、安装与管理 Flatpak 应用。
          </p>
        </div>

        <div class="col-12 col-md-6 col-lg-8">
          <div class="footer-columns">
            <!-- 站内导航 -->
            <div>
              <!-- 标题不用 h 标签：避免破坏页面标题层级顺序（heading-order 审计项） -->
              <div class="footer-title">导航</div>
              <ul class="list-unstyled mb-0">
                <li v-for="link in navLinks" :key="link.to || link.href">
                  <!-- 站内路由链接 -->
                  <router-link v-if="link.to" :to="link.to" class="footer-link">
                    <i :class="['bi', link.icon, 'me-2']" aria-hidden="true"></i>{{ link.label }}
                  </router-link>
                  <!-- 外部链接 -->
                  <a
                    v-else
                    :href="link.href"
                    class="footer-link"
                    :target="link.external ? '_blank' : undefined"
                    :rel="link.external ? 'noopener' : undefined"
                  >
                    <i :class="['bi', link.icon, 'me-2']" aria-hidden="true"></i>{{ link.label }}
                  </a>
                </li>
              </ul>
            </div>

            <!-- 相关链接 -->
            <div>
              <div class="footer-title">相关链接</div>
              <ul class="list-unstyled mb-0">
                <li v-for="link in relatedLinks" :key="link.to || link.href">
                  <!-- 站内路由链接 -->
                  <router-link v-if="link.to" :to="link.to" class="footer-link">
                    <i :class="['bi', link.icon, 'me-2']" aria-hidden="true"></i>{{ link.label }}
                  </router-link>
                  <!-- 外部链接 -->
                  <a
                    v-else
                    :href="link.href"
                    class="footer-link"
                    :target="link.external ? '_blank' : undefined"
                    :rel="link.external ? 'noopener' : undefined"
                  >
                    <i :class="['bi', link.icon, 'me-2']" aria-hidden="true"></i>{{ link.label }}
                  </a>
                </li>
              </ul>
            </div>

            <!-- 友情链接（第三列） -->
            <div v-if="friendLinks.length">
              <div class="footer-title">
                <i class="bi bi-link-45deg me-2" aria-hidden="true"></i>友情链接
              </div>
              <ul class="list-unstyled mb-0">
                <li v-for="link in friendLinks" :key="link.url">
                  <a :href="link.url" target="_blank" rel="noopener" class="footer-link">
                    <i :class="['bi', link.icon, 'me-2']" aria-hidden="true"></i>{{ link.name }}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 备案信息 -->
    <div class="footer-beian mt-4 py-3">
      <div
        class="container-xl d-flex flex-column flex-md-row align-items-center justify-content-between gap-2"
      >
        <a :href="beian.icpLink" target="_blank" rel="noopener" class="footer-link">{{ beian.icp }}</a>
        <a
          :href="beian.gonganLink"
          target="_blank"
          rel="noopener"
          class="footer-link d-inline-flex align-items-center gap-2"
        >
          <img src="/gongan.webp" alt="公安备案" height="20" />
          {{ beian.gongan }}
        </a>
      </div>
    </div>
  </footer>
</template>

<style scoped>
/* 品牌右侧的三个链接列：等宽平分剩余空间，窄屏自动换行 */
.footer-columns {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
}

.footer-columns > * {
  flex: 1 1 0;
  /* 小于这个宽度就换行，避免挤成一团 */
  min-width: 8rem;
}

/* 页脚：黑底白字，参考 FlatpakCN 官网 */
.app-footer {
  position: relative;
  overflow: hidden;
  margin-top: 2rem;
  padding: 2rem 0 0;
  background-color: #000;
  color: #fff;
}

/* 右侧 Logo 水印 */
.footer-watermark {
  position: absolute;
  right: 0;
  bottom: 0;
  height: 100%;
  width: -webkit-fill-available;
  width: -moz-available;
  background: url('/favicon.svg') no-repeat bottom right;
  background-size: contain;
  opacity: 0.2;
  pointer-events: none;
}

.footer-brand {
  font-size: 1.5rem;
  line-height: 1;
}

.footer-desc {
  margin-top: 0.75rem;
  font-size: 0.875rem;
  color: rgba(255, 255, 255, 0.7);
  max-width: 24rem;
}

.footer-title {
  margin-bottom: 0.75rem;
  font-size: 0.95rem;
  font-weight: 600;
}

.footer-link {
  display: inline-block;
  padding: 0.125rem 0;
  color: #fff;
  font-size: 0.875rem;
  text-decoration: none;
}

.footer-link:hover {
  color: rgba(255, 255, 255, 0.8);
  text-decoration: underline;
}

.list-unstyled li {
  margin-bottom: 0.5rem;
}

/* 备案条 */
.footer-beian {
  position: relative;
  background-color: #000;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}

.footer-beian .footer-link {
  color: rgba(255, 255, 255, 0.75);
  font-size: 0.75rem;
}

.footer-beian .footer-link:hover {
  color: #fff;
}

/* 移动端：底部导航是 fixed 的，让页脚底部的黑色区域延伸过去，避免露出一条空隙 */
@media (max-width: 767.98px) {
  .app-footer {
    padding-bottom: var(--app-bottom-nav-height);
  }
}
</style>
