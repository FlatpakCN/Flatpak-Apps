/**
 * 统一错误响应头：503 带 Retry-After 且不缓存；所有错误 noindex，避免被当作可索引页面。
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('error', (error, { event }) => {
    if (!event || event.node.res.headersSent) return;
    const status = Number((error as any)?.statusCode || 500);
    if (status >= 400) {
      event.node.res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      event.node.res.setHeader('Cache-Control', 'no-store, max-age=0');
    }
    if (status === 503 || status === 502 || status === 504) {
      event.node.res.setHeader('Retry-After', '60');
    }
  });
});
