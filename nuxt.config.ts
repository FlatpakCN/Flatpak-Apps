import { publicPages } from './scripts/public-pages.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rootDir = process.cwd();
const publicApiBase = (process.env.VITE_API_BASE_URL ?? 'https://api.flatpak.cn')
  .trim()
  .replace(/\/+$/, '');
const apiBase = (process.env.API_BASE_URL || publicApiBase || 'https://api.flatpak.cn')
  .trim()
  .replace(/\/+$/, '');
const jumbotronAccountUrl = (
  process.env.VITE_JUMBOTRON_ACCOUNT_URL || 'https://auth.jumbotron.cn/'
).trim();
const latestRuntimeVersion = (process.env.VITE_LATEST_RUNTIME_VERSION || '0.3.2612091')
  .trim()
  .replace(/^v/i, '');

const themeInitScript = readFileSync(resolve(rootDir, 'app/assets/theme-init.js'), 'utf8');
const browserCheckScript = readFileSync(resolve(rootDir, 'app/assets/browser-check.js'), 'utf8');

const DEFAULT_TITLE = 'Flatpak Apps - Linux应用商店';
const DEFAULT_DESCRIPTION = 'Flatpak Apps - Linux 应用商店，浏览和搜索 Flatpak 应用';
const SITE_ORIGIN = (process.env.SITE_ORIGIN || 'https://apps.flatpak.cn').replace(/\/+$/, '');
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/favicon.svg`;


export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  telemetry: false,
  css: [
    'bootstrap/dist/css/bootstrap.min.css',
    '~/assets/css/style.css',
    '~/assets/css/flatpak-theme.css',
    '~/assets/css/catalog.css',

  ],
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      title: DEFAULT_TITLE,
      titleTemplate: undefined,
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1.0' },
        { name: 'description', content: DEFAULT_DESCRIPTION },
        { name: 'keywords', content: 'Flatpak,Linux,Flatpak Apps,应用商店' },
        { name: 'robots', content: 'index, follow' },
        { name: 'color-scheme', content: 'light dark' },
        { name: 'baidu-site-verification', content: 'codeva-DhlzPiO77e' },
        { name: 'baidu-site-verification', content: 'codeva-BZ9b8tbmyv' },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: DEFAULT_TITLE },
        { property: 'og:title', content: DEFAULT_TITLE },
        { property: 'og:description', content: DEFAULT_DESCRIPTION },
        { property: 'og:url', content: `${SITE_ORIGIN}/` },
        { property: 'og:image', content: DEFAULT_OG_IMAGE },
        { name: 'twitter:card', content: 'summary' },
        { name: 'twitter:title', content: DEFAULT_TITLE },
        { name: 'twitter:description', content: DEFAULT_DESCRIPTION },
        { name: 'twitter:image', content: DEFAULT_OG_IMAGE },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'preconnect', href: 'https://api.flatpak.cn', crossorigin: '' },
      ],
      script: [
        {
          key: 'theme-init',
          tag: 'script',
          innerHTML: themeInitScript,
        },
        {
          key: 'browser-check',
          tag: 'script',
          innerHTML: browserCheckScript,
        },
      ],
    },
  },
  runtimeConfig: {
    apiBase,
    upstreamTimeoutMs: Number(process.env.UPSTREAM_TIMEOUT_MS || 5000),
    dataSource: process.env.PUBLIC_DATA_SOURCE || 'public-api',
    public: {
      siteOrigin: SITE_ORIGIN,
      apiBase: publicApiBase,
      jumbotronAccountUrl,
      latestRuntimeVersion,
    },
  },
  routeRules: {
    // 开发时每次请求渲染最新模板，避免旧 HTML 与热更新后的 CSS 混用。
    ...(process.env.NODE_ENV === 'development' ? {} : Object.fromEntries(
      publicPages.map(({ path, revalidate }) => [path, { swr: revalidate }]),
    )),
    '/search': {
      headers: {
        'X-Robots-Tag': 'noindex, follow',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    },
    '/me': {
      ssr: false,
      headers: {
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    },
    '/manage': {
      ssr: false,
      headers: {
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    },
    '/manage/**': {
      ssr: false,
      headers: {
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    },
    '/collections/**': {
      headers: {
        'X-Robots-Tag': 'noindex, follow',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    },
    '/favorites': { redirect: '/me' },
    '/_nuxt/**': {
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
    },
    '/**': {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'SAMEORIGIN',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      },
    },
  },
  nitro: {
    // EdgeOne Makers 部署时由官方适配器（@edgeone/nuxt-pages，经 makers build 注入）改写输出目录；
    // 本地生产构建保持默认 node-server 产物 .output，便于 npm start 验证。
    devProxy: {
      '/api/v2': {
        target: process.env.DEV_API_TARGET || 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  vite: {
    define: {
      __FP_API_BASE_URL__: JSON.stringify(publicApiBase),
      __FP_JUMBOTRON_ACCOUNT_URL__: JSON.stringify(jumbotronAccountUrl),
      __FP_LATEST_RUNTIME_VERSION__: JSON.stringify(latestRuntimeVersion),
    },
    css: {
      postcss: {
        plugins: [
          {
            postcssPlugin: 'force-font-display-swap',
            AtRule(rule) {
              if (rule.name !== 'font-face') return;
              let decl = null;
              for (const node of rule.nodes || []) {
                if (node.prop === 'font-display') {
                  decl = node;
                  break;
                }
              }
              if (decl) decl.value = 'swap';
              else rule.append({ prop: 'font-display', value: 'swap' });
            },
          },
        ],
      },
    },
  },
});
