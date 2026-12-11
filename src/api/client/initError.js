export const MAX_INIT_ERR_LEN = 120

/**
 * 归一化 API 错误为可读字符串。
 * - 永不 throw，永不返回 undefined；无法提取信息时返回 ''
 * - 整个函数体由 try/catch 包裹：抛错的属性访问器 / Proxy 陷阱等任何意外异常一律降级为 ''
 * - maxLen > 0 时按字符截断并以 … 结尾；maxLen <= 0 表示不截断
 * - 提取算法（按序，第一条命中即返回）：
 *   1. 字符串 → trim
 *   2. 非字符串且非对象（数字/布尔/symbol/null/undefined）→ ''
 *   3. err.message 为非空字符串 → 用它
 *   4. err.user_message 为非空字符串 → 用它
 *   5. 'error' in err → 递归 normalizeApiError(err.error)，直接返回结果
 *      （即使为 ''，不再回落到 JSON.stringify，避免泄露内部结构）
 *   6. 兜底 JSON.stringify(err)，抛错（循环引用）时返回 ''
 * @param {*} err
 * @param {number} [maxLen]
 * @param {number} [depth] 内部递归深度（初值 1），depth <= 0 时跳过第 5 条
 * @returns {string}
 */
export function normalizeApiError(err, maxLen = MAX_INIT_ERR_LEN, depth = 1) {
  try {
    let out = ''

    if (typeof err === 'string') {
      out = err.trim()
    } else if (err === null || typeof err !== 'object') {
      out = ''
    } else if (typeof err.message === 'string' && err.message.length > 0) {
      out = err.message
    } else if (typeof err.user_message === 'string' && err.user_message.length > 0) {
      out = err.user_message
    } else if (depth > 0 && 'error' in err) {
      return normalizeApiError(err.error, maxLen, depth - 1)
    } else {
      try {
        const json = JSON.stringify(err)
        out = typeof json === 'string' ? json : ''
      } catch (e) {
        out = ''
      }
    }

    if (maxLen > 0 && out.length > maxLen) {
      out = `${out.slice(0, maxLen - 1)}…`
    }

    return out
  } catch (e) {
    return ''
  }
}
