import {
  ARENA_CENTER,
  BRAND_PALETTE,
  CHAIR_GRAB_DISTANCE,
  CHAIRS_KO_REVEAL_MS,
  CHAIRS_MUSIC_MAX_MS,
  CHAIRS_MUSIC_MIN_MS,
  CHAIRS_SIT_TIMEOUT_MS,
  PLAYER_RADIUS,
} from '../../shared/constants';
import type { ChairEntity, ChairsState, PlayerActionPayload } from '../../shared/types';
import { stepPlayersMovementAndDash, tryTriggerDash } from './sharedMechanics';
import type {
  InternalPlayerState,
  MinigameContext,
  MinigameDefinition,
  RoundRankItem,
} from './types';

interface ChairsCustomState {
  bestOfTwoMode: boolean;
  targetWins: number;
}

function getCustom(ctx: MinigameContext): ChairsCustomState {
  return ctx.custom as unknown as ChairsCustomState;
}

function startChairsCircle(ctx: MinigameContext, circleNumber: number): void {
  const custom = getCustom(ctx);
  const activePlayers = ctx.players.filter((p) => p.alive);
  const count = activePlayers.length;
  const chairCount = Math.max(1, count - 1);

  const chairRingRadius = chairCount === 1 ? 0 : chairCount === 2 ? 78 : 98;
  const barrierRadius = chairRingRadius + 62;
  const playerRingRadius = barrierRadius + 104;

  const chairOffset = Math.random() * Math.PI * 2;
  const chairs: ChairEntity[] = [];

  for (let i = 0; i < chairCount; i += 1) {
    if (chairCount === 1) {
      chairs.push({
        id: ctx.nextEntityId('chr'),
        x: ARENA_CENTER.x,
        y: ARENA_CENTER.y,
        occupantId: null,
      });
    } else {
      const angle = chairOffset + (i * Math.PI * 2) / chairCount;
      chairs.push({
        id: ctx.nextEntityId('chr'),
        x: Math.round(ARENA_CENTER.x + Math.cos(angle) * chairRingRadius),
        y: Math.round(ARENA_CENTER.y + Math.sin(angle) * chairRingRadius),
        occupantId: null,
      });
    }
  }

  const playerOffset = -Math.PI / 2 + Math.random() * 0.6;
  activePlayers.forEach((player, idx) => {
    const angle = playerOffset + (idx * Math.PI * 2) / Math.max(1, count);
    player.x = Math.round(ARENA_CENTER.x + Math.cos(angle) * playerRingRadius);
    player.y = Math.round(ARENA_CENTER.y + Math.sin(angle) * playerRingRadius);
    player.vx = 0;
    player.vy = 0;
    player.isMoving = false;
    player.facing = player.x <= ARENA_CENTER.x ? 1 : -1;
    player.seatedChairId = null;
    player.isDashing = false;
    player.dashTimeLeftMs = 0;
    player.dashCooldownLeftMs = 0;
    player.knockbackVx = 0;
    player.knockbackVy = 0;
  });

  const musicDurationMs =
    CHAIRS_MUSIC_MIN_MS + Math.random() * (CHAIRS_MUSIC_MAX_MS - CHAIRS_MUSIC_MIN_MS);

  const chairsState: ChairsState = {
    subPhase: 'MUSIC',
    circleNumber,
    subPhaseTimeLeftMs: Math.round(musicDurationMs),
    bestOfTwoMode: custom.bestOfTwoMode,
    targetWins: custom.targetWins,
    barrierRadius,
    chairs,
    lastKoPlayerIds: [],
    lastWinnerId: null,
  };
  ctx.state.chairsState = chairsState;
}

function seatPlayerOnChair(
  ctx: MinigameContext,
  player: InternalPlayerState,
  chair: ChairEntity
): void {
  if (!player.alive || player.seatedChairId || chair.occupantId) {
    return;
  }

  chair.occupantId = player.id;
  player.seatedChairId = chair.id;
  player.x = chair.x;
  player.y = chair.y;
  player.vx = 0;
  player.vy = 0;
  player.isMoving = false;
  player.isDashing = false;
  player.dashTimeLeftMs = 0;
  player.knockbackVx = 0;
  player.knockbackVy = 0;

  ctx.emitEvent({
    type: 'chair_sit',
    x: chair.x,
    y: chair.y,
    color: player.auraColor,
    playerId: player.id,
    text: 'СЕЛ!',
  });
}

function pinSeatedPlayers(ctx: MinigameContext, chairs: readonly ChairEntity[]): void {
  for (const player of ctx.players) {
    if (!player.alive || !player.seatedChairId) continue;
    const chair = chairs.find((c) => c.id === player.seatedChairId);
    if (!chair) {
      player.seatedChairId = null;
      continue;
    }
    player.x = chair.x;
    player.y = chair.y;
    player.vx = 0;
    player.vy = 0;
    player.isMoving = false;
    player.isDashing = false;
    player.dashTimeLeftMs = 0;
    player.knockbackVx = 0;
    player.knockbackVy = 0;
  }
}

function resolveSitPhase(ctx: MinigameContext): void {
  const chairsState = ctx.state.chairsState;
  if (!chairsState) return;

  const custom = getCustom(ctx);
  const alivePlayers = ctx.players.filter((p) => p.alive);
  const seatedPlayers = alivePlayers.filter((p) => p.seatedChairId !== null);
  const unseatedPlayers = alivePlayers.filter((p) => p.seatedChairId === null);

  chairsState.lastKoPlayerIds = [];
  chairsState.lastWinnerId = null;

  if (custom.bestOfTwoMode && alivePlayers.length === 2) {
    if (seatedPlayers.length === 1 && unseatedPlayers.length === 1) {
      const winner = seatedPlayers[0];
      const loser = unseatedPlayers[0];
      winner.roundSubWins += 1;
      chairsState.lastWinnerId = winner.id;
      chairsState.lastKoPlayerIds = [loser.id];

      if (winner.roundSubWins >= custom.targetWins) {
        winner.kills += 1;
        ctx.eliminatePlayer(loser, winner.id, '');
        ctx.emitEvent({
          type: 'ko',
          x: loser.x,
          y: loser.y,
          color: BRAND_PALETTE.danger,
          playerId: loser.id,
          targetId: winner.id,
          text: 'K.O.!',
        });
        ctx.triggerBanner(
          `${winner.nickname.toUpperCase()} ПОБЕДИЛ ${winner.roundSubWins}:${loser.roundSubWins}!`,
          BRAND_PALETTE.lime,
          2000
        );
      } else {
        ctx.emitEvent({
          type: 'ko',
          x: loser.x,
          y: loser.y,
          color: BRAND_PALETTE.yellow,
          playerId: loser.id,
          targetId: winner.id,
          text: `K.O.! (${winner.roundSubWins}:${loser.roundSubWins})`,
        });
        ctx.triggerBanner(
          `КРУГ ЗА ${winner.nickname.toUpperCase()} (${winner.roundSubWins}/${custom.targetWins})!`,
          winner.auraColor,
          1700
        );
      }
    } else {
      ctx.triggerBanner('НИКТО НЕ СЕЛ! ПЕРЕИГРОВКА!', BRAND_PALETTE.yellow, 1700);
    }
  } else {
    let toEliminate = unseatedPlayers;
    // Если до конца таймера никто не сел, выбывает самый дальний от центра
    if (toEliminate.length === alivePlayers.length && alivePlayers.length > 1) {
      const sortedByDist = [...alivePlayers].sort(
        (a, b) =>
          Math.hypot(b.x - ARENA_CENTER.x, b.y - ARENA_CENTER.y) -
          Math.hypot(a.x - ARENA_CENTER.x, a.y - ARENA_CENTER.y)
      );
      toEliminate = [sortedByDist[0]];
    }

    for (const loser of toEliminate) {
      chairsState.lastKoPlayerIds.push(loser.id);
      ctx.eliminatePlayer(loser, undefined, '');
      ctx.emitEvent({
        type: 'ko',
        x: loser.x,
        y: loser.y,
        color: BRAND_PALETTE.danger,
        playerId: loser.id,
        text: 'K.O.!',
      });
    }

    const remaining = ctx.players.filter((p) => p.alive);
    if (remaining.length === 1) {
      chairsState.lastWinnerId = remaining[0].id;
      ctx.triggerBanner(
        `${remaining[0].nickname.toUpperCase()} — ПОСЛЕДНИЙ НА СТУЛЕ!`,
        BRAND_PALETTE.lime,
        2000
      );
    } else if (toEliminate.length > 0) {
      ctx.triggerBanner('K.O.! МИНУС СТУЛ!', BRAND_PALETTE.danger, 1600);
    }
  }

  chairsState.subPhase = 'KO_REVEAL';
  chairsState.subPhaseTimeLeftMs = CHAIRS_KO_REVEAL_MS;
}

export const chairsMinigame: MinigameDefinition = {
  id: 'chairs',

  setupRound(ctx: MinigameContext): void {
    const bestOfTwoMode = ctx.players.length <= 2;
    const custom: ChairsCustomState = {
      bestOfTwoMode,
      targetWins: bestOfTwoMode ? 2 : 1,
    };
    ctx.custom = custom as unknown as Record<string, unknown>;

    for (const player of ctx.players) {
      player.hasGun = false;
      player.hp = 1;
      player.maxHp = 1;
      player.roundSubWins = 0;
      player.seatedChairId = null;
    }

    ctx.state.obstacles = [];
    ctx.state.saws = [];
    ctx.state.bullets = [];
    ctx.state.bonuses = [];
    ctx.state.sawGenerator = null;
    ctx.state.bonusPad = null;
    ctx.state.craftParts = [];
    ctx.state.workbenches = [];

    startChairsCircle(ctx, 1);
  },

  handleAction(
    ctx: MinigameContext,
    player: InternalPlayerState,
    action: PlayerActionPayload
  ): void {
    const chairsState = ctx.state.chairsState;
    if (!chairsState || !player.alive || player.seatedChairId) {
      return;
    }

    if (chairsState.subPhase === 'SIT') {
      if (action.kind === 'context' || action.kind === 'dash') {
        let bestChair: ChairEntity | null = null;
        let bestDistSq = CHAIR_GRAB_DISTANCE * CHAIR_GRAB_DISTANCE;

        for (const chair of chairsState.chairs) {
          if (chair.occupantId !== null) continue;
          const dx = player.x - chair.x;
          const dy = player.y - chair.y;
          const dSq = dx * dx + dy * dy;
          if (dSq <= bestDistSq) {
            bestDistSq = dSq;
            bestChair = chair;
          }
        }

        if (bestChair) {
          seatPlayerOnChair(ctx, player, bestChair);
          return;
        }
      }
    }

    if (chairsState.subPhase !== 'KO_REVEAL' && action.kind === 'dash') {
      tryTriggerDash(ctx, player);
    }
  },

  stepRound(ctx: MinigameContext, dt: number) {
    const chairsState = ctx.state.chairsState;
    if (!chairsState) {
      return { roundEnded: true, endReason: 'LAST_SURVIVOR' };
    }

    // Освобождаем стулья отключившихся игроков и убираем лишние
    const alivePlayers = ctx.players.filter((p) => p.alive);
    const aliveIds = new Set(alivePlayers.map((p) => p.id));
    for (const chair of chairsState.chairs) {
      if (chair.occupantId && !aliveIds.has(chair.occupantId)) {
        chair.occupantId = null;
      }
    }
    const desiredChairs = Math.max(1, alivePlayers.length - 1);
    if (chairsState.chairs.length > desiredChairs) {
      for (let i = chairsState.chairs.length - 1; i >= 0; i -= 1) {
        if (chairsState.chairs.length <= desiredChairs) break;
        if (chairsState.chairs[i].occupantId === null) {
          chairsState.chairs.splice(i, 1);
        }
      }
    }

    if (alivePlayers.length <= 1 && chairsState.subPhase !== 'KO_REVEAL') {
      return { roundEnded: true, endReason: 'LAST_SURVIVOR' };
    }

    chairsState.subPhaseTimeLeftMs = Math.max(
      0,
      chairsState.subPhaseTimeLeftMs - dt * 1000
    );

    if (chairsState.subPhase === 'MUSIC') {
      stepPlayersMovementAndDash(ctx, dt);

      // Не пускаем игроков внутрь барьера и гасим направленное внутрь отбрасывание
      const minCenterDist = chairsState.barrierRadius + PLAYER_RADIUS;
      for (const player of alivePlayers) {
        const dx = player.x - ARENA_CENTER.x;
        const dy = player.y - ARENA_CENTER.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minCenterDist) {
          const nx = dist > 0.001 ? dx / dist : 1;
          const ny = dist > 0.001 ? dy / dist : 0;
          player.x = ARENA_CENTER.x + nx * minCenterDist;
          player.y = ARENA_CENTER.y + ny * minCenterDist;
          const radialKb = player.knockbackVx * nx + player.knockbackVy * ny;
          if (radialKb < 0) {
            player.knockbackVx -= radialKb * nx;
            player.knockbackVy -= radialKb * ny;
          }
        }
      }

      if (chairsState.subPhaseTimeLeftMs <= 0) {
        chairsState.subPhase = 'SIT';
        chairsState.subPhaseTimeLeftMs = CHAIRS_SIT_TIMEOUT_MS;
        ctx.triggerBanner('САДИСЬ!', BRAND_PALETTE.lime, 1500);
        ctx.emitEvent({
          type: 'music_stop',
          x: ARENA_CENTER.x,
          y: ARENA_CENTER.y,
          color: BRAND_PALETTE.lime,
          text: 'САДИСЬ!',
        });
      }
    } else if (chairsState.subPhase === 'SIT') {
      stepPlayersMovementAndDash(ctx, dt);
      pinSeatedPlayers(ctx, chairsState.chairs);

      const autoSitDistSq = 42 * 42;
      for (const player of alivePlayers) {
        if (player.seatedChairId) continue;
        for (const chair of chairsState.chairs) {
          if (chair.occupantId !== null) continue;
          const dx = player.x - chair.x;
          const dy = player.y - chair.y;
          if (dx * dx + dy * dy <= autoSitDistSq) {
            seatPlayerOnChair(ctx, player, chair);
            break;
          }
        }
      }

      const freeChairs = chairsState.chairs.filter((c) => c.occupantId === null).length;
      const unseatedCount = alivePlayers.filter((p) => p.seatedChairId === null).length;

      if (freeChairs === 0 || unseatedCount === 0 || chairsState.subPhaseTimeLeftMs <= 0) {
        resolveSitPhase(ctx);
      }
    } else {
      pinSeatedPlayers(ctx, chairsState.chairs);
      if (chairsState.subPhaseTimeLeftMs <= 0) {
        const remainingAlive = ctx.players.filter((p) => p.alive).length;
        if (remainingAlive <= 1) {
          return { roundEnded: true, endReason: 'LAST_SURVIVOR' };
        }
        startChairsCircle(ctx, chairsState.circleNumber + 1);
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
        if (Boolean(b.seatedChairId) !== Boolean(a.seatedChairId)) {
          return a.seatedChairId ? -1 : 1;
        }
        if (b.pushes !== a.pushes) return b.pushes - a.pushes;
      } else {
        if (b.eliminatedOrder !== a.eliminatedOrder) {
          return b.eliminatedOrder - a.eliminatedOrder;
        }
        if (b.roundSubWins !== a.roundSubWins) return b.roundSubWins - a.roundSubWins;
      }
      return a.nickname.localeCompare(b.nickname, 'ru');
    });

    return sorted.map((p) => ({
      playerId: p.id,
      tieGroupKey: p.alive
        ? `alive-${p.roundSubWins}-${Boolean(p.seatedChairId)}`
        : `dead-${p.eliminatedOrder}-${p.roundSubWins}`,
      statLabel: custom.bestOfTwoMode
        ? `${p.alive ? 'Победа' : 'Выбыл'} • ${p.roundSubWins}/${custom.targetWins} кр.`
        : p.alive
          ? `Успел на стул! • ${p.pushes} толч.`
          : `K.O.! (${(p.survivalMs / 1000).toFixed(1)}с)`,
    }));
  },
};
