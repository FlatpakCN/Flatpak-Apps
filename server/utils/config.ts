/**
 * 服务端公开数据配置。
 * 只允许访问部署环境配置的固定上游；绝不接受用户输入或浏览器 localStorage 中的地址。
 */
function normalizeApiBase(base: string): string {
  const value = String(base || 'https://api.flatpak.cn').trim().replace(/\/+$/, '');
  return value.endsWith('/api/v2') ? value : `${value}/api/v2`;
}

export function getServerApiBase(): string {
  const config = useRuntimeConfig();
  const base =
    process.env.API_BASE_URL ||
    process.env.VITE_API_BASE_URL ||
    (config.apiBase as string) ||
    'https://api.flatpak.cn';
  return normalizeApiBase(base);
}

export function getUpstreamTimeoutMs(): number {
  const config = useRuntimeConfig();
  const value = Number(
    process.env.UPSTREAM_TIMEOUT_MS ||
      (config.upstreamTimeoutMs as number | string) ||
      5000,
  );
  return Number.isFinite(value) && value > 0 ? value : 5000;
}

export function getSiteOrigin(): string {
  const config = useRuntimeConfig();
  return String(
    config.public?.siteOrigin || process.env.SITE_ORIGIN || 'https://apps.flatpak.cn',
  ).replace(/\/+$/, '');
}

export function getPublicApiOrigin(): string {
  const apiBase = getServerApiBase();
  return apiBase.replace(/\/api\/v2$/, '');
}
