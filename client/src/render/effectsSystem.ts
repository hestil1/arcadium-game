import {
  ARENA_BOUNDS,
  ARENA_CENTER,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BRAND_PALETTE,
  SAW_RADIUS,
} from '../../../shared/constants';
import type {
  ArkavrikSkinId,
  MatchState,
  MatchVisualEvent,
  RoomPhase,
} from '../../../shared/types';
import { drawStarPolygon, roundRectPath } from './canvasUtils';
import {
  SPRITE_DRAW_SIZE,
  type FloatingPopup,
  type KoFlyout,
  type MuzzleFlash,
  type Particle,
  type ParticleShape,
  type ShockwaveRing,
  type SpecialOverlayEffect,
  type SpriteAsset,
  type VisualPlayer,
} from './types';

export class EffectsSystem {
  private readonly particles: Particle[] = [];
  private readonly popups: FloatingPopup[] = [];
  private readonly shockwaves: ShockwaveRing[] = [];
  private readonly muzzleFlashes: MuzzleFlash[] = [];
  private readonly koFlyouts: KoFlyout[] = [];
  private readonly specialOverlays: SpecialOverlayEffect[] = [];

  private shakeIntensity = 0;
  private screenFlashColor: string = BRAND_PALETTE.lime;
  private screenFlashAlpha = 0;
  private resultsConfettiCooldown = 0;
  private lastFatalityFocus: { x: number; y: number } = {
    x: ARENA_CENTER.x,
    y: ARENA_CENTER.y,
  };

  public reset(): void {
    this.resetRound();
    this.screenFlashAlpha = 0;
    this.resultsConfettiCooldown = 0;
  }

  public resetRound(): void {
    this.particles.length = 0;
    this.popups.length = 0;
    this.shockwaves.length = 0;
    this.muzzleFlashes.length = 0;
    this.koFlyouts.length = 0;
    this.specialOverlays.length = 0;
    this.shakeIntensity = 0;
    this.lastFatalityFocus = { x: ARENA_CENTER.x, y: ARENA_CENTER.y };
  }

  public getShakeOffset(): { x: number; y: number } {
    if (this.shakeIntensity <= 0) {
      return { x: 0, y: 0 };
    }
    return {
      x: (Math.random() - 0.5) * this.shakeIntensity,
      y: (Math.random() - 0.5) * this.shakeIntensity,
    };
  }

  public spawnBurst(
    x: number,
    y: number,
    count: number,
    colors: string[],
    minSpeed: number,
    maxSpeed: number,
    baseLife: number,
    shape: ParticleShape = 'square'
  ): void {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = minSpeed + Math.random() * (maxSpeed - minSpeed);
      const life = baseLife * (0.75 + Math.random() * 0.55);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size:
          shape === 'star'
            ? 7 + Math.floor(Math.random() * 5)
            : 4 + Math.floor(Math.random() * 6),
        life,
        maxLife: life,
        color: colors[i % colors.length],
        shape,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 9,
      });
    }
  }

  public spawnDirectionalSparks(
    x: number,
    y: number,
    baseAngle: number,
    spreadRad: number,
    count: number,
    colors: string[],
    minSpeed: number,
    maxSpeed: number,
    baseLife: number
  ): void {
    for (let i = 0; i < count; i += 1) {
      const t = count > 1 ? i / (count - 1) - 0.5 : 0;
      const jitter = (Math.random() - 0.5) * 0.28;
      const angle = baseAngle + t * spreadRad + jitter;
      const speed = minSpeed + Math.random() * (maxSpeed - minSpeed);
      const life = baseLife * (0.7 + Math.random() * 0.6);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 5 + Math.floor(Math.random() * 6),
        life,
        maxLife: life,
        color: colors[i % colors.length],
        shape: 'spark',
        rotation: angle,
        vRot: 0,
      });
    }
  }

  public spawnPopup(
    x: number,
    y: number,
    text: string,
    color: string,
    scale: number,
    subText?: string
  ): void {
    this.popups.push({
      x,
      y,
      vy: -64,
      text,
      subText,
      color,
      life: subText ? 1.15 : 0.88,
      maxLife: subText ? 1.15 : 0.88,
      scale,
    });
  }

  public spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    life: number,
    lineWidth: number = 4
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 12,
      maxRadius,
      life,
      maxLife: life,
      color,
      lineWidth,
    });
  }

  private computeWallBounceNormalAngle(x: number, y: number): number {
    const distLeft = Math.abs(x - (ARENA_BOUNDS.left + SAW_RADIUS));
    const distRight = Math.abs(x - (ARENA_BOUNDS.right - SAW_RADIUS));
    const distTop = Math.abs(y - (ARENA_BOUNDS.top + SAW_RADIUS));
    const distBottom = Math.abs(y - (ARENA_BOUNDS.bottom - SAW_RADIUS));

    const minDist = Math.min(distLeft, distRight, distTop, distBottom);
    if (minDist === distLeft) return 0;
    if (minDist === distRight) return Math.PI;
    if (minDist === distTop) return Math.PI / 2;
    return -Math.PI / 2;
  }

  public handleVisualEvent(
    ev: MatchVisualEvent,
    visualPlayers: ReadonlyMap<string, VisualPlayer>
  ): void {
    const actor = ev.playerId ? visualPlayers.get(ev.playerId) : undefined;
    const target = ev.targetId ? visualPlayers.get(ev.targetId) : undefined;

    switch (ev.type) {
      case 'dash':
        if (actor) {
          actor.squashX = 1.34;
          actor.squashY = 0.72;
        }
        this.spawnBurst(ev.x, ev.y, 14, [ev.color, '#FFFFFF'], 95, 230, 0.28);
        break;

      case 'push':
        if (target) {
          target.squashX = 0.68;
          target.squashY = 1.36;
          target.flashAlpha = 0.92;
        }
        this.shakeIntensity = Math.min(13, this.shakeIntensity + 5.8);
        this.spawnBurst(
          ev.x,
          ev.y,
          22,
          [ev.color, BRAND_PALETTE.yellow, '#FFFFFF'],
          135,
          310,
          0.36
        );
        this.spawnShockwave(ev.x, ev.y, 72, ev.color, 0.28, 3.8);
        this.spawnPopup(ev.x, ev.y - 36, ev.text ?? 'ТОЛЧОК!', BRAND_PALETTE.yellow, 1.0);
        break;

      case 'shoot': {
        if (actor) {
          actor.squashX = 1.16;
          actor.squashY = 0.86;
        }
        const shotAngle = ev.angle ?? actor?.aimAngle ?? 0;
        this.muzzleFlashes.push({
          x: ev.x,
          y: ev.y,
          angle: shotAngle,
          color: ev.color,
          life: 0.11,
          maxLife: 0.11,
          size: 26,
        });
        this.spawnDirectionalSparks(
          ev.x,
          ev.y,
          shotAngle,
          0.72,
          9,
          [ev.color, '#FFFFFF', BRAND_PALETTE.yellow],
          130,
          290,
          0.18
        );
        break;
      }

      case 'bullet_wall': {
        const toCenterAngle = Math.atan2(ARENA_CENTER.y - ev.y, ARENA_CENTER.x - ev.x);
        this.spawnDirectionalSparks(
          ev.x,
          ev.y,
          toCenterAngle,
          1.55,
          12,
          [ev.color, BRAND_PALETTE.yellow, '#FFFFFF'],
          110,
          280,
          0.25
        );
        this.spawnShockwave(ev.x, ev.y, 26, ev.color, 0.16, 2.2);
        break;
      }

      case 'damage':
        if (actor) {
          actor.flashAlpha = 1;
          actor.squashX = 0.74;
          actor.squashY = 1.28;
        }
        this.shakeIntensity = Math.min(12, this.shakeIntensity + 5.2);
        this.spawnBurst(
          ev.x,
          ev.y,
          20,
          [BRAND_PALETTE.danger, '#FFFFFF', BRAND_PALETTE.yellow],
          125,
          280,
          0.35
        );
        this.spawnPopup(ev.x, ev.y - 34, ev.text ?? '-1 HP', BRAND_PALETTE.danger, 1.02);
        break;

      case 'saw_bounce': {
        // Яркий направленный сноп искр от стены при рикошете циркулярной пилы
        const normalAngle = this.computeWallBounceNormalAngle(ev.x, ev.y);
        this.shakeIntensity = Math.min(8, this.shakeIntensity + 1.8);
        this.spawnDirectionalSparks(
          ev.x,
          ev.y,
          normalAngle,
          1.42,
          18,
          [ev.color, BRAND_PALETTE.yellow, '#FFFFFF', BRAND_PALETTE.titleStart],
          150,
          360,
          0.32
        );
        this.spawnShockwave(ev.x, ev.y, 34, ev.color, 0.2, 2.6);
        break;
      }

      case 'saw_spawn':
        this.shakeIntensity = Math.min(11, this.shakeIntensity + 4.5);
        this.spawnBurst(
          ev.x,
          ev.y,
          26,
          [ev.color, BRAND_PALETTE.yellow, '#FFFFFF'],
          150,
          340,
          0.44
        );
        this.spawnDirectionalSparks(
          ev.x,
          ev.y,
          0,
          Math.PI * 2,
          14,
          [ev.color, '#FFFFFF'],
          180,
          360,
          0.3
        );
        this.spawnShockwave(ev.x, ev.y, 96, ev.color, 0.38, 4.2);
        break;

      case 'saw_warning':
        this.spawnShockwave(ev.x, ev.y, 84, BRAND_PALETTE.yellow, 0.34, 3);
        this.spawnPopup(ev.x, ev.y - 56, 'НОВАЯ ПИЛА!', BRAND_PALETTE.yellow, 1.05);
        break;

      case 'eliminated':
        this.shakeIntensity = Math.min(16, this.shakeIntensity + 9.5);
        this.spawnBurst(
          ev.x,
          ev.y,
          36,
          [ev.color, BRAND_PALETTE.danger, BRAND_PALETTE.yellow, '#FFFFFF'],
          160,
          395,
          0.58
        );
        this.spawnDirectionalSparks(
          ev.x,
          ev.y,
          0,
          Math.PI * 2,
          14,
          [BRAND_PALETTE.yellow, '#FFFFFF'],
          180,
          420,
          0.38
        );
        this.spawnShockwave(ev.x, ev.y, 114, BRAND_PALETTE.danger, 0.44, 4.5);
        if (ev.text && ev.text.trim().length > 0) {
          this.spawnPopup(ev.x, ev.y - 44, ev.text, BRAND_PALETTE.danger, 1.2);
        }
        break;

      case 'bonus_spawn':
        this.spawnBurst(ev.x, ev.y, 22, [ev.color, '#FFFFFF'], 95, 235, 0.42);
        this.spawnShockwave(ev.x, ev.y, 76, ev.color, 0.34, 3.5);
        this.spawnPopup(ev.x, ev.y - 46, ev.text ?? 'БОНУС!', ev.color, 1.0);
        break;

      case 'bonus_pickup':
        if (actor) {
          actor.squashX = 0.76;
          actor.squashY = 1.3;
          actor.flashAlpha = 0.88;
        }
        this.spawnBurst(
          ev.x,
          ev.y,
          24,
          [ev.color, BRAND_PALETTE.yellow, '#FFFFFF'],
          130,
          290,
          0.44
        );
        this.spawnBurst(ev.x, ev.y, 6, [BRAND_PALETTE.yellow, '#FFFFFF'], 80, 180, 0.45, 'star');
        this.spawnPopup(ev.x, ev.y - 46, ev.text ?? '3X ОГОНЬ!', ev.color, 1.15);
        break;

      case 'easter_egg': {
        this.shakeIntensity = Math.min(15, this.shakeIntensity + 7);
        this.screenFlashColor = ev.color;
        this.screenFlashAlpha = 0.26;
        this.spawnBurst(
          ev.x,
          ev.y,
          36,
          [ev.color, BRAND_PALETTE.yellow, BRAND_PALETTE.lime, '#FFFFFF'],
          155,
          390,
          0.6
        );
        this.spawnShockwave(ev.x, ev.y, 145, ev.color, 0.5, 5.2);
        if (ev.text?.includes('MEAT BOY')) {
          this.specialOverlays.push({
            kind: 'meatboy',
            x: ev.x,
            y: ev.y,
            color: BRAND_PALETTE.danger,
            life: 1.45,
            maxLife: 1.45,
          });
        } else if (ev.text?.includes('СИЛА В ПРАВДЕ')) {
          this.lastFatalityFocus = { x: ev.x, y: ev.y };
          this.specialOverlays.push({
            kind: 'fatality',
            x: ev.x,
            y: ev.y,
            color: BRAND_PALETTE.yellow,
            life: 0.75,
            maxLife: 0.75,
          });
        }
        if (ev.text) {
          this.spawnPopup(ev.x, ev.y - 54, ev.text, ev.color, 1.28);
        }
        break;
      }

      case 'fatality':
        this.lastFatalityFocus = { x: ev.x, y: ev.y };
        this.shakeIntensity = 17;
        this.screenFlashColor = BRAND_PALETTE.magenta;
        this.screenFlashAlpha = 0.3;
        this.spawnBurst(
          ev.x,
          ev.y,
          46,
          [BRAND_PALETTE.magenta, BRAND_PALETTE.danger, BRAND_PALETTE.cyan, '#FFFFFF'],
          190,
          460,
          0.74
        );
        this.spawnDirectionalSparks(
          ev.x,
          ev.y,
          0,
          Math.PI * 2,
          20,
          ['#FFFFFF', BRAND_PALETTE.magenta, BRAND_PALETTE.yellow],
          220,
          500,
          0.5
        );
        this.spawnShockwave(ev.x, ev.y, 175, BRAND_PALETTE.magenta, 0.58, 6.5);
        this.spawnShockwave(ev.x, ev.y, 110, '#FFFFFF', 0.36, 3.5);
        this.specialOverlays.push({
          kind: 'fatality',
          x: ev.x,
          y: ev.y,
          color: BRAND_PALETTE.magenta,
          life: 0.75,
          maxLife: 0.75,
        });
        this.spawnPopup(ev.x, ev.y - 60, ev.text ?? 'FINISH HIM!', BRAND_PALETTE.magenta, 1.38);
        break;

      case 'part_pickup':
        if (actor) {
          actor.squashX = 0.8;
          actor.squashY = 1.25;
        }
        this.spawnBurst(
          ev.x,
          ev.y,
          14,
          [ev.color, BRAND_PALETTE.cyan, '#FFFFFF'],
          85,
          215,
          0.3
        );
        this.spawnPopup(ev.x, ev.y - 34, ev.text ?? 'ДЕТАЛЬ!', BRAND_PALETTE.cyan, 0.95);
        break;

      case 'part_drop':
        if (target) {
          target.flashAlpha = 0.92;
        }
        this.shakeIntensity = Math.min(13, this.shakeIntensity + 5.2);
        this.spawnBurst(
          ev.x,
          ev.y,
          22,
          [BRAND_PALETTE.yellow, BRAND_PALETTE.danger, '#FFFFFF'],
          115,
          270,
          0.36
        );
        this.spawnPopup(ev.x, ev.y - 40, ev.text ?? 'ВЫБИТО!', BRAND_PALETTE.yellow, 1.05);
        break;

      case 'part_deposit':
        if (actor) {
          actor.squashX = 1.24;
          actor.squashY = 0.8;
        }
        this.spawnDirectionalSparks(
          ev.x,
          ev.y,
          -Math.PI / 2,
          1.4,
          14,
          [ev.color, BRAND_PALETTE.lime, BRAND_PALETTE.yellow, '#FFFFFF'],
          120,
          280,
          0.36
        );
        this.spawnShockwave(ev.x, ev.y, 64, BRAND_PALETTE.lime, 0.28, 3);
        this.spawnPopup(ev.x, ev.y - 44, ev.text ?? 'СДАНО!', BRAND_PALETTE.lime, 1.0);
        break;

      case 'craft_complete':
        if (actor) {
          actor.flashAlpha = 1;
          actor.squashX = 0.7;
          actor.squashY = 1.38;
        }
        this.shakeIntensity = Math.min(15, this.shakeIntensity + 8.5);
        this.screenFlashColor = BRAND_PALETTE.yellow;
        this.screenFlashAlpha = 0.28;
        this.spawnBurst(
          ev.x,
          ev.y,
          38,
          [BRAND_PALETTE.yellow, BRAND_PALETTE.blue, BRAND_PALETTE.cyan, '#FFFFFF'],
          155,
          390,
          0.58
        );
        this.spawnDirectionalSparks(
          ev.x,
          ev.y,
          -Math.PI / 2,
          2.2,
          18,
          [BRAND_PALETTE.yellow, '#FFFFFF', BRAND_PALETTE.cyan],
          180,
          410,
          0.45
        );
        this.spawnShockwave(ev.x, ev.y, 136, BRAND_PALETTE.yellow, 0.48, 5.2);
        this.spawnShockwave(ev.x, ev.y, 88, BRAND_PALETTE.blue, 0.34, 3.5);
        this.specialOverlays.push({
          kind: 'craft_brat',
          x: ev.x,
          y: ev.y,
          color: BRAND_PALETTE.yellow,
          life: 1.55,
          maxLife: 1.55,
        });
        this.spawnPopup(
          ev.x,
          ev.y - 58,
          'САМОСТРЕЛ ГОТОВ!',
          BRAND_PALETTE.yellow,
          1.18,
          'В ЧЁМ СИЛА?'
        );
        break;

      case 'music_stop':
        this.screenFlashColor = BRAND_PALETTE.lime;
        this.screenFlashAlpha = 0.36;
        this.shakeIntensity = Math.min(12, this.shakeIntensity + 5.5);
        this.spawnBurst(
          ev.x,
          ev.y,
          36,
          [BRAND_PALETTE.lime, BRAND_PALETTE.cyan, '#FFFFFF'],
          170,
          400,
          0.48
        );
        this.spawnShockwave(ev.x, ev.y, 245, BRAND_PALETTE.lime, 0.46, 5.5);
        this.spawnShockwave(ev.x, ev.y, 150, '#FFFFFF', 0.32, 3);
        break;

      case 'chair_sit':
        if (actor) {
          actor.squashX = 1.32;
          actor.squashY = 0.7;
          actor.flashAlpha = 0.8;
        }
        this.spawnBurst(
          ev.x,
          ev.y,
          22,
          [ev.color, BRAND_PALETTE.lime, '#FFFFFF'],
          95,
          245,
          0.38
        );
        this.spawnBurst(ev.x, ev.y, 6, [BRAND_PALETTE.lime, BRAND_PALETTE.yellow], 80, 175, 0.42, 'star');
        this.spawnShockwave(ev.x, ev.y, 74, BRAND_PALETTE.lime, 0.32, 3.8);
        this.spawnPopup(ev.x, ev.y - 44, ev.text ?? 'СЕЛ!', BRAND_PALETTE.lime, 1.08);
        break;

      case 'ko': {
        this.shakeIntensity = 17;
        this.screenFlashColor = BRAND_PALETTE.danger;
        this.screenFlashAlpha = 0.26;
        this.spawnBurst(
          ev.x,
          ev.y,
          38,
          [BRAND_PALETTE.danger, BRAND_PALETTE.yellow, '#FFFFFF'],
          165,
          425,
          0.62
        );
        // Мультяшные аркадные звёздочки вокруг K.O.!
        this.spawnBurst(
          ev.x,
          ev.y,
          14,
          [BRAND_PALETTE.yellow, BRAND_PALETTE.cyan, '#FFFFFF', BRAND_PALETTE.magenta],
          120,
          330,
          0.74,
          'star'
        );
        this.spawnShockwave(ev.x, ev.y, 155, BRAND_PALETTE.danger, 0.5, 6);
        this.spawnShockwave(ev.x, ev.y, 98, BRAND_PALETTE.yellow, 0.36, 4);

        // Комичный визуальный «вылет» проигравшего за пределы круга (только готовый PNG-спрайт!)
        const outAngle =
          Math.hypot(ev.x - ARENA_CENTER.x, ev.y - ARENA_CENTER.y) > 8
            ? Math.atan2(ev.y - ARENA_CENTER.y, ev.x - ARENA_CENTER.x)
            : -Math.PI * 0.35;
        this.koFlyouts.push({
          skin: actor?.skin ?? 'base',
          auraColor: actor?.auraColor ?? BRAND_PALETTE.danger,
          x: ev.x,
          y: ev.y,
          vx: Math.cos(outAngle) * 520,
          vy: Math.sin(outAngle) * 520 - 140,
          rotation: 0,
          vRot: (Math.cos(outAngle) >= 0 ? 1 : -1) * 14,
          life: 0.78,
          maxLife: 0.78,
        });

        this.spawnPopup(ev.x, ev.y - 54, ev.text ?? 'K.O.!', BRAND_PALETTE.danger, 1.48);
        break;
      }

      case 'clock_glitch':
        this.shakeIntensity = Math.min(11, this.shakeIntensity + 4.5);
        this.screenFlashColor = BRAND_PALETTE.magenta;
        this.screenFlashAlpha = 0.16;
        this.spawnBurst(
          ev.x,
          ev.y,
          24,
          [BRAND_PALETTE.magenta, BRAND_PALETTE.cyan, '#FFFFFF'],
          105,
          275,
          0.36
        );
        this.spawnShockwave(ev.x, ev.y, 110, BRAND_PALETTE.magenta, 0.32, 3.5);
        break;

      case 'clock_tick':
        // Мягкая хроно-пульсация в такт скрытому тиканью
        this.spawnShockwave(
          ev.x,
          ev.y,
          125,
          ev.angle ? BRAND_PALETTE.magenta : BRAND_PALETTE.cyan,
          0.26,
          2
        );
        break;

      case 'alarm_lock':
        if (actor) {
          actor.squashX = 0.78;
          actor.squashY = 1.28;
          actor.flashAlpha = 0.75;
        }
        this.spawnBurst(
          ev.x,
          ev.y,
          18,
          [ev.color, BRAND_PALETTE.cyan, '#FFFFFF'],
          90,
          225,
          0.32
        );
        this.spawnShockwave(ev.x, ev.y, 58, BRAND_PALETTE.cyan, 0.26, 3);
        this.spawnPopup(ev.x, ev.y - 40, ev.text ?? 'СТОП!', BRAND_PALETTE.cyan, 1.05);
        break;

      case 'alarm_ring':
        this.shakeIntensity = Math.min(14, this.shakeIntensity + 7.5);
        this.screenFlashColor = BRAND_PALETTE.danger;
        this.screenFlashAlpha = 0.2;
        this.spawnBurst(
          ev.x,
          ev.y,
          28,
          [BRAND_PALETTE.danger, BRAND_PALETTE.yellow, '#FFFFFF'],
          130,
          325,
          0.48
        );
        this.spawnShockwave(ev.x, ev.y, 170, BRAND_PALETTE.danger, 0.46, 5);
        break;

      case 'groundhog':
        this.shakeIntensity = Math.min(14, this.shakeIntensity + 6.5);
        this.screenFlashColor = BRAND_PALETTE.yellow;
        this.screenFlashAlpha = 0.32;
        this.spawnBurst(
          ev.x,
          ev.y,
          36,
          [BRAND_PALETTE.yellow, BRAND_PALETTE.lime, '#FFFFFF'],
          160,
          410,
          0.66
        );
        this.spawnBurst(
          ev.x,
          ev.y,
          14,
          [BRAND_PALETTE.yellow, BRAND_PALETTE.lime, '#FFFFFF'],
          120,
          320,
          0.74,
          'star'
        );
        this.spawnShockwave(ev.x, ev.y, 210, BRAND_PALETTE.yellow, 0.6, 6);
        this.spawnShockwave(ev.x, ev.y, 140, BRAND_PALETTE.lime, 0.46, 4);
        this.specialOverlays.push({
          kind: 'groundhog',
          x: ARENA_CENTER.x,
          y: ARENA_CENTER.y,
          color: BRAND_PALETTE.yellow,
          life: 1.75,
          maxLife: 1.75,
        });
        this.spawnPopup(
          ev.x,
          ev.y - 56,
          '06:00 • GROUNDHOG TIME!',
          BRAND_PALETTE.yellow,
          1.25
        );
        break;

      default:
        break;
    }
  }

  public update(dt: number, visualDt: number, phase: RoomPhase | 'ENTRY'): void {
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 26);
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 1.5);

    if (phase === 'RESULTS') {
      this.resultsConfettiCooldown -= dt;
      if (this.resultsConfettiCooldown <= 0) {
        this.resultsConfettiCooldown = 0.2;
        const cx =
          ARENA_BOUNDS.left + Math.random() * (ARENA_BOUNDS.right - ARENA_BOUNDS.left);
        const cy = ARENA_BOUNDS.top + Math.random() * 260;
        const colors = [
          BRAND_PALETTE.yellow,
          BRAND_PALETTE.cyan,
          BRAND_PALETTE.magenta,
          BRAND_PALETTE.lime,
          BRAND_PALETTE.titleStart,
        ];
        this.spawnBurst(cx, cy, 9, colors, 45, 165, 1.0, 'square');
        this.spawnBurst(cx, cy, 4, colors, 55, 155, 1.05, 'star');
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= visualDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * visualDt;
      p.y += p.vy * visualDt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.rotation !== undefined && p.vRot) {
        p.rotation += p.vRot * visualDt;
      }
    }

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i -= 1) {
      const mf = this.muzzleFlashes[i];
      mf.life -= dt;
      if (mf.life <= 0) {
        this.muzzleFlashes.splice(i, 1);
      }
    }

    for (let i = this.koFlyouts.length - 1; i >= 0; i -= 1) {
      const ko = this.koFlyouts[i];
      ko.life -= dt;
      if (ko.life <= 0) {
        this.koFlyouts.splice(i, 1);
        continue;
      }
      ko.x += ko.vx * dt;
      ko.y += ko.vy * dt;
      ko.vy += 360 * dt;
      ko.rotation += ko.vRot * dt;

      if (Math.random() < 0.45) {
        this.particles.push({
          x: ko.x,
          y: ko.y,
          vx: (Math.random() - 0.5) * 60,
          vy: (Math.random() - 0.5) * 60,
          size: 7,
          life: 0.28,
          maxLife: 0.28,
          color: BRAND_PALETTE.yellow,
          shape: 'star',
          rotation: Math.random() * Math.PI,
          vRot: 6,
        });
      }
    }

    for (let i = this.specialOverlays.length - 1; i >= 0; i -= 1) {
      const ov = this.specialOverlays[i];
      ov.life -= dt;
      if (ov.life <= 0) {
        this.specialOverlays.splice(i, 1);
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.97;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = 12 + (sw.maxRadius - 12) * progress;
    }
  }

  public renderWorldEffects(
    ctx: CanvasRenderingContext2D,
    sprites?: ReadonlyMap<ArkavrikSkinId, SpriteAsset>
  ): void {
    this.drawMuzzleFlashes(ctx);
    this.drawParticles(ctx);
    this.drawShockwaves(ctx);
    if (sprites) {
      this.drawKoFlyouts(ctx, sprites);
    }
    this.drawSpecialWorldOverlays(ctx);
    this.drawPopups(ctx);
  }

  public renderScreenOverlays(
    ctx: CanvasRenderingContext2D,
    match: MatchState,
    nowMs: number
  ): void {
    if (match.slowMoLeftMs > 0) {
      this.drawSlowMoOverlay(ctx, nowMs);
    }
    if (this.screenFlashAlpha > 0.01) {
      this.drawScreenFlash(ctx);
    }
    if (match.bannerText && match.bannerLeftMs > 0) {
      this.drawArenaBanner(
        ctx,
        match.bannerText,
        match.bannerColor ?? BRAND_PALETTE.yellow,
        nowMs
      );
    }
  }

  private drawMuzzleFlashes(ctx: CanvasRenderingContext2D): void {
    if (this.muzzleFlashes.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mf of this.muzzleFlashes) {
      const alpha = Math.max(0, mf.life / mf.maxLife);
      const scale = 0.65 + (1 - alpha) * 0.55;
      ctx.save();
      ctx.translate(mf.x, mf.y);
      ctx.rotate(mf.angle);
      ctx.scale(scale, scale);

      // Направленный плазменный конус дульной вспышки
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = mf.color;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(mf.size * 1.25, -mf.size * 0.42);
      ctx.lineTo(mf.size * 1.7, 0);
      ctx.lineTo(mf.size * 1.25, mf.size * 0.42);
      ctx.closePath();
      ctx.fill();

      // Белое раскалённое ядро у среза ствола
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(4, 0, mf.size * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;

      if (p.shape === 'spark') {
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const len = Math.min(24, Math.max(7, speed * 0.055));
        const dx = (p.vx / speed) * len;
        const dy = (p.vy / speed) * len;

        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2, p.size * 0.48);
        ctx.beginPath();
        ctx.moveTo(p.x - dx, p.y - dy);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      } else if (p.shape === 'star') {
        ctx.fillStyle = p.color;
        drawStarPolygon(ctx, p.x, p.y, p.size, p.size * 0.44, 5, p.rotation ?? 0);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.restore();
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D): void {
    if (this.shockwaves.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * (0.4 + 0.6 * alpha);
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawKoFlyouts(
    ctx: CanvasRenderingContext2D,
    sprites: ReadonlyMap<ArkavrikSkinId, SpriteAsset>
  ): void {
    if (this.koFlyouts.length === 0) return;

    for (const ko of this.koFlyouts) {
      const asset = sprites.get(ko.skin);
      if (!asset || asset.status !== 'ready') continue;

      const alpha = Math.max(0, ko.life / ko.maxLife);
      const scale = 0.65 + 0.55 * (1 - alpha);

      ctx.save();
      ctx.translate(ko.x, ko.y);
      ctx.rotate(ko.rotation);
      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.min(1, alpha * 1.25);
      ctx.imageSmoothingEnabled = false;
      ctx.shadowColor = ko.auraColor;
      ctx.shadowBlur = 18;
      ctx.drawImage(
        asset.image,
        -SPRITE_DRAW_SIZE / 2,
        -SPRITE_DRAW_SIZE / 2,
        SPRITE_DRAW_SIZE,
        SPRITE_DRAW_SIZE
      );
      ctx.restore();
    }
  }

  private drawSpecialWorldOverlays(ctx: CanvasRenderingContext2D): void {
    if (this.specialOverlays.length === 0) return;

    for (const ov of this.specialOverlays) {
      const alpha = Math.max(0, Math.min(1, (ov.life / ov.maxLife) * 1.35));
      const progress = 1 - ov.life / ov.maxLife;

      if (ov.kind === 'groundhog') {
        // Ретро-вспышка петли времени «Дня сурка»: концентрические кольца + цифровое табло 06:00
        ctx.save();
        ctx.translate(ov.x, ov.y);
        ctx.globalAlpha = alpha * 0.85;

        ctx.strokeStyle = BRAND_PALETTE.yellow;
        ctx.lineWidth = 3;
        ctx.setLineDash([18, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, 120 + progress * 150, -progress * 4, -progress * 4 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        const cardScale = 0.92 + Math.sin(progress * Math.PI) * 0.12;
        ctx.translate(0, 86);
        ctx.scale(cardScale, cardScale);

        ctx.fillStyle = 'rgba(16, 8, 30, 0.94)';
        ctx.strokeStyle = BRAND_PALETTE.yellow;
        ctx.lineWidth = 2.6;
        ctx.shadowColor = BRAND_PALETTE.yellow;
        ctx.shadowBlur = 18;
        roundRectPath(ctx, -116, -24, 232, 48, 10);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 18px "Press Start 2P", monospace';
        ctx.fillStyle = BRAND_PALETTE.lime;
        ctx.fillText('06:00', -44, 0);

        ctx.font = '700 9px "Press Start 2P", monospace';
        ctx.fillStyle = BRAND_PALETTE.yellow;
        ctx.fillText('TIME LOOP', 48, -6);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('FEB 02', 48, 8);
        ctx.restore();
      } else if (ov.kind === 'craft_brat') {
        // Ретро-штамп сборки самострела («Брат»): САМОСТРЕЛ ГОТОВ! / В ЧЁМ СИЛА?
        ctx.save();
        const stampX = Math.min(
          ARENA_BOUNDS.right - 148,
          Math.max(ARENA_BOUNDS.left + 148, ov.x)
        );
        const stampY = Math.min(
          ARENA_BOUNDS.bottom - 52,
          Math.max(ARENA_BOUNDS.top + 64, ov.y - 62)
        );
        ctx.translate(stampX, stampY);
        ctx.rotate(-0.04);
        ctx.globalAlpha = alpha * 0.94;

        ctx.fillStyle = 'rgba(16, 10, 32, 0.95)';
        ctx.strokeStyle = BRAND_PALETTE.yellow;
        ctx.lineWidth = 2.5;
        ctx.shadowColor = BRAND_PALETTE.yellow;
        ctx.shadowBlur = 16;
        roundRectPath(ctx, -134, -24, 268, 48, 10);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 10.5px "Press Start 2P", monospace';
        ctx.fillStyle = BRAND_PALETTE.yellow;
        ctx.fillText('★ САМОСТРЕЛ ГОТОВ ★', 0, -7);

        ctx.font = '700 9.5px "Press Start 2P", monospace';
        ctx.fillStyle = BRAND_PALETTE.cyan;
        ctx.fillText('В ЧЁМ СИЛА, БРАТ?', 0, 10);
        ctx.restore();
      } else if (ov.kind === 'meatboy') {
        // Вспышка включения хардкорного режима MEAT BOY MODE!
        ctx.save();
        ctx.globalAlpha = alpha * 0.45;
        ctx.strokeStyle = BRAND_PALETTE.danger;
        ctx.lineWidth = 6;
        roundRectPath(
          ctx,
          ARENA_BOUNDS.left + 4,
          ARENA_BOUNDS.top + 4,
          ARENA_BOUNDS.right - ARENA_BOUNDS.left - 8,
          ARENA_BOUNDS.bottom - ARENA_BOUNDS.top - 8,
          16
        );
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawPopups(ctx: CanvasRenderingContext2D): void {
    if (this.popups.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of this.popups) {
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      const mainSize = Math.round(14 * pop.scale);
      ctx.font = `700 ${mainSize}px "Press Start 2P", monospace`;
      ctx.fillStyle = '#140B24';
      ctx.fillText(pop.text, pop.x + 2, pop.y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);

      if (pop.subText) {
        const subSize = Math.max(9, Math.round(10 * pop.scale));
        ctx.font = `700 ${subSize}px "Press Start 2P", monospace`;
        ctx.fillStyle = '#140B24';
        ctx.fillText(pop.subText, pop.x + 2, pop.y + mainSize + 6);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(pop.subText, pop.x, pop.y + mainSize + 4);
      }
    }
    ctx.restore();
  }

  private drawSlowMoOverlay(ctx: CanvasRenderingContext2D, nowMs: number): void {
    const fx = this.lastFatalityFocus.x;
    const fy = this.lastFatalityFocus.y;

    ctx.save();
    // Неоновая кинематографичная виньетка вокруг точки решающего попадания
    const grad = ctx.createRadialGradient(fx, fy, 110, ARENA_CENTER.x, ARENA_CENTER.y, 760);
    grad.addColorStop(0, 'rgba(255, 0, 229, 0)');
    grad.addColorStop(0.58, 'rgba(255, 0, 229, 0.16)');
    grad.addColorStop(1, 'rgba(20, 4, 28, 0.62)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Радиальные спидлайны культового боевика к точке попадания
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = BRAND_PALETTE.magenta;
    ctx.lineWidth = 2;
    const rayCount = 18;
    for (let i = 0; i < rayCount; i += 1) {
      const a = (i * Math.PI * 2) / rayCount + Math.sin(nowMs * 0.01) * 0.04;
      const rIn = 140 + (i % 3) * 38;
      const rOut = 760;
      ctx.globalAlpha = i % 2 === 0 ? 0.24 : 0.14;
      ctx.beginPath();
      ctx.moveTo(fx + Math.cos(a) * rIn, fy + Math.sin(a) * rIn);
      ctx.lineTo(fx + Math.cos(a) * rOut, fy + Math.sin(a) * rOut);
      ctx.stroke();
    }
    ctx.restore();

    // Кинематографичные узкие полосы letterbox по краям арены
    ctx.fillStyle = 'rgba(10, 4, 20, 0.78)';
    ctx.fillRect(
      ARENA_BOUNDS.left,
      ARENA_BOUNDS.top,
      ARENA_BOUNDS.right - ARENA_BOUNDS.left,
      24
    );
    ctx.fillRect(
      ARENA_BOUNDS.left,
      ARENA_BOUNDS.bottom - 24,
      ARENA_BOUNDS.right - ARENA_BOUNDS.left,
      24
    );

    ctx.strokeStyle = BRAND_PALETTE.magenta;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ARENA_BOUNDS.left, ARENA_BOUNDS.top + 24);
    ctx.lineTo(ARENA_BOUNDS.right, ARENA_BOUNDS.top + 24);
    ctx.moveTo(ARENA_BOUNDS.left, ARENA_BOUNDS.bottom - 24);
    ctx.lineTo(ARENA_BOUNDS.right, ARENA_BOUNDS.bottom - 24);
    ctx.stroke();

    ctx.restore();
  }

  private drawScreenFlash(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalAlpha = this.screenFlashAlpha;
    ctx.fillStyle = this.screenFlashColor;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.restore();
  }

  private drawArenaBanner(
    ctx: CanvasRenderingContext2D,
    text: string,
    color: string,
    nowMs: number
  ): void {
    const pulse = 1 + Math.sin(nowMs * 0.018) * 0.04;
    ctx.save();
    ctx.translate(ARENA_WIDTH / 2, ARENA_BOUNDS.top + 4);
    ctx.scale(pulse, pulse);

    ctx.font = '800 21px "Rubik Mono One", "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const measuredW = ctx.measureText(text).width;
    const plateW = Math.min(ARENA_WIDTH - 190, measuredW + 42);
    const plateH = 40;

    ctx.fillStyle = 'rgba(14, 7, 28, 0.94)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    roundRectPath(ctx, -plateW / 2, -plateH / 2, plateW, plateH, 11);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#140B24';
    ctx.fillText(text, 3, 3);

    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}
