/**
 * 全局安全响应头与私有页面响应头（覆盖所有 SSR / API / 静态路由）。
 */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff');
  setResponseHeader(event, 'Referrer-Policy', 'strict-origin-when-cross-origin');
  setResponseHeader(event, 'X-Frame-Options', 'SAMEORIGIN');
  setResponseHeader(event, 'Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const path = (event.path || '/').split('?')[0];
  if (path === '/search') {
    setResponseHeader(event, 'X-Robots-Tag', 'noindex, follow');
    setResponseHeader(event, 'Cache-Control', 'private, no-store, max-age=0');
  } else if (path === '/me' || path === '/manage' || path.startsWith('/manage/')) {
    setResponseHeader(event, 'X-Robots-Tag', 'noindex, nofollow');
    setResponseHeader(event, 'Cache-Control', 'private, no-store, max-age=0');
  } else if (path.startsWith('/collections/')) {
    setResponseHeader(event, 'X-Robots-Tag', 'noindex, follow');
    setResponseHeader(event, 'Cache-Control', 'private, no-store, max-age=0');
  }
});
