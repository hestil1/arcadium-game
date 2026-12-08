import type {
  ArkavrikSkinId,
  LobbyGameMode,
  MatchRoundPhase,
  MatchState,
  RoomNotice,
  RoomPhase,
  RoomSnapshot,
} from '../../shared/types';
import { AudioManager } from './audio';
import { GameRenderer } from './gameRenderer';
import { NetworkClient } from './network';
import {
  TouchControls,
  computeTouchAutoAim,
  type TouchActionMode,
} from './touchControls';
import { byId, copyTextToClipboard } from './ui/dom';
import { EntryScreen } from './ui/entryScreen';
import { GameplayInputController } from './ui/gameplayInput';
import { HudOverlay } from './ui/hudOverlay';
import { LobbyScreen } from './ui/lobbyScreen';
import { MatchOverlays } from './ui/matchOverlays';
import { ResultsScreen } from './ui/resultsScreen';

export class UiManager {
  private readonly network: NetworkClient;
  private readonly renderer: GameRenderer;
  private readonly audio: AudioManager;
  private readonly canvas: HTMLCanvasElement;

  private readonly screenEntry = byId<HTMLElement>('screen-entry');
  private readonly screenLobby = byId<HTMLElement>('screen-lobby');
  private readonly screenCountdown = byId<HTMLElement>('screen-countdown');
  private readonly screenRoundIntro = byId<HTMLElement>('screen-round-intro');
  private readonly screenRoundResults = byId<HTMLElement>('screen-round-results');
  private readonly screenHud = byId<HTMLElement>('screen-hud');
  private readonly screenResults = byId<HTMLElement>('screen-results');

  private readonly connectionPill = byId<HTMLElement>('connection-pill');
  private readonly connectionText = byId<HTMLElement>('connection-text');
  private readonly muteBtn = byId<HTMLButtonElement>('mute-btn');
  private readonly muteIcon = byId<HTMLElement>('mute-icon');
  private readonly muteLabel = byId<HTMLElement>('mute-label');
  private readonly toastContainer = byId<HTMLElement>('toast-container');

  private readonly touchControls: TouchControls;
  private readonly entryScreen: EntryScreen;
  private readonly lobbyScreen: LobbyScreen;
  private readonly matchOverlays: MatchOverlays;
  private readonly hudOverlay: HudOverlay;
  private readonly resultsScreen: ResultsScreen;
  private readonly gameplayInput: GameplayInputController;

  private currentRoom: RoomSnapshot | null = null;
  private lastPhase: RoomPhase | null = null;
  private lastRoundPhase: MatchRoundPhase | null = null;
  private lastRoundIndex: number = -1;
  private lastCountdown: number = 0;

  constructor(
    network: NetworkClient,
    renderer: GameRenderer,
    audio: AudioManager,
    canvas: HTMLCanvasElement
  ) {
    this.network = network;
    this.renderer = renderer;
    this.audio = audio;
    this.canvas = canvas;

    this.entryScreen = new EntryScreen(audio, {
      onCreateRoom: () => {
        void this.onCreateRoomClick();
      },
      onJoinRoom: () => {
        void this.onJoinRoomClick();
      },
    });

    this.lobbyScreen = new LobbyScreen({
      onCopyLink: () => {
        void this.onCopyInviteLink();
      },
      onLeaveLobby: () => {
        void this.onLeaveRoom();
      },
      onSelectMode: (mode) => {
        void this.onSelectLobbyMode(mode);
      },
      onSelectSkin: (skin) => {
        void this.onSelectLobbySkin(skin);
      },
      onToggleReady: () => {
        void this.onToggleReady();
      },
      onStartMatch: () => {
        void this.onStartMatch();
      },
    });

    this.matchOverlays = new MatchOverlays();
    this.hudOverlay = new HudOverlay();

    this.resultsScreen = new ResultsScreen({
      onRematch: () => {
        void this.onRematch();
      },
      onReturnToLobby: () => {
        void this.onReturnToLobby();
      },
      onLeave: () => {
        void this.onLeaveRoom();
      },
    });

    this.touchControls = new TouchControls({
      onJoystickChange: (input, joystickAngle) => {
        this.audio.unlock();
        this.gameplayInput.setTouchInput(input, joystickAngle ?? undefined);
      },
      onPrimaryAction: (mode) => {
        this.audio.unlock();
        this.handleTouchPrimaryAction(mode);
      },
      onSecondaryDash: () => {
        this.audio.unlock();
        if (this.isActivelyPlaying()) {
          this.network.sendAction({ kind: 'dash' });
        }
      },
      onOrientationDismissed: () => {
        this.audio.unlock();
        this.audio.playClick();
      },
      onTouchDetected: (enabled) => {
        this.applyTouchModeHints(enabled);
      },
    });

    this.gameplayInput = new GameplayInputController(
      network,
      renderer,
      this.touchControls,
      canvas,
      {
        isPlayingPhase: () => this.currentRoom?.phase === 'PLAYING',
        isActivelyPlaying: () => this.isActivelyPlaying(),
        getMatch: () => this.currentRoom?.match ?? null,
        getLocalPlayer: () => {
          const match = this.currentRoom?.match;
          const myId = this.network.getSocketId();
          if (!match || !myId) return null;
          return match.players.find((p) => p.id === myId) ?? null;
        },
      }
    );

    this.applyTouchModeHints(this.touchControls.isEnabled());
    this.bindUtilityEvents();
    this.syncScreenVisibility();
  }

  public handleConnectionChange(connected: boolean): void {
    this.connectionPill.classList.toggle('online', connected);
    this.connectionPill.classList.toggle('offline', !connected);
    this.connectionPill.classList.remove('connecting');
    this.connectionText.textContent = connected ? 'ОНЛАЙН' : 'НЕТ СВЯЗИ';
    if (!connected) {
      this.audio.stopChairsBeat(false);
      this.touchControls.resetInputState();
    }
  }

  public handleRoomState(snapshot: RoomSnapshot): void {
    const myId = this.network.getSocketId();
    this.renderer.setLocalPlayerId(myId ?? null);

    const prevPhase = this.lastPhase;
    this.currentRoom = snapshot;
    this.lastPhase = snapshot.phase;
    this.renderer.setPhase(snapshot.phase);

    if (snapshot.phase === 'COUNTDOWN') {
      if (snapshot.countdownSeconds !== this.lastCountdown && snapshot.countdownSeconds > 0) {
        this.lastCountdown = snapshot.countdownSeconds;
        this.audio.playCountdownTick(snapshot.countdownSeconds);
      }
      this.lastRoundPhase = null;
      this.lastRoundIndex = -1;
      this.hudOverlay.resetScores();
      this.audio.stopChairsBeat(false);
      this.renderer.syncMatchState(snapshot.match);
      this.matchOverlays.renderCountdown(snapshot);
    } else if (snapshot.phase === 'PLAYING') {
      if (snapshot.match) {
        this.processMatchUpdate(snapshot.match, prevPhase !== 'PLAYING');
      }
    } else if (snapshot.phase === 'RESULTS') {
      if (prevPhase !== 'RESULTS') {
        this.audio.stopChairsBeat(false);
        this.audio.playVictory();
      }
      this.lastRoundPhase = null;
      this.lastRoundIndex = -1;
      this.gameplayInput.clearMovementInput();
      this.touchControls.syncState(snapshot.phase, snapshot.match, myId ?? null);
      this.renderer.setTouchAimState(this.touchControls.isEnabled(), null, null);
      this.renderer.syncMatchState(snapshot.match);
      this.resultsScreen.render(snapshot, myId);
    } else {
      this.lastCountdown = 0;
      this.lastRoundPhase = null;
      this.lastRoundIndex = -1;
      this.audio.stopChairsBeat(false);
      this.gameplayInput.clearMovementInput();
      this.touchControls.syncState(snapshot.phase, null, myId ?? null);
      this.renderer.setTouchAimState(this.touchControls.isEnabled(), null, null);
      this.lobbyScreen.render(snapshot, myId);
    }

    if (snapshot.phase === 'COUNTDOWN') {
      this.touchControls.syncState(snapshot.phase, snapshot.match, myId ?? null);
    }

    this.syncScreenVisibility();
  }

  public handleMatchState(match: MatchState): void {
    if (!this.currentRoom || this.currentRoom.phase !== 'PLAYING') {
      return;
    }
    this.currentRoom.match = match;
    this.processMatchUpdate(match, false);
    this.syncScreenVisibility();
  }

  public handleNotice(notice: RoomNotice): void {
    if (notice.kind === 'host' || notice.kind === 'warning') {
      this.audio.playNotice();
    }
    this.showToast(notice.message, notice.kind);
  }

  private bindUtilityEvents(): void {
    const unlockAudio = () => {
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    this.muteBtn.addEventListener('click', () => {
      const muted = this.audio.toggleMute();
      this.muteBtn.classList.toggle('muted', muted);
      this.muteBtn.setAttribute('aria-pressed', String(muted));
      this.muteIcon.textContent = muted ? '🔇' : '🔊';
      this.muteLabel.textContent = muted ? 'БЕЗ ЗВУКА' : 'ЗВУК';
      if (!muted && this.currentRoom?.phase === 'PLAYING' && this.currentRoom.match) {
        this.syncChairsMusic(this.currentRoom.match);
      }
    });
  }

  private processMatchUpdate(match: MatchState, justEnteredPlaying: boolean): void {
    const roundPhaseChanged =
      justEnteredPlaying ||
      this.lastRoundPhase !== match.roundPhase ||
      this.lastRoundIndex !== match.roundIndex;

    this.lastRoundPhase = match.roundPhase;
    this.lastRoundIndex = match.roundIndex;

    if (roundPhaseChanged) {
      if (match.roundPhase === 'ROUND_INTRO') {
        this.gameplayInput.clearMovementInput();
        this.audio.stopChairsBeat(false);
        this.audio.playRoundIntro();
      } else if (match.roundPhase === 'PLAYING') {
        this.audio.playMatchStart();
      } else if (match.roundPhase === 'ROUND_RESULTS') {
        this.gameplayInput.clearMovementInput();
        this.audio.stopChairsBeat(false);
        this.audio.playRoundResult();
      }
    }

    this.syncChairsMusic(match);
    this.syncTouchGameplayState(match);
    this.renderer.syncMatchState(match);

    const myId = this.network.getSocketId();
    if (match.roundPhase === 'ROUND_INTRO') {
      this.matchOverlays.renderRoundIntro(match, this.touchControls.isEnabled());
    } else if (match.roundPhase === 'ROUND_RESULTS') {
      this.matchOverlays.renderRoundResults(match, myId, roundPhaseChanged);
    }
    this.hudOverlay.render(match, myId);
    this.updateCanvasCursor(match);
  }

  private syncTouchGameplayState(match: MatchState): void {
    const myId = this.network.getSocketId() ?? null;
    this.touchControls.syncState(this.currentRoom?.phase ?? null, match, myId);

    const isTouch = this.touchControls.isEnabled();
    if (!isTouch) {
      this.renderer.setTouchAimState(false, null, null);
      return;
    }

    const me = myId ? match.players.find((p) => p.id === myId) : undefined;
    if (
      this.currentRoom?.phase === 'PLAYING' &&
      match.roundPhase === 'PLAYING' &&
      me?.alive &&
      me.hasGun &&
      myId
    ) {
      const fallbackAngle =
        this.touchControls.getLastAimAngle() ?? (me.facing === 1 ? 0 : Math.PI);
      const aim = computeTouchAutoAim(match, myId, fallbackAngle);
      this.renderer.setTouchAimState(true, aim.angle, aim.targetId);
    } else {
      this.renderer.setTouchAimState(true, null, null);
    }
  }

  private isActivelyPlaying(): boolean {
    return (
      this.currentRoom?.phase === 'PLAYING' &&
      this.currentRoom.match?.roundPhase === 'PLAYING'
    );
  }

  private handleTouchPrimaryAction(mode: TouchActionMode): void {
    if (!this.isActivelyPlaying()) {
      return;
    }
    const match = this.currentRoom?.match;
    const myId = this.network.getSocketId();
    if (!match || !myId) {
      return;
    }
    const me = match.players.find((p) => p.id === myId);
    if (!me || !me.alive) {
      return;
    }

    if (mode === 'shoot' && me.hasGun) {
      const fallbackAngle =
        this.touchControls.getLastAimAngle() ?? (me.facing === 1 ? 0 : Math.PI);
      const aim = computeTouchAutoAim(match, myId, fallbackAngle);
      this.renderer.setTouchAimState(true, aim.angle, aim.targetId);
      this.network.sendAction({ kind: 'shoot', aimAngle: aim.angle });
    } else if (mode === 'alarm_stop') {
      this.network.sendAction({ kind: 'context' });
    } else if (mode === 'chair_sit' || mode === 'dash') {
      this.network.sendAction({ kind: 'dash' });
    }
  }

  private applyTouchModeHints(enabled: boolean): void {
    document.body.classList.toggle('touch-mode', enabled);
    this.entryScreen.applyTouchHints(enabled);
    this.lobbyScreen.applyTouchHints(enabled);
  }

  private updateCanvasCursor(match: MatchState): void {
    const myId = this.network.getSocketId();
    const me = match.players.find((p) => p.id === myId);
    const armed = Boolean(
      this.currentRoom?.phase === 'PLAYING' &&
        match.roundPhase === 'PLAYING' &&
        me?.alive &&
        me?.hasGun
    );
    this.canvas.classList.toggle('aim-cursor', armed);
  }

  private syncChairsMusic(match: MatchState): void {
    const shouldPlay =
      this.currentRoom?.phase === 'PLAYING' &&
      match.minigameId === 'chairs' &&
      match.roundPhase === 'PLAYING' &&
      match.chairsState?.subPhase === 'MUSIC';

    if (shouldPlay) {
      this.audio.startChairsBeat();
    } else {
      this.audio.stopChairsBeat(false);
    }
  }

  private syncScreenVisibility(): void {
    const phase = this.currentRoom?.phase;
    const roundPhase = this.currentRoom?.match?.roundPhase;

    this.screenEntry.classList.toggle('hidden', Boolean(phase));
    this.screenLobby.classList.toggle('hidden', phase !== 'LOBBY');
    this.screenCountdown.classList.toggle('hidden', phase !== 'COUNTDOWN');
    this.screenHud.classList.toggle('hidden', phase !== 'PLAYING');
    this.screenRoundIntro.classList.toggle(
      'hidden',
      !(phase === 'PLAYING' && roundPhase === 'ROUND_INTRO')
    );
    this.screenRoundResults.classList.toggle(
      'hidden',
      !(phase === 'PLAYING' && roundPhase === 'ROUND_RESULTS')
    );
    this.screenResults.classList.toggle('hidden', phase !== 'RESULTS');
  }

  private async onCreateRoomClick(): Promise<void> {
    this.audio.playClick();
    this.entryScreen.setError(null);

    const nickname = this.entryScreen.getSanitizedNickname();
    this.entryScreen.setCreateDisabled(true);
    try {
      const res = await this.network.createRoom(nickname, this.entryScreen.getSelectedSkin());
      if (!res.ok) {
        this.entryScreen.setError(res.error);
      }
    } finally {
      this.entryScreen.setCreateDisabled(false);
    }
  }

  private async onJoinRoomClick(): Promise<void> {
    this.audio.playClick();
    this.entryScreen.setError(null);

    const code = this.entryScreen.getRoomCodeInput();
    if (!code) {
      this.entryScreen.setError('Введите код комнаты.');
      this.entryScreen.focusRoomCode();
      return;
    }

    const nickname = this.entryScreen.getSanitizedNickname();
    this.entryScreen.setJoinDisabled(true);
    try {
      const res = await this.network.joinRoom(code, nickname, this.entryScreen.getSelectedSkin());
      if (!res.ok) {
        this.entryScreen.setError(res.error);
      }
    } finally {
      this.entryScreen.setJoinDisabled(false);
    }
  }

  private async onCopyInviteLink(): Promise<void> {
    if (!this.currentRoom) return;
    this.audio.playClick();

    const inviteUrl = `${window.location.origin}/?room=${this.currentRoom.code}`;
    try {
      await copyTextToClipboard(inviteUrl);
      this.lobbyScreen.showCopyFeedback();
    } catch (err) {
      console.error('[UiManager] Copy link failed:', err);
      this.showToast(`Ссылка: ${inviteUrl}`, 'info');
    }
  }

  private async onSelectLobbySkin(skin: ArkavrikSkinId): Promise<void> {
    this.audio.playClick();
    const res = await this.network.selectSkin(skin);
    if (!res.ok) {
      this.lobbyScreen.setError(res.error);
    } else {
      this.entryScreen.setSelectedSkin(skin);
    }
  }

  private async onSelectLobbyMode(mode: LobbyGameMode): Promise<void> {
    this.audio.playClick();
    const res = await this.network.selectMode(mode);
    if (!res.ok) {
      this.lobbyScreen.setError(res.error);
    }
  }

  private async onToggleReady(): Promise<void> {
    const res = await this.network.toggleReady();
    if (!res.ok) {
      this.lobbyScreen.setError(res.error);
      return;
    }
    const myId = this.network.getSocketId();
    const me = this.currentRoom?.players.find((p) => p.id === myId);
    this.audio.playReady(!(me?.ready ?? false));
  }

  private async onStartMatch(): Promise<void> {
    this.audio.playClick();
    const res = await this.network.startMatch();
    if (!res.ok) {
      this.lobbyScreen.setError(res.error);
    }
  }

  private async onRematch(): Promise<void> {
    this.audio.playClick();
    const res = await this.network.rematch();
    if (!res.ok) {
      this.resultsScreen.setError(res.error);
    }
  }

  private async onReturnToLobby(): Promise<void> {
    this.audio.playClick();
    const res = await this.network.returnToLobby();
    if (!res.ok) {
      this.resultsScreen.setError(res.error);
    }
  }

  private async onLeaveRoom(): Promise<void> {
    this.audio.playClick();
    this.audio.stopChairsBeat(false);
    await this.network.leaveRoom();
    this.currentRoom = null;
    this.lastPhase = null;
    this.lastRoundPhase = null;
    this.lastRoundIndex = -1;
    this.lastCountdown = 0;
    this.hudOverlay.resetScores();
    this.gameplayInput.clearMovementInput();
    this.canvas.classList.remove('aim-cursor');
    this.touchControls.syncState(null, null, null);
    this.renderer.setTouchAimState(this.touchControls.isEnabled(), null, null);
    this.renderer.setPhase('ENTRY');
    this.renderer.setLocalPlayerId(null);
    if (window.location.search) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    this.entryScreen.clearInviteHint();
    this.syncScreenVisibility();
  }

  private showToast(
    message: string,
    kind: RoomNotice['kind'] = 'info'
  ): void {
    const toast = document.createElement('div');
    toast.className = `toast-item ${kind}`;
    toast.textContent = message;
    this.toastContainer.appendChild(toast);

    window.setTimeout(() => {
      toast.remove();
    }, 4200);
  }
}
