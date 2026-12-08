import {
  ARENA_BOUNDS,
  DASH_COOLDOWN_MS,
  DASH_DURATION_MS,
  DASH_SPEED,
  KNOCKBACK_DAMPING_PER_SEC,
  PLAYER_MOVE_SPEED,
  PLAYER_RADIUS,
  PUSH_KNOCKBACK_SPEED,
  SHOOTOUT_BULLET_RADIUS,
  SHOOTOUT_BULLET_SPEED,
  SHOOTOUT_FIRE_COOLDOWN_MS,
  SHOOTOUT_TRIPLE_SHOT_SPREAD_RAD,
} from '../../shared/constants';
import {
  clamp,
  raycastObstacles,
  resolveCircleObstacles,
  segmentIntersectsCircle,
  segmentIntersectsRect,
} from '../../shared/physics';
import type { BulletEntity, PlayerInputPayload } from '../../shared/types';
import type { InternalPlayerState, MinigameContext } from './types';

export const DEFAULT_PLAYER_INPUT: PlayerInputPayload = {
  up: false,
  down: false,
  left: false,
  right: false,
};

export function tryTriggerDash(
  ctx: MinigameContext,
  player: InternalPlayerState
): boolean {
  if (!player.alive || player.dashCooldownLeftMs > 0 || player.dashTimeLeftMs > 0) {
    return false;
  }

  const input = ctx.inputs.get(player.id) ?? DEFAULT_PLAYER_INPUT;
  let dirX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let dirY = (input.down ? 1 : 0) - (input.up ? 1 : 0);

  if (dirX === 0 && dirY === 0) {
    dirX = player.facing;
    dirY = 0;
  } else {
    const len = Math.hypot(dirX, dirY);
    dirX /= len;
    dirY /= len;
  }

  player.dashDirX = dirX;
  player.dashDirY = dirY;
  player.dashTimeLeftMs = DASH_DURATION_MS;
  player.dashCooldownLeftMs = DASH_COOLDOWN_MS;
  player.isDashing = true;
  player.dashHitIds.clear();

  if (dirX > 0.05) player.facing = 1;
  else if (dirX < -0.05) player.facing = -1;

  ctx.emitEvent({
    type: 'dash',
    x: player.x,
    y: player.y,
    color: player.auraColor,
    playerId: player.id,
    angle: Math.atan2(dirY, dirX),
  });

  return true;
}

export function stepPlayersMovementAndDash(
  ctx: MinigameContext,
  dt: number,
  onPushHit?: (attacker: InternalPlayerState, victim: InternalPlayerState) => void
): void {
  const players = ctx.players;

  for (const player of players) {
    if (!player.alive) {
      player.vx = 0;
      player.vy = 0;
      player.isMoving = false;
      player.isDashing = false;
      continue;
    }

    player.survivalMs += dt * 1000;
    player.dashCooldownLeftMs = Math.max(0, player.dashCooldownLeftMs - dt * 1000);
    player.shootCooldownLeftMs = Math.max(0, player.shootCooldownLeftMs - dt * 1000);
    player.tripleShotLeftMs = Math.max(0, player.tripleShotLeftMs - dt * 1000);

    const input = ctx.inputs.get(player.id) ?? DEFAULT_PLAYER_INPUT;
    if (typeof input.aimAngle === 'number' && Number.isFinite(input.aimAngle)) {
      player.aimAngle = input.aimAngle;
    }

    let vx = 0;
    let vy = 0;

    if (player.dashTimeLeftMs > 0) {
      player.dashTimeLeftMs = Math.max(0, player.dashTimeLeftMs - dt * 1000);
      player.isDashing = player.dashTimeLeftMs > 0;
      vx = player.dashDirX * DASH_SPEED + player.knockbackVx * 0.35;
      vy = player.dashDirY * DASH_SPEED + player.knockbackVy * 0.35;
    } else {
      player.isDashing = false;
      let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      if (dx !== 0 && dy !== 0) {
        dx *= Math.SQRT1_2;
        dy *= Math.SQRT1_2;
      }
      vx = dx * PLAYER_MOVE_SPEED + player.knockbackVx;
      vy = dy * PLAYER_MOVE_SPEED + player.knockbackVy;

      if (player.hasGun) {
        player.facing = Math.cos(player.aimAngle) >= 0 ? 1 : -1;
      } else if (dx > 0.01) {
        player.facing = 1;
      } else if (dx < -0.01) {
        player.facing = -1;
      }
    }

    const damping = Math.exp(-KNOCKBACK_DAMPING_PER_SEC * dt);
    player.knockbackVx *= damping;
    player.knockbackVy *= damping;
    if (Math.hypot(player.knockbackVx, player.knockbackVy) < 6) {
      player.knockbackVx = 0;
      player.knockbackVy = 0;
    }

    player.vx = vx;
    player.vy = vy;

    const resolved = resolveCircleObstacles(
      player.x + vx * dt,
      player.y + vy * dt,
      PLAYER_RADIUS,
      ctx.state.obstacles,
      ARENA_BOUNDS
    );
    player.x = resolved.x;
    player.y = resolved.y;
    player.isMoving = Math.hypot(vx, vy) > 8;
  }

  const minDist = PLAYER_RADIUS * 2;
  const dashReach = minDist + 10;

  for (let i = 0; i < players.length; i += 1) {
    const a = players[i];
    if (!a.alive) continue;

    for (let j = i + 1; j < players.length; j += 1) {
      const b = players[j];
      if (!b.alive) continue;

      const diffX = b.x - a.x;
      const diffY = b.y - a.y;
      const distSq = diffX * diffX + diffY * diffY;

      if (distSq < dashReach * dashReach) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 0.001 ? diffX / dist : 1;
        const ny = dist > 0.001 ? diffY / dist : 0;

        if (a.isDashing && !a.dashHitIds.has(b.id)) {
          applyDashPush(ctx, a, b, nx, ny);
          onPushHit?.(a, b);
        }
        if (b.isDashing && !b.dashHitIds.has(a.id)) {
          applyDashPush(ctx, b, a, -nx, -ny);
          onPushHit?.(b, a);
        }

        if (dist < minDist) {
          const overlap = (minDist - dist) * 0.5;
          const posA = resolveCircleObstacles(
            a.x - nx * overlap,
            a.y - ny * overlap,
            PLAYER_RADIUS,
            ctx.state.obstacles,
            ARENA_BOUNDS
          );
          const posB = resolveCircleObstacles(
            b.x + nx * overlap,
            b.y + ny * overlap,
            PLAYER_RADIUS,
            ctx.state.obstacles,
            ARENA_BOUNDS
          );
          a.x = posA.x;
          a.y = posA.y;
          b.x = posB.x;
          b.y = posB.y;
        }
      }
    }
  }
}

function applyDashPush(
  ctx: MinigameContext,
  attacker: InternalPlayerState,
  victim: InternalPlayerState,
  nx: number,
  ny: number
): void {
  attacker.dashHitIds.add(victim.id);
  attacker.pushes += 1;
  attacker.dashTimeLeftMs = Math.min(attacker.dashTimeLeftMs, 35);

  const pushDirX = nx * 0.75 + attacker.dashDirX * 0.25;
  const pushDirY = ny * 0.75 + attacker.dashDirY * 0.25;
  const len = Math.hypot(pushDirX, pushDirY) || 1;

  victim.knockbackVx = (pushDirX / len) * PUSH_KNOCKBACK_SPEED;
  victim.knockbackVy = (pushDirY / len) * PUSH_KNOCKBACK_SPEED;
  victim.lastPushedBy = attacker.id;
  victim.lastPushedAtMs = ctx.nowMs;

  ctx.emitEvent({
    type: 'push',
    x: (attacker.x + victim.x) / 2,
    y: (attacker.y + victim.y) / 2,
    color: attacker.auraColor,
    playerId: attacker.id,
    targetId: victim.id,
    text: 'ТОЛЧОК!',
  });
}

export function tryShootWeapon(
  ctx: MinigameContext,
  player: InternalPlayerState,
  aimAngleOverride?: number,
  fireCooldownMs: number = SHOOTOUT_FIRE_COOLDOWN_MS
): boolean {
  if (!player.alive || !player.hasGun || player.shootCooldownLeftMs > 0) {
    return false;
  }

  if (typeof aimAngleOverride === 'number' && Number.isFinite(aimAngleOverride)) {
    player.aimAngle = aimAngleOverride;
  }

  player.facing = Math.cos(player.aimAngle) >= 0 ? 1 : -1;
  player.shootCooldownLeftMs = fireCooldownMs;

  const angles =
    player.tripleShotLeftMs > 0
      ? [
          player.aimAngle - SHOOTOUT_TRIPLE_SHOT_SPREAD_RAD,
          player.aimAngle,
          player.aimAngle + SHOOTOUT_TRIPLE_SHOT_SPREAD_RAD,
        ]
      : [player.aimAngle];

  const muzzleDist = PLAYER_RADIUS + 8;

  for (const angle of angles) {
    // Не даем пуле заспавниться внутри или за близким препятствием
    const ray = raycastObstacles(
      player.x,
      player.y,
      angle,
      muzzleDist,
      ctx.state.obstacles,
      ARENA_BOUNDS,
      SHOOTOUT_BULLET_RADIUS
    );

    if (ray.dist < muzzleDist - 2) {
      ctx.emitEvent({
        type: 'bullet_wall',
        x: ray.hitX,
        y: ray.hitY,
        color: player.auraColor,
        playerId: player.id,
      });
      continue;
    }

    const bullet: BulletEntity = {
      id: ctx.nextEntityId('bul'),
      ownerId: player.id,
      x: player.x + Math.cos(angle) * muzzleDist,
      y: player.y + Math.sin(angle) * muzzleDist,
      vx: Math.cos(angle) * SHOOTOUT_BULLET_SPEED,
      vy: Math.sin(angle) * SHOOTOUT_BULLET_SPEED,
      radius: SHOOTOUT_BULLET_RADIUS,
      color: player.tripleShotLeftMs > 0 ? '#FF00E5' : player.auraColor,
    };
    ctx.state.bullets.push(bullet);
  }

  ctx.emitEvent({
    type: 'shoot',
    x: player.x + Math.cos(player.aimAngle) * muzzleDist,
    y: player.y + Math.sin(player.aimAngle) * muzzleDist,
    color: player.auraColor,
    playerId: player.id,
    angle: player.aimAngle,
  });

  return true;
}

export function stepBulletsAndHits(
  ctx: MinigameContext,
  dt: number,
  onPlayerHit: (
    bullet: BulletEntity,
    target: InternalPlayerState,
    hitX: number,
    hitY: number
  ) => void
): void {
  const bullets = ctx.state.bullets;

  for (let i = bullets.length - 1; i >= 0; i -= 1) {
    const bullet = bullets[i];
    const x1 = bullet.x;
    const y1 = bullet.y;
    const x2 = x1 + bullet.vx * dt;
    const y2 = y1 + bullet.vy * dt;

    let bestWallT = 2;

    const dx = x2 - x1;
    const dy = y2 - y1;
    if (Math.abs(dx) > 1e-6) {
      const tLeft = (ARENA_BOUNDS.left + bullet.radius - x1) / dx;
      const tRight = (ARENA_BOUNDS.right - bullet.radius - x1) / dx;
      if (tLeft >= 0 && tLeft <= 1 && tLeft < bestWallT) bestWallT = tLeft;
      if (tRight >= 0 && tRight <= 1 && tRight < bestWallT) bestWallT = tRight;
    }
    if (Math.abs(dy) > 1e-6) {
      const tTop = (ARENA_BOUNDS.top + bullet.radius - y1) / dy;
      const tBottom = (ARENA_BOUNDS.bottom - bullet.radius - y1) / dy;
      if (tTop >= 0 && tTop <= 1 && tTop < bestWallT) bestWallT = tTop;
      if (tBottom >= 0 && tBottom <= 1 && tBottom < bestWallT) bestWallT = tBottom;
    }

    for (const obs of ctx.state.obstacles) {
      const t = segmentIntersectsRect(
        x1,
        y1,
        x2,
        y2,
        obs.x,
        obs.y,
        obs.w,
        obs.h,
        bullet.radius
      );
      if (t !== null && t < bestWallT) {
        bestWallT = t;
      }
    }

    let bestTarget: InternalPlayerState | null = null;
    let bestTargetT = bestWallT;
    const hitRadius = PLAYER_RADIUS - 3 + bullet.radius;

    for (const candidate of ctx.players) {
      if (!candidate.alive || candidate.id === bullet.ownerId) {
        continue;
      }
      const t = segmentIntersectsCircle(
        x1,
        y1,
        x2,
        y2,
        candidate.x,
        candidate.y,
        hitRadius
      );
      if (t !== null && t < bestTargetT) {
        bestTargetT = t;
        bestTarget = candidate;
      }
    }

    if (bestTarget) {
      const hitX = clamp(x1 + dx * bestTargetT, ARENA_BOUNDS.left, ARENA_BOUNDS.right);
      const hitY = clamp(y1 + dy * bestTargetT, ARENA_BOUNDS.top, ARENA_BOUNDS.bottom);
      bullets.splice(i, 1);
      onPlayerHit(bullet, bestTarget, hitX, hitY);
      continue;
    }

    if (bestWallT <= 1) {
      const hitX = clamp(x1 + dx * bestWallT, ARENA_BOUNDS.left, ARENA_BOUNDS.right);
      const hitY = clamp(y1 + dy * bestWallT, ARENA_BOUNDS.top, ARENA_BOUNDS.bottom);
      bullets.splice(i, 1);
      ctx.emitEvent({
        type: 'bullet_wall',
        x: hitX,
        y: hitY,
        color: bullet.color,
        playerId: bullet.ownerId,
      });
      continue;
    }

    bullet.x = x2;
    bullet.y = y2;
  }
}
