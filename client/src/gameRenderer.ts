import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BRAND_PALETTE,
} from '../../shared/constants';
import type {
  ArkavrikSkinId,
  MatchState,
  RoomPhase,
} from '../../shared/types';
import {
  drawArenaSurface,
  drawBonusPad,
  drawBonuses,
  drawBullets,
  drawObstacles,
  drawSynthwaveBackdrop,
} from './render/arenaRenderer';
import { preloadArkavrikSprites } from './render/canvasUtils';
import { EffectsSystem } from './render/effectsSystem';
import {
  drawAlarmClockArena,
  drawAlarmRevealBoard,
  drawChairsArena,
  drawCraftParts,
  drawSawGenerator,
  drawSaws,
  drawSeatedShields,
  drawWorkbenches,
  resetMinigameRenderCaches,
} from './render/minigameRenderer';
import {
  drawCrosshair,
  drawLaserSights,
  drawPlayers,
  drawTouchTargetReticle,
  upsertVisualPlayer,
} from './render/playerRenderer';
import type { RendererCallbacks, SpriteAsset, VisualPlayer } from './render/types';

export type { RendererCallbacks } from './render/types';

export class GameRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly callbacks: RendererCallbacks;
  private readonly sprites: Map<ArkavrikSkinId, SpriteAsset>;
  private readonly visualPlayers = new Map<string, VisualPlayer>();
  private readonly effects = new EffectsSystem();

  private phase: RoomPhase | 'ENTRY' = 'ENTRY';
  private localPlayerId: string | null = null;
  private activeMatchId: number | null = null;
  private activeRoundIndex: number | null = null;
  private latestMatch: MatchState | null = null;
  private lastProcessedEventId = 0;

  private localAimAngle: number | null = null;
  private localMouseArena: { x: number; y: number } | null = null;
  private touchMode = false;
  private touchTargetId: string | null = null;
  private prevLocalDashCooldown = 0;

  private gridOffset = 0;
  private rafId: number | null = null;
  private lastFrameMs = performance.now();

  constructor(canvas: HTMLCanvasElement, callbacks: RendererCallbacks = {}) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context is not available');
    }
    this.ctx = context;
    this.callbacks = callbacks;

    this.sprites = preloadArkavrikSprites();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    this.rafId = window.requestAnimationFrame(this.frameLoop);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
  }

  public setLocalPlayerId(playerId: string | null): void {
    this.localPlayerId = playerId;
  }

  public setLocalAim(arenaX: number, arenaY: number): void {
    this.localMouseArena = { x: arenaX, y: arenaY };
    if (this.localPlayerId) {
      const localPlayer = this.visualPlayers.get(this.localPlayerId);
      if (localPlayer) {
        this.localAimAngle = Math.atan2(
          arenaY - localPlayer.renderY,
          arenaX - localPlayer.renderX
        );
      }
    }
  }

  public setTouchAimState(
    touchMode: boolean,
    angle: number | null,
    targetId: string | null
  ): void {
    this.touchMode = touchMode;
    this.touchTargetId = targetId;
    if (touchMode) {
      this.localMouseArena = null;
      if (angle !== null) {
        this.localAimAngle = angle;
      }
    }
  }

  public getLocalAimAngle(): number {
    if (this.localAimAngle !== null) {
      return this.localAimAngle;
    }
    if (this.localPlayerId) {
      const localPlayer = this.visualPlayers.get(this.localPlayerId);
      if (localPlayer) {
        return localPlayer.aimAngle;
      }
    }
    return 0;
  }

  public screenToArena(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const scale = Math.min(cssW / ARENA_WIDTH, cssH / ARENA_HEIGHT);
    const offsetX = (cssW - ARENA_WIDTH * scale) * 0.5;
    const offsetY = (cssH - ARENA_HEIGHT * scale) * 0.5;

    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  public setPhase(phase: RoomPhase | 'ENTRY'): void {
    if (phase === 'ENTRY' || phase === 'LOBBY') {
      this.resetMatchVisuals();
    }
    this.phase = phase;
  }

  public resetMatchVisuals(): void {
    this.activeMatchId = null;
    this.activeRoundIndex = null;
    this.latestMatch = null;
    this.lastProcessedEventId = 0;
    this.localAimAngle = null;
    this.localMouseArena = null;
    this.touchTargetId = null;
    this.prevLocalDashCooldown = 0;
    this.visualPlayers.clear();
    this.effects.reset();
    resetMinigameRenderCaches();
  }

  public syncMatchState(match: MatchState | null): void {
    if (!match) {
      this.resetMatchVisuals();
      return;
    }

    const isNewMatch = this.activeMatchId !== match.matchId;
    const isNewRound = this.activeRoundIndex !== match.roundIndex;

    if (isNewMatch) {
      this.resetMatchVisuals();
      this.activeMatchId = match.matchId;
    }

    if (isNewRound) {
      this.activeRoundIndex = match.roundIndex;
      this.visualPlayers.clear();
      this.effects.resetRound();
      resetMinigameRenderCaches();
      this.touchTargetId = null;
      this.prevLocalDashCooldown = 0;
    }

    this.latestMatch = match;

    const snap = isNewMatch || isNewRound || match.roundPhase === 'ROUND_INTRO';
    const activeIds = new Set<string>();
    for (const serverPlayer of match.players) {
      activeIds.add(serverPlayer.id);
      upsertVisualPlayer(this.visualPlayers, serverPlayer, snap);
    }

    for (const existingId of this.visualPlayers.keys()) {
      if (!activeIds.has(existingId)) {
        this.visualPlayers.delete(existingId);
      }
    }

    for (const ev of match.recentEvents) {
      if (ev.id <= this.lastProcessedEventId) {
        continue;
      }
      this.lastProcessedEventId = ev.id;
      const isLocal = ev.playerId === this.localPlayerId;
      this.callbacks.onMatchEvent?.(ev, isLocal, this.latestMatch);
      this.effects.handleVisualEvent(ev, this.visualPlayers);
    }
  }

  private readonly handleResize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(320, window.innerWidth);
    const height = Math.max(240, window.innerHeight);

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
  };

  private readonly frameLoop = (nowMs: number): void => {
    const dt = Math.min((nowMs - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = nowMs;

    this.update(dt);
    this.render(nowMs);

    this.rafId = window.requestAnimationFrame(this.frameLoop);
  };

  private update(dt: number): void {
    this.gridOffset = (this.gridOffset + dt * 44) % 60;

    const isSlowMo = (this.latestMatch?.slowMoLeftMs ?? 0) > 0;
    const visualDt = isSlowMo ? dt * 0.35 : dt;

    const lerpAlpha = 1 - Math.exp(-20 * dt);
    const springAlpha = 1 - Math.exp(-14 * dt);

    for (const player of this.visualPlayers.values()) {
      player.renderX += (player.targetX - player.renderX) * lerpAlpha;
      player.renderY += (player.targetY - player.renderY) * lerpAlpha;

      player.idlePhase += visualDt * 3.5;
      if (player.isMoving) {
        player.walkPhase += visualDt * 15.8;
      }

      // Плавное затухание и спавн PNG-шлейфа при рывке Аркаврика
      for (let i = player.dashTrail.length - 1; i >= 0; i -= 1) {
        player.dashTrail[i].alpha -= dt * 4.8;
        if (player.dashTrail[i].alpha <= 0) {
          player.dashTrail.splice(i, 1);
        }
      }
      if (player.alive && player.isDashing) {
        player.dashTrailTimer -= dt;
        if (player.dashTrailTimer <= 0) {
          player.dashTrailTimer = 0.032;
          player.dashTrail.push({
            x: player.renderX,
            y: player.renderY,
            facing: player.facing,
            alpha: 1,
          });
          if (player.dashTrail.length > 4) {
            player.dashTrail.shift();
          }
        }
      } else {
        player.dashTrailTimer = 0;
      }

      player.squashX += (1 - player.squashX) * springAlpha;
      player.squashY += (1 - player.squashY) * springAlpha;
      player.flashAlpha = Math.max(0, player.flashAlpha - dt * 5.2);
    }

    if (this.localPlayerId) {
      const me = this.visualPlayers.get(this.localPlayerId);
      if (me) {
        if (!this.touchMode && this.localMouseArena) {
          this.localAimAngle = Math.atan2(
            this.localMouseArena.y - me.renderY,
            this.localMouseArena.x - me.renderX
          );
        }
        if (this.prevLocalDashCooldown > 0 && me.dashCooldownLeftMs <= 0 && me.alive) {
          this.effects.spawnShockwave(
            me.renderX,
            me.renderY + 24,
            56,
            BRAND_PALETTE.lime,
            0.26,
            3
          );
        }
        this.prevLocalDashCooldown = me.dashCooldownLeftMs;
      }
    }

    this.effects.update(dt, visualDt, this.phase);
  }

  private render(nowMs: number): void {
    const ctx = this.ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.canvas.width / dpr;
    const cssH = this.canvas.height / dpr;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawSynthwaveBackdrop(ctx, cssW, cssH, nowMs, this.gridOffset, this.latestMatch);

    const scale = Math.min(cssW / ARENA_WIDTH, cssH / ARENA_HEIGHT);
    const offsetX = (cssW - ARENA_WIDTH * scale) * 0.5;
    const offsetY = (cssH - ARENA_HEIGHT * scale) * 0.5;
    const shake = this.effects.getShakeOffset();

    ctx.translate(offsetX + shake.x * scale, offsetY + shake.y * scale);
    ctx.scale(scale, scale);

    if (this.phase === 'COUNTDOWN' || this.phase === 'PLAYING' || this.phase === 'RESULTS') {
      const match = this.latestMatch;
      drawArenaSurface(ctx, match, nowMs, this.gridOffset);

      if (match) {
        if (match.sawGenerator) {
          drawSawGenerator(ctx, match.sawGenerator, nowMs);
        }
        if (match.bonusPad) {
          drawBonusPad(ctx, match, nowMs);
        }
        if (match.minigameId === 'craftgun') {
          drawWorkbenches(ctx, match, this.visualPlayers, this.localPlayerId, nowMs);
          drawCraftParts(ctx, match.craftParts, this.localPlayerId, nowMs);
        }
        if (match.chairsState) {
          drawChairsArena(
            ctx,
            match.chairsState,
            this.visualPlayers,
            this.localPlayerId,
            this.touchMode,
            nowMs
          );
        }
        if (match.alarmState) {
          drawAlarmClockArena(
            ctx,
            match.alarmState,
            this.visualPlayers,
            this.localPlayerId,
            this.touchMode,
            nowMs
          );
        }
        drawObstacles(ctx, match.obstacles, nowMs);
        drawBonuses(ctx, match.bonuses, nowMs);
        drawLaserSights(
          ctx,
          this.visualPlayers,
          match,
          this.localPlayerId,
          this.localAimAngle
        );
      }

      drawPlayers(
        ctx,
        this.visualPlayers,
        this.sprites,
        match,
        this.localPlayerId,
        this.localAimAngle,
        nowMs
      );

      if (match) {
        drawSaws(ctx, match.saws, nowMs);
        drawBullets(ctx, match);
        if (match.chairsState) {
          drawSeatedShields(ctx, match.chairsState, this.visualPlayers, nowMs);
        }
      }

      this.effects.renderWorldEffects(ctx, this.sprites);

      if (match) {
        if (match.alarmState && match.alarmState.subPhase === 'REVEAL') {
          drawAlarmRevealBoard(ctx, match);
        }
        drawTouchTargetReticle(
          ctx,
          this.visualPlayers,
          match,
          this.localPlayerId,
          this.touchMode,
          this.touchTargetId,
          nowMs
        );
        drawCrosshair(
          ctx,
          this.visualPlayers,
          match,
          this.localPlayerId,
          this.localMouseArena,
          this.touchMode
        );
        this.effects.renderScreenOverlays(ctx, match, nowMs);
      }
    }

    ctx.restore();
  }
}
