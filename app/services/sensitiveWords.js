/**
 * 搜索敏感词合规提醒
 *
 * 用户搜索命中词表时弹模态框提醒遵守法律法规；
 * 仅提示、不拦截，搜索结果照常返回。
 *
 * 匹配规则：输入统一转小写后做「包含」匹配，因此词表保持小写即可，
 * 一个基础词能覆盖衍生词（如 shadowsock 命中 Shadowsocks / ShadowsocksR，
 * vpn 命中 VPN / OpenVPN / VPN客户端）。命中即提醒，按需维护扩充。
 */
const SENSITIVE_WORDS = [
  // 中文常用说法（含繁体变体）
  '翻墙',
  '翻墻',
  '翻牆',
  '科学上网',
  '科學上網',
  '梯子',
  '防火长城',
  '突破网络封锁',
  '突破网络限制',
  '绕过防火墙',
  '反审查',
  '免费节点',
  '机场订阅',
  // 常见工具 / 协议名（小写包含匹配，可覆盖其衍生词）
  'vpn',
  'v2ray',
  'xray',
  'clash',
  'shadowsock',
  'wireguard',
  'trojan',
  'gfw',
  'singbox',
  'sing-box',
  'hysteria',
  'nekoray',
];

/** 命中任一敏感词则返回该词，否则返回 null */
export function matchSensitiveWord(text) {
  const normalized = String(text || '').toLowerCase();
  if (!normalized) return null;
  return SENSITIVE_WORDS.find((word) => normalized.includes(word)) || null;
}
