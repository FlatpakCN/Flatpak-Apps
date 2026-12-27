/**
 * JWT 认证管理
 * 管理后台接口的 Token 存储与获取
 */

const TOKEN_KEY = 'admin_token';
const USER_KEY = 'admin_user';

/**
 * 获取存储的 JWT Token
 * @returns {string|null}
 */
export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * 保存 JWT Token
 * @param {string} token
 */
export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

/**
 * 清除 Token 和用户信息（登出）
 */
export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

/**
 * 是否已登录（有 token）
 * @returns {boolean}
 */
export function isLoggedIn() {
  return !!getToken();
}

/**
 * 保存当前用户信息
 * @param {object} user
 */
export function setUser(user) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * 获取当前用户信息
 * @returns {object|null}
 */
export function getUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
