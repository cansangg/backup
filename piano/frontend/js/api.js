/* ============================================================
   Api — 统一的 JSON 请求封装
   ------------------------------------------------------------
   背景：直接 `await r.json()` 在拿到空响应体时会抛出浏览器原始
   DOM 异常：
       Failed to execute 'json' on 'Response': Unexpected end of JSON input
   用户看到的提示毫无信息量，也无从排查。
   这里改为先读文本、再校验、最后解析，把各种异常翻译成
   带上下文的中文说明，并把原始细节打到 console 便于定位。
   ============================================================ */
(function (global) {
  'use strict';

  class ApiError extends Error {
    constructor(message, status, payload) {
      super(message);
      this.name = 'ApiError';
      this.status = status;               // HTTP 状态码；0 = 请求未成功发出
      this.payload = payload == null ? null : payload;
    }
  }

  function statusLine(res) {
    return 'HTTP ' + res.status + (res.statusText ? ' ' + res.statusText : '');
  }

  /**
   * 请求并返回解析后的 JSON。
   *
   * 会抛 ApiError 的三种情况：
   *   1. 网络层失败（服务未启动 / 断网 / 被扩展拦截）
   *   2. 响应体为 0 字节 —— 本文件存在的主要原因
   *   3. 响应体不是合法 JSON（例如反代返回的 HTML 错误页）
   *
   * 其余情况（含 4xx/5xx 但携带 JSON）一律返回解析结果，
   * 由调用方沿用既有的 `d.ok` 判断逻辑，行为保持不变。
   */
  async function request(url, options) {
    let res;
    try {
      res = await fetch(url, options);
    } catch (e) {
      const detail = (e && e.message) || String(e);
      console.warn('[api] 请求失败', url, detail);
      throw new ApiError(
        '无法连接服务器（' + detail + '），请确认后端服务正在运行',
        0, null
      );
    }

    let text;
    try {
      text = await res.text();
    } catch (e) {
      const detail = (e && e.message) || String(e);
      console.warn('[api] 读取响应失败', url, res.status, detail);
      throw new ApiError('读取响应失败（连接被中途断开，' + statusLine(res) + '）', res.status, null);
    }

    // ★ 空响应体：Response.json() 会抛 "Unexpected end of JSON input"
    if (!text || !text.trim()) {
      console.warn('[api] 空响应体', url, res.status, res.headers.get('content-type'));
      throw new ApiError(
        '服务器返回了空响应（' + statusLine(res) + '），' +
        '通常是反向代理 / 网络中间层或浏览器扩展拦截了请求',
        res.status, null
      );
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      console.warn('[api] 非法 JSON', url, res.status, text.slice(0, 300));
      throw new ApiError(
        res.ok
          ? '服务器返回了非法 JSON（' + statusLine(res) + '）'
          : '请求失败（' + statusLine(res) + '）',
        res.status, text
      );
    }

    return data;
  }

  global.PianoApi = { request: request, ApiError: ApiError };
})(window);
