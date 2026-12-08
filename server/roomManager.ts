import type { Server, Socket } from 'socket.io';
import {
  ARKAVRIK_SKINS,
  COUNTDOWN_SECONDS,
  isMarmokNickname,
  MAX_NICKNAME_LENGTH,
  MAX_PLAYERS_PER_ROOM,
  MIN_PLAYERS_TO_START,
  PUBLIC_ARKAVRIK_SKINS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  SERVER_TICK_MS,
  SKIN_BY_ID,
  VALID_LOBBY_MODES,
} from '../shared/constants';
import type {
  AckResponse,
  ArkavrikSkinId,
  ClientToServerEvents,
  CreateRoomPayload,
  JoinRoomPayload,
  LobbyGameMode,
  LobbyPlayer,
  MatchEndReason,
  MatchResults,
  PlayerActionPayload,
  PlayerInputPayload,
  RoomJoinedData,
  RoomNotice,
  RoomNoticeKind,
  RoomPhase,
  RoomSnapshot,
  ServerToClientEvents,
} from '../shared/types';
import {
  buildMatchResults,
  cloneMatchState,
  createInitialMatchState,
  removePlayerFromMatch,
  setPlayerInput,
  stepMatch,
  triggerPlayerAction,
  type MatchRuntime,
} from './gameEngine';

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;

interface RoomRecord {
  code: string;
  phase: RoomPhase;
  selectedMode: LobbyGameMode;
  hostId: string;
  players: LobbyPlayer[];
  countdownSeconds: number;
  matchCounter: number;
  matchRuntime: MatchRuntime | null;
  results: MatchResults | null;
  countdownTimer: NodeJS.Timeout | null;
  tickInterval: NodeJS.Timeout | null;
}

export class RoomManager {
  private readonly io: GameServer;
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly socketToRoom = new Map<string, string>();
  private noticeCounter = 0;

  constructor(io: GameServer) {
    this.io = io;
  }

  public handleConnection(socket: GameSocket): void {
    socket.on('room:create', (payload, ack) => {
      try {
        const result = this.createRoom(socket, payload);
        ack?.(result);
      } catch (err) {
        console.error('[RoomManager] room:create error:', err);
        ack?.({ ok: false, error: 'Не удалось создать комнату.' });
      }
    });

    socket.on('room:join', (payload, ack) => {
      try {
        const result = this.joinRoom(socket, payload);
        ack?.(result);
      } catch (err) {
        console.error('[RoomManager] room:join error:', err);
        ack?.({ ok: false, error: 'Не удалось войти в комнату.' });
      }
    });

    socket.on('room:leave', (ack) => {
      try {
        this.removePlayer(socket, 'left');
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        console.error('[RoomManager] room:leave error:', err);
        ack?.({ ok: false, error: 'Ошибка выхода из комнаты.' });
      }
    });

    socket.on('lobby:select_skin', (payload, ack) => {
      try {
        const result = this.selectSkin(socket, payload?.skin);
        ack?.(result);
      } catch (err) {
        console.error('[RoomManager] lobby:select_skin error:', err);
        ack?.({ ok: false, error: 'Не удалось выбрать скин.' });
      }
    });

    socket.on('lobby:select_mode', (payload, ack) => {
      try {
        const result = this.selectMode(socket, payload?.mode);
        ack?.(result);
      } catch (err) {
        console.error('[RoomManager] lobby:select_mode error:', err);
        ack?.({ ok: false, error: 'Не удалось выбрать режим игры.' });
      }
    });

    socket.on('lobby:toggle_ready', (payload, ack) => {
      try {
        const result = this.toggleReady(socket, payload?.ready);
        ack?.(result);
      } catch (err) {
        console.error('[RoomManager] lobby:toggle_ready error:', err);
        ack?.({ ok: false, error: 'Не удалось обновить статус готовности.' });
      }
    });

    socket.on('room:start', (ack) => {
      try {
        const result = this.startMatch(socket);
        ack?.(result);
      } catch (err) {
        console.error('[RoomManager] room:start error:', err);
        ack?.({ ok: false, error: 'Не удалось запустить матч.' });
      }
    });

    socket.on('room:rematch', (ack) => {
      try {
        const result = this.rematch(socket);
        ack?.(result);
      } catch (err) {
        console.error('[RoomManager] room:rematch error:', err);
        ack?.({ ok: false, error: 'Не удалось перезапустить матч.' });
      }
    });

    socket.on('room:return_to_lobby', (ack) => {
      try {
        const result = this.returnToLobby(socket);
        ack?.(result);
      } catch (err) {
        console.error('[RoomManager] room:return_to_lobby error:', err);
        ack?.({ ok: false, error: 'Не удалось вернуться в лобби.' });
      }
    });

    socket.on('player:input', (payload) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.phase !== 'PLAYING' || !room.matchRuntime || !payload) {
        return;
      }
      setPlayerInput(room.matchRuntime, socket.id, payload as PlayerInputPayload);
    });

    socket.on('player:action', (payload) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.phase !== 'PLAYING' || !room.matchRuntime || !payload) {
        return;
      }
      triggerPlayerAction(
        room.matchRuntime,
        socket.id,
        payload as PlayerActionPayload,
        Date.now()
      );
    });

    socket.on('disconnect', () => {
      try {
        this.removePlayer(socket, 'disconnected');
      } catch (err) {
        console.error('[RoomManager] disconnect cleanup error:', err);
      }
    });
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  private createRoom(
    socket: GameSocket,
    payload: CreateRoomPayload
  ): AckResponse<RoomJoinedData> {
    this.removePlayer(socket, 'left');

    const code = this.generateUniqueRoomCode();
    const nickname = this.sanitizeNickname(payload?.nickname, 'Хост');
    const unlockedMarmok = isMarmokNickname(nickname);
    const skin: ArkavrikSkinId = unlockedMarmok
      ? 'marmok'
      : this.isPublicSkin(payload?.skin)
        ? payload.skin
        : 'base';

    const player: LobbyPlayer = {
      id: socket.id,
      nickname,
      skin,
      auraColor: SKIN_BY_ID[skin].auraColor,
      isHost: true,
      ready: true,
      joinedAt: Date.now(),
    };

    const room: RoomRecord = {
      code,
      phase: 'LOBBY',
      selectedMode: 'tournament',
      hostId: socket.id,
      players: [player],
      countdownSeconds: 0,
      matchCounter: 0,
      matchRuntime: null,
      results: null,
      countdownTimer: null,
      tickInterval: null,
    };

    this.rooms.set(code, room);
    this.socketToRoom.set(socket.id, code);
    void socket.join(code);

    const snapshot = this.toSnapshot(room);
    this.broadcastState(room);
    if (skin === 'marmok') {
      this.broadcastNotice(room, 'info', 'Разблокирован секретный скин: Мармок!');
    }
    return {
      ok: true,
      data: {
        playerId: socket.id,
        room: snapshot,
      },
    };
  }

  private joinRoom(
    socket: GameSocket,
    payload: JoinRoomPayload
  ): AckResponse<RoomJoinedData> {
    const normalizedCode = (payload?.code ?? '').trim().toUpperCase();
    if (!normalizedCode) {
      return { ok: false, error: 'Введите код комнаты.' };
    }

    const room = this.rooms.get(normalizedCode);
    if (!room) {
      return { ok: false, error: `Комната ${normalizedCode} не найдена.` };
    }

    if (room.phase !== 'LOBBY') {
      return {
        ok: false,
        error: 'В этой комнате уже идёт матч. Подождите возвращения в лобби.',
      };
    }

    if (room.players.length >= MAX_PLAYERS_PER_ROOM) {
      return {
        ok: false,
        error: `Комната заполнена (максимум ${MAX_PLAYERS_PER_ROOM} игроков).`,
      };
    }

    this.removePlayer(socket, 'left');

    const nickname = this.sanitizeNickname(
      payload?.nickname,
      `Игрок ${room.players.length + 1}`
    );
    const unlockedMarmok = isMarmokNickname(nickname);
    const marmokTaken = room.players.some((p) => p.skin === 'marmok');
    const skin: ArkavrikSkinId =
      unlockedMarmok && !marmokTaken
        ? 'marmok'
        : this.pickAvailableSkin(room, payload?.skin);

    const player: LobbyPlayer = {
      id: socket.id,
      nickname,
      skin,
      auraColor: SKIN_BY_ID[skin].auraColor,
      isHost: false,
      ready: false,
      joinedAt: Date.now(),
    };

    room.players.push(player);
    this.socketToRoom.set(socket.id, room.code);
    void socket.join(room.code);

    const snapshot = this.toSnapshot(room);
    this.broadcastState(room);
    this.broadcastNotice(room, 'info', `${player.nickname} присоединился к комнате`);
    if (skin === 'marmok') {
      this.broadcastNotice(room, 'info', 'Разблокирован секретный скин: Мармок!');
    }

    return {
      ok: true,
      data: {
        playerId: socket.id,
        room: snapshot,
      },
    };
  }

  private selectSkin(socket: GameSocket, skin: ArkavrikSkinId | undefined): AckResponse {
    const room = this.getRoomForSocket(socket.id);
    if (!room) {
      return { ok: false, error: 'Вы не находитесь в комнате.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Сменить скин можно только в лобби.' };
    }
    if (!this.isValidSkin(skin)) {
      return { ok: false, error: 'Некорректный скин Аркаврика.' };
    }

    const player = room.players.find((p) => p.id === socket.id);
    if (!player) {
      return { ok: false, error: 'Игрок не найден в комнате.' };
    }

    if (SKIN_BY_ID[skin].secret && !isMarmokNickname(player.nickname)) {
      return {
        ok: false,
        error: 'Секретный скин «Мармок» доступен только игроку с ником marmok.',
      };
    }

    const takenByOther = room.players.some(
      (p) => p.id !== socket.id && p.skin === skin
    );
    if (takenByOther) {
      return { ok: false, error: 'Этот Аркаврик уже выбран другим игроком.' };
    }

    player.skin = skin;
    player.auraColor = SKIN_BY_ID[skin].auraColor;
    this.broadcastState(room);
    return { ok: true, data: undefined };
  }

  private selectMode(socket: GameSocket, mode: LobbyGameMode | undefined): AckResponse {
    const room = this.getRoomForSocket(socket.id);
    if (!room) {
      return { ok: false, error: 'Вы не находитесь в комнате.' };
    }
    if (room.hostId !== socket.id) {
      return { ok: false, error: 'Только хост может менять режим игры.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Выбрать режим можно только в лобби.' };
    }
    if (!this.isValidMode(mode)) {
      return { ok: false, error: 'Неизвестный режим игры.' };
    }

    room.selectedMode = mode;
    this.broadcastState(room);
    return { ok: true, data: undefined };
  }

  private toggleReady(socket: GameSocket, explicitReady?: boolean): AckResponse {
    const room = this.getRoomForSocket(socket.id);
    if (!room) {
      return { ok: false, error: 'Вы не находитесь в комнате.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Статус готовности меняется только в лобби.' };
    }

    const player = room.players.find((p) => p.id === socket.id);
    if (!player) {
      return { ok: false, error: 'Игрок не найден в комнате.' };
    }

    player.ready =
      typeof explicitReady === 'boolean' ? explicitReady : !player.ready;
    this.broadcastState(room);
    return { ok: true, data: undefined };
  }

  private startMatch(socket: GameSocket): AckResponse {
    const room = this.getRoomForSocket(socket.id);
    if (!room) {
      return { ok: false, error: 'Вы не находитесь в комнате.' };
    }
    if (room.hostId !== socket.id) {
      return { ok: false, error: 'Только хост может начать матч.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Матч уже запущен.' };
    }
    if (room.players.length < MIN_PLAYERS_TO_START) {
      return {
        ok: false,
        error: `Для старта нужно минимум ${MIN_PLAYERS_TO_START} игрока.`,
      };
    }

    const unreadyGuest = room.players.find((p) => !p.isHost && !p.ready);
    if (unreadyGuest) {
      return {
        ok: false,
        error: `Ждём готовности игрока: ${unreadyGuest.nickname}.`,
      };
    }

    const host = room.players.find((p) => p.id === room.hostId);
    if (host) {
      host.ready = true;
    }

    this.beginCountdown(room);
    return { ok: true, data: undefined };
  }

  private rematch(socket: GameSocket): AckResponse {
    const room = this.getRoomForSocket(socket.id);
    if (!room) {
      return { ok: false, error: 'Вы не находитесь в комнате.' };
    }
    if (room.hostId !== socket.id) {
      return { ok: false, error: 'Только хост может запустить рематч.' };
    }
    if (room.phase !== 'RESULTS') {
      return { ok: false, error: 'Рематч доступен только на экране результатов.' };
    }
    if (room.players.length < MIN_PLAYERS_TO_START) {
      return {
        ok: false,
        error: `Для рематча нужно минимум ${MIN_PLAYERS_TO_START} игрока.`,
      };
    }

    this.beginCountdown(room);
    return { ok: true, data: undefined };
  }

  private returnToLobby(socket: GameSocket): AckResponse {
    const room = this.getRoomForSocket(socket.id);
    if (!room) {
      return { ok: false, error: 'Вы не находитесь в комнате.' };
    }
    if (room.hostId !== socket.id) {
      return { ok: false, error: 'Только хост может вернуть комнату в лобби.' };
    }
    if (room.phase === 'LOBBY') {
      return { ok: true, data: undefined };
    }

    this.clearRoomTimers(room);
    room.phase = 'LOBBY';
    room.countdownSeconds = 0;
    room.matchRuntime = null;
    room.results = null;

    for (const player of room.players) {
      player.ready = player.isHost;
    }

    this.broadcastState(room);
    this.broadcastNotice(room, 'info', 'Комната вернулась в лобби');
    return { ok: true, data: undefined };
  }

  private beginCountdown(room: RoomRecord): void {
    this.clearRoomTimers(room);

    room.matchCounter += 1;
    room.phase = 'COUNTDOWN';
    room.countdownSeconds = COUNTDOWN_SECONDS;
    room.results = null;
    room.matchRuntime = createInitialMatchState(
      room.players,
      room.matchCounter,
      room.selectedMode
    );

    this.broadcastState(room);

    room.countdownTimer = setInterval(() => {
      if (!this.rooms.has(room.code) || room.phase !== 'COUNTDOWN') {
        this.clearRoomTimers(room);
        return;
      }

      room.countdownSeconds -= 1;
      if (room.countdownSeconds > 0) {
        this.broadcastState(room);
      } else {
        this.beginPlaying(room);
      }
    }, 1000);
  }

  private beginPlaying(room: RoomRecord): void {
    this.clearRoomTimers(room);

    if (!room.matchRuntime) {
      room.matchCounter += 1;
      room.matchRuntime = createInitialMatchState(
        room.players,
        room.matchCounter,
        room.selectedMode
      );
    }

    room.phase = 'PLAYING';
    room.countdownSeconds = 0;
    this.broadcastState(room);

    let lastTickMs = Date.now();
    room.tickInterval = setInterval(() => {
      if (!this.rooms.has(room.code) || room.phase !== 'PLAYING' || !room.matchRuntime) {
        this.clearRoomTimers(room);
        return;
      }

      const now = Date.now();
      const dt = Math.min((now - lastTickMs) / 1000, 0.05);
      lastTickMs = now;

      const { finished } = stepMatch(room.matchRuntime, dt, now);
      this.io.to(room.code).emit('match:state', cloneMatchState(room.matchRuntime.state));

      if (finished) {
        this.finishMatch(room, 'COMPLETED');
      }
    }, SERVER_TICK_MS);
  }

  private finishMatch(room: RoomRecord, reason: MatchEndReason): void {
    this.clearRoomTimers(room);
    room.phase = 'RESULTS';
    room.countdownSeconds = 0;

    if (room.matchRuntime) {
      room.results = buildMatchResults(room.matchRuntime, reason);
    }

    this.broadcastState(room);
  }

  private removePlayer(socket: GameSocket, cause: 'left' | 'disconnected'): void {
    const code = this.socketToRoom.get(socket.id);
    if (!code) {
      return;
    }

    this.socketToRoom.delete(socket.id);
    void socket.leave(code);

    const room = this.rooms.get(code);
    if (!room) {
      return;
    }

    const playerIndex = room.players.findIndex((p) => p.id === socket.id);
    if (playerIndex === -1) {
      return;
    }

    const [removedPlayer] = room.players.splice(playerIndex, 1);

    if (room.players.length === 0) {
      this.clearRoomTimers(room);
      room.matchRuntime = null;
      this.rooms.delete(code);
      return;
    }

    const wasHost = removedPlayer.id === room.hostId;
    if (wasHost) {
      for (const p of room.players) {
        p.isHost = false;
      }
      const nextHost = room.players[0];
      nextHost.isHost = true;
      room.hostId = nextHost.id;
      if (room.phase === 'LOBBY') {
        nextHost.ready = true;
      }
      this.broadcastNotice(
        room,
        'host',
        `Хост ${removedPlayer.nickname} вышел. Новый хост: ${nextHost.nickname}`
      );
    } else {
      const actionWord = cause === 'disconnected' ? 'потерял связь' : 'вышел из комнаты';
      this.broadcastNotice(room, 'info', `${removedPlayer.nickname} ${actionWord}`);
    }

    if (room.phase === 'COUNTDOWN' && room.players.length < MIN_PLAYERS_TO_START) {
      this.clearRoomTimers(room);
      room.phase = 'LOBBY';
      room.countdownSeconds = 0;
      room.matchRuntime = null;
      room.results = null;
      for (const p of room.players) {
        p.ready = p.isHost;
      }
      this.broadcastNotice(
        room,
        'warning',
        'Недостаточно игроков для старта — возврат в лобби'
      );
      this.broadcastState(room);
      return;
    }

    if (room.phase === 'PLAYING' && room.matchRuntime) {
      removePlayerFromMatch(room.matchRuntime, removedPlayer.id);
      if (room.players.length < MIN_PLAYERS_TO_START) {
        this.broadcastNotice(
          room,
          'warning',
          'Остался 1 игрок — матч завершён с подведением итогов'
        );
        this.finishMatch(room, 'NOT_ENOUGH_PLAYERS');
        return;
      }
    }

    this.broadcastState(room);
  }

  private clearRoomTimers(room: RoomRecord): void {
    if (room.countdownTimer) {
      clearInterval(room.countdownTimer);
      room.countdownTimer = null;
    }
    if (room.tickInterval) {
      clearInterval(room.tickInterval);
      room.tickInterval = null;
    }
  }

  private getRoomForSocket(socketId: string): RoomRecord | undefined {
    const code = this.socketToRoom.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }

  private broadcastState(room: RoomRecord): void {
    this.io.to(room.code).emit('room:state', this.toSnapshot(room));
  }

  private broadcastNotice(
    room: RoomRecord,
    kind: RoomNoticeKind,
    message: string
  ): void {
    this.noticeCounter += 1;
    const notice: RoomNotice = {
      id: `${Date.now()}-${this.noticeCounter}`,
      kind,
      message,
      timestamp: Date.now(),
    };
    this.io.to(room.code).emit('room:notice', notice);
  }

  private toSnapshot(room: RoomRecord): RoomSnapshot {
    return {
      code: room.code,
      phase: room.phase,
      selectedMode: room.selectedMode,
      hostId: room.hostId,
      players: room.players.map((p) => ({ ...p })),
      countdownSeconds: room.countdownSeconds,
      match: room.matchRuntime ? cloneMatchState(room.matchRuntime.state) : null,
      results: room.results
        ? {
            ...room.results,
            winnerIds: [...room.results.winnerIds],
            entries: room.results.entries.map((e) => ({ ...e })),
          }
        : null,
      minPlayers: MIN_PLAYERS_TO_START,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
    };
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Failed to generate unique room code');
  }

  private sanitizeNickname(raw: string | undefined, fallback: string): string {
    const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!cleaned) {
      return fallback;
    }
    return cleaned.slice(0, MAX_NICKNAME_LENGTH);
  }

  private isValidSkin(skin: unknown): skin is ArkavrikSkinId {
    return (
      typeof skin === 'string' &&
      ARKAVRIK_SKINS.some((item) => item.id === skin)
    );
  }

  private isPublicSkin(skin: unknown): skin is ArkavrikSkinId {
    return (
      typeof skin === 'string' &&
      PUBLIC_ARKAVRIK_SKINS.some((item) => item.id === skin)
    );
  }

  private isValidMode(mode: unknown): mode is LobbyGameMode {
    return (
      typeof mode === 'string' &&
      VALID_LOBBY_MODES.includes(mode as LobbyGameMode)
    );
  }

  private pickAvailableSkin(
    room: RoomRecord,
    preferred?: ArkavrikSkinId
  ): ArkavrikSkinId {
    const taken = new Set(room.players.map((p) => p.skin));
    if (preferred && this.isPublicSkin(preferred) && !taken.has(preferred)) {
      return preferred;
    }
    const free = PUBLIC_ARKAVRIK_SKINS.find((item) => !taken.has(item.id));
    return free ? free.id : 'base';
  }
}
