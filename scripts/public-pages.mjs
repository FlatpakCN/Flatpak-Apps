// 仅公开页面使用共享缓存。规则同时供 Nitro 和 Makers 构建使用。
export const publicPages = [
  { path: '/app/**', src: '^/app/[^/]+/?$', revalidate: 3600 },
];
