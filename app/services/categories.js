/**
 * 分类中文映射（共享）
 *
 * FilterPage 的分类侧栏与 AppCard 的分类徽标都从这里取文案，
 * 避免同一套映射散落在多个组件里。
 */

/** 分类 slug → 中文名（/filter/:category 的路由参数口径） */
export const CATEGORY_NAMES = {
  all: '全部应用',
  audiovideo: '影音娱乐',
  development: '开发工具',
  education: '教育学习',
  game: '游戏',
  graphics: '图形与设计',
  healthfitness: '健康健身',
  network: '网络与通讯',
  office: '效率办公',
  science: '科学',
  system: '系统工具',
  utility: '实用工具',
};

/** 分类 slug → 图标（与 FilterPage 侧栏一致） */
export const CATEGORY_ICONS = {
  all: 'bi-grid-3x3-gap',
  audiovideo: 'bi-play-circle',
  development: 'bi-code-slash',
  education: 'bi-mortarboard',
  game: 'bi-controller',
  graphics: 'bi-palette',
  healthfitness: 'bi-heart-pulse',
  network: 'bi-globe2',
  office: 'bi-briefcase',
  science: 'bi-flask',
  system: 'bi-cpu',
  utility: 'bi-tools',
};

/**
 * Flathub 原始分类名（AudioVideo / Graphics / ...）→ 中文名。
 * 列表接口返回的 categories 是 Flathub 原始值，这里只做展示映射，未收录的返回空串（徽标隐藏）。
 */
const FLATHUB_CATEGORY_LABELS = {
  AudioVideo: '影音',
  Audio: '影音',
  Video: '影音',
  Development: '开发',
  Education: '教育',
  Game: '游戏',
  Graphics: '图形',
  Health: '健康',
  Medical: '健康',
  Network: '网络',
  Office: '办公',
  Science: '科学',
  System: '系统',
  Utility: '工具',
};

/** 取 Flathub 分类名的中文展示文案，未收录返回空串 */
export function flathubCategoryLabel(category) {
  return FLATHUB_CATEGORY_LABELS[category]
    || CATEGORY_NAMES[category?.toLowerCase()]
    || (Object.values(CATEGORY_NAMES).includes(category) ? category : '');
}

/** 取应用第一个可展示为中文的分类文案（categories 为空或全未收录时返回空串） */
export function firstCategoryLabel(app) {
  const raw = app?.categories ?? app?.main_categories;
  const categories = Array.isArray(raw) ? raw : [raw];
  for (const category of categories) {
    const label = flathubCategoryLabel(category);
    if (label) return label;
  }
  return '';
}

// 二级分类使用 AppStream 的分类值，用户可与关键词标签叠加筛选。
export const SUBCATEGORIES = {
  audiovideo: [['Audio', '音频'], ['Video', '视频'], ['Player', '播放器'], ['Recorder', '录制']],
  development: [['IDE', '集成开发环境'], ['TextEditor', '文本编辑器'], ['Debugger', '调试'], ['VersionControl', '版本控制']],
  education: [['Languages', '语言'], ['Math', '数学'], ['Astronomy', '天文']],
  game: [['ActionGame', '动作'], ['AdventureGame', '冒险'], ['BoardGame', '桌游'], ['PuzzleGame', '益智'], ['Simulation', '模拟']],
  graphics: [['2DGraphics', '二维图形'], ['3DGraphics', '三维图形'], ['Photography', '摄影'], ['VectorGraphics', '矢量绘图']],
  network: [['WebBrowser', '浏览器'], ['Chat', '聊天'], ['Email', '邮件'], ['FileTransfer', '文件传输']],
  office: [['WordProcessor', '文档'], ['Spreadsheet', '表格'], ['Presentation', '演示'], ['Calendar', '日历']],
  science: [['Math', '数学'], ['Physics', '物理'], ['Engineering', '工程'], ['Astronomy', '天文']],
  system: [['FileManager', '文件管理'], ['TerminalEmulator', '终端'], ['Monitor', '系统监视'], ['PackageManager', '包管理']],
  utility: [['TextEditor', '文本编辑'], ['Archiving', '归档'], ['Calculator', '计算器']],
};

export const CATALOG_TAGS = {
  all: [['editor', '编辑器'], ['notes', '笔记'], ['pdf', 'PDF'], ['backup', '备份'], ['music', '音乐']],
  audiovideo: [['music', '音乐'], ['podcast', '播客'], ['record', '录制']],
  development: [['git', 'Git'], ['code', '代码'], ['terminal', '终端']],
  education: [['learn', '学习'], ['language', '语言'], ['math', '数学']],
  game: [['emulator', '模拟器'], ['puzzle', '益智'], ['chess', '国际象棋']],
  graphics: [['drawing', '绘画'], ['photo', '照片'], ['svg', 'SVG']],
  healthfitness: [['health', '健康'], ['fitness', '健身']],
  network: [['web', '网页'], ['chat', '聊天'], ['vpn', 'VPN']],
  office: [['notes', '笔记'], ['pdf', 'PDF'], ['calendar', '日历']],
  science: [['math', '数学'], ['data', '数据'], ['simulation', '模拟']],
  system: [['monitor', '监控'], ['files', '文件'], ['backup', '备份']],
  utility: [['clipboard', '剪贴板'], ['convert', '转换'], ['editor', '编辑器']],
};
