/**
 * 公开数据层的统一错误类型。
 * - not_found：上游明确表示资源不存在（404），可安全映射为真实 404
 * - upstream：网络错误、超时、5xx、响应损坏或业务错误（映射为 503）
 */
export class PublicDataError extends Error {
  statusCode: number;
  kind: 'not_found' | 'upstream' | 'timeout' | 'invalid' | 'business';
  retryAfter: string;

  constructor(
    statusCode: number,
    kind: PublicDataError['kind'],
    message = '公开数据服务暂不可用',
    retryAfter = '60',
  ) {
    super(message);
    this.name = 'PublicDataError';
    this.statusCode = statusCode;
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}

export function isNotFoundError(error: unknown): boolean {
  return error instanceof PublicDataError && error.statusCode === 404;
}

export function normalizePublicError(error: unknown): PublicDataError {
  if (error instanceof PublicDataError) return error;
  const message = error instanceof Error ? error.message : String(error || '');
  if (/\b404\b/.test(message) || /not found/i.test(message)) {
    return new PublicDataError(404, 'not_found', '资源不存在');
  }
  return new PublicDataError(503, 'upstream', '公开数据服务暂不可用');
}
