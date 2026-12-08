import type {
  MatchState,
  PlayerInputPayload,
  PlayerMatchState,
} from '../../../shared/types';
import { GameRenderer } from '../gameRenderer';
import { NetworkClient } from '../network';
import { TouchControls, computeTouchAutoAim } from '../touchControls';

export interface GameplayInputHost {
  isPlayingPhase: () => boolean;
  isActivelyPlaying: () => boolean;
  getMatch: () => MatchState | null;
  getLocalPlayer: () => PlayerMatchState | null;
}

export class GameplayInputController {
  private readonly network: NetworkClient;
  private readonly renderer: GameRenderer;
  private readonly touchControls: TouchControls;
  private readonly canvas: HTMLCanvasElement;
  private readonly host: GameplayInputHost;

  private lastAimSentAt = 0;
  private lastAimSentAngle = 0;

  private keyboardInput: PlayerInputPayload = {
    up: false,
    down: false,
    left: false,
    right: false,
  };

  private touchInput: PlayerInputPayload = {
    up: false,
    down: false,
    left: false,
    right: false,
  };

  constructor(
    network: NetworkClient,
    renderer: GameRenderer,
    touchControls: TouchControls,
    canvas: HTMLCanvasElement,
    host: GameplayInputHost
  ) {
    this.network = network;
    this.renderer = renderer;
    this.touchControls = touchControls;
    this.canvas = canvas;
    this.host = host;

    this.bindEvents();
  }

  public setTouchInput(input: PlayerInputPayload, aimOverride?: number): void {
    this.touchInput = { ...input };
    this.sendCombinedInput(aimOverride);
  }

  public clearMovementInput(): void {
    const hadInput =
      this.keyboardInput.up ||
      this.keyboardInput.down ||
      this.keyboardInput.left ||
      this.keyboardInput.right ||
      this.touchInput.up ||
      this.touchInput.down ||
      this.touchInput.left ||
      this.touchInput.right;
    this.keyboardInput = { up: false, down: false, left: false, right: false };
    this.touchInput = { up: false, down: false, left: false, right: false };
    this.touchControls.resetInputState();
    if (hadInput) {
      this.network.sendInput({ up: false, down: false, left: false, right: false });
    }
  }

  public sendCombinedInput(aimOverride?: number): void {
    const match = this.host.getMatch();
    const myId = this.network.getSocketId();
    let aimAngle = aimOverride ?? this.renderer.getLocalAimAngle();

    if (this.touchControls.isEnabled() && match && myId) {
      const me = match.players.find((p) => p.id === myId);
      if (me?.alive && me.hasGun) {
        const fallbackAngle =
          aimOverride ??
          this.touchControls.getLastAimAngle() ??
          (me.facing === 1 ? 0 : Math.PI);
        const aim = computeTouchAutoAim(match, myId, fallbackAngle);
        aimAngle = aim.angle;
        this.renderer.setTouchAimState(true, aim.angle, aim.targetId);
      }
    }

    this.network.sendInput({
      up: this.keyboardInput.up || this.touchInput.up,
      down: this.keyboardInput.down || this.touchInput.down,
      left: this.keyboardInput.left || this.touchInput.left,
      right: this.keyboardInput.right || this.touchInput.right,
      aimAngle,
    });
  }

  private bindEvents(): void {
    const updateDirection = (key: string, code: string, pressed: boolean): boolean => {
      const lower = key.toLowerCase();
      if (code === 'KeyW' || code === 'ArrowUp' || lower === 'w' || lower === 'ц') {
        this.keyboardInput.up = pressed;
        return true;
      }
      if (code === 'KeyS' || code === 'ArrowDown' || lower === 's' || lower === 'ы') {
        this.keyboardInput.down = pressed;
        return true;
      }
      if (code === 'KeyA' || code === 'ArrowLeft' || lower === 'a' || lower === 'ф') {
        this.keyboardInput.left = pressed;
        return true;
      }
      if (code === 'KeyD' || code === 'ArrowRight' || lower === 'd' || lower === 'в') {
        this.keyboardInput.right = pressed;
        return true;
      }
      return false;
    };

    window.addEventListener('keydown', (e) => {
      if (!this.host.isActivelyPlaying()) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      const me = this.host.getLocalPlayer();
      if (!me || !me.alive) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          if (me.hasGun) {
            this.network.sendAction({
              kind: 'shoot',
              aimAngle: this.renderer.getLocalAimAngle(),
            });
          } else {
            this.network.sendAction({ kind: 'dash' });
          }
        }
        return;
      }

      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (!e.repeat) {
          this.network.sendAction({ kind: 'dash' });
        }
        return;
      }

      const lowerKey = e.key.toLowerCase();
      if (e.code === 'KeyE' || lowerKey === 'e' || lowerKey === 'у') {
        e.preventDefault();
        if (!e.repeat) {
          this.network.sendAction({ kind: 'context' });
        }
        return;
      }

      const prevSnapshot = `${this.keyboardInput.up}-${this.keyboardInput.down}-${this.keyboardInput.left}-${this.keyboardInput.right}`;
      if (updateDirection(e.key, e.code, true)) {
        e.preventDefault();
        const nextSnapshot = `${this.keyboardInput.up}-${this.keyboardInput.down}-${this.keyboardInput.left}-${this.keyboardInput.right}`;
        if (nextSnapshot !== prevSnapshot) {
          this.sendCombinedInput();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (!this.host.isPlayingPhase()) {
        return;
      }
      const prevSnapshot = `${this.keyboardInput.up}-${this.keyboardInput.down}-${this.keyboardInput.left}-${this.keyboardInput.right}`;
      if (updateDirection(e.key, e.code, false)) {
        const nextSnapshot = `${this.keyboardInput.up}-${this.keyboardInput.down}-${this.keyboardInput.left}-${this.keyboardInput.right}`;
        if (nextSnapshot !== prevSnapshot) {
          this.sendCombinedInput();
        }
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !this.host.isPlayingPhase()) return;
      const coords = this.renderer.screenToArena(e.clientX, e.clientY);
      this.renderer.setLocalAim(coords.x, coords.y);

      if (!this.host.isActivelyPlaying()) return;
      const me = this.host.getLocalPlayer();
      if (!me || !me.alive || !me.hasGun) return;

      const now = performance.now();
      const angle = this.renderer.getLocalAimAngle();
      if (
        now - this.lastAimSentAt >= 35 &&
        Math.abs(angle - this.lastAimSentAngle) > 0.025
      ) {
        this.lastAimSentAt = now;
        this.lastAimSentAngle = angle;
        this.sendCombinedInput(angle);
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0 || !this.host.isActivelyPlaying()) return;
      const me = this.host.getLocalPlayer();
      if (!me || !me.alive || !me.hasGun) return;

      const coords = this.renderer.screenToArena(e.clientX, e.clientY);
      this.renderer.setLocalAim(coords.x, coords.y);
      const angle = this.renderer.getLocalAimAngle();
      this.network.sendAction({ kind: 'shoot', aimAngle: angle });
    });

    window.addEventListener('blur', () => {
      this.clearMovementInput();
    });
  }
}
