<script setup>
// 页脚链接分组与主站（Flatpak-Website）Footer.vue 保持一致：
// 导航 = 站内入口（各站不同）；相关链接 = 两站互为镜像（本站指主站，主站指本站应用商店）；
// 协议与声明 = 统一四项，法律页面在主站，用绝对地址外跳；友情链接 = 两站同款
const groups = [
  {
    title: '导航',
    links: [
      { label: '浏览应用', to: '/' },
      { label: '分类筛选', to: '/filter/all' },
      { label: '搜索', to: '/search' },
      { label: '我的', to: '/me' },
      { label: '应用管理', to: '/manage/apps' },
      { label: '关于本站', href: 'https://flatpak.cn/about', external: true },
    ],
  },
  {
    title: '相关链接',
    links: [
      { label: 'FlatpakCN 官网', href: 'https://flatpak.cn', external: true },
      { label: 'Flatpak 项目官网', href: 'https://flatpak.org/', external: true },
      { label: 'Flathub', href: 'https://flathub.org/', external: true },
      { label: '网站地图', href: '/sitemap.xml' },
      { label: '云原生构建（CNB）', href: 'https://cnb.cool/FlatpakCN/Flatpak-Apps', external: true },
    ],
  },
  {
    title: '协议与声明',
    links: [
      { label: '隐私政策', href: 'https://flatpak.cn/privacy', external: true },
      { label: '用户协议', href: 'https://flatpak.cn/terms', external: true },
      { label: '版权声明', href: 'https://flatpak.cn/copyright', external: true },
      { label: '侵权投诉', href: 'https://flatpak.cn/infringement', external: true },
    ],
  },
  {
    title: '友情链接',
    links: [{ label: 'Getdesk.top', href: 'https://getdesk.top', external: true }],
  },
];

const beian = {
  icp: '皖ICP备2023011518号-5',
  icpLink: 'https://beian.miit.gov.cn',
  gongan: '苏公网安备32050802012462号',
  gonganLink: 'https://beian.mps.gov.cn/#/query/webSearch?code=32050802012462',
};
</script>

<template>
  <footer class="fp-footer app-footer">
    <div class="container-xl">
      <div class="fp-footer__main row g-4">
        <div class="col-lg-3">
          <div class="d-flex align-items-center gap-2 fw-bold fs-5">
            <span class="fp-brand-mark" aria-hidden="true"></span>
            Flatpak Apps
          </div>
          <p class="fp-footer__description small mt-2 mb-0">浏览、搜索、安装与管理 Linux 上的 Flatpak 应用。</p>
        </div>
        <nav class="col-lg-9" aria-label="页脚导航">
          <div class="row g-4">
            <div v-for="group in groups" :key="group.title" class="col-6 col-sm-3">
              <p class="fw-semibold mb-2">{{ group.title }}</p>
              <ul class="list-unstyled mb-0">
                <li v-for="link in group.links" :key="link.to || link.href">
                  <RouterLink v-if="link.to" :to="link.to" class="fp-footer__link fp-focus">
                    {{ link.label }}
                  </RouterLink>
                  <a
                    v-else
                    :href="link.href"
                    :target="link.external ? '_blank' : undefined"
                    :rel="link.external ? 'noopener' : undefined"
                    class="fp-footer__link fp-focus"
                  >
                    {{ link.label }}<i v-if="link.external" class="bi bi-arrow-up-right ms-1" aria-hidden="true"></i>
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </nav>
      </div>

      <div class="fp-footer__registry d-flex flex-wrap align-items-center gap-1 gap-md-3">
        <a :href="beian.icpLink" target="_blank" rel="noopener" class="fp-footer__link fp-focus">{{ beian.icp }}</a>
        <a :href="beian.gonganLink" target="_blank" rel="noopener" class="fp-footer__link fp-focus d-inline-flex align-items-center gap-2">
          <img src="/gongan.webp" alt="" width="16" height="16" loading="lazy">
          {{ beian.gongan }}
        </a>
      </div>
    </div>
  </footer>
</template>

<style scoped>
@media (max-width: 767.98px) {
  .app-footer {
    padding-bottom: var(--app-bottom-nav-height);
  }
}
</style>
