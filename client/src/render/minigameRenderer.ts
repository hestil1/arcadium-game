import {
  ALARM_DIAL_RADIUS,
  ARENA_BOUNDS,
  ARENA_CENTER,
  BRAND_PALETTE,
  CHAIR_GRAB_DISTANCE,
  CHAIR_RADIUS,
  CRAFTGUN_PART_RADIUS,
} from '../../../shared/constants';
import type {
  AlarmState,
  ChairsState,
  CraftPartEntity,
  CraftPartType,
  MatchState,
  SawEntity,
  SawGeneratorState,
} from '../../../shared/types';
import { drawIndustrialGear, roundRectPath } from './canvasUtils';
import { CRAFT_PART_COLORS, CRAFT_PART_SHORT, type VisualPlayer } from './types';

interface SawTrailNode {
  x: number;
  y: number;
  angle: number;
}

const sawTrailHistory = new Map<string, SawTrailNode[]>();
const chairOccupiedState = new Map<string, string | null>();
const chairBounceStartMs = new Map<string, number>();

export function resetMinigameRenderCaches(): void {
  sawTrailHistory.clear();
  chairOccupiedState.clear();
  chairBounceStartMs.clear();
}

export function drawPartIcon(
  ctx: CanvasRenderingContext2D,
  type: CraftPartType,
  x: number,
  y: number,
  scale: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (type === 'spring') {
    // Витая стальная неоновая пружина с зацепами
    ctx.strokeStyle = 'rgba(0, 245, 212, 0.35)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-10, -7);
    ctx.lineTo(10, -4);
    ctx.lineTo(-10, 0);
    ctx.lineTo(10, 4);
    ctx.lineTo(-10, 7);
    ctx.stroke();

    ctx.strokeStyle = BRAND_PALETTE.cyan;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-11, -8);
    ctx.lineTo(-9, -7);
    ctx.lineTo(9, -4);
    ctx.lineTo(-9, 0);
    ctx.lineTo(9, 4);
    ctx.lineTo(-9, 7);
    ctx.lineTo(6, 8);
    ctx.stroke();
  } else if (type === 'screwdriver') {
    // Отвёртка с жёлтой ребристой рукояткой и блестящим жалом
    ctx.rotate(-Math.PI / 4);
    ctx.strokeStyle = '#E6EEFF';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.lineTo(12, 0);
    ctx.stroke();

    // Плоский шлиц на кончике
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(10.5, -2, 3, 4);

    // Рукоятка
    ctx.fillStyle = BRAND_PALETTE.yellow;
    ctx.strokeStyle = '#140B24';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, -12, -4.5, 13, 9, 3.5);
    ctx.fill();
    ctx.stroke();

    // Насечки на рукоятке
    ctx.strokeStyle = 'rgba(20, 11, 36, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-8, -2.5);
    ctx.lineTo(-3, -2.5);
    ctx.moveTo(-8, 2.5);
    ctx.lineTo(-3, 2.5);
    ctx.stroke();
  } else {
    // Катушка синей изоленты / скотча с отклеенным хвостиком
    ctx.strokeStyle = '#2B7FFF';
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.arc(-1, 0, 7.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = BRAND_PALETTE.blue;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-1, 0, 7.5, 0, Math.PI * 2);
    ctx.stroke();

    // Внутренняя втулка
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(-1, 0, 4.2, 0, Math.PI * 2);
    ctx.stroke();

    // Отклеенный кончик ленты
    ctx.fillStyle = BRAND_PALETTE.blue;
    ctx.beginPath();
    ctx.moveTo(4, -7.2);
    ctx.lineTo(12, -6.5);
    ctx.lineTo(10.5, -2.5);
    ctx.lineTo(4, -3.5);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/* ================= 5. ГЕНЕРАТОР ПИЛ И ЦИРКУЛЯРНЫЕ ПИЛЫ ================= */
export function drawSawGenerator(
  ctx: CanvasRenderingContext2D,
  gen: SawGeneratorState,
  nowMs: number
): void {
  const isWarning = gen.warningLeftMs > 0;
  const isMeatBoyNext = gen.totalSpawned + 1 >= 3;
  const blink = isWarning ? 0.5 + 0.5 * Math.sin(nowMs * 0.026) : 0;
  const warnAccent = isMeatBoyNext ? BRAND_PALETTE.danger : BRAND_PALETTE.yellow;

  ctx.save();
  ctx.translate(gen.x, gen.y);

  if (isWarning) {
    const progress = 1 - Math.min(1, gen.warningLeftMs / 2000);

    // Вращающиеся лучи аварийного маяка перед вылетом пилы
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.rotate(nowMs * 0.009);
    for (const dir of [0, Math.PI] as const) {
      ctx.save();
      ctx.rotate(dir);
      const coneGrad = ctx.createLinearGradient(0, 0, gen.radius + 68, 0);
      coneGrad.addColorStop(
        0,
        isMeatBoyNext ? 'rgba(255, 42, 85, 0.36)' : 'rgba(255, 217, 90, 0.32)'
      );
      coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, gen.radius + 68, -0.34, 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Пульсирующий ореол опасности
    ctx.fillStyle = `rgba(255, 59, 107, ${0.12 + blink * 0.24})`;
    ctx.beginPath();
    ctx.arc(0, 0, gen.radius + 26 + blink * 5, 0, Math.PI * 2);
    ctx.fill();

    // Кольцо обратного отсчёта спавна
    ctx.strokeStyle = warnAccent;
    ctx.lineWidth = 4.2;
    ctx.shadowColor = warnAccent;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(0, 0, gen.radius + 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Внешний бронированный кожух генератора
  ctx.fillStyle = '#21123A';
  ctx.strokeStyle = isWarning ? BRAND_PALETTE.danger : BRAND_PALETTE.gridHighlight;
  ctx.lineWidth = 3.2;
  ctx.shadowColor = isWarning ? BRAND_PALETTE.danger : BRAND_PALETTE.gridPrimary;
  ctx.shadowBlur = isWarning ? 24 : 12;
  ctx.beginPath();
  ctx.arc(0, 0, gen.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Болты по окружности кожуха
  ctx.fillStyle = isWarning ? warnAccent : 'rgba(157, 123, 255, 0.7)';
  for (let b = 0; b < 8; b += 1) {
    const ba = (b * Math.PI * 2) / 8;
    ctx.beginPath();
    ctx.arc(Math.cos(ba) * (gen.radius - 6), Math.sin(ba) * (gen.radius - 6), 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Вращающаяся внутренняя турбина
  ctx.save();
  ctx.rotate(nowMs * (isWarning ? 0.01 : 0.0024));
  drawIndustrialGear(
    ctx,
    0,
    0,
    gen.radius - 11,
    8,
    0,
    isWarning ? warnAccent : BRAND_PALETTE.cyan,
    'rgba(14, 7, 26, 0.9)',
    2
  );
  ctx.restore();

  // Центральное энергетическое ядро
  ctx.fillStyle = isWarning ? BRAND_PALETTE.danger : BRAND_PALETTE.cyan;
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = isWarning ? 16 : 8;
  ctx.beginPath();
  ctx.arc(0, 0, 10 + blink * 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (isWarning) {
    ctx.save();
    const bob = Math.sin(nowMs * 0.025) * 2.5;
    ctx.font = '700 10px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const tagW = isMeatBoyNext ? 132 : 98;
    const tagY = gen.y - gen.radius - 36 + bob;
    ctx.fillStyle = 'rgba(18, 8, 30, 0.92)';
    ctx.strokeStyle = warnAccent;
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, gen.x - tagW / 2, tagY - 12, tagW, 24, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = warnAccent;
    ctx.shadowColor = BRAND_PALETTE.danger;
    ctx.shadowBlur = 8;
    ctx.fillText(isMeatBoyNext ? '! ПИЛА #3 !' : '! ПИЛА !', gen.x, tagY + 1);
    ctx.restore();
  }
}

export function drawSaws(
  ctx: CanvasRenderingContext2D,
  saws: readonly SawEntity[],
  nowMs: number
): void {
  const activeIds = new Set<string>();

  for (const saw of saws) {
    activeIds.add(saw.id);
    let trail = sawTrailHistory.get(saw.id);
    if (!trail) {
      trail = [];
      sawTrailHistory.set(saw.id, trail);
    }
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(saw.x - last.x, saw.y - last.y) >= 5) {
      trail.push({ x: saw.x, y: saw.y, angle: saw.angle });
      if (trail.length > 8) {
        trail.shift();
      }
    }
  }

  for (const oldId of sawTrailHistory.keys()) {
    if (!activeIds.has(oldId)) {
      sawTrailHistory.delete(oldId);
    }
  }

  for (const saw of saws) {
    const isMeatBoy = saw.variant === 'meatboy';
    const rimColor = isMeatBoy ? '#FF2A55' : BRAND_PALETTE.yellow;
    const secondaryGlow = isMeatBoy ? BRAND_PALETTE.lime : BRAND_PALETTE.cyan;
    const bladeColor = isMeatBoy ? '#FFD6E2' : '#F6F2FF';
    const trail = sawTrailHistory.get(saw.id);

    // Светящийся шлейф-след движения пилы
    if (trail && trail.length >= 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let i = 1; i < trail.length; i += 1) {
        const prev = trail[i - 1];
        const curr = trail[i];
        const frac = i / trail.length;
        ctx.strokeStyle = rimColor;
        ctx.globalAlpha = frac * (isMeatBoy ? 0.34 : 0.24);
        ctx.lineWidth = saw.radius * (0.45 + frac * 0.75);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }

      // Полупрозрачные фантомные контуры вращающегося диска в шлейфе
      for (let g = Math.max(0, trail.length - 4); g < trail.length - 1; g += 2) {
        const ghost = trail[g];
        const gFrac = (g + 1) / trail.length;
        ctx.globalAlpha = gFrac * 0.18;
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ghost.x, ghost.y, saw.radius * (0.72 + gFrac * 0.2), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(saw.x, saw.y);

    const glowPulse = 0.85 + Math.sin(nowMs * 0.024) * 0.16;
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, saw.radius * 1.65 * glowPulse);
    glow.addColorStop(0, isMeatBoy ? 'rgba(255, 42, 85, 0.55)' : 'rgba(255, 217, 90, 0.44)');
    glow.addColorStop(0.65, isMeatBoy ? 'rgba(255, 0, 128, 0.18)' : 'rgba(255, 105, 180, 0.12)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, saw.radius * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Направленные агрессивные зубья циркулярной пилы
    ctx.rotate(saw.angle);
    const teeth = 12;
    const outerR = saw.radius + 5.5;
    const innerR = saw.radius - 4;

    ctx.beginPath();
    for (let i = 0; i < teeth; i += 1) {
      const step = (Math.PI * 2) / teeth;
      const a0 = i * step;
      const aTip = a0 + step * 0.62;
      const aBack = a0 + step * 0.88;
      if (i === 0) {
        ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
      } else {
        ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
      }
      ctx.lineTo(Math.cos(aTip) * outerR, Math.sin(aTip) * outerR);
      ctx.lineTo(Math.cos(aBack) * (innerR - 1), Math.sin(aBack) * (innerR - 1));
    }
    ctx.closePath();

    ctx.fillStyle = bladeColor;
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = rimColor;
    ctx.shadowBlur = isMeatBoy ? 16 : 12;
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Охлаждающие прорези на стальном полотне диска
    ctx.strokeStyle = isMeatBoy ? 'rgba(255, 42, 85, 0.55)' : 'rgba(42, 24, 74, 0.5)';
    ctx.lineWidth = 2;
    for (let v = 0; v < 3; v += 1) {
      const va = (v * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, saw.radius * 0.55, va, va + 0.85);
      ctx.stroke();
    }

    // Центральная ступица пилы
    ctx.fillStyle = isMeatBoy ? '#FF2A55' : '#261447';
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = secondaryGlow;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/* ================= 2. ВЕРСТАКИ С ЧЕРТЕЖОМ И ДЕТАЛИ САМОСТРЕЛА ================= */
export function drawWorkbenches(
  ctx: CanvasRenderingContext2D,
  match: MatchState,
  visualPlayers: ReadonlyMap<string, VisualPlayer>,
  localPlayerId: string | null,
  nowMs: number
): void {
  const localPlayer = localPlayerId ? visualPlayers.get(localPlayerId) : undefined;

  for (const wb of match.workbenches) {
    const isMine = wb.playerId === localPlayerId;
    const shouldPulse = Boolean(
      isMine &&
        localPlayer?.alive &&
        localPlayer.carryingPart !== null &&
        !wb.parts[localPlayer.carryingPart]
    );
    const pulse = shouldPulse ? 0.82 + Math.abs(Math.sin(nowMs * 0.01)) * 0.45 : 1;

    ctx.save();
    ctx.translate(wb.x, wb.y);

    // Пульсирующий контур призыва сдать деталь на свой верстак
    if (shouldPulse) {
      const ringScale = 1 + 0.06 * Math.sin(nowMs * 0.012);
      ctx.save();
      ctx.scale(ringScale, ringScale);
      ctx.strokeStyle = BRAND_PALETTE.yellow;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.65;
      roundRectPath(ctx, -65, -47, 130, 94, 15);
      ctx.stroke();
      ctx.restore();
    }

    // Тень верстака
    ctx.fillStyle = 'rgba(7, 3, 18, 0.6)';
    roundRectPath(ctx, -56, -37, 118, 82, 12);
    ctx.fill();

    // Боковые слесарные тиски на краю стола
    ctx.fillStyle = '#2A1D48';
    ctx.strokeStyle = wb.auraColor;
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, -64, -10, 8, 22, 3);
    ctx.fill();
    ctx.stroke();

    // Металлическая столешница верстака
    const tableGrad = ctx.createLinearGradient(0, -41, 0, 41);
    tableGrad.addColorStop(0, '#261A44');
    tableGrad.addColorStop(1, '#160E2B');
    ctx.fillStyle = tableGrad;
    ctx.strokeStyle = wb.completed ? BRAND_PALETTE.lime : wb.auraColor;
    ctx.lineWidth = isMine ? 3 : 2.2;
    ctx.shadowColor = wb.completed ? BRAND_PALETTE.lime : wb.auraColor;
    ctx.shadowBlur = shouldPulse ? 24 * pulse : wb.completed ? 18 : 11;
    roundRectPath(ctx, -58, -41, 116, 82, 12);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Угловые заклёпки верстака
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    for (const [rx, ry] of [
      [-51, -34],
      [51, -34],
      [-51, 34],
      [51, 34],
    ] as const) {
      ctx.beginPath();
      ctx.arc(rx, ry, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Шапка с именем владельца
    ctx.font = '800 10.5px "Rubik", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isMine ? BRAND_PALETTE.yellow : '#F7F4FF';
    ctx.fillText(isMine ? `${wb.nickname} • ТЫ` : wb.nickname, 0, -28);

    // Подложка «синька» — визуальный чертёж собираемого самострела
    ctx.fillStyle = wb.completed
      ? 'rgba(184, 255, 0, 0.12)'
      : 'rgba(15, 25, 56, 0.72)';
    ctx.strokeStyle = wb.completed
      ? 'rgba(184, 255, 0, 0.5)'
      : 'rgba(77, 184, 255, 0.32)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, -50, -17, 100, 42, 8);
    ctx.fill();
    ctx.stroke();

    // Силуэт-схема самострела на чертеже, соединяющий 3 слота
    ctx.save();
    ctx.strokeStyle = wb.completed
      ? 'rgba(184, 255, 0, 0.65)'
      : 'rgba(77, 184, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(-34, 3);
    ctx.lineTo(34, 3);
    ctx.moveTo(-10, 3);
    ctx.lineTo(-15, 16);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const slots: Array<{ key: CraftPartType; x: number; label: string; color: string }> = [
      { key: 'spring', x: -33, label: 'ПРЖ', color: BRAND_PALETTE.cyan },
      { key: 'screwdriver', x: 0, label: 'ОТВ', color: BRAND_PALETTE.yellow },
      { key: 'tape', x: 33, label: 'СКЧ', color: BRAND_PALETTE.blue },
    ];

    for (const slot of slots) {
      const installed = wb.parts[slot.key];
      const isNeededCarried =
        isMine && !installed && localPlayer?.carryingPart === slot.key;

      ctx.save();
      ctx.translate(slot.x, 3);
      ctx.fillStyle = installed
        ? `${slot.color}36`
        : isNeededCarried
          ? 'rgba(255, 217, 90, 0.2)'
          : 'rgba(14, 9, 28, 0.88)';
      ctx.strokeStyle = installed
        ? slot.color
        : isNeededCarried
          ? BRAND_PALETTE.yellow
          : 'rgba(125, 160, 235, 0.36)';
      ctx.lineWidth = installed || isNeededCarried ? 2 : 1.3;
      if (!installed && !isNeededCarried) {
        ctx.setLineDash([3, 2]);
      }
      if (installed) {
        ctx.shadowColor = slot.color;
        ctx.shadowBlur = 9;
      }
      roundRectPath(ctx, -13, -13, 26, 26, 6);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;

      ctx.globalAlpha = installed ? 1 : 0.34;
      drawPartIcon(ctx, slot.key, 0, 0, 0.72);
      ctx.globalAlpha = 1;

      if (installed) {
        ctx.fillStyle = BRAND_PALETTE.lime;
        ctx.beginPath();
        ctx.arc(9, -9, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (wb.completed) {
      ctx.font = '700 8.5px "Press Start 2P", monospace';
      ctx.fillStyle = BRAND_PALETTE.lime;
      ctx.shadowColor = BRAND_PALETTE.lime;
      ctx.shadowBlur = 8;
      ctx.fillText('✓ САМОСТРЕЛ', 0, 33);
    } else {
      const count =
        (wb.parts.spring ? 1 : 0) +
        (wb.parts.screwdriver ? 1 : 0) +
        (wb.parts.tape ? 1 : 0);
      ctx.font = '700 8px "Press Start 2P", monospace';
      ctx.fillStyle = 'rgba(194, 180, 230, 0.72)';
      ctx.fillText(`ЧЕРТЁЖ ${count}/3`, 0, 33);
    }

    if (shouldPulse) {
      const bob = Math.sin(nowMs * 0.014) * 3;
      ctx.font = '700 9px "Press Start 2P", monospace';
      ctx.fillStyle = BRAND_PALETTE.yellow;
      ctx.shadowColor = BRAND_PALETTE.yellow;
      ctx.shadowBlur = 10;
      ctx.fillText('▼ СДАЙ СЮДА!', 0, -52 + bob);
    }

    ctx.restore();
  }
}

export function drawCraftParts(
  ctx: CanvasRenderingContext2D,
  parts: readonly CraftPartEntity[],
  localPlayerId: string | null,
  nowMs: number
): void {
  for (const part of parts) {
    const bob = Math.sin(nowMs * 0.006 + part.x * 0.03) * 4;
    const color = CRAFT_PART_COLORS[part.type];
    const lockedForMe =
      part.pickupLockLeftMs > 0 && part.pickupLockPlayerId === localPlayerId;

    ctx.save();
    ctx.translate(part.x, part.y + bob);
    ctx.globalAlpha = lockedForMe ? 0.5 : 1;

    // Мягкое пятно света на полу под деталью
    ctx.fillStyle = `${color}24`;
    ctx.beginPath();
    ctx.ellipse(0, CRAFTGUN_PART_RADIUS + 3 - bob * 0.5, 18, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(18, 10, 34, 0.94)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = color;
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.arc(0, 0, CRAFTGUN_PART_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    drawPartIcon(ctx, part.type, 0, 0, 0.95);

    // Чёткий бейдж названия детали
    ctx.fillStyle = 'rgba(16, 9, 30, 0.9)';
    roundRectPath(ctx, -22, CRAFTGUN_PART_RADIUS + 4, 44, 14, 4);
    ctx.fill();

    ctx.font = '800 9px "Rubik", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(CRAFT_PART_SHORT[part.type], 0, CRAFTGUN_PART_RADIUS + 11);

    ctx.restore();
  }
}

/* ================= 4. МУЗЫКАЛЬНЫЕ СТУЛЬЯ («ПРУЖИННЫЕ» СТУЛЬЯ И ЩИТ) ================= */
export function drawChairsArena(
  ctx: CanvasRenderingContext2D,
  chairsState: ChairsState,
  visualPlayers: ReadonlyMap<string, VisualPlayer>,
  localPlayerId: string | null,
  touchMode: boolean,
  nowMs: number
): void {
  const isMusic = chairsState.subPhase === 'MUSIC';
  const isSit = chairsState.subPhase === 'SIT';
  const localPlayer = localPlayerId ? visualPlayers.get(localPlayerId) : undefined;

  const activeChairIds = new Set<string>();
  for (const chair of chairsState.chairs) {
    activeChairIds.add(chair.id);
    const prevOcc = chairOccupiedState.get(chair.id) ?? null;
    if (chair.occupantId && chair.occupantId !== prevOcc) {
      chairBounceStartMs.set(chair.id, nowMs);
    }
    chairOccupiedState.set(chair.id, chair.occupantId);
  }
  for (const oldId of chairOccupiedState.keys()) {
    if (!activeChairIds.has(oldId)) {
      chairOccupiedState.delete(oldId);
      chairBounceStartMs.delete(oldId);
    }
  }

  ctx.save();
  const stageGrad = ctx.createRadialGradient(
    ARENA_CENTER.x,
    ARENA_CENTER.y,
    12,
    ARENA_CENTER.x,
    ARENA_CENTER.y,
    chairsState.barrierRadius
  );
  if (isSit) {
    stageGrad.addColorStop(0, 'rgba(184, 255, 0, 0.2)');
    stageGrad.addColorStop(1, 'rgba(184, 255, 0, 0.05)');
  } else {
    stageGrad.addColorStop(0, 'rgba(255, 59, 107, 0.14)');
    stageGrad.addColorStop(1, 'rgba(255, 0, 229, 0.05)');
  }
  ctx.fillStyle = stageGrad;
  ctx.beginPath();
  ctx.arc(ARENA_CENTER.x, ARENA_CENTER.y, chairsState.barrierRadius, 0, Math.PI * 2);
  ctx.fill();

  if (isMusic) {
    const pulse = 0.72 + Math.sin(nowMs * 0.016) * 0.28;
    ctx.strokeStyle = BRAND_PALETTE.danger;
    ctx.lineWidth = 4.2;
    ctx.shadowColor = BRAND_PALETTE.danger;
    ctx.shadowBlur = 22 * pulse;
    ctx.beginPath();
    ctx.arc(ARENA_CENTER.x, ARENA_CENTER.y, chairsState.barrierRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Вращающееся внутреннее кольцо блокировки
    ctx.save();
    ctx.translate(ARENA_CENTER.x, ARENA_CENTER.y);
    ctx.rotate(nowMs * 0.002);
    ctx.setLineDash([14, 10]);
    ctx.strokeStyle = 'rgba(255, 217, 90, 0.8)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, chairsState.barrierRadius - 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.font = '700 11px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FF6B93';
    ctx.shadowColor = BRAND_PALETTE.danger;
    ctx.shadowBlur = 10;
    ctx.fillText(
      `КРУГ ${chairsState.circleNumber} • МУЗЫКА ИГРАЕТ — КРУЖИ!`,
      ARENA_CENTER.x,
      ARENA_BOUNDS.top + 28
    );
  } else if (isSit) {
    const ringPulse = 1 + 0.025 * Math.sin(nowMs * 0.02);
    ctx.strokeStyle = BRAND_PALETTE.lime;
    ctx.lineWidth = 3;
    ctx.shadowColor = BRAND_PALETTE.lime;
    ctx.shadowBlur = 16;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(
      ARENA_CENTER.x,
      ARENA_CENTER.y,
      chairsState.barrierRadius * ringPulse,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
  }
  ctx.restore();

  for (const chair of chairsState.chairs) {
    const occupant = chair.occupantId ? visualPlayers.get(chair.occupantId) : undefined;
    const isFreeInSit = isSit && !occupant;
    const chairColor = occupant
      ? occupant.auraColor
      : isFreeInSit
        ? BRAND_PALETTE.lime
        : BRAND_PALETTE.danger;

    const isLocalClose = Boolean(
      isFreeInSit &&
        localPlayer?.alive &&
        !localPlayer.seatedChairId &&
        Math.hypot(localPlayer.renderX - chair.x, localPlayer.renderY - chair.y) <=
          CHAIR_GRAB_DISTANCE
    );

    // Анимация пружины при посадке на стул
    const bounceStart = chairBounceStartMs.get(chair.id);
    let squashX = 1;
    let squashY = 1;
    let springCompress = 0;
    if (bounceStart !== undefined) {
      const elapsed = (nowMs - bounceStart) / 1000;
      if (elapsed >= 0 && elapsed < 0.48) {
        const wave = Math.sin(elapsed * 22) * Math.exp(-elapsed * 6.5);
        squashX = 1 + wave * 0.24;
        squashY = 1 - wave * 0.22;
        springCompress = wave * 5;
      }
    } else if (isFreeInSit) {
      const idleHop = Math.sin(nowMs * 0.014 + chair.x) * 2;
      springCompress = -idleHop * 0.5;
    }

    ctx.save();
    ctx.translate(chair.x, chair.y);

    // Тень-опора стула на танцполе
    ctx.fillStyle = isFreeInSit
      ? 'rgba(184, 255, 0, 0.25)'
      : 'rgba(10, 5, 22, 0.65)';
    ctx.beginPath();
    ctx.ellipse(0, 24, 18, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Светящаяся пружинная стойка под сиденьем стула
    ctx.strokeStyle = chairColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    const springTop = 10 + springCompress;
    const springBot = 23;
    ctx.moveTo(-7, springTop);
    ctx.lineTo(7, springTop + (springBot - springTop) * 0.33);
    ctx.lineTo(-7, springTop + (springBot - springTop) * 0.66);
    ctx.lineTo(7, springBot);
    ctx.stroke();

    if (isFreeInSit) {
      const ringR = CHAIR_RADIUS + 9 + Math.sin(nowMs * 0.016) * 4;
      ctx.strokeStyle = BRAND_PALETTE.lime;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.translate(0, springCompress);
    ctx.scale(squashX, squashY);

    // Подушка сиденья
    ctx.fillStyle = isFreeInSit
      ? 'rgba(184, 255, 0, 0.26)'
      : occupant
        ? `${chairColor}33`
        : 'rgba(26, 16, 46, 0.94)';
    ctx.strokeStyle = chairColor;
    ctx.lineWidth = 2.8;
    ctx.shadowColor = chairColor;
    ctx.shadowBlur = isFreeInSit ? 24 : 12;
    roundRectPath(ctx, -21, -15, 42, 32, 10);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Неоновая спинка аркадного кресла
    ctx.fillStyle = chairColor;
    roundRectPath(ctx, -18, -24, 36, 10, 5);
    ctx.fill();

    // Внутренний блик подушки
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, -14, -8, 28, 18, 5);
    ctx.stroke();
    ctx.restore();

    if (isLocalClose) {
      const bob = Math.sin(nowMs * 0.018) * 2.5;
      ctx.fillStyle = 'rgba(16, 9, 30, 0.92)';
      ctx.strokeStyle = BRAND_PALETTE.lime;
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, -44, -47 + bob, 88, 18, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 8.5px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = BRAND_PALETTE.lime;
      ctx.fillText(touchMode ? 'СЕСТЬ!' : 'E / SPACE', 0, -38 + bob);
    }

    ctx.restore();
  }
}

export function drawSeatedShields(
  ctx: CanvasRenderingContext2D,
  chairsState: ChairsState,
  visualPlayers: ReadonlyMap<string, VisualPlayer>,
  nowMs: number
): void {
  for (const chair of chairsState.chairs) {
    if (!chair.occupantId) continue;
    const player = visualPlayers.get(chair.occupantId);
    if (!player || !player.alive) continue;

    const pulse = 1 + Math.sin(nowMs * 0.011) * 0.045;
    const r = 47 * pulse;

    ctx.save();
    ctx.translate(chair.x, chair.y - 2);

    // Мягкий энергетический купол
    const domeGrad = ctx.createRadialGradient(0, -6, 8, 0, 0, r);
    domeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.03)');
    domeGrad.addColorStop(0.72, `${player.auraColor}24`);
    domeGrad.addColorStop(1, `${player.auraColor}55`);
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Основной контур щита
    ctx.strokeStyle = player.auraColor;
    ctx.lineWidth = 2.6;
    ctx.shadowColor = player.auraColor;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Вращающиеся сегменты силового поля
    ctx.rotate(nowMs * 0.0028);
    ctx.strokeStyle = BRAND_PALETTE.lime;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.75;
    for (let s = 0; s < 3; s += 1) {
      const sa = (s * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 4, sa, sa + 0.7);
      ctx.stroke();
    }

    ctx.restore();
  }
}

/* ================= 1. КУЛЬТОВЫЙ РЕТРО-БУДИЛЬНИК И ДЕНЬ СУРКА ================= */
export function drawAlarmClockArena(
  ctx: CanvasRenderingContext2D,
  alarm: AlarmState,
  visualPlayers: ReadonlyMap<string, VisualPlayer>,
  localPlayerId: string | null,
  touchMode: boolean,
  nowMs: number
): void {
  const cx = alarm.stopX;
  const cy = alarm.stopY;
  const isReveal = alarm.subPhase === 'REVEAL';
  const isHiddenCounting = alarm.subPhase === 'COUNTING' && alarm.isHidden;
  const localPlayer = localPlayerId ? visualPlayers.get(localPlayerId) : undefined;
  const isLocalInZone =
    Boolean(localPlayer?.alive) &&
    alarm.subPhase === 'COUNTING' &&
    !localPlayer?.alarmLocked &&
    Math.hypot((localPlayer?.renderX ?? 0) - cx, (localPlayer?.renderY ?? 0) - cy) <=
      alarm.stopRadius;

  ctx.save();
  ctx.translate(cx, cy);

  const bellShake = isReveal
    ? Math.sin(nowMs * 0.11) * 5.5
    : isHiddenCounting
      ? Math.sin(nowMs * 0.045) * 1.2
      : 0;
  const bellColor = isReveal
    ? BRAND_PALETTE.danger
    : alarm.groundhogTriggered
      ? BRAND_PALETTE.lime
      : BRAND_PALETTE.yellow;

  // Нижние ретро-ножки гигантского будильника
  for (const side of [-1, 1] as const) {
    const footAngle = Math.PI - side * 0.68;
    const fx1 = Math.sin(footAngle) * (ALARM_DIAL_RADIUS - 4);
    const fy1 = -Math.cos(footAngle) * (ALARM_DIAL_RADIUS - 4);
    const fx2 = Math.sin(footAngle) * (ALARM_DIAL_RADIUS + 24);
    const fy2 = -Math.cos(footAngle) * (ALARM_DIAL_RADIUS + 24);

    ctx.strokeStyle = BRAND_PALETTE.yellow;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx1, fy1);
    ctx.lineTo(fx2, fy2);
    ctx.stroke();

    ctx.fillStyle = '#2A194E';
    ctx.strokeStyle = BRAND_PALETTE.yellow;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(fx2, fy2, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Декоративные неоновые «колокольчики-ушки» сверху циферблата + стойки
  for (const side of [-1, 1] as const) {
    const bellAngle = side * 0.66;
    const stemStartR = ALARM_DIAL_RADIUS - 2;
    const bellCenterR = ALARM_DIAL_RADIUS + 18;
    const sx = Math.sin(bellAngle) * stemStartR;
    const sy = -Math.cos(bellAngle) * stemStartR;
    const bx = Math.sin(bellAngle) * bellCenterR + bellShake;
    const by = -Math.cos(bellAngle) * bellCenterR;

    // Стойка крепления колокольчика
    ctx.strokeStyle = bellColor;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Купол колокольчика-ушка
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(bellAngle + (isReveal ? Math.sin(nowMs * 0.12) * 0.12 : 0));
    ctx.fillStyle = '#28174B';
    ctx.strokeStyle = bellColor;
    ctx.lineWidth = 3.2;
    ctx.shadowColor = bellColor;
    ctx.shadowBlur = isReveal ? 24 : 12;
    ctx.beginPath();
    ctx.arc(0, 2, 29, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Пипка на макушке колокольчика
    ctx.fillStyle = bellColor;
    ctx.beginPath();
    ctx.arc(0, -28, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Звуковые волны при звонке будильника
    if (isReveal) {
      ctx.strokeStyle = bellColor;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(nowMs * 0.05);
      ctx.beginPath();
      ctx.arc(0, -6, 37, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -6, 45, Math.PI * 1.22, Math.PI * 1.78);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Центральный молоточек сверху между колокольчиками (бьёт в стороны при звонке!)
  const hammerSwing = isReveal
    ? Math.sin(nowMs * 0.11) * 0.42
    : Math.sin(nowMs * 0.015) * 0.06;
  ctx.save();
  ctx.rotate(hammerSwing * 0.18);
  ctx.strokeStyle = bellColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -ALARM_DIAL_RADIUS + 2);
  ctx.lineTo(Math.sin(hammerSwing) * 10, -ALARM_DIAL_RADIUS - 15);
  ctx.stroke();

  ctx.translate(Math.sin(hammerSwing) * 10, -ALARM_DIAL_RADIUS - 16);
  ctx.rotate(hammerSwing);
  ctx.fillStyle = bellColor;
  ctx.shadowColor = bellColor;
  ctx.shadowBlur = isReveal ? 16 : 8;
  roundRectPath(ctx, -12, -5, 24, 10, 4);
  ctx.fill();
  ctx.restore();

  // Двойной неоновый обод гигантского циферблата
  const bezelColor = isReveal
    ? BRAND_PALETTE.danger
    : isHiddenCounting
      ? BRAND_PALETTE.magenta
      : BRAND_PALETTE.yellow;

  const faceGrad = ctx.createRadialGradient(0, 0, 30, 0, 0, ALARM_DIAL_RADIUS);
  faceGrad.addColorStop(0, 'rgba(32, 18, 60, 0.88)');
  faceGrad.addColorStop(1, 'rgba(16, 9, 30, 0.92)');
  ctx.fillStyle = faceGrad;
  ctx.strokeStyle = bezelColor;
  ctx.lineWidth = 4.5;
  ctx.shadowColor = bezelColor;
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.arc(0, 0, ALARM_DIAL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Внутренний декоративный ободок циферблата
  ctx.strokeStyle = 'rgba(157, 123, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, ALARM_DIAL_RADIUS - 8, 0, Math.PI * 2);
  ctx.stroke();

  // Декоративная шестерёнка часового механизма в центре под кнопкой STOP
  drawIndustrialGear(
    ctx,
    0,
    0,
    alarm.stopRadius + 24,
    16,
    -nowMs * 0.00035,
    'rgba(255, 217, 90, 0.16)',
    'rgba(20, 11, 36, 0.2)',
    1.5
  );

  // Выразительные 60 делений циферблата
  for (let i = 0; i < 60; i += 1) {
    const angle = (i * Math.PI * 2) / 60 - Math.PI / 2;
    const isMajor = i % 15 === 0;
    const isHour = i % 5 === 0;
    const rOuter = ALARM_DIAL_RADIUS - 12;
    const rInner = isMajor
      ? ALARM_DIAL_RADIUS - 32
      : isHour
        ? ALARM_DIAL_RADIUS - 26
        : ALARM_DIAL_RADIUS - 18;
    ctx.strokeStyle = isMajor
      ? BRAND_PALETTE.cyan
      : isHour
        ? BRAND_PALETTE.yellow
        : 'rgba(157, 123, 255, 0.45)';
    ctx.lineWidth = isMajor ? 3.5 : isHour ? 2.6 : 1.3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * rInner, Math.sin(angle) * rInner);
    ctx.lineTo(Math.cos(angle) * rOuter, Math.sin(angle) * rOuter);
    ctx.stroke();
  }

  // Крупные часовые отметки
  ctx.font = '700 13px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = alarm.groundhogTriggered
    ? BRAND_PALETTE.lime
    : 'rgba(255, 217, 90, 0.84)';
  const hourMarks = [
    { label: '12', x: 0, y: -ALARM_DIAL_RADIUS + 46 },
    { label: '3', x: ALARM_DIAL_RADIUS - 44, y: 0 },
    { label: '6', x: 0, y: ALARM_DIAL_RADIUS - 44 },
    { label: '9', x: -ALARM_DIAL_RADIUS + 44, y: 0 },
  ];
  for (const mark of hourMarks) {
    ctx.fillText(mark.label, mark.x, mark.y);
  }

  // Эффект петли времени «Дня сурка» при идеальном попадании (GROUNDHOG TIME!)
  if (alarm.groundhogTriggered && isReveal) {
    const loopPulse = 1 + Math.sin(nowMs * 0.018) * 0.025;
    ctx.save();
    ctx.rotate(-nowMs * 0.0025);
    ctx.strokeStyle = BRAND_PALETTE.yellow;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([22, 12]);
    ctx.shadowColor = BRAND_PALETTE.yellow;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(0, 0, (ALARM_DIAL_RADIUS + 11) * loopPulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Дрожащие стрелки будильника (в скрытой фазе ??.?? секундная стрелка распадается на глитч-фантомы)
  const tickTremor = Math.sin(nowMs * 0.075) * 0.014;
  const secAngle = isHiddenCounting
    ? -Math.PI / 2 + Math.sin(nowMs * 0.031) * 2.7 + Math.cos(nowMs * 0.019) * 1.5
    : -Math.PI / 2 + (alarm.elapsedMs / 1000) * ((Math.PI * 2) / 10) + tickTremor;
  const minAngle = -Math.PI / 2 + alarm.attemptNumber * 0.72 + tickTremor * 0.4;

  ctx.save();
  ctx.lineCap = 'round';
  // Часовая/минутная стрелка
  ctx.strokeStyle = 'rgba(157, 123, 255, 0.62)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-Math.cos(minAngle) * 22, -Math.sin(minAngle) * 22);
  ctx.lineTo(Math.cos(minAngle) * 145, Math.sin(minAngle) * 145);
  ctx.stroke();

  if (isHiddenCounting) {
    // Хроматическое двоение сбитой секундной стрелки
    const ghostAngle = secAngle + Math.sin(nowMs * 0.09) * 0.22;
    ctx.strokeStyle = BRAND_PALETTE.cyan;
    ctx.lineWidth = 2.6;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(ghostAngle) * 212, Math.sin(ghostAngle) * 212);
    ctx.stroke();
  }

  // Основная секундная стрелка с противовесом
  ctx.strokeStyle = isHiddenCounting ? BRAND_PALETTE.magenta : BRAND_PALETTE.cyan;
  ctx.lineWidth = 3.2;
  ctx.globalAlpha = isHiddenCounting ? 0.68 : 0.94;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(-Math.cos(secAngle) * 32, -Math.sin(secAngle) * 32);
  ctx.lineTo(Math.cos(secAngle) * 214, Math.sin(secAngle) * 214);
  ctx.stroke();
  ctx.restore();

  // Компактное окно хронометра прямо над кнопкой STOP (не перекрывает цифру 12 и верхний спавн)
  ctx.save();
  const miniW = 168;
  const miniH = 38;
  const miniX = -miniW / 2;
  const miniY = -148;

  ctx.fillStyle = 'rgba(13, 6, 26, 0.92)';
  ctx.strokeStyle = alarm.groundhogTriggered
    ? BRAND_PALETTE.yellow
    : isHiddenCounting
      ? BRAND_PALETTE.magenta
      : BRAND_PALETTE.cyan;
  ctx.lineWidth = 2;
  roundRectPath(ctx, miniX, miniY, miniW, miniH, 9);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (alarm.subPhase === 'COUNTING') {
    if (!alarm.isHidden) {
      ctx.font = '800 17px "Press Start 2P", monospace';
      ctx.fillStyle = BRAND_PALETTE.cyan;
      ctx.fillText(`${(alarm.elapsedMs / 1000).toFixed(2)}`, 0, miniY + miniH / 2 + 1);
    } else {
      const gx = Math.sin(nowMs * 0.11) * 2.5;
      ctx.font = '800 17px "Press Start 2P", monospace';
      ctx.fillStyle = BRAND_PALETTE.cyan;
      ctx.fillText('??.??', -2 + gx, miniY + miniH / 2 + 1);
      ctx.fillStyle = BRAND_PALETTE.magenta;
      ctx.fillText('??.??', 2 - gx, miniY + miniH / 2 + 1);
    }
  } else {
    ctx.font = '800 15px "Press Start 2P", monospace';
    ctx.fillStyle = alarm.groundhogTriggered ? BRAND_PALETTE.lime : BRAND_PALETTE.yellow;
    ctx.fillText(
      alarm.groundhogTriggered ? '06:00 AM' : `#${alarm.attemptNumber}`,
      0,
      miniY + miniH / 2 + 1
    );
  }
  ctx.restore();

  // Левое и правое боковые ретро-табло (100% читаемость цели и глитча ??.?? при любой толпе в центре)
  const wingW = 224;
  const wingH = 104;
  const leftWingX = -407 - wingW / 2;
  const rightWingX = 407 - wingW / 2;
  const wingY = -wingH / 2;

  // Левое табло: ЦЕЛЬ ПОДХОДА
  ctx.save();
  ctx.fillStyle = 'rgba(13, 6, 26, 0.94)';
  ctx.strokeStyle = BRAND_PALETTE.yellow;
  ctx.lineWidth = 2.4;
  ctx.shadowColor = BRAND_PALETTE.yellow;
  ctx.shadowBlur = 14;
  roundRectPath(ctx, leftWingX, wingY, wingW, wingH, 13);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 9.5px "Press Start 2P", monospace';
  ctx.fillStyle = 'rgba(255, 217, 90, 0.78)';
  ctx.fillText(`ПОДХОД #${alarm.attemptNumber} • ЦЕЛЬ`, -407, wingY + 24);

  ctx.font = '800 24px "Press Start 2P", monospace';
  ctx.fillStyle = BRAND_PALETTE.yellow;
  ctx.shadowColor = BRAND_PALETTE.yellow;
  ctx.shadowBlur = 12;
  ctx.fillText(`${(alarm.targetMs / 1000).toFixed(2)}с`, -407, wingY + 64);
  ctx.restore();

  // Правое табло: СЕКУНДОМЕР / СБИТОЕ ВРЕМЯ ??.?? / 06:00 ДЕНЬ СУРКА
  ctx.save();
  const rightAccent = alarm.groundhogTriggered
    ? BRAND_PALETTE.lime
    : isHiddenCounting
      ? BRAND_PALETTE.magenta
      : BRAND_PALETTE.cyan;
  ctx.fillStyle = 'rgba(13, 6, 26, 0.94)';
  ctx.strokeStyle = rightAccent;
  ctx.lineWidth = 2.4;
  ctx.shadowColor = rightAccent;
  ctx.shadowBlur = isHiddenCounting ? 20 : 14;
  roundRectPath(ctx, rightWingX, wingY, wingW, wingH, 13);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 9.5px "Press Start 2P", monospace';
  ctx.fillStyle = rightAccent;
  ctx.fillText(
    isHiddenCounting
      ? 'СИГНАЛ СБИТ!'
      : alarm.groundhogTriggered
        ? 'ПЕТЛЯ ВРЕМЕНИ'
        : 'СЕКУНДОМЕР',
    407,
    wingY + 24
  );

  if (alarm.subPhase === 'COUNTING') {
    if (!alarm.isHidden) {
      ctx.font = '800 24px "Press Start 2P", monospace';
      ctx.fillStyle = BRAND_PALETTE.cyan;
      ctx.shadowColor = BRAND_PALETTE.cyan;
      ctx.shadowBlur = 14;
      ctx.fillText(`${(alarm.elapsedMs / 1000).toFixed(2)}с`, 407, wingY + 64);
    } else {
      const gx = Math.sin(nowMs * 0.11) * 4;
      const gy = Math.cos(nowMs * 0.15) * 2;
      const flickerOn = Math.sin(nowMs * 0.065) > -0.82;

      ctx.font = '800 25px "Press Start 2P", monospace';
      ctx.globalAlpha = 0.84;
      ctx.fillStyle = BRAND_PALETTE.cyan;
      ctx.fillText('??.??', 407 - 3 + gx, wingY + 64);

      ctx.fillStyle = BRAND_PALETTE.magenta;
      ctx.fillText('??.??', 407 + 3 - gx, wingY + 64 + gy);

      if (flickerOn) {
        ctx.globalAlpha = 0.96;
        ctx.fillStyle = '#FFF5FF';
        ctx.fillText('??.??', 407 + gx * 0.3, wingY + 64);
      }

      // Горизонтальные глитч-полосы поверх правого табло
      for (let b = 0; b < 4; b += 1) {
        const sliceY =
          wingY + 14 + ((Math.floor(nowMs * 0.06) * 19 + b * 21) % (wingH - 26));
        const sliceX = rightWingX + 8 + ((b * 37 + Math.floor(nowMs * 0.08)) % 54);
        const sliceW = 80 + ((b * 53 + Math.floor(nowMs * 0.05)) % 110);
        ctx.globalAlpha = 0.38;
        ctx.fillStyle = b % 2 === 0 ? BRAND_PALETTE.magenta : BRAND_PALETTE.cyan;
        ctx.fillRect(
          sliceX,
          sliceY,
          Math.min(sliceW, rightWingX + wingW - sliceX - 8),
          3.5
        );
      }

      // Хроматические искры по рамке сбитого табло
      ctx.globalAlpha = 0.9;
      for (let sp = 0; sp < 5; sp += 1) {
        const sparkX =
          rightWingX + ((Math.floor(nowMs * 0.045) * 67 + sp * 53) % wingW);
        const sparkY = sp % 2 === 0 ? wingY : wingY + wingH;
        ctx.fillStyle = sp % 2 === 0 ? BRAND_PALETTE.yellow : BRAND_PALETTE.cyan;
        ctx.fillRect(sparkX - 2, sparkY - 2, 4, 4);
      }
    }
  } else if (alarm.groundhogTriggered) {
    ctx.font = '800 22px "Press Start 2P", monospace';
    ctx.fillStyle = BRAND_PALETTE.lime;
    ctx.shadowColor = BRAND_PALETTE.yellow;
    ctx.shadowBlur = 14;
    ctx.fillText('06:00 AM', 407, wingY + 64);
  } else {
    ctx.font = '800 20px "Press Start 2P", monospace';
    ctx.fillStyle = BRAND_PALETTE.danger;
    ctx.fillText('ДЗЫНЬ!', 407, wingY + 64);
  }
  ctx.restore();

  // Центральная тактильная кнопка STOP
  const stopColor = isLocalInZone
    ? BRAND_PALETTE.lime
    : isReveal
      ? BRAND_PALETTE.danger
      : BRAND_PALETTE.magenta;
  const stopPulse = isLocalInZone ? 1 + Math.sin(nowMs * 0.016) * 0.045 : 1;

  ctx.save();
  ctx.scale(stopPulse, stopPulse);

  const btnGrad = ctx.createRadialGradient(0, -12, 8, 0, 0, alarm.stopRadius);
  if (isLocalInZone) {
    btnGrad.addColorStop(0, 'rgba(184, 255, 0, 0.34)');
    btnGrad.addColorStop(1, 'rgba(20, 40, 24, 0.72)');
  } else if (isReveal) {
    btnGrad.addColorStop(0, 'rgba(255, 59, 107, 0.3)');
    btnGrad.addColorStop(1, 'rgba(38, 12, 28, 0.78)');
  } else {
    btnGrad.addColorStop(0, 'rgba(255, 0, 229, 0.25)');
    btnGrad.addColorStop(1, 'rgba(28, 12, 44, 0.78)');
  }

  ctx.fillStyle = btnGrad;
  ctx.strokeStyle = stopColor;
  ctx.lineWidth = isLocalInZone ? 4.5 : 3.2;
  ctx.shadowColor = stopColor;
  ctx.shadowBlur = isLocalInZone ? 28 : 16;
  ctx.beginPath();
  ctx.arc(0, 0, alarm.stopRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, alarm.stopRadius - 11, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 21px "Press Start 2P", monospace';
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = stopColor;
  ctx.shadowBlur = 12;
  ctx.fillText('STOP', 0, isLocalInZone ? -9 : 0);
  ctx.shadowBlur = 0;

  if (isLocalInZone) {
    ctx.font = '700 9.5px "Press Start 2P", monospace';
    ctx.fillStyle = BRAND_PALETTE.yellow;
    ctx.fillText(touchMode ? 'ЖМИ СТОП!' : '[E / SPACE]', 0, 18);
  }
  ctx.restore();

  ctx.restore();
}

export function drawAlarmRevealBoard(
  ctx: CanvasRenderingContext2D,
  match: MatchState
): void {
  const alarm = match.alarmState;
  if (!alarm || alarm.records.length === 0) return;

  const sorted = [...alarm.records].sort((a, b) => {
    const aVal = a.absDiffMs ?? Number.POSITIVE_INFINITY;
    const bVal = b.absDiffMs ?? Number.POSITIVE_INFINITY;
    return aVal - bVal;
  });

  const rowH = 30;
  const panelW = 560;
  const panelH = 56 + sorted.length * rowH;
  const px = ARENA_CENTER.x - panelW / 2;
  const py = ARENA_BOUNDS.bottom - panelH - 12;

  ctx.save();
  ctx.fillStyle = 'rgba(16, 8, 30, 0.95)';
  ctx.strokeStyle = alarm.groundhogTriggered ? BRAND_PALETTE.yellow : BRAND_PALETTE.cyan;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 20;
  roundRectPath(ctx, px, py, panelW, panelH, 14);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 11.5px "Press Start 2P", monospace';
  ctx.fillStyle = BRAND_PALETTE.yellow;
  ctx.fillText(
    alarm.groundhogTriggered
      ? `06:00 ДЕНЬ СУРКА! • ЦЕЛЬ ${(alarm.targetMs / 1000).toFixed(2)}с`
      : `ИТОГИ ПОДХОДА #${alarm.attemptNumber} (ЦЕЛЬ ${(alarm.targetMs / 1000).toFixed(2)}с)`,
    ARENA_CENTER.x,
    py + 22
  );

  sorted.forEach((rec, idx) => {
    const player = match.players.find((p) => p.id === rec.playerId);
    const y = py + 52 + idx * rowH;

    if (rec.isPerfect || rec.isBest) {
      ctx.fillStyle = rec.isPerfect
        ? 'rgba(255, 217, 90, 0.12)'
        : 'rgba(184, 255, 0, 0.08)';
      roundRectPath(ctx, px + 10, y - 12, panelW - 20, 24, 6);
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.font = '800 13px "Rubik", sans-serif';
    ctx.fillStyle = rec.isLoser
      ? BRAND_PALETTE.danger
      : rec.isBest
        ? BRAND_PALETTE.lime
        : '#F7F4FF';
    ctx.fillText(player?.nickname ?? 'Игрок', px + 20, y);

    let diffLabel = 'НЕ НАЖАЛ';
    if (rec.locked && rec.lockedMs !== null && rec.signedDiffMs !== null) {
      const sign = rec.signedDiffMs >= 0 ? '+' : '-';
      const absSec = (Math.abs(rec.signedDiffMs) / 1000).toFixed(2);
      diffLabel = `${(rec.lockedMs / 1000).toFixed(2)}с (${sign}${absSec}с)`;
    }

    ctx.textAlign = 'right';
    ctx.font = '800 13px "Rubik", sans-serif';
    ctx.fillStyle = rec.isPerfect
      ? BRAND_PALETTE.yellow
      : rec.isLoser
        ? BRAND_PALETTE.danger
        : BRAND_PALETTE.cyan;
    const badge = rec.isPerfect
      ? ' • 06:00 GROUNDHOG!'
      : rec.isLoser
        ? ' • ДЗЫНЬ!'
        : '';
    ctx.fillText(`${diffLabel}${badge}`, px + panelW - 20, y);
  });

  ctx.restore();
}
