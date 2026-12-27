import { PublicDataError } from './errors';

export function setPublicErrorHeaders(event: any, error: PublicDataError) {
  setResponseHeader(event, 'Retry-After', error.retryAfter || '60');
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0');
}

export function throwPublicError(event: any, rawError: unknown): never {
  const error =
    rawError instanceof PublicDataError
      ? rawError
      : new PublicDataError(503, 'upstream', '公开数据服务暂不可用');
  setPublicErrorHeaders(event, error);
  throw createError({
    statusCode: error.statusCode,
    statusMessage: error.statusCode === 404 ? 'Not Found' : 'Service Unavailable',
    message: error.message,
    data: { kind: error.kind },
  });
}
