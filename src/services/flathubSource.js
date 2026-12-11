/**
 * Flathub 源模型：URL 归一、源分类、候选镜像与安装来源排序。
 *
 * 站点数据来自 Flathub，安装来源必须优先选择 flathub 源；同组内再按
 * 「国内镜像 > 官方 > 自定义」，最后才按「用户级 > 系统级」。
 * 这里全部是纯函数，推荐卡片与安装弹窗共用同一套判断，避免各写一份。
 */

/** 国内 Flathub 镜像候选（顺序仅作展示，实际推荐以测速结果为准） */
export const FLATHUB_MIRRORS = [
  {
    id: 'sjtu',
    label: '上交镜像',
    url: 'https://mirror.sjtu.edu.cn/flathub',
    note: '全量缓存，适合难以直连官方',
  },
  {
    id: 'ustc',
    label: '中科大镜像',
    url: 'https://mirrors.ustc.edu.cn/flathub',
    note: '按需缓存，未命中会回源官方',
  },
  {
    id: 'cernet',
    label: '教育网联合镜像',
    url: 'https://mirrors.cernet.edu.cn/flathub',
    note: '按网络自动选择就近镜像',
  },
];

/** 镜像主机别名 → 规范主机（上交同时提供 sjtug 子域） */
const MIRROR_HOST_ALIASES = {
  'mirror.sjtu.edu.cn': 'mirror.sjtu.edu.cn',
  'mirrors.sjtug.sjtu.edu.cn': 'mirror.sjtu.edu.cn',
  'mirrors.ustc.edu.cn': 'mirrors.ustc.edu.cn',
  'mirror.ustc.edu.cn': 'mirrors.ustc.edu.cn',
  'mirrors.cernet.edu.cn': 'mirrors.cernet.edu.cn',
};

/** 发行版自带源：本站应用不一定在其中，排序时放最后兜底 */
const DISTRO_REMOTES = new Set(['fedora', 'fedora-testing', 'rhel', 'centos', 'opensuse']);

/** 拆分 URL 为 host / path（仅支持 http(s) 与 oci+http(s)） */
function splitUrl(url) {
  const m = String(url).match(/^(?:oci\+)?[a-zA-Z][\w+.-]*:\/\/([^/]+)(\/.*)?$/);
  if (!m) return { host: '', path: '' };
  return { host: m[1].toLowerCase(), path: (m[2] || '').replace(/\/+$/, '') };
}

/**
 * 归一化仓库地址：去协议外的空白/查询串/尾斜杠、小写主机；
 * 官方 `.flatpakrepo` 与仓库根（`/repo`）视为同一源；
 * 上交 / 中科大 / 教育网镜像的别名主机统一到规范地址。
 */
export function normalizeFlathubUrl(raw) {
  if (!raw) return '';
  let s = String(raw).trim();
  let oci = false;
  if (s.startsWith('oci+')) {
    oci = true;
    s = s.slice(4);
  }
  s = s.split('#')[0].split('?')[0];

  const m = s.match(/^([a-zA-Z][\w+.-]*):\/\/([^/]+)(\/.*)?$/);
  if (!m) return `${oci ? 'oci+' : ''}${s.replace(/\/+$/, '').toLowerCase()}`;

  const scheme = m[1].toLowerCase();
  let host = m[2].toLowerCase();
  let path = (m[3] || '').replace(/\/+$/, '');

  // 官方 .flatpakrepo 指向的仓库根是 dl.flathub.org/repo
  if (host === 'flathub.org') host = 'dl.flathub.org';
  if (host === 'dl.flathub.org' && path === '/repo/flathub.flatpakrepo') path = '/repo';

  // 镜像：别名主机 + /flathub 路径统一到规范地址
  if (path === '/flathub' && MIRROR_HOST_ALIASES[host]) {
    host = MIRROR_HOST_ALIASES[host];
  }

  return `${oci ? 'oci+' : ''}${scheme}://${host}${path}`;
}

/**
 * 源分类：official（Flathub 官方）、mirror（国内镜像）、custom（其他/自建）。
 * 不依赖 collection_id（当前接口返回 "-"）。
 */
export function classifyFlathubUrl(raw) {
  const url = normalizeFlathubUrl(raw);
  if (!url || url.startsWith('oci+')) return 'custom';
  const { host, path } = splitUrl(url);
  if (host === 'dl.flathub.org' && (path === '/repo' || path.startsWith('/repo/'))) {
    return 'official';
  }
  if (MIRROR_HOST_ALIASES[host] && path === '/flathub') return 'mirror';
  return 'custom';
}

/** 命中候选镜像时返回镜像信息，否则 null */
export function mirrorInfo(raw) {
  const url = normalizeFlathubUrl(raw);
  if (!url) return null;
  const { host, path } = splitUrl(url);
  if (!MIRROR_HOST_ALIASES[host] || path !== '/flathub') return null;
  const canonicalHost = MIRROR_HOST_ALIASES[host];
  return FLATHUB_MIRRORS.find((m) => splitUrl(normalizeFlathubUrl(m.url)).host === canonicalHost) ?? null;
}

/** 两个地址是否指向同一个 flathub 源（官方 .flatpakrepo 与仓库根等价） */
export function sameFlathubSource(a, b) {
  const na = normalizeFlathubUrl(a);
  const nb = normalizeFlathubUrl(b);
  return !!na && na === nb;
}

/** 源类型简称（用于徽章与下拉标签） */
export function sourceShortLabel(raw) {
  const kind = classifyFlathubUrl(raw);
  if (kind === 'official') return '官方';
  if (kind === 'mirror') return mirrorInfo(raw)?.label ?? '国内镜像';
  return '自定义源';
}

/** 安装范围中文名 */
export function scopeLabel(scope) {
  return scope === 'system' ? '系统级' : '用户级';
}

/**
 * 仓库的安装范围：以 `installation` 为准。
 * `options` 只含仓库自身选项（如 filtered / oci），不含 system，
 * 仅当旧版服务没返回 installation 时才回退推断。
 */
export function remoteScope(remote) {
  const installation = (remote?.installation || '').trim();
  if (installation === 'system' || installation === 'user') return installation;
  const options = remote?.options || '';
  if (options.includes('system')) return 'system';
  if (options.includes('user')) return 'user';
  return 'system';
}

/** 仓库是否 flathub（排除 flathub-beta） */
export function isFlathubRemote(remote) {
  return remote?.name === 'flathub';
}

/** 仓库是否 Fedora 发行版源（本站应用大多不在其中） */
export function isFedoraRemote(name) {
  return typeof name === 'string' && name.startsWith('fedora');
}

function groupRank(name) {
  if (name === 'flathub') return 0;
  if (DISTRO_REMOTES.has(name) || isFedoraRemote(name)) return 3;
  return 1;
}

function kindRank(kind) {
  if (kind === 'mirror') return 0;
  if (kind === 'official') return 1;
  return 2;
}

function scopeRank(scope) {
  return scope === 'user' ? 0 : 1;
}

/**
 * 安装来源排序（纯函数，不改入参）：
 * 1. 仓库性质：flathub > 其他应用源 > fedora 等发行版源
 * 2. 源类型：国内镜像 > 官方 > 自定义
 * 3. 安装范围：用户级 > 系统级
 * 4. 名称 / 地址稳定排序
 *
 * 默认排序不限制选择：下拉框仍展示全部来源。
 */
export function rankInstallSources(remotes) {
  const items = (remotes || []).map((r) => {
    const scope = remoteScope(r);
    const kind = classifyFlathubUrl(r.url);
    return {
      key: `${r.name}|${scope}`,
      name: r.name,
      scope,
      url: r.url || '',
      kind,
      mirror: mirrorInfo(r.url),
    };
  });

  items.sort((a, b) => {
    const g = groupRank(a.name) - groupRank(b.name);
    if (g !== 0) return g;
    const k = kindRank(a.kind) - kindRank(b.kind);
    if (k !== 0) return k;
    const s = scopeRank(a.scope) - scopeRank(b.scope);
    if (s !== 0) return s;
    const n = a.name.localeCompare(b.name);
    if (n !== 0) return n;
    return a.url.localeCompare(b.url);
  });

  return items.map((item) => ({
    ...item,
    label: describeInstallSource(item),
  }));
}

/** 安装来源下拉项文案：flathub（用户级 · 上交镜像） / fedora（系统级） */
export function describeInstallSource(item) {
  const scope = scopeLabel(item.scope);
  if (item.name === 'flathub') {
    return `${item.name}（${scope} · ${sourceShortLabel(item.url)}）`;
  }
  return `${item.name}（${scope}）`;
}

/** 全部 flathub 源（保持传入顺序） */
export function flathubSources(remotes) {
  return (remotes || []).filter(isFlathubRemote);
}
