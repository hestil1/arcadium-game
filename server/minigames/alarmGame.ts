import {
  ALARM_HIDE_AFTER_MS,
  ALARM_PERFECT_THRESHOLD_MS,
  ALARM_REVEAL_DURATION_MS,
  ALARM_STOP_RADIUS,
  ALARM_TARGET_MAX_MS,
  ALARM_TARGET_MIN_MS,
  ALARM_TIMEOUT_AFTER_TARGET_MS,
  ARENA_CENTER,
  BRAND_PALETTE,
} from '../../shared/constants';
import type {
  AlarmPlayerRecord,
  AlarmState,
  PlayerActionPayload,
} from '../../shared/types';
import { stepPlayersMovementAndDash, tryTriggerDash } from './sharedMechanics';
import type {
  InternalPlayerState,
  MinigameContext,
  MinigameDefinition,
  RoundRankItem,
} from './types';

interface AlarmCustomState {
  bestOfTwoMode: boolean;
  targetWins: number;
  lockedTimes: Map<string, number>;
  bestDiffMs: Map<string, number>;
  nextTickAtMs: number;
  tickToggle: boolean;
}

function getCustom(ctx: MinigameContext): AlarmCustomState {
  return ctx.custom as unknown as AlarmCustomState;
}

function startAlarmAttempt(ctx: MinigameContext, attemptNumber: number): void {
  const custom = getCustom(ctx);
  custom.lockedTimes.clear();
  custom.nextTickAtMs = 2_350;
  custom.tickToggle = false;

  const activePlayers = ctx.players.filter((p) => p.alive);
  const ringRadius = 198;
  const baseAngle = -Math.PI / 2 + (Math.random() - 0.5) * 0.4;

  activePlayers.forEach((player, idx) => {
    const angle = baseAngle + (idx * Math.PI * 2) / Math.max(1, activePlayers.length);
    player.x = Math.round(ARENA_CENTER.x + Math.cos(angle) * ringRadius);
    player.y = Math.round(ARENA_CENTER.y + Math.sin(angle) * ringRadius);
    player.vx = 0;
    player.vy = 0;
    player.isMoving = false;
    player.facing = player.x <= ARENA_CENTER.x ? 1 : -1;
    player.alarmLocked = false;
    player.isDashing = false;
    player.dashTimeLeftMs = 0;
    player.dashCooldownLeftMs = 0;
    player.knockbackVx = 0;
    player.knockbackVy = 0;
  });

  const targetMs =
    Math.round(
      (ALARM_TARGET_MIN_MS +
        Math.random() * (ALARM_TARGET_MAX_MS - ALARM_TARGET_MIN_MS)) /
        10
    ) * 10;

  const alarmState: AlarmState = {
    subPhase: 'COUNTING',
    attemptNumber,
    targetMs,
    elapsedMs: 0,
    hideAfterMs: ALARM_HIDE_AFTER_MS,
    isHidden: false,
    stopX: ARENA_CENTER.x,
    stopY: ARENA_CENTER.y,
    stopRadius: ALARM_STOP_RADIUS,
    bestOfTwoMode: custom.bestOfTwoMode,
    targetWins: custom.targetWins,
    revealTimeLeftMs: 0,
    records: [],
    groundhogTriggered: false,
  };

  ctx.state.alarmState = alarmState;
}

function tryLockAlarmTime(
  ctx: MinigameContext,
  player: InternalPlayerState
): boolean {
  const alarm = ctx.state.alarmState;
  const custom = getCustom(ctx);
  if (!alarm || alarm.subPhase !== 'COUNTING' || !player.alive || player.alarmLocked) {
    return false;
  }

  const dx = player.x - alarm.stopX;
  const dy = player.y - alarm.stopY;
  if (dx * dx + dy * dy > alarm.stopRadius * alarm.stopRadius) {
    return false;
  }

  const lockedMs = Math.round(alarm.elapsedMs);
  custom.lockedTimes.set(player.id, lockedMs);
  player.alarmLocked = true;

  ctx.emitEvent({
    type: 'alarm_lock',
    x: player.x,
    y: player.y,
    color: player.auraColor,
    playerId: player.id,
    text: 'СТОП!',
  });

  return true;
}

function resolveAlarmAttempt(ctx: MinigameContext): void {
  const alarm = ctx.state.alarmState;
  const custom = getCustom(ctx);
  if (!alarm) return;

  const activePlayers = ctx.players.filter((p) => p.alive);
  const rawRecords: Array<{
    player: InternalPlayerState;
    locked: boolean;
    lockedMs: number | null;
    signedDiffMs: number | null;
    absDiffMs: number | null;
    isPerfect: boolean;
  }> = activePlayers.map((player) => {
    const lockedMs = custom.lockedTimes.get(player.id) ?? null;
    const locked = lockedMs !== null;
    const signedDiffMs = lockedMs !== null ? lockedMs - alarm.targetMs : null;
    const absDiffMs = signedDiffMs !== null ? Math.abs(signedDiffMs) : null;
    const isPerfect = absDiffMs !== null && absDiffMs < ALARM_PERFECT_THRESHOLD_MS;

    if (absDiffMs !== null) {
      const prevBest = custom.bestDiffMs.get(player.id);
      if (prevBest === undefined || absDiffMs < prevBest) {
        custom.bestDiffMs.set(player.id, absDiffMs);
      }
    }

    return {
      player,
      locked,
      lockedMs,
      signedDiffMs,
      absDiffMs,
      isPerfect,
    };
  });

  const sorted = [...rawRecords].sort((a, b) => {
    const aScore = a.absDiffMs ?? Number.POSITIVE_INFINITY;
    const bScore = b.absDiffMs ?? Number.POSITIVE_INFINITY;
    if (aScore !== bScore) return aScore - bScore;
    return a.player.nickname.localeCompare(b.player.nickname, 'ru');
  });

  const groundhogTriggered = rawRecords.some((r) => r.isPerfect);
  alarm.groundhogTriggered = groundhogTriggered;

  const bestScore = sorted[0]?.absDiffMs ?? null;
  const worstEntry = sorted[sorted.length - 1];
  let bestId: string | null = null;
  let loserId: string | null = null;

  ctx.emitEvent({
    type: 'alarm_ring',
    x: alarm.stopX,
    y: alarm.stopY,
    color: BRAND_PALETTE.danger,
    text: 'ДЗЫНЬ!',
  });

  if (groundhogTriggered) {
    ctx.triggerBanner('GROUNDHOG TIME!', BRAND_PALETTE.yellow, 2500);
    ctx.emitEvent({
      type: 'groundhog',
      x: alarm.stopX,
      y: alarm.stopY - 60,
      color: BRAND_PALETTE.yellow,
      text: 'GROUNDHOG TIME!',
    });
  }

  if (custom.bestOfTwoMode && sorted.length === 2) {
    const first = sorted[0];
    const second = sorted[1];
    const firstScore = first.absDiffMs ?? Number.POSITIVE_INFINITY;
    const secondScore = second.absDiffMs ?? Number.POSITIVE_INFINITY;

    if (firstScore === secondScore) {
      if (!groundhogTriggered) {
        ctx.triggerBanner('НИЧЬЯ В ПОДХОДЕ! ПОВТОР!', BRAND_PALETTE.yellow, 2100);
      }
    } else {
      bestId = first.player.id;
      loserId = second.player.id;
      first.player.roundSubWins += 1;

      if (first.player.roundSubWins >= custom.targetWins) {
        first.player.kills += 1;
        ctx.eliminatePlayer(second.player, first.player.id, 'ДЗЫНЬ!');
        if (!groundhogTriggered) {
          ctx.triggerBanner(
            `${first.player.nickname.toUpperCase()} ПОБЕДИЛ ${first.player.roundSubWins}:${second.player.roundSubWins}!`,
            BRAND_PALETTE.lime,
            2400
          );
        }
      } else if (!groundhogTriggered) {
        ctx.triggerBanner(
          `${first.player.nickname.toUpperCase()} БЛИЖЕ (${first.player.roundSubWins}/${custom.targetWins})!`,
          first.player.auraColor,
          2100
        );
      }
    }
  } else if (sorted.length >= 2 && worstEntry) {
    if (bestScore !== null) {
      bestId = sorted[0].player.id;
    }
    loserId = worstEntry.player.id;
    ctx.eliminatePlayer(worstEntry.player, undefined, 'ДЗЫНЬ!');

    if (!groundhogTriggered) {
      const aliveRemaining = ctx.players.filter((p) => p.alive);
      if (aliveRemaining.length === 1) {
        ctx.triggerBanner(
          `${aliveRemaining[0].nickname.toUpperCase()} — МАСТЕР ВРЕМЕНИ!`,
          BRAND_PALETTE.lime,
          2400
        );
      } else {
        ctx.triggerBanner(
          `${worstEntry.player.nickname.toUpperCase()} ВЫБЫЛ ПОД ЗВОНОК!`,
          BRAND_PALETTE.danger,
          2100
        );
      }
    }
  }

  const records: AlarmPlayerRecord[] = rawRecords.map((r) => ({
    playerId: r.player.id,
    locked: r.locked,
    lockedMs: r.lockedMs,
    signedDiffMs: r.signedDiffMs,
    absDiffMs: r.absDiffMs,
    isPerfect: r.isPerfect,
    isLoser: r.player.id === loserId,
    isBest: r.player.id === bestId,
  }));

  alarm.records = records;
  alarm.subPhase = 'REVEAL';
  alarm.revealTimeLeftMs = ALARM_REVEAL_DURATION_MS;
}

export const alarmMinigame: MinigameDefinition = {
  id: 'alarm',

  setupRound(ctx: MinigameContext): void {
    const bestOfTwoMode = ctx.players.length <= 2;
    const custom: AlarmCustomState = {
      bestOfTwoMode,
      targetWins: bestOfTwoMode ? 2 : 1,
      lockedTimes: new Map<string, number>(),
      bestDiffMs: new Map<string, number>(),
      nextTickAtMs: 2_350,
      tickToggle: false,
    };
    ctx.custom = custom as unknown as Record<string, unknown>;

    for (const player of ctx.players) {
      player.hasGun = false;
      player.hp = 1;
      player.maxHp = 1;
      player.roundSubWins = 0;
      player.alarmLocked = false;
    }

    ctx.state.obstacles = [];
    ctx.state.saws = [];
    ctx.state.bullets = [];
    ctx.state.bonuses = [];
    ctx.state.sawGenerator = null;
    ctx.state.bonusPad = null;
    ctx.state.craftParts = [];
    ctx.state.workbenches = [];
    ctx.state.chairsState = null;

    startAlarmAttempt(ctx, 1);
  },

  handleAction(
    ctx: MinigameContext,
    player: InternalPlayerState,
    action: PlayerActionPayload
  ): void {
    const alarm = ctx.state.alarmState;
    if (!alarm || !player.alive || alarm.subPhase !== 'COUNTING') {
      return;
    }

    if (action.kind === 'context') {
      tryLockAlarmTime(ctx, player);
      return;
    }

    if (action.kind === 'dash') {
      // Внутри зоны STOP Space фиксирует время, снаружи работает как толчок
      if (tryLockAlarmTime(ctx, player)) {
        return;
      }
      tryTriggerDash(ctx, player);
    }
  },

  stepRound(ctx: MinigameContext, dt: number) {
    const alarm = ctx.state.alarmState;
    const custom = getCustom(ctx);
    if (!alarm) {
      return { roundEnded: true, endReason: 'LAST_SURVIVOR' };
    }

    const alivePlayers = ctx.players.filter((p) => p.alive);
    if (alivePlayers.length <= 1 && alarm.subPhase !== 'REVEAL') {
      return { roundEnded: true, endReason: 'LAST_SURVIVOR' };
    }

    if (alarm.subPhase === 'COUNTING') {
      stepPlayersMovementAndDash(ctx, dt);
      alarm.elapsedMs += dt * 1000;

      if (!alarm.isHidden && alarm.elapsedMs >= alarm.hideAfterMs) {
        alarm.isHidden = true;
        ctx.triggerBanner('ТАБЛО СКРЫТО! СЧИТАЙ В УМЕ!', BRAND_PALETTE.magenta, 1400);
        ctx.emitEvent({
          type: 'clock_glitch',
          x: alarm.stopX,
          y: alarm.stopY - 120,
          color: BRAND_PALETTE.magenta,
          text: '??.??',
        });
      }

      if (alarm.isHidden && alarm.elapsedMs >= custom.nextTickAtMs) {
        custom.nextTickAtMs += 650;
        custom.tickToggle = !custom.tickToggle;
        ctx.emitEvent({
          type: 'clock_tick',
          x: alarm.stopX,
          y: alarm.stopY,
          color: BRAND_PALETTE.cyan,
          angle: custom.tickToggle ? 1 : 0,
        });
      }

      const allLocked =
        alivePlayers.length > 0 && alivePlayers.every((p) => custom.lockedTimes.has(p.id));
      const timedOut = alarm.elapsedMs >= alarm.targetMs + ALARM_TIMEOUT_AFTER_TARGET_MS;

      if (allLocked || timedOut) {
        resolveAlarmAttempt(ctx);
      }
    } else {
      alarm.revealTimeLeftMs = Math.max(0, alarm.revealTimeLeftMs - dt * 1000);
      if (alarm.revealTimeLeftMs <= 0) {
        const remainingAlive = ctx.players.filter((p) => p.alive).length;
        if (remainingAlive <= 1) {
          return { roundEnded: true, endReason: 'LAST_SURVIVOR' };
        }
        startAlarmAttempt(ctx, alarm.attemptNumber + 1);
      }
    }

    if (ctx.state.timeLeftMs <= 0) {
      return { roundEnded: true, endReason: 'TIME_UP' };
    }
    return { roundEnded: false };
  },

  rankRoundPlayers(ctx: MinigameContext): RoundRankItem[] {
    const custom = getCustom(ctx);
    const sorted = [...ctx.players].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (a.alive && b.alive) {
        if (b.roundSubWins !== a.roundSubWins) return b.roundSubWins - a.roundSubWins;
        const aBest = custom.bestDiffMs.get(a.id) ?? Number.POSITIVE_INFINITY;
        const bBest = custom.bestDiffMs.get(b.id) ?? Number.POSITIVE_INFINITY;
        if (aBest !== bBest) return aBest - bBest;
      } else {
        if (b.eliminatedOrder !== a.eliminatedOrder) {
          return b.eliminatedOrder - a.eliminatedOrder;
        }
        if (b.roundSubWins !== a.roundSubWins) return b.roundSubWins - a.roundSubWins;
      }
      return a.nickname.localeCompare(b.nickname, 'ru');
    });

    return sorted.map((p) => {
      const bestDiff = custom.bestDiffMs.get(p.id);
      const bestText =
        bestDiff !== undefined ? `лучш. ±${(bestDiff / 1000).toFixed(2)}с` : 'без стопа';

      return {
        playerId: p.id,
        tieGroupKey: p.alive
          ? `alive-${p.roundSubWins}-${bestDiff ?? 'none'}`
          : `dead-${p.eliminatedOrder}-${p.roundSubWins}`,
        statLabel: custom.bestOfTwoMode
          ? `${p.roundSubWins}/${custom.targetWins} поб. • ${bestText}`
          : `${p.alive ? 'Выжил' : 'Выбыл'} • ${bestText}`,
      };
    });
  },
};
