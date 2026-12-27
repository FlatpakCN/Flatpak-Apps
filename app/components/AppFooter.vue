<script setup>
import AppIcon from './AppIcon.vue';
// 页脚按「发现应用 / 帮助与资源」两组收敛；安装、关于等帮助入口统一指向主站。
const groups = [
  {
    title: '发现应用',
    links: [
      { label: '浏览应用', to: '/' },
      { label: '应用分类', to: '/filter/all' },
      { label: '搜索应用', to: '/search' },
      { label: '应用集', to: '/collections' },
    ],
  },
  {
    title: '帮助与资源',
    links: [
      { label: '安装与配置', href: 'https://flatpak.cn/distro', external: true },
      { label: 'FlatpakCN 中文网', href: 'https://flatpak.cn', external: true },
      { label: '关于与联系', href: 'https://flatpak.cn/about', external: true },
    ],
  },
];

const policies = [
  { label: '隐私政策', href: 'https://flatpak.cn/privacy' },
  { label: '用户协议', href: 'https://flatpak.cn/terms' },
  { label: '版权声明', href: 'https://flatpak.cn/copyright' },
  { label: '侵权投诉', href: 'https://flatpak.cn/infringement' },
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
    <div class="fp-shell">
      <div class="fp-footer__main row g-4">
        <div class="col-12 lg:col-4">
          <RouterLink to="/" class="fp-footer__brand d-inline-flex align-items-center gap-2 fw-bold fs-md fp-focus">
            <span class="fp-brand-mark" aria-hidden="true"></span>
            Flatpak Apps
          </RouterLink>
          <p class="fp-footer__description small mt-2 mb-0">浏览、搜索、安装与管理 Linux 上的 Flatpak 应用。</p>
        </div>
        <nav
          v-for="group in groups"
          :key="group.title"
          class="col-6 lg:col-4"
          :aria-label="group.title"
        >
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
                {{ link.label }}<AppIcon name="arrow-up-right" v-if="link.external" class="ms-1" aria-hidden="true" />
              </a>
            </li>
          </ul>
        </nav>
      </div>

      <div class="fp-footer__legal">
        <div class="fp-footer__policies">
          <a v-for="policy in policies" :key="policy.href" :href="policy.href" target="_blank" rel="noopener" class="fp-footer__link fp-focus">
            {{ policy.label }}
          </a>
        </div>
        <div class="fp-footer__registry">
          <a :href="beian.icpLink" target="_blank" rel="noopener" class="fp-footer__link fp-focus">{{ beian.icp }}</a>
          <a :href="beian.gonganLink" target="_blank" rel="noopener" class="fp-footer__link fp-focus d-inline-flex align-items-center gap-2">
            <img src="/gongan.webp" alt="" width="16" height="16" loading="lazy">
            {{ beian.gongan }}
          </a>
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.fp-footer__brand {
  color: inherit;
  text-decoration: none;
}

@media (max-width: 767.98px) {
  .app-footer {
    padding-bottom: calc(var(--app-bottom-nav-height) + env(safe-area-inset-bottom, 0px));
  }
}
</style>
