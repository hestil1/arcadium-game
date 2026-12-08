import {
  ARENA_CENTER,
  BRAND_PALETTE,
  SHOOTOUT_BONUS_INTERVAL_MS,
  SHOOTOUT_BONUS_RADIUS,
  SHOOTOUT_FATALITY_SLOWMO_MS,
  SHOOTOUT_HIT_KNOCKBACK,
  SHOOTOUT_MAX_HP,
  SHOOTOUT_TRIPLE_SHOT_DURATION_MS,
} from '../../shared/constants';
import type {
  ArenaObstacle,
  BonusEntity,
  PlayerActionPayload,
} from '../../shared/types';
import {
  stepBulletsAndHits,
  stepPlayersMovementAndDash,
  tryShootWeapon,
  tryTriggerDash,
} from './sharedMechanics';
import type {
  InternalPlayerState,
  MinigameContext,
  MinigameDefinition,
  RoundRankItem,
} from './types';

function createShootoutObstacles(): ArenaObstacle[] {
  return [
    {
      id: 'obs-pillar-left',
      x: 268,
      y: ARENA_CENTER.y - 68,
      w: 44,
      h: 136,
      style: 'pillar',
      decal: 'Q3',
    },
    {
      id: 'obs-pillar-right',
      x: 968,
      y: ARENA_CENTER.y - 68,
      w: 44,
      h: 136,
      style: 'pillar',
      decal: 'Q3',
    },
    {
      id: 'obs-crate-tl',
      x: 425,
      y: 222,
      w: 102,
      h: 44,
      style: 'crate',
      decal: 'UAC',
    },
    {
      id: 'obs-crate-tr',
      x: 753,
      y: 222,
      w: 102,
      h: 44,
      style: 'crate',
      decal: 'UAC',
    },
    {
      id: 'obs-crate-bl',
      x: 425,
      y: 518,
      w: 102,
      h: 44,
      style: 'crate',
      decal: 'UAC',
    },
    {
      id: 'obs-crate-br',
      x: 753,
      y: 518,
      w: 102,
      h: 44,
      style: 'crate',
      decal: 'UAC',
    },
    {
      id: 'obs-wall-top',
      x: ARENA_CENTER.x - 48,
      y: 162,
      w: 96,
      h: 32,
      style: 'wall',
    },
    {
      id: 'obs-wall-bottom',
      x: ARENA_CENTER.x - 48,
      y: 590,
      w: 96,
      h: 32,
      style: 'wall',
    },
  ];
}

const SHOOTOUT_SPAWNS: readonly { x: number; y: number; facing: 1 | -1 }[] = [
  { x: 168, y: ARENA_CENTER.y, facing: 1 },
  { x: 1112, y: ARENA_CENTER.y, facing: -1 },
  { x: 320, y: 174, facing: 1 },
  { x: 960, y: 610, facing: -1 },
  { x: 960, y: 174, facing: -1 },
];

interface ShootoutCustomState {
  endingByFatality: boolean;
}

export const shootoutMinigame: MinigameDefinition = {
  id: 'shootout',

  setupRound(ctx: MinigameContext): void {
    ctx.players.forEach((player, index) => {
      const spawn = SHOOTOUT_SPAWNS[index % SHOOTOUT_SPAWNS.length];
      player.x = spawn.x;
      player.y = spawn.y;
      player.facing = spawn.facing;
      player.aimAngle = spawn.facing === 1 ? 0 : Math.PI;
      player.hasGun = true;
      player.hp = SHOOTOUT_MAX_HP;
      player.maxHp = SHOOTOUT_MAX_HP;
      player.tripleShotLeftMs = 0;
    });

    ctx.state.obstacles = createShootoutObstacles();
    ctx.state.saws = [];
    ctx.state.bullets = [];
    ctx.state.bonuses = [];
    ctx.state.sawGenerator = null;
    ctx.state.bonusPad = {
      x: ARENA_CENTER.x,
      y: ARENA_CENTER.y,
      nextSpawnInMs: SHOOTOUT_BONUS_INTERVAL_MS,
      intervalMs: SHOOTOUT_BONUS_INTERVAL_MS,
    };

    const custom: ShootoutCustomState = {
      endingByFatality: false,
    };
    ctx.custom = custom as unknown as Record<string, unknown>;
  },

  handleAction(
    ctx: MinigameContext,
    player: InternalPlayerState,
    action: PlayerActionPayload
  ): void {
    if (action.kind === 'shoot') {
      tryShootWeapon(ctx, player, action.aimAngle);
    } else if (action.kind === 'dash') {
      tryTriggerDash(ctx, player);
    }
  },

  stepRound(ctx: MinigameContext, dt: number) {
    const custom = ctx.custom as unknown as ShootoutCustomState;

    stepPlayersMovementAndDash(ctx, dt);

    stepBulletsAndHits(ctx, dt, (bullet, target, hitX, hitY) => {
      target.hp = Math.max(0, target.hp - 1);

      const speed = Math.hypot(bullet.vx, bullet.vy) || 1;
      target.knockbackVx += (bullet.vx / speed) * SHOOTOUT_HIT_KNOCKBACK;
      target.knockbackVy += (bullet.vy / speed) * SHOOTOUT_HIT_KNOCKBACK;

      const shooter = ctx.players.find((p) => p.id === bullet.ownerId);
      if (shooter) {
        shooter.damageDealt += 1;
      }

      if (target.hp <= 0) {
        if (shooter && shooter.id !== target.id) {
          shooter.kills += 1;
        }
        ctx.eliminatePlayer(target, bullet.ownerId, 'K.O.!');

        const aliveLeft = ctx.players.filter((p) => p.alive).length;
        if (aliveLeft <= 1 && !custom.endingByFatality) {
          custom.endingByFatality = true;
          ctx.triggerSlowMo(SHOOTOUT_FATALITY_SLOWMO_MS);
          ctx.triggerBanner('FATALITY!', BRAND_PALETTE.magenta, 1600);
          ctx.emitEvent({
            type: 'fatality',
            x: hitX,
            y: hitY,
            color: BRAND_PALETTE.magenta,
            text: 'FINISH HIM!',
            playerId: bullet.ownerId,
            targetId: target.id,
          });
        }
      }
    });

    const pad = ctx.state.bonusPad;
    if (pad && ctx.state.bonuses.length === 0) {
      pad.nextSpawnInMs -= dt * 1000;
      if (pad.nextSpawnInMs <= 0) {
        const bonus: BonusEntity = {
          id: ctx.nextEntityId('bon'),
          kind: 'triple_shot',
          x: pad.x,
          y: pad.y,
          radius: SHOOTOUT_BONUS_RADIUS,
        };
        ctx.state.bonuses.push(bonus);
        pad.nextSpawnInMs = SHOOTOUT_BONUS_INTERVAL_MS;

        ctx.emitEvent({
          type: 'bonus_spawn',
          x: bonus.x,
          y: bonus.y,
          color: BRAND_PALETTE.magenta,
          text: 'ТРОЙНОЙ ВЫСТРЕЛ!',
        });
      }
    }

    for (let i = ctx.state.bonuses.length - 1; i >= 0; i -= 1) {
      const bonus = ctx.state.bonuses[i];
      for (const player of ctx.players) {
        if (!player.alive) continue;
        const dx = player.x - bonus.x;
        const dy = player.y - bonus.y;
        const pickupDist = 30 + bonus.radius;
        if (dx * dx + dy * dy <= pickupDist * pickupDist) {
          player.tripleShotLeftMs = SHOOTOUT_TRIPLE_SHOT_DURATION_MS;
          ctx.emitEvent({
            type: 'bonus_pickup',
            x: bonus.x,
            y: bonus.y,
            color: BRAND_PALETTE.magenta,
            playerId: player.id,
            text: '3X ОГОНЬ!',
          });
          ctx.state.bonuses.splice(i, 1);
          break;
        }
      }
    }

    // Даем доиграть slow-mo после финального попадания
    const aliveCount = ctx.players.filter((p) => p.alive).length;
    if (aliveCount <= 1 && ctx.state.slowMoLeftMs <= 0) {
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
      if (a.alive && b.alive) {
        if (b.kills !== a.kills) return b.kills - a.kills;
        if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
      } else {
        if (b.eliminatedOrder !== a.eliminatedOrder) {
          return b.eliminatedOrder - a.eliminatedOrder;
        }
        if (b.kills !== a.kills) return b.kills - a.kills;
      }
      return a.nickname.localeCompare(b.nickname, 'ru');
    });

    return sorted.map((p) => ({
      playerId: p.id,
      tieGroupKey: p.alive
        ? `alive-${p.kills}-${p.damageDealt}`
        : `dead-${p.eliminatedOrder}-${p.kills}`,
      statLabel: p.alive
        ? `Выжил • ${p.kills} фраг.`
        : `Выбыл • ${p.kills} фраг.`,
    }));
  },
};
