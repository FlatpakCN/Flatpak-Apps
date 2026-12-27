import { initAppearance, restoreClientApiBase } from '../services/config.js';

/** 客户端启动时恢复主题与主色（内联首屏脚本已先设置，避免闪烁） */
export default defineNuxtPlugin((nuxtApp) => {
  initAppearance();
  // 注水完成后再恢复自定义镜像，避免 SSR 首帧与客户端首帧 URL 不一致
  nuxtApp.hook('app:mounted', () => {
    restoreClientApiBase();
  });
});
