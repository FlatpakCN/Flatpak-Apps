import { ref } from 'vue'

// 恢复日期（北京时间，yyyy-mm-dd）：公告文案里的恢复时间与自动下线时间都由它生成，延期只改这一处
const RECOVER_DATE = '2026-12-07'
const [, recoverMonth, recoverDay] = RECOVER_DATE.split('-')
const recoverLabel = `${Number(recoverMonth)} 月 ${Number(recoverDay)} 日`

/**
 * 站点公告（后端维护等需要全站常驻提示的场景），由 SiteNotice.vue 渲染。
 * 公告写在前端而不走接口：后端维护期间接口本身可能不可用。
 * 上线 / 下线 / 改文案都只改这个文件。
 */
export const siteNotice = {
  // 公告开关：下次维护更新文案与日期后改回 true 即可复用
  enabled: false,
  // 自动下线时间：恢复日当天结束后隐藏，长开的标签页与桌面端无需更新
  endAt: `${RECOVER_DATE}T23:59:59+08:00`,
  // 顶部横幅文案
  text: `站点后端服务升级维护中：应用浏览、搜索、详情、登录、评论与收藏等功能可能暂时无法使用或显示异常，账号数据不受影响。预计 ${recoverLabel}恢复。`,
  // 接口失败处的提示文案（见 withNoticeHint）
  hintText: `站点后端服务升级维护中，预计 ${recoverLabel}恢复`,
}

const endMs = Date.parse(siteNotice.endAt)
// 下线时间写错时按「未到期」处理：宁可多显示，也不能让公告静默消失
const expired = !Number.isNaN(endMs) && endMs <= Date.now()

/** 公告是否生效（到点后自动变为 false） */
export const siteNoticeActive = ref(siteNotice.enabled && !expired)

// 到点自动下线：延时超过 setTimeout 上限（约 24.8 天）会立即触发，这种情况留给下次启动时判断
const remaining = endMs - Date.now()
if (siteNoticeActive.value && remaining > 0 && remaining < 0x7fffffff) {
  setTimeout(() => {
    siteNoticeActive.value = false
  }, remaining)
}

/**
 * 公告生效期间，把「网络错误 / 服务端错误」的提示换成公告短文案：
 * 后端维护时接口大面积失败，各页面的错误态与操作 toast 直接说明原因，
 * 而不是「加载失败，请稍后重试」。
 * 只改 message，status 等字段原样保留；业务错误（404 / 401 / 403 等）不受影响
 * @param {Error & {status?: number|null}} err - 请求封装抛出的错误（网络错误没有 status）
 * @returns {Error} 同一个错误对象（供 throw）
 */
export function withNoticeHint(err) {
  if (siteNoticeActive.value && (!err.status || err.status >= 500)) {
    err.message = siteNotice.hintText
  }
  return err
}
