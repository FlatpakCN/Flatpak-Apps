/**
 * 构建期固定注入的环境变量（VITE_*）。
 * 服务端只读取 nuxt.config 中的 runtimeConfig.apiBase，不读取客户端 localStorage。
 */
export const API_BASE_URL = __FP_API_BASE_URL__;
export const JUMBOTRON_ACCOUNT_URL = __FP_JUMBOTRON_ACCOUNT_URL__;
export const LATEST_RUNTIME_VERSION = __FP_LATEST_RUNTIME_VERSION__;
