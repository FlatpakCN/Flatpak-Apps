import { ref } from 'vue'

/**
 * 站点公告由 SiteNotice.vue 渲染。更换公告时更新 id，让新公告可以自动弹出。
 */
export const siteNotice = {
  id: 'crawler-api-2026-12-11',
  enabled: false,
  endAt: '2026-12-18T00:00:00+08:00',
  // false：只保留顶部横幅，用户点「查看详情」才打开弹窗
  popup: false,
  apiHint: false,
  hintText: '',
  text: '批量采集应用数据，请走 API 通道。',
  title: '🕷️ 爬虫朋友，请走 API 通道',
  intro: '各位写脚本的朋友，如果你是来批量采集应用数据的，麻烦直接走 API，就别挨个刷 Apps 的前端页面啦。',
  resources: [
    { prefix: '想直接拿数据，可以调用', label: '本站 API', href: 'https://api.flatpak.cn/api/v2/flathub' },
    { prefix: '接口说明和在线调试见', label: 'API 文档', href: 'https://api.flatpak.cn/api/v2/flathub/docs' },
    { prefix: '想从上游拿数据，可以直接用', label: 'Flathub 官方 API', href: 'https://flathub.org/api/v2/docs' },
    { prefix: '想自己搭一套，项目本身就是开源的，源码都在', label: '开源仓库', href: 'https://cnb.cool/FlatpakCN/' },
  ],
  closing: 'API 都开着门，何必趴在窗户上抄菜单呢？祝各位脚本跑得顺，也让我的访问统计数清楚今天到底来了多少人。',
}

const endMs = Date.parse(siteNotice.endAt)
// 下线时间写错时按「未到期」处理：宁可多显示，也不能让公告静默消失
const expired = !Number.isNaN(endMs) && endMs <= Date.now()

/** 公告是否生效（到点后自动变为 false） */
export const siteNoticeActive = ref(siteNotice.enabled && !expired)

// 到点自动下线：仅客户端启动定时器，避免 SSR 模块级计时器泄漏
const remaining = endMs - Date.now()
if (import.meta.client && siteNoticeActive.value && remaining > 0 && remaining < 0x7fffffff) {
  setTimeout(() => {
    siteNoticeActive.value = false
  }, remaining)
}

/**
 * 公告生效期间，把「网络错误 / 服务端错误」的提示换成公告短文案：
 * 后端维护时接口大面积失败，各页面的错误态与操作 toast 直接说明原因，
 * 而不是「加载失败，请稍后重试」。
 * 仅当 apiHint 开启时生效（维护范围包含公共 API 时才启用）；
 * 只改 message，status 等字段原样保留；业务错误（404 / 401 / 403 等）不受影响
 * @param {Error & {status?: number|null}} err - 请求封装抛出的错误（网络错误没有 status）
 * @returns {Error} 同一个错误对象（供 throw）
 */
export function withNoticeHint(err) {
  if (siteNotice.apiHint && siteNoticeActive.value && (!err.status || err.status >= 500)) {
    err.message = siteNotice.hintText
  }
  return err
}
