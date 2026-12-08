import {
  ARENA_BOUNDS,
  ARENA_CENTER,
  BRAND_PALETTE,
  PLAYER_RADIUS,
  SAW_BASE_SPEED,
  SAW_GENERATOR_RADIUS,
  SAW_RADIUS,
  SAW_SPEED_STEP,
  SAWS_SPAWN_INTERVAL_NORMAL_MS,
  SAWS_SPAWN_INTERVAL_TURBO_MS,
  SAWS_TURBO_THRESHOLD_MS,
  SAWS_WARNING_LEAD_MS,
} from '../../shared/constants';
import { clamp } from '../../shared/physics';
import type { PlayerActionPayload, SawEntity } from '../../shared/types';
import { stepPlayersMovementAndDash, tryTriggerDash } from './sharedMechanics';
import type { InternalPlayerState, MinigameContext, MinigameDefinition, RoundRankItem } from './types';

interface SawsCustomState {
  firstSpawned: boolean;
  warnedForSawNumber: number;
}

function getSawsCustom(ctx: MinigameContext): SawsCustomState {
  return ctx.custom as unknown as SawsCustomState;
}

function pickSawLaunchAngle(): number {
  // Исключаем углы вдоль осей, чтобы пилы не ходили по одной прямой
  const quadrant = Math.floor(Math.random() * 4);
  const offset = (22 + Math.random() * 46) * (Math.PI / 180);
  return quadrant * (Math.PI / 2) + offset;
}

function spawnSawFromCenter(ctx: MinigameContext): void {
  const gen = ctx.state.sawGenerator;
  if (!gen) return;

  gen.totalSpawned += 1;
  const sawNumber = gen.totalSpawned;
  const angle = pickSawLaunchAngle();
  const speed = SAW_BASE_SPEED + Math.min(4, sawNumber - 1) * SAW_SPEED_STEP;
  const isMeatBoySaw = sawNumber >= 3;

  const saw: SawEntity = {
    id: ctx.nextEntityId('saw'),
    x: gen.x,
    y: gen.y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius: SAW_RADIUS,
    angle: 0,
    variant: isMeatBoySaw ? 'meatboy' : 'neon',
  };

  ctx.state.saws.push(saw);
  gen.warningLeftMs = 0;

  ctx.emitEvent({
    type: 'saw_spawn',
    x: gen.x,
    y: gen.y,
    color: isMeatBoySaw ? BRAND_PALETTE.danger : BRAND_PALETTE.yellow,
  });

  if (sawNumber === 3) {
    ctx.triggerBanner('MEAT BOY MODE!', BRAND_PALETTE.danger, 2600);
    ctx.emitEvent({
      type: 'easter_egg',
      x: gen.x,
      y: gen.y - 45,
      color: BRAND_PALETTE.danger,
      text: 'MEAT BOY MODE!',
    });
  }
}

export const sawsMinigame: MinigameDefinition = {
  id: 'saws',

  setupRound(ctx: MinigameContext): void {
    const total = ctx.players.length;
    ctx.players.forEach((player, index) => {
      if (total <= 2) {
        const offsetX = total === 1 ? 0 : index === 0 ? -340 : 340;
        player.x = ARENA_CENTER.x + offsetX;
        player.y = ARENA_CENTER.y;
      } else {
        const angle = -Math.PI / 2 + (index * Math.PI * 2) / total;
        player.x = Math.round(ARENA_CENTER.x + Math.cos(angle) * 340);
        player.y = Math.round(ARENA_CENTER.y + Math.sin(angle) * 185);
      }
      player.facing = player.x <= ARENA_CENTER.x ? 1 : -1;
      player.hasGun = false;
      player.hp = 1;
      player.maxHp = 1;
    });

    ctx.state.obstacles = [];
    ctx.state.saws = [];
    ctx.state.bullets = [];
    ctx.state.bonuses = [];
    ctx.state.bonusPad = null;
    ctx.state.sawGenerator = {
      x: ARENA_CENTER.x,
      y: ARENA_CENTER.y,
      radius: SAW_GENERATOR_RADIUS,
      warningLeftMs: 0,
      nextSpawnInMs: 0,
      totalSpawned: 0,
    };

    const custom: SawsCustomState = {
      firstSpawned: false,
      warnedForSawNumber: 0,
    };
    ctx.custom = custom as unknown as Record<string, unknown>;
  },

  handleAction(
    ctx: MinigameContext,
    player: InternalPlayerState,
    action: PlayerActionPayload
  ): void {
    if (action.kind === 'dash' || action.kind === 'context') {
      tryTriggerDash(ctx, player);
    }
  },

  stepRound(ctx: MinigameContext, dt: number) {
    const custom = getSawsCustom(ctx);
    const gen = ctx.state.sawGenerator;

    if (gen && !custom.firstSpawned) {
      custom.firstSpawned = true;
      spawnSawFromCenter(ctx);
      gen.nextSpawnInMs = SAWS_SPAWN_INTERVAL_NORMAL_MS;
    }

    stepPlayersMovementAndDash(ctx, dt);

    if (gen) {
      gen.nextSpawnInMs -= dt * 1000;
      const nextSawNumber = gen.totalSpawned + 1;

      if (gen.nextSpawnInMs <= SAWS_WARNING_LEAD_MS && gen.nextSpawnInMs > 0) {
        gen.warningLeftMs = gen.nextSpawnInMs;
        if (custom.warnedForSawNumber < nextSawNumber) {
          custom.warnedForSawNumber = nextSawNumber;
          ctx.emitEvent({
            type: 'saw_warning',
            x: gen.x,
            y: gen.y,
            color: BRAND_PALETTE.yellow,
          });
        }
      } else {
        gen.warningLeftMs = 0;
      }

      if (gen.nextSpawnInMs <= 0 && ctx.state.timeLeftMs > 500) {
        spawnSawFromCenter(ctx);
        const interval =
          ctx.state.roundElapsedMs >= SAWS_TURBO_THRESHOLD_MS
            ? SAWS_SPAWN_INTERVAL_TURBO_MS
            : SAWS_SPAWN_INTERVAL_NORMAL_MS;
        gen.nextSpawnInMs = interval;
      }
    }

    const minSawX = ARENA_BOUNDS.left + SAW_RADIUS;
    const maxSawX = ARENA_BOUNDS.right - SAW_RADIUS;
    const minSawY = ARENA_BOUNDS.top + SAW_RADIUS;
    const maxSawY = ARENA_BOUNDS.bottom - SAW_RADIUS;

    for (const saw of ctx.state.saws) {
      saw.x += saw.vx * dt;
      saw.y += saw.vy * dt;
      saw.angle = (saw.angle + 10.5 * dt) % (Math.PI * 2);

      let bouncedX = false;
      let bouncedY = false;

      if (saw.x <= minSawX) {
        saw.x = minSawX;
        saw.vx = Math.abs(saw.vx);
        bouncedX = true;
      } else if (saw.x >= maxSawX) {
        saw.x = maxSawX;
        saw.vx = -Math.abs(saw.vx);
        bouncedX = true;
      }

      if (saw.y <= minSawY) {
        saw.y = minSawY;
        saw.vy = Math.abs(saw.vy);
        bouncedY = true;
      } else if (saw.y >= maxSawY) {
        saw.y = maxSawY;
        saw.vy = -Math.abs(saw.vy);
        bouncedY = true;
      }

      if (bouncedX || bouncedY) {
        ctx.emitEvent({
          type: 'saw_bounce',
          x: clamp(saw.x, ARENA_BOUNDS.left, ARENA_BOUNDS.right),
          y: clamp(saw.y, ARENA_BOUNDS.top, ARENA_BOUNDS.bottom),
          color: saw.variant === 'meatboy' ? BRAND_PALETTE.danger : BRAND_PALETTE.yellow,
        });
      }
    }

    const hitDist = PLAYER_RADIUS - 6 + (SAW_RADIUS - 2);
    const hitDistSq = hitDist * hitDist;

    for (const player of ctx.players) {
      if (!player.alive) continue;
      for (const saw of ctx.state.saws) {
        const dx = player.x - saw.x;
        const dy = player.y - saw.y;
        if (dx * dx + dy * dy <= hitDistSq) {
          const recentlyPushed =
            player.lastPushedBy && ctx.nowMs - player.lastPushedAtMs <= 2500
              ? player.lastPushedBy
              : undefined;
          if (recentlyPushed) {
            const pusher = ctx.players.find((p) => p.id === recentlyPushed);
            if (pusher && pusher.id !== player.id) {
              pusher.kills += 1;
            }
          }
          ctx.eliminatePlayer(player, recentlyPushed, 'РАСПИЛЕН!');
          break;
        }
      }
    }

    const aliveCount = ctx.players.filter((p) => p.alive).length;
    if (aliveCount <= 1) {
      return { roundEnded: true, endReason: 'LAST_SURVIVOR' };
    }
    if (ctx.state.timeLeftMs <= 0) {
      return { roundEnded: true, endReason: 'TIME_UP' };
    }
    return { roundEnded: false };
  },

  rankRoundPlayers(ctx: MinigameContext): RoundRankItem[] {
    const sorted = [...ctx.players].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (!a.alive && !b.alive) {
        if (b.eliminatedOrder !== a.eliminatedOrder) {
          return b.eliminatedOrder - a.eliminatedOrder;
        }
      }
      if (b.pushes !== a.pushes) return b.pushes - a.pushes;
      return a.nickname.localeCompare(b.nickname, 'ru');
    });

    return sorted.map((p) => ({
      playerId: p.id,
      tieGroupKey: p.alive ? 'alive' : `dead-${p.eliminatedOrder}`,
      statLabel: p.alive
        ? `Выжил (${(p.survivalMs / 1000).toFixed(1)}с)`
        : `${(p.survivalMs / 1000).toFixed(1)}с`,
    }));
  },
};
