import {
  ARENA_BOUNDS,
  PLAYER_RADIUS,
  SHOOTOUT_BULLET_RADIUS,
} from '../../shared/constants';
import { raycastObstacles } from '../../shared/physics';
import type {
  MatchState,
  PlayerInputPayload,
  PlayerMatchState,
  RoomPhase,
} from '../../shared/types';

export type TouchActionMode =
  | 'dash'
  | 'shoot'
  | 'alarm_stop'
  | 'alarm_locked'
  | 'chair_sit'
  | 'chair_seated';

export interface TouchActionDescriptor {
  mode: TouchActionMode;
  label: string;
  subLabel: string;
  disabled: boolean;
  accent: 'cyan' | 'lime' | 'magenta' | 'yellow' | 'muted';
  cooldownFraction: number;
}

export interface TouchAutoAimResult {
  angle: number;
  targetId: string | null;
}

export interface TouchControlsCallbacks {
  onJoystickChange: (input: PlayerInputPayload, aimAngle: number | null) => void;
  onPrimaryAction: (mode: TouchActionMode) => void;
  onSecondaryDash: () => void;
  onOrientationDismissed?: () => void;
  onTouchDetected?: (enabled: boolean) => void;
}

const AUTO_AIM_MAX_RANGE = 720;
const JOYSTICK_MAX_RADIUS = 44;
const JOYSTICK_DEADZONE = 10;
const DIRECTION_AXIS_THRESHOLD = 0.38;

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

// Ближайший живой соперник в прямой видимости без перекрытия препятствиями
export function computeTouchAutoAim(
  match: MatchState,
  localPlayerId: string,
  fallbackAngle: number,
  maxRange: number = AUTO_AIM_MAX_RANGE
): TouchAutoAimResult {
  const me = match.players.find((p) => p.id === localPlayerId);
  if (!me || !me.alive) {
    return { angle: fallbackAngle, targetId: null };
  }

  let bestTarget: PlayerMatchState | null = null;
  let bestDistSq = maxRange * maxRange;

  for (const candidate of match.players) {
    if (!candidate.alive || candidate.id === localPlayerId) {
      continue;
    }

    const dx = candidate.x - me.x;
    const dy = candidate.y - me.y;
    const distSq = dx * dx + dy * dy;
    if (distSq > bestDistSq) {
      continue;
    }

    const dist = Math.sqrt(distSq);
    const angle = Math.atan2(dy, dx);
    const ray = raycastObstacles(
      me.x,
      me.y,
      angle,
      dist,
      match.obstacles,
      ARENA_BOUNDS,
      SHOOTOUT_BULLET_RADIUS
    );

    if (ray.hitObstacle && ray.dist < dist - PLAYER_RADIUS * 0.75) {
      continue;
    }

    bestDistSq = distSq;
    bestTarget = candidate;
  }

  if (bestTarget) {
    return {
      angle: Math.atan2(bestTarget.y - me.y, bestTarget.x - me.x),
      targetId: bestTarget.id,
    };
  }

  return { angle: fallbackAngle, targetId: null };
}

export function resolveTouchActionDescriptor(
  match: MatchState,
  me: PlayerMatchState
): TouchActionDescriptor {
  const dashCooldownTotal = Math.max(1, me.dashCooldownTotalMs);
  const dashCooldownLeft = Math.max(0, me.dashCooldownLeftMs);
  const dashReadyFrac = dashCooldownLeft <= 0 ? 1 : 1 - dashCooldownLeft / dashCooldownTotal;
  const dashSub =
    dashCooldownLeft <= 0 ? 'ГОТОВ' : `${(dashCooldownLeft / 1000).toFixed(1)}с`;

  if (match.minigameId === 'alarm' && match.alarmState) {
    const alarm = match.alarmState;
    if (me.alarmLocked) {
      return {
        mode: 'alarm_locked',
        label: 'СТОП ✓',
        subLabel: 'ЖДИ ИТОГ',
        disabled: true,
        accent: 'muted',
        cooldownFraction: 1,
      };
    }

    const distToStop = Math.hypot(me.x - alarm.stopX, me.y - alarm.stopY);
    if (alarm.subPhase === 'COUNTING' && distToStop <= alarm.stopRadius) {
      return {
        mode: 'alarm_stop',
        label: 'СТОП!',
        subLabel: 'ЖМИ СЕЙЧАС',
        disabled: false,
        accent: 'lime',
        cooldownFraction: 1,
      };
    }

    return {
      mode: 'dash',
      label: 'ТОЛЧОК',
      subLabel: dashSub,
      disabled: dashCooldownLeft > 0,
      accent: 'yellow',
      cooldownFraction: dashReadyFrac,
    };
  }

  if (match.minigameId === 'chairs' && match.chairsState) {
    const chairs = match.chairsState;
    if (me.seatedChairId) {
      return {
        mode: 'chair_seated',
        label: 'ЩИТ ✓',
        subLabel: 'НА СТУЛЕ',
        disabled: true,
        accent: 'muted',
        cooldownFraction: 1,
      };
    }

    if (chairs.subPhase === 'SIT') {
      return {
        mode: 'chair_sit',
        label: 'СЕСТЬ!',
        subLabel: 'БЕГИ К СТУЛУ',
        disabled: false,
        accent: 'lime',
        cooldownFraction: 1,
      };
    }

    return {
      mode: 'dash',
      label: 'ТОЛЧОК',
      subLabel: dashSub,
      disabled: dashCooldownLeft > 0,
      accent: 'lime',
      cooldownFraction: dashReadyFrac,
    };
  }

  if (me.hasGun) {
    return {
      mode: 'shoot',
      label: 'ОГОНЬ',
      subLabel: me.tripleShotLeftMs > 0 ? '3X АВТО' : 'АВТОПРИЦЕЛ',
      disabled: false,
      accent: me.tripleShotLeftMs > 0 ? 'magenta' : 'cyan',
      cooldownFraction: 1,
    };
  }

  return {
    mode: 'dash',
    label: 'ТОЛЧОК',
    subLabel: dashSub,
    disabled: dashCooldownLeft > 0,
    accent: match.minigameId === 'saws' ? 'magenta' : 'cyan',
    cooldownFraction: dashReadyFrac,
  };
}

export class TouchControls {
  private readonly callbacks: TouchControlsCallbacks;

  private readonly layerEl: HTMLElement;
  private readonly joystickZoneEl: HTMLElement;
  private readonly joystickBaseEl: HTMLElement;
  private readonly joystickKnobEl: HTMLElement;
  private readonly actionBtnEl: HTMLButtonElement;
  private readonly actionLabelEl: HTMLElement;
  private readonly actionSubEl: HTMLElement;
  private readonly actionRingCircle: SVGCircleElement;
  private readonly secondaryDashBtnEl: HTMLButtonElement;
  private readonly secondaryDashSubEl: HTMLElement;
  private readonly portraitWarningEl: HTMLElement;
  private readonly portraitContinueBtnEl: HTMLButtonElement;

  private touchEnabled: boolean;
  private portraitDismissed = false;
  private currentMode: TouchActionMode = 'dash';

  private joystickPointerId: number | null = null;
  private joystickOriginX = 0;
  private joystickOriginY = 0;
  private lastJoystickAngle: number | null = null;
  private currentInput: PlayerInputPayload = {
    up: false,
    down: false,
    left: false,
    right: false,
  };

  private shootHoldTimer: number | null = null;
  private actionRingCircumference = 0;

  constructor(callbacks: TouchControlsCallbacks) {
    this.callbacks = callbacks;
    this.touchEnabled = detectTouchDevice();

    this.layerEl = this.mustGet<HTMLElement>('touch-controls-layer');
    this.joystickZoneEl = this.mustGet<HTMLElement>('touch-joystick-zone');
    this.joystickBaseEl = this.mustGet<HTMLElement>('touch-joystick-base');
    this.joystickKnobEl = this.mustGet<HTMLElement>('touch-joystick-knob');
    this.actionBtnEl = this.mustGet<HTMLButtonElement>('btn-touch-action');
    this.actionLabelEl = this.mustGet<HTMLElement>('touch-action-label');
    this.actionSubEl = this.mustGet<HTMLElement>('touch-action-sub');
    this.actionRingCircle = this.mustGet<SVGCircleElement>('touch-action-ring-progress');
    this.secondaryDashBtnEl = this.mustGet<HTMLButtonElement>('btn-touch-dash');
    this.secondaryDashSubEl = this.mustGet<HTMLElement>('touch-dash-sub');
    this.portraitWarningEl = this.mustGet<HTMLElement>('portrait-warning');
    this.portraitContinueBtnEl = this.mustGet<HTMLButtonElement>('btn-portrait-continue');

    const r = Number(this.actionRingCircle.getAttribute('r')) || 46;
    this.actionRingCircumference = 2 * Math.PI * r;
    this.actionRingCircle.style.strokeDasharray = `${this.actionRingCircumference}`;
    this.actionRingCircle.style.strokeDashoffset = '0';

    this.bindEvents();
    this.updatePortraitBanner();
  }

  public isEnabled(): boolean {
    return this.touchEnabled;
  }

  public getLastAimAngle(): number | null {
    return this.lastJoystickAngle;
  }

  public syncState(
    roomPhase: RoomPhase | null,
    match: MatchState | null,
    localPlayerId: string | null
  ): void {
    this.refreshTouchCapability();

    const me =
      match && localPlayerId
        ? match.players.find((p) => p.id === localPlayerId) ?? null
        : null;

    const shouldShow =
      this.touchEnabled &&
      roomPhase === 'PLAYING' &&
      match?.roundPhase === 'PLAYING' &&
      Boolean(me && me.alive);

    this.layerEl.classList.toggle('hidden', !shouldShow);

    if (!shouldShow || !match || !me) {
      this.resetInputState();
      return;
    }

    const descriptor = resolveTouchActionDescriptor(match, me);
    this.currentMode = descriptor.mode;

    this.actionLabelEl.textContent = descriptor.label;
    this.actionSubEl.textContent = descriptor.subLabel;
    this.actionBtnEl.dataset.accent = descriptor.accent;
    this.actionBtnEl.classList.toggle('cooldown', descriptor.disabled);

    const dashOffset =
      this.actionRingCircumference * (1 - Math.max(0, Math.min(1, descriptor.cooldownFraction)));
    this.actionRingCircle.style.strokeDashoffset = `${dashOffset}`;

    const showSecondaryDash = me.hasGun;
    this.secondaryDashBtnEl.classList.toggle('hidden', !showSecondaryDash);
    if (showSecondaryDash) {
      const dashLeft = Math.max(0, me.dashCooldownLeftMs);
      this.secondaryDashBtnEl.classList.toggle('cooldown', dashLeft > 0);
      this.secondaryDashSubEl.textContent =
        dashLeft <= 0 ? 'ГОТОВ' : `${(dashLeft / 1000).toFixed(1)}с`;
    }
  }

  public resetInputState(): void {
    this.stopShootHold();
    if (this.joystickPointerId !== null) {
      this.joystickPointerId = null;
    }
    this.resetJoystickVisuals();

    const hadInput =
      this.currentInput.up ||
      this.currentInput.down ||
      this.currentInput.left ||
      this.currentInput.right;
    this.currentInput = { up: false, down: false, left: false, right: false };
    if (hadInput) {
      this.callbacks.onJoystickChange({ ...this.currentInput }, this.lastJoystickAngle);
    }
  }

  private refreshTouchCapability(): void {
    const detected = detectTouchDevice();
    if (detected !== this.touchEnabled) {
      this.touchEnabled = detected;
      this.callbacks.onTouchDetected?.(detected);
    }
    this.updatePortraitBanner();
  }

  private updatePortraitBanner(): void {
    if (!this.touchEnabled) {
      this.portraitWarningEl.classList.add('hidden');
      return;
    }

    const isPortraitNarrow =
      window.innerHeight > window.innerWidth && window.innerWidth <= 920;

    if (!isPortraitNarrow) {
      this.portraitWarningEl.classList.add('hidden');
      return;
    }

    this.portraitWarningEl.classList.toggle('hidden', this.portraitDismissed);
  }

  private bindEvents(): void {
    window.addEventListener(
      'touchstart',
      () => {
        if (!this.touchEnabled) {
          this.touchEnabled = true;
          this.callbacks.onTouchDetected?.(true);
          this.updatePortraitBanner();
        }
      },
      { passive: true }
    );

    window.addEventListener('resize', () => {
      this.refreshTouchCapability();
    });

    window.addEventListener('orientationchange', () => {
      this.refreshTouchCapability();
    });

    this.portraitContinueBtnEl.addEventListener('click', () => {
      this.portraitDismissed = true;
      this.portraitWarningEl.classList.add('hidden');
      this.callbacks.onOrientationDismissed?.();
    });

    this.joystickZoneEl.addEventListener('pointerdown', (e) => {
      if (!this.touchEnabled || this.joystickPointerId !== null) return;
      e.preventDefault();

      this.joystickPointerId = e.pointerId;
      try {
        this.joystickZoneEl.setPointerCapture(e.pointerId);
      } catch {
      }

      const zoneRect = this.joystickZoneEl.getBoundingClientRect();
      const baseHalf = this.joystickBaseEl.offsetWidth / 2 || 62;
      const clampedCenterX = Math.max(
        baseHalf + 8,
        Math.min(zoneRect.width - baseHalf - 8, e.clientX - zoneRect.left)
      );
      const clampedCenterY = Math.max(
        baseHalf + 8,
        Math.min(zoneRect.height - baseHalf - 8, e.clientY - zoneRect.top)
      );

      this.joystickBaseEl.style.left = `${clampedCenterX - baseHalf}px`;
      this.joystickBaseEl.style.bottom = 'auto';
      this.joystickBaseEl.style.top = `${clampedCenterY - baseHalf}px`;
      this.joystickBaseEl.classList.add('active');

      this.joystickOriginX = zoneRect.left + clampedCenterX;
      this.joystickOriginY = zoneRect.top + clampedCenterY;
      this.updateJoystickFromClientPoint(e.clientX, e.clientY);
    });

    this.joystickZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joystickPointerId) return;
      e.preventDefault();
      this.updateJoystickFromClientPoint(e.clientX, e.clientY);
    });

    const releaseJoystick = (e: PointerEvent) => {
      if (e.pointerId !== this.joystickPointerId) return;
      this.joystickPointerId = null;
      this.resetJoystickVisuals();
      const hadInput =
        this.currentInput.up ||
        this.currentInput.down ||
        this.currentInput.left ||
        this.currentInput.right;
      this.currentInput = { up: false, down: false, left: false, right: false };
      if (hadInput) {
        this.callbacks.onJoystickChange({ ...this.currentInput }, this.lastJoystickAngle);
      }
    };

    this.joystickZoneEl.addEventListener('pointerup', releaseJoystick);
    this.joystickZoneEl.addEventListener('pointercancel', releaseJoystick);

    this.actionBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.actionBtnEl.classList.add('pressed');
      this.callbacks.onPrimaryAction(this.currentMode);

      if (this.currentMode === 'shoot') {
        this.startShootHold();
      }
    });

    const releaseAction = (e: PointerEvent) => {
      e.preventDefault();
      this.actionBtnEl.classList.remove('pressed');
      this.stopShootHold();
    };
    this.actionBtnEl.addEventListener('pointerup', releaseAction);
    this.actionBtnEl.addEventListener('pointercancel', releaseAction);
    this.actionBtnEl.addEventListener('pointerleave', releaseAction);

    this.secondaryDashBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.secondaryDashBtnEl.classList.add('pressed');
      this.callbacks.onSecondaryDash();
    });

    const releaseSecondaryDash = () => {
      this.secondaryDashBtnEl.classList.remove('pressed');
    };
    this.secondaryDashBtnEl.addEventListener('pointerup', releaseSecondaryDash);
    this.secondaryDashBtnEl.addEventListener('pointercancel', releaseSecondaryDash);
    this.secondaryDashBtnEl.addEventListener('pointerleave', releaseSecondaryDash);
  }

  private startShootHold(): void {
    this.stopShootHold();
    this.shootHoldTimer = window.setInterval(() => {
      if (this.currentMode === 'shoot') {
        this.callbacks.onPrimaryAction('shoot');
      } else {
        this.stopShootHold();
      }
    }, 160);
  }

  private stopShootHold(): void {
    if (this.shootHoldTimer !== null) {
      window.clearInterval(this.shootHoldTimer);
      this.shootHoldTimer = null;
    }
  }

  private resetJoystickVisuals(): void {
    this.joystickBaseEl.classList.remove('active');
    this.joystickBaseEl.style.left = '';
    this.joystickBaseEl.style.top = '';
    this.joystickBaseEl.style.bottom = '';
    this.joystickKnobEl.style.transform = 'translate(-50%, -50%)';
  }

  private updateJoystickFromClientPoint(clientX: number, clientY: number): void {
    const rawDx = clientX - this.joystickOriginX;
    const rawDy = clientY - this.joystickOriginY;
    const dist = Math.hypot(rawDx, rawDy);

    const clampedDist = Math.min(JOYSTICK_MAX_RADIUS, dist);
    const ratio = dist > 1e-4 ? clampedDist / dist : 0;
    const clampedX = rawDx * ratio;
    const clampedY = rawDy * ratio;

    this.joystickKnobEl.style.transform = `translate(calc(-50% + ${clampedX.toFixed(
      1
    )}px), calc(-50% + ${clampedY.toFixed(1)}px))`;

    let nextUp = false;
    let nextDown = false;
    let nextLeft = false;
    let nextRight = false;

    if (dist >= JOYSTICK_DEADZONE) {
      const nx = rawDx / dist;
      const ny = rawDy / dist;
      this.lastJoystickAngle = Math.atan2(ny, nx);
      nextRight = nx > DIRECTION_AXIS_THRESHOLD;
      nextLeft = nx < -DIRECTION_AXIS_THRESHOLD;
      nextDown = ny > DIRECTION_AXIS_THRESHOLD;
      nextUp = ny < -DIRECTION_AXIS_THRESHOLD;
    }

    const changed =
      nextUp !== this.currentInput.up ||
      nextDown !== this.currentInput.down ||
      nextLeft !== this.currentInput.left ||
      nextRight !== this.currentInput.right ||
      dist >= JOYSTICK_DEADZONE;

    this.currentInput = {
      up: nextUp,
      down: nextDown,
      left: nextLeft,
      right: nextRight,
    };

    if (changed) {
      this.callbacks.onJoystickChange({ ...this.currentInput }, this.lastJoystickAngle);
    }
  }

  private mustGet<T extends Element>(id: string): T {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`Missing required touch control DOM element: #${id}`);
    }
    return el as unknown as T;
  }
}
