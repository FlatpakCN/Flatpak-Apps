export const APP_ID_RE = /^[\w-]+(?:\.[\w-]+)+$/;

export function isValidAppId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 255 && APP_ID_RE.test(value);
}

/** 去掉跟踪参数与多余尾斜杠，保留路径大小写（应用 ID 对大小写敏感） */
export function canonicalPath(pathname: string): string {
  const cleaned = (pathname || '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  return cleaned || '/';
}
