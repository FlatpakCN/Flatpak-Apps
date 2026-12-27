/**
 * 错误提示文案工具
 * 将运行时 API / flatpak 后端抛出的原始错误，转换为用户可读、可理解的中文提示
 */

export const RUNTIME_CREDENTIALS_LINK_TEXT = '设置 → 访问凭证';
export const RUNTIME_CREDENTIALS_ERROR =
  `缺少访问凭证或凭证无效，请在「${RUNTIME_CREDENTIALS_LINK_TEXT}」中填写 FlatpakCN 服务凭证`;

/**
 * 检测浏览器是否已拒绝「本地网络访问」权限（Chrome LNA 限制）。
 * 公网站点访问本机服务（127.0.0.1 等）需用户明确授权，被拒后所有本地请求直接失败，
 * 表现与「服务未启动」完全一样，只能通过权限状态区分。
 * @returns {Promise<boolean|null>} true=已被拒绝；false=已允许；null=浏览器不支持该权限、无法判断
 */
export async function isLocalNetworkBlocked() {
  if (typeof navigator === 'undefined') return null;
  try {
    if (!navigator.permissions?.query) return null;
    const status = await navigator.permissions.query({ name: 'local-network-access' });
    return status.state === 'denied';
  } catch {
    return null;
  }
}

/**
 * 将错误转换为友好的中文提示
 * @param {Error} e - runtimeApi 抛出的错误（含 message / code / installedApps）
 * @param {string} fallback - 无法识别具体原因时的兜底文案（如「加载应用列表失败」）
 * @returns {string} 用户可读的中文提示
 */
export function friendlyErrorMessage(e, fallback = '操作失败') {
  if (!e) return fallback;
  const code = e.code;
  const msg = String(e.message || '');

  // —— 网络 / 连接问题（运行时未启动、服务不可达等） ——
  if (
    msg.includes('Failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('NetworkError') ||
    msg.includes('network error') ||
    msg.includes('load failed') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('net::ERR') ||
    msg.includes('connection refused') ||
    msg.includes('connection reset')
  ) {
    return '无法连接到 FlatpakCN 服务，请确认服务已启动';
  }

  // —— 按状态码 ——
  if (code === 401) return RUNTIME_CREDENTIALS_ERROR;
  if (code === 403) return '没有执行此操作的权限';
  if (code === 404) return `${fallback}：未找到对应的应用或仓库`;
  if (code === 409) return `${fallback}：存在冲突，请先处理相关应用`;
  if (code === 503) return '服务繁忙，请稍后重试';
  if (typeof code === 'number' && code >= 500) return `${fallback}：服务异常，请稍后重试`;

  // —— 常见 flatpak / 后端错误关键字 ——
  if (/timeout|timed out/i.test(msg)) return `${fallback}：操作超时，请稍后重试`;
  if (/offline|no network|unreachable/i.test(msg)) return '网络连接不可用，请检查网络后重试';
  if (/permission|not permitted|denied|not allowed|polkit|root required/i.test(msg)) {
    return '没有足够的权限执行此操作，请检查权限设置后重试';
  }
  // GPG 校验错误优先于 not found（签名错误信息常含 "not found"）
  if (/gpg|signature|untrusted|key verify|key not/i.test(msg)) {
    return '仓库 GPG 签名验证失败，请检查仓库地址或启用「跳过 GPG 验证」';
  }
  if (/not found|unknown remote|no such/i.test(msg)) {
    return `${fallback}：未找到对应的应用或仓库，可能已被移除`;
  }
  if (/already exists|already added|already configured/i.test(msg)) {
    return `${fallback}：同名仓库或应用已存在`;
  }
  if (/not installed|no such installation/i.test(msg)) return '该应用未安装或已被移除';
  if (/no space|disk full|disk quota/i.test(msg)) return '磁盘空间不足，请清理后重试';
  if (/busy|in use|still running|locked/i.test(msg)) return '应用正在运行或系统资源被占用，请稍后重试';
  if (/not supported|unsupported|not available/i.test(msg)) return '当前系统或版本不支持此操作';

  return fallback;
}
