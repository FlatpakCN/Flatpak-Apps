import { PublicDataError } from './errors';
import { getServerApiBase, getUpstreamTimeoutMs } from './config';

interface UpstreamOptions {
  query?: Record<string, string | number | boolean | undefined | null>;
  timeoutMs?: number;
  /** 上游 404 是否映射为资源不存在 */
  notFoundAs404?: boolean;
}

function buildQuery(query?: UpstreamOptions['query']): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/**
 * 统一的公开上游 GET 读取：
 * - 只拼接固定上游（server/utils/config.ts）
 * - 不携带任何 Cookie / Authorization
 * - 区分 HTTP 错误、业务错误、超时与损坏响应
 */
export async function upstreamGet<T = any>(
  path: string,
  options: UpstreamOptions = {},
): Promise<T> {
  const url = `${getServerApiBase()}${path}${buildQuery(options.query)}`;

  const timeoutMs = options.timeoutMs ?? getUpstreamTimeoutMs();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      redirect: 'follow',
      signal: controller.signal,
      // Node fetch 不使用 cookie jar；显式不传任何凭证
    });
  } catch (error) {
    clearTimeout(timer);
    if (controller.signal.aborted || (error as any)?.name === 'AbortError') {
      throw new PublicDataError(503, 'timeout', '上游服务请求超时');
    }
    throw new PublicDataError(503, 'upstream', '无法连接公开数据服务');
  }

  let raw = '';
  try {
    raw = await response.text();
  } catch {
    clearTimeout(timer);
    throw new PublicDataError(503, 'upstream', '读取上游响应失败');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 404 && options.notFoundAs404 !== false) {
      throw new PublicDataError(404, 'not_found', '资源不存在');
    }
    throw new PublicDataError(
      503,
      'upstream',
      `上游服务返回 HTTP ${response.status}`,
    );
  }

  let body: any;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    throw new PublicDataError(503, 'upstream', '上游响应格式损坏');
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PublicDataError(503, 'upstream', '上游响应格式损坏');
  }

  if (body.code !== 0) {
    const message = String(body.message || body.msg || '');
    if (
      body.code === 404 ||
      /应用不存在|不存在|not found|hidden|已下架/i.test(message)
    ) {
      throw new PublicDataError(404, 'not_found', message || '资源不存在');
    }
    throw new PublicDataError(
      503,
      'business',
      message ? `上游业务错误：${message}` : '上游业务处理失败',
    );
  }

  return body.data as T;
}
