import { io, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  ArkavrikSkinId,
  ClientToServerEvents,
  LobbyGameMode,
  MatchState,
  PlayerActionPayload,
  PlayerInputPayload,
  RoomJoinedData,
  RoomNotice,
  RoomSnapshot,
  ServerToClientEvents,
} from '../../shared/types';

type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface NetworkHandlers {
  onConnectChange: (connected: boolean) => void;
  onRoomState: (snapshot: RoomSnapshot) => void;
  onMatchState: (match: MatchState) => void;
  onNotice: (notice: RoomNotice) => void;
}

const ACK_TIMEOUT_MS = 5000;

export class NetworkClient {
  private readonly socket: TypedClientSocket;
  private readonly handlers: NetworkHandlers;

  constructor(handlers: NetworkHandlers) {
    this.handlers = handlers;

    // В продакшене io(undefined) подключается к текущему origin, в dev работает Vite proxy или VITE_SERVER_URL
    const serverUrl = import.meta.env.VITE_SERVER_URL || undefined;
    this.socket = io(serverUrl, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
    });

    this.registerListenersOnce();
  }

  public getSocketId(): string | undefined {
    return this.socket.id;
  }

  public isConnected(): boolean {
    return this.socket.connected;
  }

  public createRoom(
    nickname: string,
    skin: ArkavrikSkinId
  ): Promise<AckResponse<RoomJoinedData>> {
    return this.emitWithAck('room:create', { nickname, skin });
  }

  public joinRoom(
    code: string,
    nickname: string,
    skin: ArkavrikSkinId
  ): Promise<AckResponse<RoomJoinedData>> {
    return this.emitWithAck('room:join', { code, nickname, skin });
  }

  public leaveRoom(): Promise<AckResponse> {
    return this.emitWithAckNoPayload('room:leave');
  }

  public selectSkin(skin: ArkavrikSkinId): Promise<AckResponse> {
    return this.emitWithAck('lobby:select_skin', { skin });
  }

  public selectMode(mode: LobbyGameMode): Promise<AckResponse> {
    return this.emitWithAck('lobby:select_mode', { mode });
  }

  public toggleReady(ready?: boolean): Promise<AckResponse> {
    return this.emitWithAck('lobby:toggle_ready', { ready });
  }

  public startMatch(): Promise<AckResponse> {
    return this.emitWithAckNoPayload('room:start');
  }

  public rematch(): Promise<AckResponse> {
    return this.emitWithAckNoPayload('room:rematch');
  }

  public returnToLobby(): Promise<AckResponse> {
    return this.emitWithAckNoPayload('room:return_to_lobby');
  }

  public sendInput(input: PlayerInputPayload): void {
    if (!this.socket.connected) return;
    this.socket.emit('player:input', input);
  }

  public sendAction(action: PlayerActionPayload): void {
    if (!this.socket.connected) return;
    this.socket.emit('player:action', action);
  }

  private registerListenersOnce(): void {
    this.socket.on('connect', () => {
      this.handlers.onConnectChange(true);
    });

    this.socket.on('disconnect', () => {
      this.handlers.onConnectChange(false);
    });

    this.socket.on('connect_error', (err) => {
      console.warn('[NetworkClient] connect_error:', err.message);
      this.handlers.onConnectChange(false);
    });

    this.socket.on('room:state', (snapshot) => {
      this.handlers.onRoomState(snapshot);
    });

    this.socket.on('match:state', (match) => {
      this.handlers.onMatchState(match);
    });

    this.socket.on('room:notice', (notice) => {
      this.handlers.onNotice(notice);
    });
  }

  private emitWithAck<
    E extends
      | 'room:create'
      | 'room:join'
      | 'lobby:select_skin'
      | 'lobby:select_mode'
      | 'lobby:toggle_ready',
    TData = undefined,
  >(
    event: E,
    payload: Parameters<ClientToServerEvents[E]>[0]
  ): Promise<AckResponse<TData>> {
    if (!this.socket.connected) {
      return Promise.resolve({
        ok: false,
        error: 'Нет соединения с сервером. Попробуйте через секунду.',
      });
    }

    return new Promise<AckResponse<TData>>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: false, error: 'Сервер не ответил вовремя.' });
        }
      }, ACK_TIMEOUT_MS);

      const callback = (res: AckResponse<TData>) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(res);
      };

      const emit = this.socket.emit as unknown as (
        ev: E,
        data: Parameters<ClientToServerEvents[E]>[0],
        ack: (res: AckResponse<TData>) => void
      ) => void;
      emit.call(this.socket, event, payload, callback);
    });
  }

  private emitWithAckNoPayload(
    event: 'room:leave' | 'room:start' | 'room:rematch' | 'room:return_to_lobby'
  ): Promise<AckResponse> {
    if (!this.socket.connected) {
      return Promise.resolve({
        ok: false,
        error: 'Нет соединения с сервером.',
      });
    }

    return new Promise<AckResponse>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: false, error: 'Сервер не ответил вовремя.' });
        }
      }, ACK_TIMEOUT_MS);

      this.socket.emit(event, (res) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(res);
      });
    });
  }
}
