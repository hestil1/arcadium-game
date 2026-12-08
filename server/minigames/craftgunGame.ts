import {
  ARENA_BOUNDS,
  ARENA_CENTER,
  BRAND_PALETTE,
  CRAFTGUN_DROP_LOCK_MS,
  CRAFTGUN_FIRE_COOLDOWN_MS,
  CRAFTGUN_MAX_HP,
  CRAFTGUN_PART_RADIUS,
  CRAFTGUN_WORKBENCH_RADIUS,
  PLAYER_RADIUS,
  SHOOTOUT_FATALITY_SLOWMO_MS,
  SHOOTOUT_HIT_KNOCKBACK,
} from '../../shared/constants';
import { clamp, resolveCircleObstacles } from '../../shared/physics';
import type {
  ArenaObstacle,
  CraftPartEntity,
  CraftPartType,
  CraftWorkbenchState,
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

const PART_TYPES: readonly CraftPartType[] = ['spring', 'screwdriver', 'tape'];

const PART_LABELS: Record<CraftPartType, string> = {
  spring: 'ПРУЖИНА',
  screwdriver: 'ОТВЁРТКА',
  tape: 'СКОТЧ',
};

interface WorkbenchSlot {
  wbX: number;
  wbY: number;
  spawnX: number;
  spawnY: number;
  facing: 1 | -1;
}

const WORKBENCH_SLOTS: readonly WorkbenchSlot[] = [
  { wbX: 158, wbY: 204, spawnX: 248, spawnY: 248, facing: 1 },
  { wbX: 1122, wbY: 580, spawnX: 1032, spawnY: 536, facing: -1 },
  { wbX: 1122, wbY: 204, spawnX: 1032, spawnY: 248, facing: -1 },
  { wbX: 158, wbY: 580, spawnX: 248, spawnY: 536, facing: 1 },
  { wbX: 640, wbY: 592, spawnX: 640, spawnY: 506, facing: 1 },
];

function createCraftgunObstacles(): ArenaObstacle[] {
  return [
    {
      id: 'cg-crate-left',
      x: 356,
      y: ARENA_CENTER.y - 28,
      w: 56,
      h: 56,
      style: 'crate',
      decal: 'СТО',
    },
    {
      id: 'cg-crate-right',
      x: 868,
      y: ARENA_CENTER.y - 28,
      w: 56,
      h: 56,
      style: 'crate',
      decal: 'СТО',
    },
    {
      id: 'cg-wall-top',
      x: ARENA_CENTER.x - 42,
      y: 202,
      w: 84,
      h: 32,
      style: 'wall',
      decal: 'БРАТ',
    },
  ];
}

interface CraftgunCustomState {
  endingByFatality: boolean;
  lastKnownCarried: Map<string, CraftPartType | null>;
  lastKnownPos: Map<string, { x: number; y: number }>;
  pickupBlockedUntilMs: Map<string, number>;
}

function getCustom(ctx: MinigameContext): CraftgunCustomState {
  return ctx.custom as unknown as CraftgunCustomState;
}

function countInstalledParts(parts: Record<CraftPartType, boolean>): number {
  return (parts.spring ? 1 : 0) + (parts.screwdriver ? 1 : 0) + (parts.tape ? 1 : 0);
}

function dropPartToFloor(
  ctx: MinigameContext,
  partType: CraftPartType,
  rawX: number,
  rawY: number,
  lockPlayerId: string | null,
  lockDurationMs: number
): CraftPartEntity {
  const safePos = resolveCircleObstacles(
    rawX,
    rawY,
    CRAFTGUN_PART_RADIUS + 4,
    ctx.state.obstacles,
    ARENA_BOUNDS
  );
  const part: CraftPartEntity = {
    id: ctx.nextEntityId('part'),
    type: partType,
    x: safePos.x,
    y: safePos.y,
    pickupLockPlayerId: lockPlayerId,
    pickupLockLeftMs: lockDurationMs,
  };
  ctx.state.craftParts.push(part);
  return part;
}

function pickPartSpawnPoint(
  obstacles: readonly ArenaObstacle[],
  workbenches: readonly CraftWorkbenchState[],
  players: readonly InternalPlayerState[],
  existingParts: readonly CraftPartEntity[]
): { x: number; y: number } {
  const minX = 275;
  const maxX = 1005;
  const minY = 205;
  const maxY = 565;

  for (let attempt = 0; attempt < 160; attempt += 1) {
    const x = minX + Math.random() * (maxX - minX);
    const y = minY + Math.random() * (maxY - minY);

    let blocked = false;
    for (const obs of obstacles) {
      if (
        x >= obs.x - 36 &&
        x <= obs.x + obs.w + 36 &&
        y >= obs.y - 36 &&
        y <= obs.y + obs.h + 36
      ) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    for (const wb of workbenches) {
      if (Math.hypot(x - wb.x, y - wb.y) < 110) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    for (const p of players) {
      if (Math.hypot(x - p.x, y - p.y) < 88) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    for (const existing of existingParts) {
      if (Math.hypot(x - existing.x, y - existing.y) < 56) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      return { x: Math.round(x), y: Math.round(y) };
    }
  }

  return resolveCircleObstacles(
    ARENA_CENTER.x + (Math.random() - 0.5) * 260,
    ARENA_CENTER.y + (Math.random() - 0.5) * 180,
    CRAFTGUN_PART_RADIUS + 4,
    obstacles,
    ARENA_BOUNDS
  );
}

export const craftgunMinigame: MinigameDefinition = {
  id: 'craftgun',

  setupRound(ctx: MinigameContext): void {
    const obstacles = createCraftgunObstacles();
    const workbenches: CraftWorkbenchState[] = [];

    ctx.players.forEach((player, index) => {
      const slot = WORKBENCH_SLOTS[index % WORKBENCH_SLOTS.length];
      player.x = slot.spawnX;
      player.y = slot.spawnY;
      player.facing = slot.facing;
      player.aimAngle = slot.facing === 1 ? 0 : Math.PI;
      player.hasGun = false;
      player.hp = CRAFTGUN_MAX_HP;
      player.maxHp = CRAFTGUN_MAX_HP;
      player.carryingPart = null;
      player.craftedCount = 0;

      workbenches.push({
        playerId: player.id,
        nickname: player.nickname,
        auraColor: player.auraColor,
        x: slot.wbX,
        y: slot.wbY,
        parts: {
          spring: false,
          screwdriver: false,
          tape: false,
        },
        completed: false,
      });
    });

    const craftParts: CraftPartEntity[] = [];
    const playerCount = ctx.players.length;

    for (const partType of PART_TYPES) {
      for (let i = 0; i < playerCount; i += 1) {
        const pos = pickPartSpawnPoint(obstacles, workbenches, ctx.players, craftParts);
        craftParts.push({
          id: ctx.nextEntityId('part'),
          type: partType,
          x: pos.x,
          y: pos.y,
          pickupLockPlayerId: null,
          pickupLockLeftMs: 0,
        });
      }
    }

    ctx.state.obstacles = obstacles;
    ctx.state.saws = [];
    ctx.state.bullets = [];
    ctx.state.bonuses = [];
    ctx.state.sawGenerator = null;
    ctx.state.bonusPad = null;
    ctx.state.workbenches = workbenches;
    ctx.state.craftParts = craftParts;

    const lastKnownCarried = new Map<string, CraftPartType | null>();
    const lastKnownPos = new Map<string, { x: number; y: number }>();
    for (const p of ctx.players) {
      lastKnownCarried.set(p.id, null);
      lastKnownPos.set(p.id, { x: p.x, y: p.y });
    }

    const custom: CraftgunCustomState = {
      endingByFatality: false,
      lastKnownCarried,
      lastKnownPos,
      pickupBlockedUntilMs: new Map<string, number>(),
    };
    ctx.custom = custom as unknown as Record<string, unknown>;
  },

  handleAction(
    ctx: MinigameContext,
    player: InternalPlayerState,
    action: PlayerActionPayload
  ): void {
    if (action.kind === 'shoot') {
      tryShootWeapon(ctx, player, action.aimAngle, CRAFTGUN_FIRE_COOLDOWN_MS);
    } else if (action.kind === 'dash' || action.kind === 'context') {
      tryTriggerDash(ctx, player);
    }
  },

  stepRound(ctx: MinigameContext, dt: number) {
    const custom = getCustom(ctx);

    // Возвращаем деталь на пол и удаляем верстак при дисконнекте игрока
    const activeIds = new Set(ctx.players.map((p) => p.id));
    for (const [prevId, carried] of custom.lastKnownCarried.entries()) {
      if (!activeIds.has(prevId)) {
        if (carried) {
          const pos = custom.lastKnownPos.get(prevId) ?? ARENA_CENTER;
          dropPartToFloor(ctx, carried, pos.x, pos.y, null, 0);
        }
        custom.lastKnownCarried.delete(prevId);
        custom.lastKnownPos.delete(prevId);
      }
    }
    ctx.state.workbenches = ctx.state.workbenches.filter((wb) => activeIds.has(wb.playerId));

    for (const part of ctx.state.craftParts) {
      if (part.pickupLockLeftMs > 0) {
        part.pickupLockLeftMs = Math.max(0, part.pickupLockLeftMs - dt * 1000);
        if (part.pickupLockLeftMs <= 0) {
          part.pickupLockPlayerId = null;
        }
      }
    }

    stepPlayersMovementAndDash(ctx, dt, (attacker, victim) => {
      custom.pickupBlockedUntilMs.set(victim.id, ctx.nowMs + CRAFTGUN_DROP_LOCK_MS);
      if (!victim.carryingPart) return;
      const droppedType = victim.carryingPart;
      victim.carryingPart = null;

      const angleToCenter = Math.atan2(ARENA_CENTER.y - victim.y, ARENA_CENTER.x - victim.x);
      const dropX = clamp(
        victim.x + Math.cos(angleToCenter + Math.PI * 0.35) * 44,
        ARENA_BOUNDS.left + 28,
        ARENA_BOUNDS.right - 28
      );
      const dropY = clamp(
        victim.y + Math.sin(angleToCenter + Math.PI * 0.35) * 44,
        ARENA_BOUNDS.top + 28,
        ARENA_BOUNDS.bottom - 28
      );

      dropPartToFloor(ctx, droppedType, dropX, dropY, victim.id, CRAFTGUN_DROP_LOCK_MS);
      ctx.emitEvent({
        type: 'part_drop',
        x: victim.x,
        y: victim.y,
        color: attacker.auraColor,
        playerId: attacker.id,
        targetId: victim.id,
        partType: droppedType,
        text: 'ВЫБИТО!',
      });
    });

    const pickupDistSq = (PLAYER_RADIUS + CRAFTGUN_PART_RADIUS + 4) ** 2;
    const depositDistSq = (PLAYER_RADIUS + CRAFTGUN_WORKBENCH_RADIUS - 10) ** 2;

    for (const player of ctx.players) {
      if (!player.alive) continue;
      const wb = ctx.state.workbenches.find((w) => w.playerId === player.id);
      if (!wb) continue;

      if (player.carryingPart) {
        const dx = player.x - wb.x;
        const dy = player.y - wb.y;
        if (dx * dx + dy * dy <= depositDistSq) {
          const partType = player.carryingPart;
          if (!wb.parts[partType]) {
            wb.parts[partType] = true;
            player.carryingPart = null;
            player.craftedCount = countInstalledParts(wb.parts);

            ctx.emitEvent({
              type: 'part_deposit',
              x: wb.x,
              y: wb.y,
              color: player.auraColor,
              playerId: player.id,
              partType,
              text: `${PART_LABELS[partType]} ✓`,
            });

            if (player.craftedCount === 3 && !wb.completed) {
              wb.completed = true;
              player.hasGun = true;
              ctx.triggerBanner('САМОСТРЕЛ ГОТОВ! В ЧЁМ СИЛА?', BRAND_PALETTE.yellow, 2600);
              ctx.emitEvent({
                type: 'craft_complete',
                x: wb.x,
                y: wb.y,
                color: player.auraColor,
                playerId: player.id,
                text: 'В ЧЁМ СИЛА?',
              });
            }
          }
        }
      }

      const blockedUntil = custom.pickupBlockedUntilMs.get(player.id) ?? 0;
      if (
        !player.hasGun &&
        !wb.completed &&
        player.carryingPart === null &&
        ctx.nowMs >= blockedUntil
      ) {
        let bestIdx = -1;
        let bestDistSq = pickupDistSq;
        for (let i = 0; i < ctx.state.craftParts.length; i += 1) {
          const part = ctx.state.craftParts[i];
          if (part.pickupLockLeftMs > 0 && part.pickupLockPlayerId === player.id) {
            continue;
          }
          if (wb.parts[part.type]) {
            continue;
          }
          const dx = player.x - part.x;
          const dy = player.y - part.y;
          const dSq = dx * dx + dy * dy;
          if (dSq <= bestDistSq) {
            bestDistSq = dSq;
            bestIdx = i;
          }
        }
        if (bestIdx !== -1) {
          const [picked] = ctx.state.craftParts.splice(bestIdx, 1);
          player.carryingPart = picked.type;
          ctx.emitEvent({
            type: 'part_pickup',
            x: picked.x,
            y: picked.y,
            color: player.auraColor,
            playerId: player.id,
            partType: picked.type,
            text: PART_LABELS[picked.type],
          });
        }
      }
    }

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
        if (target.carryingPart) {
          const droppedType = target.carryingPart;
          target.carryingPart = null;
          dropPartToFloor(ctx, droppedType, target.x, target.y, null, 0);
        }

        if (shooter && shooter.id !== target.id) {
          shooter.kills += 1;
        }
        ctx.eliminatePlayer(target, bullet.ownerId, 'K.O.!');

        const aliveLeft = ctx.players.filter((p) => p.alive).length;
        if (aliveLeft <= 1 && !custom.endingByFatality) {
          custom.endingByFatality = true;
          ctx.triggerSlowMo(SHOOTOUT_FATALITY_SLOWMO_MS);
          ctx.triggerBanner('СИЛА В ПРАВДЕ!', BRAND_PALETTE.yellow, 1800);
          ctx.emitEvent({
            type: 'easter_egg',
            x: hitX,
            y: hitY,
            color: BRAND_PALETTE.yellow,
            text: 'СИЛА В ПРАВДЕ!',
            playerId: bullet.ownerId,
            targetId: target.id,
          });
        }
      } else {
        ctx.emitEvent({
          type: 'damage',
          x: hitX,
          y: hitY,
          color: BRAND_PALETTE.danger,
          playerId: target.id,
          text: '-1 HP',
        });
      }
    });

    for (const p of ctx.players) {
      custom.lastKnownCarried.set(p.id, p.alive ? p.carryingPart : null);
      custom.lastKnownPos.set(p.id, { x: p.x, y: p.y });
    }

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
        if (b.craftedCount !== a.craftedCount) return b.craftedCount - a.craftedCount;
        if (b.hp !== a.hp) return b.hp - a.hp;
        if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
        if (b.pushes !== a.pushes) return b.pushes - a.pushes;
      } else {
        if (b.eliminatedOrder !== a.eliminatedOrder) {
          return b.eliminatedOrder - a.eliminatedOrder;
        }
        if (b.kills !== a.kills) return b.kills - a.kills;
        if (b.craftedCount !== a.craftedCount) return b.craftedCount - a.craftedCount;
      }
      return a.nickname.localeCompare(b.nickname, 'ru');
    });

    return sorted.map((p) => ({
      playerId: p.id,
      tieGroupKey: p.alive
        ? `alive-${p.kills}-${p.craftedCount}-${p.hp}-${p.damageDealt}`
        : `dead-${p.eliminatedOrder}-${p.kills}-${p.craftedCount}`,
      statLabel: p.hasGun
        ? `Самострел • ${p.kills} фраг.`
        : `${p.craftedCount}/3 дет. • ${p.kills} фраг.`,
    }));
  },
};
