/* ============================================================
   RhythmForge — 多人对战 (Socket.IO)
   ============================================================ */
(function (global) {
  'use strict';

  class Multiplayer {
    constructor() {
      this.socket = null;
      this.room = null;
      this.token = null;
      this.nickname = 'Guest';
      this.onRoomUpdate = null;
      this.onGameStart = null;
      this.onScoreBroadcast = null;
      this.onChat = null;
      this.onStatus = null;
    }

    connect(token, nickname) {
      this.token = token;
      this.nickname = nickname;
      if (this.socket && this.socket.connected) return;
      this.socket = global.io({ transports: ['websocket', 'polling'] });

      this.socket.on('connect', () => {
        if (this.onStatus) this.onStatus(true);
      });
      this.socket.on('disconnect', () => {
        if (this.onStatus) this.onStatus(false);
      });
      this.socket.on('connected', () => {
        if (this.onStatus) this.onStatus(true);
      });
      this.socket.on('room_update', (data) => {
        this.room = data;
        if (this.onRoomUpdate) this.onRoomUpdate(data);
      });
      this.socket.on('game_start', (data) => {
        if (this.onGameStart) this.onGameStart(data);
      });
      this.socket.on('score_broadcast', (data) => {
        if (this.onScoreBroadcast) this.onScoreBroadcast(data);
      });
      this.socket.on('chat', (data) => {
        if (this.onChat) this.onChat(data);
      });
      this.socket.on('error_msg', (data) => {
        if (global.toast) global.toast(data.message);
      });
    }

    joinRoom(code) {
      if (!this.socket) return;
      this.socket.emit('join_room', {
        code, token: this.token, nickname: this.nickname,
      });
    }

    leaveRoom(code) {
      if (!this.socket) return;
      this.socket.emit('leave_room', { code, token: this.token });
      this.room = null;
    }

    setReady(code, ready) {
      if (!this.socket) return;
      this.socket.emit('player_ready', { code, token: this.token, ready });
    }

    startGame(code) {
      if (!this.socket) return;
      this.socket.emit('start_game', { code });
    }

    sendScore(code, score, combo) {
      if (!this.socket) return;
      this.socket.emit('score_update', { code, token: this.token, score, combo });
    }

    sendChat(code, message) {
      if (!this.socket) return;
      this.socket.emit('chat', { code, nickname: this.nickname, message });
    }
  }

  global.Multiplayer = Multiplayer;
})(window);
