/* ============================================================
   RhythmForge — REST API 客户端
   ============================================================ */
(function (global) {
  'use strict';

  const BASE = '';

  async function req(path, opts = {}) {
    const res = await fetch(BASE + path, {
      headers: { 'Content-Type': 'application/json' },
      ...opts,
    });
    if (!res.ok) {
      let msg = res.statusText;
      try { const j = await res.json(); msg = j.error || msg; } catch (e) {}
      throw new Error(msg);
    }
    return res.json();
  }

  const API = {
    health: () => req('/api/health'),
    stats: () => req('/api/stats'),
    beatmaps: () => req('/api/beatmaps'),
    beatmap: (slug) => req('/api/beatmaps/' + encodeURIComponent(slug)),

    createPlayer: (nickname, token) =>
      req('/api/player', { method: 'POST', body: JSON.stringify({ nickname, token }) }),
    getPlayer: (token) => req('/api/player/' + encodeURIComponent(token)),
    history: (token, limit = 20) =>
      req(`/api/player/${encodeURIComponent(token)}/history?limit=${limit}`),

    submitScore: (payload) =>
      req('/api/score', { method: 'POST', body: JSON.stringify(payload) }),

    leaderboard: (slug, limit = 20) =>
      req(`/api/leaderboard/${encodeURIComponent(slug)}?limit=${limit}`),
    globalLeaderboard: (limit = 20) => req(`/api/leaderboard?limit=${limit}`),

    createRoom: (name, slug, token) =>
      req('/api/room', { method: 'POST', body: JSON.stringify({ name, slug, token }) }),
    getRoom: (code) => req('/api/room/' + encodeURIComponent(code)),
  };

  global.API = API;
})(window);
