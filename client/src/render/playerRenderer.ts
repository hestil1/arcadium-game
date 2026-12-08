import { ARENA_BOUNDS, BRAND_PALETTE, PLAYER_RADIUS } from '../../../shared/constants';
import { raycastObstacles } from '../../../shared/physics';
import type { ArkavrikSkinId, MatchState, PlayerMatchState } from '../../../shared/types';
import { roundRectPath } from './canvasUtils';
import { drawPartIcon } from './minigameRenderer';
import {
  CRAFT_PART_COLORS,
  CRAFT_PART_SHORT,
  SPRITE_DRAW_SIZE,
  type SpriteAsset,
  type VisualPlayer,
} from './types';

export function upsertVisualPlayer(
  visualPlayers: Map<string, VisualPlayer>,
  serverPlayer: PlayerMatchState,
  snapPosition: boolean
): void {
  const existing = visualPlayers.get(serverPlayer.id);
  if (!existing) {
    visualPlayers.set(serverPlayer.id, {
      id: serverPlayer.id,
      nickname: serverPlayer.nickname,
      skin: serverPlayer.skin,
      auraColor: serverPlayer.auraColor,
      renderX: serverPlayer.x,
      renderY: serverPlayer.y,
      targetX: serverPlayer.x,
      targetY: serverPlayer.y,
      facing: serverPlayer.facing,
      isMoving: serverPlayer.isMoving,
      alive: serverPlayer.alive,
      hp: serverPlayer.hp,
      maxHp: serverPlayer.maxHp,
      hasGun: serverPlayer.hasGun,
      aimAngle: serverPlayer.aimAngle,
      tripleShotLeftMs: serverPlayer.tripleShotLeftMs,
      dashCooldownLeftMs: serverPlayer.dashCooldownLeftMs,
      dashCooldownTotalMs: serverPlayer.dashCooldownTotalMs,
      isDashing: serverPlayer.isDashing,
      carryingPart: serverPlayer.carryingPart,
      craftedCount: serverPlayer.craftedCount,
      seatedChairId: serverPlayer.seatedChairId,
      roundSubWins: serverPlayer.roundSubWins,
      alarmLocked: serverPlayer.alarmLocked,
      tournamentScore: serverPlayer.tournamentScore,
      walkPhase: Math.random() * Math.PI * 2,
      idlePhase: Math.random() * Math.PI * 2,
      squashX: 1,
      squashY: 1,
      flashAlpha: 0,
      dashTrail: [],
      dashTrailTimer: 0,
    });
    return;
  }

  existing.nickname = serverPlayer.nickname;
  existing.skin = serverPlayer.skin;
  existing.auraColor = serverPlayer.auraColor;
  existing.targetX = serverPlayer.x;
  existing.targetY = serverPlayer.y;
  if (snapPosition) {
    existing.renderX = serverPlayer.x;
    existing.renderY = serverPlayer.y;
    existing.dashTrail.length = 0;
  }
  existing.facing = serverPlayer.facing;
  existing.isMoving = serverPlayer.isMoving;
  existing.alive = serverPlayer.alive;
  existing.hp = serverPlayer.hp;
  existing.maxHp = serverPlayer.maxHp;
  existing.hasGun = serverPlayer.hasGun;
  existing.aimAngle = serverPlayer.aimAngle;
  existing.tripleShotLeftMs = serverPlayer.tripleShotLeftMs;
  existing.dashCooldownLeftMs = serverPlayer.dashCooldownLeftMs;
  existing.dashCooldownTotalMs = serverPlayer.dashCooldownTotalMs;
  existing.isDashing = serverPlayer.isDashing;
  existing.carryingPart = serverPlayer.carryingPart;
  existing.craftedCount = serverPlayer.craftedCount;
  existing.seatedChairId = serverPlayer.seatedChairId;
  existing.roundSubWins = serverPlayer.roundSubWins;
  existing.alarmLocked = serverPlayer.alarmLocked;
  existing.tournamentScore = serverPlayer.tournamentScore;
}

export function drawLaserSights(
  ctx: CanvasRenderingContext2D,
  visualPlayers: ReadonlyMap<string, VisualPlayer>,
  match: MatchState,
  localPlayerId: string | null,
  localAimAngle: number | null
): void {
  if (match.roundPhase !== 'PLAYING') return;

  for (const player of visualPlayers.values()) {
    if (!player.alive || !player.hasGun) continue;

    const isLocal = player.id === localPlayerId;
    const angle = isLocal && localAimAngle !== null ? localAimAngle : player.aimAngle;

    const startDist = PLAYER_RADIUS + 10;
    const startX = player.renderX + Math.cos(angle) * startDist;
    const startY = player.renderY + Math.sin(angle) * startDist;
    const maxBeam = isLocal ? 980 : 260;

    const ray = raycastObstacles(
      player.renderX,
      player.renderY,
      angle,
      maxBeam,
      match.obstacles,
      ARENA_BOUNDS,
      4
    );

    if (ray.dist > startDist) {
      const beamColor =
        player.tripleShotLeftMs > 0 ? BRAND_PALETTE.magenta : player.auraColor;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = beamColor;
      ctx.lineWidth = isLocal ? 2.2 : 1.2;
      ctx.globalAlpha = isLocal ? 0.68 : 0.24;
      ctx.setLineDash(isLocal ? [9, 6] : [4, 8]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(ray.hitX, ray.hitY);
      ctx.stroke();
      ctx.setLineDash([]);

      if (isLocal) {
        ctx.fillStyle = beamColor;
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.arc(ray.hitX, ray.hitY, 8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.arc(ray.hitX, ray.hitY, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

export function drawPlayers(
  ctx: CanvasRenderingContext2D,
  visualPlayers: ReadonlyMap<string, VisualPlayer>,
  sprites: ReadonlyMap<ArkavrikSkinId, SpriteAsset>,
  match: MatchState | null,
  localPlayerId: string | null,
  localAimAngle: number | null,
  nowMs: number
): void {
  const sorted = Array.from(visualPlayers.values())
    .filter((p) => p.alive)
    .sort((a, b) => a.renderY - b.renderY);

  const isCraftgun = match?.minigameId === 'craftgun';
  const isBestOfTwoMode = Boolean(
    match?.chairsState?.bestOfTwoMode || match?.alarmState?.bestOfTwoMode
  );
  const targetWins = match?.chairsState?.targetWins ?? match?.alarmState?.targetWins ?? 2;

  for (const player of sorted) {
    const isLocal = player.id === localPlayerId;
    const pulse = 0.86 + Math.sin(nowMs * 0.006 + player.idlePhase) * 0.14;
    const isSeated = Boolean(player.seatedChairId);

    drawPlayerAura(ctx, player, isLocal, pulse, nowMs);

    const asset = sprites.get(player.skin);

    // Полупрозрачный шлейф из готового PNG-спрайта Аркаврика во время рывка
    if (asset && asset.status === 'ready' && player.dashTrail.length > 0) {
      for (const ghost of player.dashTrail) {
        if (ghost.alpha <= 0.03) continue;
        ctx.save();
        ctx.translate(ghost.x, ghost.y);
        ctx.scale(ghost.facing, 1);
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = ghost.alpha * 0.42;
        ctx.shadowColor = player.auraColor;
        ctx.shadowBlur = 12;
        ctx.drawImage(
          asset.image,
          -SPRITE_DRAW_SIZE / 2,
          -SPRITE_DRAW_SIZE * 0.56,
          SPRITE_DRAW_SIZE,
          SPRITE_DRAW_SIZE
        );
        ctx.restore();
      }
    }

    const bobY = isSeated
      ? Math.sin(nowMs * 0.01) * 2.5 - 5
      : player.isMoving
        ? -Math.abs(Math.sin(player.walkPhase)) * 7.5
        : Math.sin(player.idlePhase) * 1.4;
    const wobbleRot = isSeated
      ? 0
      : player.isDashing
        ? player.facing * 0.14
        : player.isMoving
          ? Math.sin(player.walkPhase) * 0.095
          : 0;
    const idleScaleY = player.isMoving ? 1 : 1 + Math.sin(player.idlePhase) * 0.028;
    const idleScaleX = player.isMoving ? 1 : 1 - Math.sin(player.idlePhase) * 0.018;

    const spriteFacing: 1 | -1 =
      player.hasGun && isLocal && localAimAngle !== null
        ? Math.cos(localAimAngle) >= 0
          ? 1
          : -1
        : player.facing;

    ctx.save();
    ctx.translate(player.renderX, player.renderY + bobY);
    ctx.rotate(wobbleRot);
    ctx.scale(
      spriteFacing * player.squashX * idleScaleX,
      player.squashY * idleScaleY
    );
    ctx.imageSmoothingEnabled = false;

    if (asset && asset.status === 'ready') {
      ctx.shadowColor =
        player.tripleShotLeftMs > 0 ? BRAND_PALETTE.magenta : player.auraColor;
      ctx.shadowBlur = isLocal || player.tripleShotLeftMs > 0 ? 20 : 12;
      ctx.drawImage(
        asset.image,
        -SPRITE_DRAW_SIZE / 2,
        -SPRITE_DRAW_SIZE * 0.56,
        SPRITE_DRAW_SIZE,
        SPRITE_DRAW_SIZE
      );

      if (player.flashAlpha > 0.02 && asset.flashCanvas) {
        ctx.globalAlpha = player.flashAlpha;
        ctx.drawImage(
          asset.flashCanvas,
          -SPRITE_DRAW_SIZE / 2,
          -SPRITE_DRAW_SIZE * 0.56,
          SPRITE_DRAW_SIZE,
          SPRITE_DRAW_SIZE
        );
      }
    } else if (asset && asset.status === 'error') {
      ctx.fillStyle = player.auraColor;
      ctx.fillRect(-24, -36, 48, 56);
    }
    ctx.restore();

    if (player.hasGun) {
      const gunAngle = isLocal && localAimAngle !== null ? localAimAngle : player.aimAngle;
      drawPlayerWeapon(ctx, player, gunAngle, bobY, isCraftgun);
    }

    drawPlayerOverhead(ctx, player, match, isLocal, isBestOfTwoMode, targetWins, bobY, nowMs);
    drawPlayerNickname(ctx, player, isLocal);
  }
}

function drawPlayerAura(
  ctx: CanvasRenderingContext2D,
  player: VisualPlayer,
  isLocal: boolean,
  pulse: number,
  nowMs: number
): void {
  ctx.save();
  const auraY = player.renderY + 26;
  const auraGrad = ctx.createRadialGradient(
    player.renderX,
    auraY,
    4,
    player.renderX,
    auraY,
    46 * pulse
  );
  auraGrad.addColorStop(0, player.auraColor);
  auraGrad.addColorStop(0.52, `${player.auraColor}58`);
  auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.ellipse(player.renderX, auraY, 46 * pulse, 18 * pulse, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = player.auraColor;
  ctx.lineWidth = isLocal ? 2.8 : 1.8;
  ctx.globalAlpha = isLocal ? 0.94 : 0.68;
  ctx.beginPath();
  ctx.ellipse(player.renderX, auraY, 31, 11.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Дополнительный пунктирный контур вокруг ауры локального игрока
  if (isLocal) {
    ctx.save();
    ctx.translate(player.renderX, auraY);
    ctx.scale(1, 0.37);
    ctx.rotate(nowMs * 0.0018);
    ctx.strokeStyle = BRAND_PALETTE.yellow;
    ctx.globalAlpha = 0.62;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  if (isLocal && player.dashCooldownTotalMs > 0) {
    const isCooldown = player.dashCooldownLeftMs > 0;
    const readyFrac = isCooldown
      ? Math.max(0, 1 - player.dashCooldownLeftMs / player.dashCooldownTotalMs)
      : 1;
    const barW = 56;
    const barH = 5.5;
    const barX = player.renderX - barW / 2;
    const barY = auraY + 38;

    ctx.globalAlpha = 0.96;
    ctx.fillStyle = 'rgba(16, 8, 30, 0.94)';
    ctx.strokeStyle = isCooldown ? 'rgba(255, 217, 90, 0.55)' : BRAND_PALETTE.lime;
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, barX, barY, barW, barH, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isCooldown ? BRAND_PALETTE.yellow : BRAND_PALETTE.lime;
    if (!isCooldown) {
      ctx.shadowColor = BRAND_PALETTE.lime;
      ctx.shadowBlur = 8;
    }
    const fillW = Math.max(2, (barW - 2) * readyFrac);
    roundRectPath(ctx, barX + 1, barY + 1, fillW, barH - 2, 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (isCooldown) {
      ctx.strokeStyle = BRAND_PALETTE.yellow;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(
        player.renderX,
        auraY,
        38,
        14.5,
        0,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * readyFrac
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPlayerWeapon(
  ctx: CanvasRenderingContext2D,
  player: VisualPlayer,
  gunAngle: number,
  bobY: number,
  isCraftgun: boolean
): void {
  ctx.save();
  ctx.translate(player.renderX, player.renderY + bobY * 0.5);
  ctx.rotate(gunAngle);

  // Зеркалим вертикально при наведении влево, чтобы рукоятка пушки всегда смотрела вниз
  if (Math.cos(gunAngle) < 0) {
    ctx.scale(1, -1);
  }

  if (isCraftgun) {
    // Выразительный самострел из подручных средств («Брат»): рукоять + отвёртка + пружина + синяя изолента
    ctx.shadowColor = BRAND_PALETTE.yellow;
    ctx.shadowBlur = 10;

    // 1. Ложе/рукоять из тёмного дерева/металла
    ctx.fillStyle = '#3A2338';
    ctx.strokeStyle = BRAND_PALETTE.yellow;
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, 14, -4, 18, 9, 3);
    ctx.fill();
    ctx.stroke();

    // Пистолетная рукоятка вниз
    roundRectPath(ctx, 16, 2, 7, 9, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 2. Жёлтая ручка отвёртки и стальной ствол-жало
    ctx.fillStyle = BRAND_PALETTE.yellow;
    roundRectPath(ctx, 18, -5.5, 11, 5, 2);
    ctx.fill();

    ctx.fillStyle = '#E8F0FF';
    ctx.fillRect(29, -4, 16, 3.5);

    // 3. Витая неоновая пружина сверху ударного механизма
    ctx.strokeStyle = BRAND_PALETTE.cyan;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, -6.5);
    ctx.lineTo(19, -8.5);
    ctx.lineTo(22, -5.5);
    ctx.lineTo(25, -8.5);
    ctx.lineTo(28, -5.5);
    ctx.stroke();

    // 4. Два витка классической синей изоленты / скотча
    ctx.fillStyle = '#2575FC';
    ctx.fillRect(21, -5.5, 4.5, 11);
    ctx.fillRect(31, -5, 4, 8.5);
    ctx.fillStyle = BRAND_PALETTE.blue;
    ctx.fillRect(22, -5.5, 2, 11);
    ctx.fillRect(32, -5, 1.8, 8.5);

    // Светящийся срез дула
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = BRAND_PALETTE.cyan;
    ctx.shadowBlur = 8;
    ctx.fillRect(43, -4.2, 4, 4);
  } else {
    // Тактический неоновый бластер для «Перестрелки»
    const isTriple = player.tripleShotLeftMs > 0;
    const gunColor = isTriple ? BRAND_PALETTE.magenta : BRAND_PALETTE.cyan;

    ctx.fillStyle = '#241542';
    ctx.strokeStyle = gunColor;
    ctx.lineWidth = 2;
    ctx.shadowColor = gunColor;
    ctx.shadowBlur = isTriple ? 16 : 11;

    // Рукоять
    roundRectPath(ctx, 16, 2, 6, 8, 2);
    ctx.fill();
    ctx.stroke();

    // Корпус бластера
    roundRectPath(ctx, 15, -5.5, 25, 10.5, 3.5);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Энергетическая ячейка внутри корпуса
    ctx.fillStyle = gunColor;
    ctx.fillRect(21, -2.5, 10, 4.5);

    // Дульный излучатель (тройной при активном 3X бонусе)
    ctx.fillStyle = '#FFFFFF';
    if (isTriple) {
      ctx.fillRect(38, -5.5, 6, 3);
      ctx.fillRect(40, -1.5, 6, 3);
      ctx.fillRect(38, 2.5, 6, 3);
    } else {
      ctx.fillRect(38, -2.2, 6, 4.4);
    }
  }

  ctx.restore();
}

function drawPlayerOverhead(
  ctx: CanvasRenderingContext2D,
  player: VisualPlayer,
  match: MatchState | null,
  isLocal: boolean,
  isBestOfTwoMode: boolean,
  targetWins: number,
  bobY: number,
  nowMs: number
): void {
  let topOffset = player.renderY - 60 + bobY * 0.5;

  if (player.maxHp > 1) {
    const totalW = player.maxHp * 16 + (player.maxHp - 1) * 4;
    const startX = player.renderX - totalW / 2;
    ctx.save();
    for (let h = 0; h < player.maxHp; h += 1) {
      const filled = h < player.hp;
      const bx = startX + h * 20;
      ctx.fillStyle = filled ? BRAND_PALETTE.lime : 'rgba(20, 11, 36, 0.88)';
      ctx.strokeStyle = filled ? BRAND_PALETTE.cyan : 'rgba(157, 123, 255, 0.45)';
      ctx.lineWidth = 1.5;
      if (filled) {
        ctx.shadowColor = BRAND_PALETTE.lime;
        ctx.shadowBlur = 6;
      }
      roundRectPath(ctx, bx, topOffset - 6, 16, 10, 3);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
    topOffset -= 20;
  }

  if (player.carryingPart) {
    const pColor = CRAFT_PART_COLORS[player.carryingPart];
    ctx.save();
    ctx.translate(player.renderX, topOffset - 4);
    ctx.fillStyle = 'rgba(16, 8, 30, 0.94)';
    ctx.strokeStyle = pColor;
    ctx.lineWidth = 2;
    ctx.shadowColor = pColor;
    ctx.shadowBlur = 11;
    roundRectPath(ctx, -39, -13, 78, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    drawPartIcon(ctx, player.carryingPart, -22, 0, 0.78);
    ctx.font = '800 10px "Rubik", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(CRAFT_PART_SHORT[player.carryingPart], -8, 1);
    ctx.restore();
    topOffset -= 30;
  }

  if (player.alarmLocked && match?.alarmState?.subPhase === 'COUNTING') {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 8, 30, 0.9)';
    ctx.strokeStyle = BRAND_PALETTE.cyan;
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, player.renderX - 36, topOffset - 10, 72, 20, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 9.5px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = BRAND_PALETTE.cyan;
    ctx.fillText('СТОП ✓', player.renderX, topOffset + 1);
    ctx.restore();
    topOffset -= 22;
  }

  if (isBestOfTwoMode && match?.roundPhase === 'PLAYING') {
    const stars =
      '★'.repeat(player.roundSubWins) +
      '☆'.repeat(Math.max(0, targetWins - player.roundSubWins));
    ctx.save();
    ctx.font = '800 13px "Rubik", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = BRAND_PALETTE.yellow;
    ctx.shadowColor = BRAND_PALETTE.yellow;
    ctx.shadowBlur = 8;
    ctx.fillText(stars, player.renderX, topOffset);
    ctx.restore();
    topOffset -= 18;
  }

  if (player.tripleShotLeftMs > 0) {
    ctx.save();
    ctx.font = '700 10px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = BRAND_PALETTE.magenta;
    ctx.shadowColor = BRAND_PALETTE.magenta;
    ctx.shadowBlur = 10;
    ctx.fillText('3X ОГОНЬ!', player.renderX, topOffset);
    ctx.restore();
    topOffset -= 19;
  }

  if (isLocal) {
    const badgeBob = Math.sin(nowMs * 0.008) * 2;
    const badgeY = topOffset + badgeBob;
    ctx.save();
    ctx.font = '800 10.5px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = BRAND_PALETTE.yellow;
    ctx.shadowColor = BRAND_PALETTE.yellow;
    ctx.shadowBlur = 12;
    roundRectPath(ctx, player.renderX - 25, badgeY - 11, 50, 21, 6);
    ctx.fill();

    // Маленький указатель-стрелочка вниз к своему Аркаврику
    ctx.beginPath();
    ctx.moveTo(player.renderX - 5, badgeY + 10);
    ctx.lineTo(player.renderX + 5, badgeY + 10);
    ctx.lineTo(player.renderX, badgeY + 15);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = BRAND_PALETTE.bgDeep;
    ctx.fillText('ТЫ', player.renderX, badgeY);
    ctx.restore();
  }
}

function drawPlayerNickname(
  ctx: CanvasRenderingContext2D,
  player: VisualPlayer,
  isLocal: boolean
): void {
  ctx.save();
  ctx.font = '800 12.5px "Rubik", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = player.nickname;
  const textWidth = ctx.measureText(label).width;
  const dotSpace = 10;
  const pillW = textWidth + 20 + dotSpace;
  const pillY = player.renderY + 48;

  ctx.fillStyle = 'rgba(16, 9, 30, 0.9)';
  ctx.strokeStyle = isLocal ? BRAND_PALETTE.yellow : player.auraColor;
  ctx.lineWidth = isLocal ? 1.8 : 1.5;
  roundRectPath(ctx, player.renderX - pillW / 2, pillY - 11, pillW, 22, 8);
  ctx.fill();
  ctx.stroke();

  // Цветная точка ауры слева от ника
  ctx.fillStyle = player.auraColor;
  ctx.shadowColor = player.auraColor;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(player.renderX - pillW / 2 + 10, pillY, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = isLocal ? '#FFF8D6' : '#F7F4FF';
  ctx.fillText(label, player.renderX + 4, pillY + 0.5);
  ctx.restore();
}

export function drawTouchTargetReticle(
  ctx: CanvasRenderingContext2D,
  visualPlayers: ReadonlyMap<string, VisualPlayer>,
  match: MatchState,
  localPlayerId: string | null,
  touchMode: boolean,
  touchTargetId: string | null,
  nowMs: number
): void {
  if (!touchMode || match.roundPhase !== 'PLAYING' || !touchTargetId || !localPlayerId) {
    return;
  }
  const me = visualPlayers.get(localPlayerId);
  const target = visualPlayers.get(touchTargetId);
  if (!me || !me.alive || !me.hasGun || !target || !target.alive) {
    return;
  }

  const pulse = 1 + Math.sin(nowMs * 0.014) * 0.08;
  ctx.save();
  ctx.translate(target.renderX, target.renderY);
  ctx.scale(pulse, pulse);
  ctx.rotate(nowMs * 0.0025);
  ctx.strokeStyle = me.tripleShotLeftMs > 0 ? BRAND_PALETTE.magenta : BRAND_PALETTE.yellow;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 12;

  const r = 38;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 4; i += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(r - 7, 0);
    ctx.lineTo(r + 7, 0);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  visualPlayers: ReadonlyMap<string, VisualPlayer>,
  match: MatchState,
  localPlayerId: string | null,
  localMouseArena: { x: number; y: number } | null,
  touchMode: boolean
): void {
  if (touchMode || match.roundPhase !== 'PLAYING' || !localMouseArena || !localPlayerId) {
    return;
  }
  const me = visualPlayers.get(localPlayerId);
  if (!me || !me.alive || !me.hasGun) return;

  const { x, y } = localMouseArena;
  const color = me.tripleShotLeftMs > 0 ? BRAND_PALETTE.magenta : BRAND_PALETTE.cyan;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;

  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-17, 0);
  ctx.lineTo(-6, 0);
  ctx.moveTo(6, 0);
  ctx.lineTo(17, 0);
  ctx.moveTo(0, -17);
  ctx.lineTo(0, -6);
  ctx.moveTo(0, 6);
  ctx.lineTo(0, 17);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
