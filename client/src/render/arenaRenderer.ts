import {
  ARENA_BOUNDS,
  ARENA_CENTER,
  BRAND_PALETTE,
  SAW_GENERATOR_RADIUS,
} from '../../../shared/constants';
import type {
  ArenaObstacle,
  BonusEntity,
  MatchState,
} from '../../../shared/types';
import {
  drawHazardStripes,
  drawIndustrialGear,
  roundRectPath,
} from './canvasUtils';

export function isMeatBoyModeActive(match: MatchState | null | undefined): boolean {
  if (!match || match.minigameId !== 'saws') {
    return false;
  }
  return (
    match.saws.length >= 3 ||
    (match.sawGenerator?.totalSpawned ?? 0) >= 3 ||
    match.saws.some((s) => s.variant === 'meatboy')
  );
}

const AMBIENT_STARS: ReadonlyArray<{ rx: number; ry: number; phase: number; size: number }> = [
  { rx: 0.08, ry: 0.28, phase: 0.3, size: 2 },
  { rx: 0.16, ry: 0.64, phase: 1.4, size: 2 },
  { rx: 0.24, ry: 0.41, phase: 2.6, size: 3 },
  { rx: 0.37, ry: 0.25, phase: 3.7, size: 2 },
  { rx: 0.52, ry: 0.72, phase: 0.9, size: 2 },
  { rx: 0.66, ry: 0.31, phase: 4.4, size: 2 },
  { rx: 0.79, ry: 0.67, phase: 2.1, size: 3 },
  { rx: 0.89, ry: 0.36, phase: 5.2, size: 2 },
  { rx: 0.94, ry: 0.58, phase: 1.8, size: 2 },
];

export function drawSynthwaveBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nowMs: number,
  gridOffset: number,
  match?: MatchState | null
): void {
  const minigameId = match?.minigameId;
  const meatBoy = isMeatBoyModeActive(match);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (meatBoy) {
    grad.addColorStop(0, '#1D081E');
    grad.addColorStop(0.5, '#190E22');
    grad.addColorStop(1, '#1D081E');
  } else {
    grad.addColorStop(0, BRAND_PALETTE.bgDeep);
    grad.addColorStop(0.5, BRAND_PALETTE.bgCanvas);
    grad.addColorStop(1, BRAND_PALETTE.bgDeep);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const topBand = h * 0.2;
  const bottomBandStart = h * 0.78;
  const cx = w * 0.5;

  const gridTint = meatBoy
    ? '#FF2E63'
    : minigameId === 'saws'
      ? '#C84B78'
      : minigameId === 'alarm'
        ? '#9D7BFF'
        : minigameId === 'craftgun'
          ? '#5C8AE6'
          : minigameId === 'chairs'
            ? '#B255F0'
            : BRAND_PALETTE.gridPrimary;

  const horizonGlowColor = meatBoy ? BRAND_PALETTE.danger : BRAND_PALETTE.gridHighlight;

  // Мягкое свечение на линиях горизонта (как на референсах Аркадиума)
  ctx.save();
  const topBloom = ctx.createLinearGradient(0, topBand - 24, 0, topBand + 26);
  topBloom.addColorStop(0, 'rgba(157, 123, 255, 0)');
  topBloom.addColorStop(0.5, meatBoy ? 'rgba(255, 46, 99, 0.16)' : 'rgba(157, 123, 255, 0.14)');
  topBloom.addColorStop(1, 'rgba(157, 123, 255, 0)');
  ctx.fillStyle = topBloom;
  ctx.fillRect(0, topBand - 24, w, 50);

  const botBloom = ctx.createLinearGradient(0, bottomBandStart - 26, 0, bottomBandStart + 24);
  botBloom.addColorStop(0, 'rgba(157, 123, 255, 0)');
  botBloom.addColorStop(0.5, meatBoy ? 'rgba(255, 46, 99, 0.16)' : 'rgba(157, 123, 255, 0.14)');
  botBloom.addColorStop(1, 'rgba(157, 123, 255, 0)');
  ctx.fillStyle = botBloom;
  ctx.fillRect(0, bottomBandStart - 26, w, 50);

  // Редкие пиксельные искорки на тёмной сцене
  for (const star of AMBIENT_STARS) {
    const twinkle = 0.15 + 0.25 * (0.5 + 0.5 * Math.sin(nowMs * 0.0024 + star.phase));
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = horizonGlowColor;
    ctx.fillRect(Math.round(star.rx * w), Math.round(star.ry * h), star.size, star.size);
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = gridTint;
  ctx.lineWidth = 1.25;

  const rayCount = 14;
  for (let i = -rayCount; i <= rayCount; i += 1) {
    const ratio = i / rayCount;
    const horizonX = cx + ratio * w * 0.42;
    const outerX = cx + ratio * w * 1.18;
    ctx.globalAlpha = 0.4 - Math.abs(ratio) * 0.12;
    ctx.beginPath();
    ctx.moveTo(outerX, 0);
    ctx.lineTo(horizonX, topBand);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(horizonX, bottomBandStart);
    ctx.lineTo(outerX, h);
    ctx.stroke();
  }

  // Плавное движение перспективных горизонтальных линий к зрителю
  const scrollPhase = (gridOffset % 60) / 60;
  const steps = 7;
  for (let s = 0; s < steps; s += 1) {
    const t = (s + scrollPhase) / steps;
    const yTop = topBand * (1 - t * t);
    const yBot = bottomBandStart + (h - bottomBandStart) * (t * t);
    ctx.globalAlpha = 0.18 + t * 0.36;

    ctx.beginPath();
    ctx.moveTo(0, yTop);
    ctx.lineTo(w, yTop);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, yBot);
    ctx.lineTo(w, yBot);
    ctx.stroke();
  }

  // Чёткие линии горизонта
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = horizonGlowColor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, topBand);
  ctx.lineTo(w, topBand);
  ctx.moveTo(0, bottomBandStart);
  ctx.lineTo(w, bottomBandStart);
  ctx.stroke();

  ctx.restore();
}

export function drawArenaSurface(
  ctx: CanvasRenderingContext2D,
  match: MatchState | null,
  nowMs: number,
  gridOffset: number
): void {
  const x = ARENA_BOUNDS.left;
  const y = ARENA_BOUNDS.top;
  const w = ARENA_BOUNDS.right - ARENA_BOUNDS.left;
  const h = ARENA_BOUNDS.bottom - ARENA_BOUNDS.top;
  const minigameId = match?.minigameId;
  const isSaws = minigameId === 'saws';
  const isCraftgun = minigameId === 'craftgun';
  const isChairs = minigameId === 'chairs';
  const isAlarm = minigameId === 'alarm';
  const meatBoy = isMeatBoyModeActive(match);
  const chairsSitActive = Boolean(isChairs && match?.chairsState?.subPhase === 'SIT');

  const borderColor = meatBoy
    ? '#FF2A55'
    : isSaws
      ? '#FF5E8A'
      : chairsSitActive
        ? BRAND_PALETTE.lime
        : isCraftgun
          ? BRAND_PALETTE.blue
          : isAlarm
            ? BRAND_PALETTE.yellow
            : BRAND_PALETTE.gridHighlight;

  ctx.save();
  ctx.fillStyle = meatBoy
    ? 'rgba(34, 9, 28, 0.9)'
    : isSaws
      ? 'rgba(24, 12, 36, 0.88)'
      : isCraftgun
        ? 'rgba(17, 15, 34, 0.88)'
        : 'rgba(18, 12, 34, 0.88)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = chairsSitActive || meatBoy ? 4.2 : 3;
  ctx.shadowColor = meatBoy
    ? '#FF1E56'
    : isSaws
      ? BRAND_PALETTE.danger
      : chairsSitActive
        ? BRAND_PALETTE.lime
        : isAlarm
          ? BRAND_PALETTE.yellow
          : isCraftgun
            ? BRAND_PALETTE.blue
            : BRAND_PALETTE.gridPrimary;
  ctx.shadowBlur = chairsSitActive || meatBoy ? 28 : 18;
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.clip();

  if (isSaws) {
    // Шестерёнки под сеткой/стеклом пола рисуем ДО сетки цеха
    drawSawsUnderfloorGears(ctx, x, y, w, h, nowMs, meatBoy);
  }

  if (isChairs) {
    drawChairsTiles(ctx, x, y, w, h, match, nowMs, chairsSitActive);
  }

  // Напольная сетка арены
  ctx.strokeStyle = meatBoy
    ? 'rgba(255, 42, 85, 0.22)'
    : isSaws
      ? 'rgba(255, 94, 138, 0.14)'
      : isCraftgun
        ? 'rgba(77, 184, 255, 0.17)'
        : isAlarm
          ? 'rgba(255, 217, 90, 0.14)'
          : 'rgba(123, 92, 230, 0.2)';
  ctx.lineWidth = 1;
  const cell = 60;
  for (let gx = x - cell + (gridOffset % cell); gx <= x + w; gx += cell) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y; gy <= y + h; gy += cell) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  if (isSaws) {
    drawSawsFloor(ctx, x, y, w, h, nowMs, meatBoy);
  } else if (isCraftgun) {
    drawCraftgunFloor(ctx, x, y, w, h, nowMs);
  } else if (isChairs) {
    drawChairsLighting(ctx, x, y, w, h, match, nowMs, chairsSitActive);
  } else if (isAlarm) {
    drawAlarmFloor(ctx, x, y, w, h, match, nowMs);
  } else {
    drawShootoutFloor(ctx, x, y, w, h, nowMs);
  }

  // Тонкая внутренняя неоновая рамка и угловые скобы арены
  drawArenaInnerTrim(ctx, x, y, w, h, borderColor, meatBoy);

  ctx.restore();
}

function drawArenaInnerTrim(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
  meatBoy: boolean
): void {
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.globalAlpha = meatBoy ? 0.35 : 0.18;
  ctx.lineWidth = 1;
  roundRectPath(ctx, x + 7, y + 7, w - 14, h - 14, 13);
  ctx.stroke();

  const bracket = 22;
  const pad = 11;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.2;
  const corners: Array<[number, number, number, number]> = [
    [x + pad, y + pad, 1, 1],
    [x + w - pad, y + pad, -1, 1],
    [x + pad, y + h - pad, 1, -1],
    [x + w - pad, y + h - pad, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * bracket, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * bracket);
    ctx.stroke();
  }
  ctx.restore();
}

/* ================= 4. ТАНЦПОЛ ТЕЛЕШОУ (СТУЛЬЯ) ================= */
function drawChairsTiles(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  match: MatchState | null,
  nowMs: number,
  chairsSitActive: boolean
): void {
  const tile = 68;
  const isMusic = match?.chairsState?.subPhase === 'MUSIC';
  const barrierR = match?.chairsState?.barrierRadius ?? 140;
  const beatWave = nowMs * 0.014;
  const cols = Math.ceil(w / tile);
  const rows = Math.ceil(h / tile);

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const tx = x + c * tile + tile * 0.5;
      const ty = y + r * tile + tile * 0.5;
      const dist = Math.hypot(tx - ARENA_CENTER.x, ty - ARENA_CENTER.y);
      const isAlt = (r + c) % 2 === 0;

      if (chairsSitActive) {
        const centerBoost = dist <= barrierR + 40 ? 0.16 : 0.04;
        const flash = 0.05 + centerBoost + (isAlt ? 0.08 : 0.02);
        ctx.fillStyle = `rgba(184, 255, 0, ${flash})`;
      } else if (isMusic) {
        // Пульсирующие в такт волны от красного барьера по танцполу
        const ringWave = 0.5 + 0.5 * Math.sin(beatWave - dist * 0.022);
        const nearBarrier = Math.abs(dist - barrierR) < 75 ? 0.07 : 0;
        const alpha = 0.04 + (isAlt ? 0.05 : 0.02) + ringWave * 0.085 + nearBarrier;
        ctx.fillStyle = isAlt
          ? `rgba(255, 0, 229, ${alpha})`
          : (r * 3 + c) % 3 === 0
            ? `rgba(255, 59, 107, ${alpha})`
            : `rgba(0, 245, 212, ${alpha * 0.85})`;
      } else {
        ctx.fillStyle = isAlt
          ? 'rgba(255, 59, 107, 0.06)'
          : 'rgba(123, 92, 230, 0.04)';
      }

      ctx.fillRect(x + c * tile + 1, y + r * tile + 1, tile - 3, tile - 3);
    }
  }
}

function drawChairsLighting(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  match: MatchState | null,
  nowMs: number,
  chairsSitActive: boolean
): void {
  const isMusic = match?.chairsState?.subPhase === 'MUSIC';
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (chairsSitActive) {
    // Резкий зелёный фокус прожекторов на центр с кольцом стульев
    const spotSources: Array<[number, number]> = [
      [x + 40, y],
      [x + w - 40, y],
      [x + 40, y + h],
      [x + w - 40, y + h],
    ];
    for (const [sx, sy] of spotSources) {
      const grad = ctx.createLinearGradient(sx, sy, ARENA_CENTER.x, ARENA_CENTER.y);
      grad.addColorStop(0, 'rgba(184, 255, 0, 0.22)');
      grad.addColorStop(1, 'rgba(184, 255, 0, 0.03)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ARENA_CENTER.x - 125, ARENA_CENTER.y);
      ctx.lineTo(ARENA_CENTER.x + 125, ARENA_CENTER.y);
      ctx.closePath();
      ctx.fill();
    }

    const centerSpot = ctx.createRadialGradient(
      ARENA_CENTER.x,
      ARENA_CENTER.y,
      16,
      ARENA_CENTER.x,
      ARENA_CENTER.y,
      230
    );
    centerSpot.addColorStop(0, 'rgba(184, 255, 0, 0.22)');
    centerSpot.addColorStop(0.65, 'rgba(0, 245, 212, 0.08)');
    centerSpot.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = centerSpot;
    ctx.beginPath();
    ctx.arc(ARENA_CENTER.x, ARENA_CENTER.y, 230, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Мягкие качающиеся лучи прожекторов телешоу во время музыки
    const sweepA = Math.sin(nowMs * 0.0024) * 180;
    const sweepB = Math.cos(nowMs * 0.0029) * 180;
    const alpha = isMusic ? 0.13 : 0.06;

    const beam1 = ctx.createLinearGradient(x, y, ARENA_CENTER.x + sweepA, y + h);
    beam1.addColorStop(0, `rgba(255, 0, 229, ${alpha})`);
    beam1.addColorStop(1, 'rgba(255, 0, 229, 0)');
    ctx.fillStyle = beam1;
    ctx.beginPath();
    ctx.moveTo(x + 24, y);
    ctx.lineTo(ARENA_CENTER.x + sweepA - 135, y + h);
    ctx.lineTo(ARENA_CENTER.x + sweepA + 135, y + h);
    ctx.closePath();
    ctx.fill();

    const beam2 = ctx.createLinearGradient(x + w, y, ARENA_CENTER.x + sweepB, y + h);
    beam2.addColorStop(0, `rgba(0, 245, 212, ${alpha})`);
    beam2.addColorStop(1, 'rgba(0, 245, 212, 0)');
    ctx.fillStyle = beam2;
    ctx.beginPath();
    ctx.moveTo(x + w - 24, y);
    ctx.lineTo(ARENA_CENTER.x + sweepB - 135, y + h);
    ctx.lineTo(ARENA_CENTER.x + sweepB + 135, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Эквалайзер шоу по нижнему борту арены
  const eqBars = 24;
  for (let b = 0; b < eqBars; b += 1) {
    const bx = x + 38 + (b * (w - 76)) / (eqBars - 1);
    const level = isMusic
      ? 6 + Math.abs(Math.sin(nowMs * 0.016 + b * 0.72)) * 20
      : chairsSitActive
        ? 14
        : 4;
    ctx.fillStyle = chairsSitActive
      ? 'rgba(184, 255, 0, 0.42)'
      : b % 2 === 0
        ? 'rgba(255, 0, 229, 0.34)'
        : 'rgba(0, 245, 212, 0.34)';
    ctx.fillRect(bx - 8, y + h - level - 4, 16, level);
  }
}

/* ================= 5. МЕХАНИЧЕСКИЙ ЦЕХ (ПИЛЫ) ================= */
function drawSawsUnderfloorGears(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  nowMs: number,
  meatBoy: boolean
): void {
  const speedMul = meatBoy ? 2.1 : 1;
  const baseRot = nowMs * 0.00055 * speedMul;
  const stroke = meatBoy ? 'rgba(255, 42, 85, 0.24)' : 'rgba(157, 123, 255, 0.16)';
  const fill = meatBoy ? 'rgba(70, 12, 34, 0.28)' : 'rgba(34, 20, 62, 0.26)';
  const accentStroke = meatBoy ? 'rgba(184, 255, 0, 0.18)' : 'rgba(0, 245, 212, 0.13)';

  // Крупные сцепленные шестерёнки под решётчатым полом цеха
  drawIndustrialGear(ctx, ARENA_CENTER.x, ARENA_CENTER.y, 138, 16, baseRot, stroke, fill, 2.2);
  drawIndustrialGear(
    ctx,
    ARENA_CENTER.x - 216,
    ARENA_CENTER.y - 72,
    92,
    12,
    -baseRot * (16 / 12) + 0.2,
    accentStroke,
    fill,
    1.8
  );
  drawIndustrialGear(
    ctx,
    ARENA_CENTER.x + 216,
    ARENA_CENTER.y + 72,
    92,
    12,
    -baseRot * (16 / 12),
    accentStroke,
    fill,
    1.8
  );
  drawIndustrialGear(
    ctx,
    x + 120,
    y + h - 86,
    84,
    11,
    baseRot * 1.15,
    stroke,
    fill,
    1.6
  );
  drawIndustrialGear(
    ctx,
    x + w - 120,
    y + 86,
    84,
    11,
    -baseRot * 1.15,
    stroke,
    fill,
    1.6
  );
}

function drawSawsFloor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  nowMs: number,
  meatBoy: boolean
): void {
  // Чёрно-жёлтые предупреждающие полосы по периметру цеха
  drawHazardStripes(
    ctx,
    x + 14,
    y + 3,
    w - 28,
    10,
    26,
    meatBoy ? 'rgba(255, 42, 85, 0.42)' : 'rgba(255, 217, 90, 0.34)',
    'rgba(16, 8, 28, 0.6)'
  );
  drawHazardStripes(
    ctx,
    x + 14,
    y + h - 13,
    w - 28,
    10,
    26,
    meatBoy ? 'rgba(255, 42, 85, 0.42)' : 'rgba(255, 217, 90, 0.34)',
    'rgba(16, 8, 28, 0.6)'
  );

  // Чёрно-жёлтая предупреждающая площадка вокруг центрального генератора пил
  const baySize = (SAW_GENERATOR_RADIUS + 30) * 2;
  const bayX = ARENA_CENTER.x - baySize / 2;
  const bayY = ARENA_CENTER.y - baySize / 2;

  ctx.save();
  roundRectPath(ctx, bayX, bayY, baySize, baySize, 18);
  ctx.clip();
  drawHazardStripes(
    ctx,
    bayX,
    bayY,
    baySize,
    baySize,
    22,
    meatBoy ? 'rgba(255, 59, 107, 0.38)' : 'rgba(255, 217, 90, 0.34)',
    'rgba(16, 9, 28, 0.78)'
  );
  ctx.restore();

  // Внутренний вырез площадки под турбину генератора
  ctx.save();
  ctx.fillStyle = meatBoy ? 'rgba(30, 8, 24, 0.92)' : 'rgba(18, 11, 34, 0.92)';
  ctx.strokeStyle = meatBoy ? BRAND_PALETTE.danger : 'rgba(255, 217, 90, 0.55)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, bayX + 10, bayY + 10, baySize - 20, baySize - 20, 13);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = meatBoy ? 'rgba(255, 42, 85, 0.5)' : 'rgba(255, 217, 90, 0.45)';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, bayX, bayY, baySize, baySize, 18);
  ctx.stroke();
  ctx.restore();

  // Диагональные направляющие безопасности
  ctx.strokeStyle = meatBoy ? 'rgba(255, 42, 85, 0.24)' : 'rgba(255, 59, 107, 0.15)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(x + 20, y + 20);
  ctx.lineTo(bayX, bayY);
  ctx.moveTo(x + w - 20, y + 20);
  ctx.lineTo(bayX + baySize, bayY);
  ctx.moveTo(x + 20, y + h - 20);
  ctx.lineTo(bayX, bayY + baySize);
  ctx.moveTo(x + w - 20, y + h - 20);
  ctx.lineTo(bayX + baySize, bayY + baySize);
  ctx.stroke();
  ctx.setLineDash([]);

  // Напряжённое красно-кислотное свечение арены в MEAT BOY MODE!
  if (meatBoy) {
    const pulse = 0.16 + 0.08 * Math.sin(nowMs * 0.01);
    const vig = ctx.createRadialGradient(
      ARENA_CENTER.x,
      ARENA_CENTER.y,
      160,
      ARENA_CENTER.x,
      ARENA_CENTER.y,
      620
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.78, `rgba(255, 24, 76, ${pulse})`);
    vig.addColorStop(1, `rgba(184, 255, 0, ${pulse * 0.7})`);
    ctx.fillStyle = vig;
    ctx.fillRect(x, y, w, h);
  }

  ctx.font = '700 10px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = meatBoy ? 'rgba(255, 82, 119, 0.42)' : 'rgba(255, 217, 90, 0.24)';
  ctx.fillText(
    meatBoy ? '★ MEAT BOY MODE // OVERDRIVE ★' : 'ЦЕХ #5 • ГЕНЕРАТОР ЦИРКУЛЯРНЫХ ПИЛ',
    ARENA_CENTER.x,
    y + 32
  );

  ctx.font = '700 9px "Press Start 2P", monospace';
  ctx.fillStyle = meatBoy ? 'rgba(184, 255, 0, 0.28)' : 'rgba(157, 123, 255, 0.2)';
  ctx.textAlign = 'left';
  ctx.fillText('SMB-106', x + 24, y + h - 24);
  ctx.textAlign = 'right';
  ctx.fillText('CELESTE // CH.3', x + w - 24, y + h - 24);
}

/* ================= 2. ГАРАЖ-МАСТЕРСКАЯ (СОБЕРИ ПУШКУ) ================= */
function drawGarageWrenchSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rotation: number,
  scale: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);

  // Рукоять гаечного ключа
  roundRectPath(ctx, -44, -7, 88, 14, 4);
  ctx.fill();
  ctx.stroke();

  // Рожковые головки слева и справа
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.arc(side * 48, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Прорезь зева ключа (рисуем цветом пола поверх)
    ctx.save();
    ctx.fillStyle = 'rgba(17, 15, 34, 0.95)';
    ctx.fillRect(side > 0 ? 43 : -67, -6, 24, 12);
    ctx.restore();
  }

  ctx.restore();
}

function drawCraftgunFloor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  nowMs: number
): void {
  // Полосы ворот гаража сверху и снизу
  drawHazardStripes(
    ctx,
    ARENA_CENTER.x - 220,
    y + 3,
    440,
    9,
    24,
    'rgba(255, 217, 90, 0.28)',
    'rgba(14, 9, 26, 0.5)'
  );
  drawHazardStripes(
    ctx,
    ARENA_CENTER.x - 220,
    y + h - 12,
    440,
    9,
    24,
    'rgba(255, 217, 90, 0.28)',
    'rgba(14, 9, 26, 0.5)'
  );

  // Декоративные силуэты инструментов/гаечных ключей на полу мастерской (низкий контраст, не мешают деталям)
  ctx.save();
  ctx.fillStyle = 'rgba(77, 184, 255, 0.06)';
  ctx.strokeStyle = 'rgba(77, 184, 255, 0.13)';
  ctx.lineWidth = 1.8;
  drawGarageWrenchSilhouette(ctx, ARENA_CENTER.x - 170, ARENA_CENTER.y - 84, -0.42, 0.92);
  drawGarageWrenchSilhouette(ctx, ARENA_CENTER.x + 172, ARENA_CENTER.y + 92, 0.54, 0.86);

  // Декоративная шестерёнка и гайки на фоне пола
  drawIndustrialGear(
    ctx,
    ARENA_CENTER.x,
    ARENA_CENTER.y + 6,
    68,
    10,
    nowMs * 0.00018,
    'rgba(77, 184, 255, 0.11)',
    'rgba(77, 184, 255, 0.03)',
    1.5
  );
  ctx.restore();

  // Чертёжная разметка центральной зоны крафта
  const zx = 256;
  const zy = 188;
  const zw = 768;
  const zh = 408;

  ctx.save();
  ctx.strokeStyle = 'rgba(77, 184, 255, 0.26)';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 8]);
  roundRectPath(ctx, zx, zy, zw, zh, 16);
  ctx.stroke();
  ctx.setLineDash([]);

  // Размерные засечки чертежа по углам зоны крафта
  ctx.strokeStyle = 'rgba(0, 245, 212, 0.34)';
  ctx.lineWidth = 2;
  const tick = 16;
  ctx.beginPath();
  ctx.moveTo(zx, zy + tick);
  ctx.lineTo(zx, zy);
  ctx.lineTo(zx + tick, zy);
  ctx.moveTo(zx + zw - tick, zy);
  ctx.lineTo(zx + zw, zy);
  ctx.lineTo(zx + zw, zy + tick);
  ctx.moveTo(zx, zy + zh - tick);
  ctx.lineTo(zx, zy + zh);
  ctx.lineTo(zx + tick, zy + zh);
  ctx.moveTo(zx + zw - tick, zy + zh);
  ctx.lineTo(zx + zw, zy + zh);
  ctx.lineTo(zx + zw, zy + zh - tick);
  ctx.stroke();

  ctx.font = '700 11px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(77, 184, 255, 0.26)';
  ctx.fillText('ГАРАЖ #2 • ЗОНА СБОРКИ САМОСТРЕЛА', ARENA_CENTER.x, zy - 14);

  ctx.font = '700 9px "Press Start 2P", monospace';
  ctx.fillStyle = 'rgba(255, 217, 90, 0.22)';
  ctx.fillText('ПРУЖИНА + ОТВЁРТКА + СИНЯЯ ИЗОЛЕНТА', ARENA_CENTER.x, zy + zh + 22);

  ctx.fillStyle = 'rgba(77, 184, 255, 0.19)';
  ctx.textAlign = 'left';
  ctx.fillText('СТО // БОКС 97', x + 24, y + 28);
  ctx.textAlign = 'right';
  ctx.fillText('САМОСТРЕЛ • МК-1', x + w - 24, y + 28);
  ctx.restore();
}

/* ================= 1. БУДИЛЬНИК (ХРОНО-АРЕНА) ================= */
function drawAlarmFloor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  match: MatchState | null,
  nowMs: number
): void {
  const isHidden = Boolean(
    match?.alarmState?.subPhase === 'COUNTING' && match.alarmState.isHidden
  );
  const groundhog = Boolean(match?.alarmState?.groundhogTriggered);

  ctx.save();
  ctx.strokeStyle = groundhog
    ? 'rgba(184, 255, 0, 0.22)'
    : isHidden
      ? 'rgba(255, 0, 229, 0.16)'
      : 'rgba(255, 217, 90, 0.14)';
  ctx.lineWidth = 1.5;

  // Радиальные лучи часового механизма вокруг циферблата
  for (let i = 0; i < 12; i += 1) {
    const a = (i * Math.PI * 2) / 12;
    ctx.beginPath();
    ctx.moveTo(ARENA_CENTER.x + Math.cos(a) * 268, ARENA_CENTER.y + Math.sin(a) * 268);
    ctx.lineTo(ARENA_CENTER.x + Math.cos(a) * 590, ARENA_CENTER.y + Math.sin(a) * 590);
    ctx.stroke();
  }

  // Внешняя пунктирная орбита времени
  ctx.setLineDash([10, 14]);
  ctx.beginPath();
  ctx.arc(ARENA_CENTER.x, ARENA_CENTER.y, 316, nowMs * 0.0004, nowMs * 0.0004 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // В фазе скрытого времени ??.?? — деликатные глитч-полосы сбитого времени по полу
  if (isHidden) {
    for (let g = 0; g < 4; g += 1) {
      const bandY =
        y + 40 + ((Math.floor(nowMs * 0.035) * 97 + g * 131) % Math.max(80, h - 80));
      const bandW = 140 + ((g * 83 + Math.floor(nowMs * 0.09)) % 220);
      const bandX =
        x + 30 + ((Math.floor(nowMs * 0.05) * 149 + g * 257) % Math.max(100, w - bandW - 60));
      ctx.fillStyle =
        g % 2 === 0 ? 'rgba(255, 0, 229, 0.09)' : 'rgba(0, 245, 212, 0.08)';
      ctx.fillRect(bandX, bandY, bandW, 4);
    }
  }

  ctx.font = '700 10px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = isHidden ? 'rgba(255, 0, 229, 0.34)' : 'rgba(255, 217, 90, 0.24)';
  ctx.fillText(
    isHidden ? 'ХРОНО-СБОЙ // ОТСЧИТЫВАЙ В УМЕ' : 'ХРОНО-АРЕНА // ПЕТЛЯ ВРЕМЕНИ',
    ARENA_CENTER.x,
    y + 26
  );

  ctx.font = '700 9px "Press Start 2P", monospace';
  ctx.fillStyle = groundhog ? 'rgba(184, 255, 0, 0.45)' : 'rgba(255, 217, 90, 0.2)';
  ctx.textAlign = 'left';
  ctx.fillText('05:59 -> 06:00', x + 22, y + 28);
  ctx.textAlign = 'right';
  ctx.fillText('FEB 02 // LOOP', x + w - 22, y + h - 20);
  ctx.restore();
}

/* ================= 3. ТАКТИЧЕСКИЙ ПОЛИГОН (ПЕРЕСТРЕЛКА) ================= */
function drawShootoutFloor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  nowMs: number
): void {
  const pulse = 0.17 + Math.sin(nowMs * 0.003) * 0.05;

  ctx.save();
  ctx.strokeStyle = `rgba(0, 245, 212, ${pulse})`;
  ctx.lineWidth = 2;

  // Центральная линия разделения секторов
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(ARENA_CENTER.x, y + 20);
  ctx.lineTo(ARENA_CENTER.x, ARENA_CENTER.y - 144);
  ctx.moveTo(ARENA_CENTER.x, ARENA_CENTER.y + 144);
  ctx.lineTo(ARENA_CENTER.x, y + h - 20);
  ctx.stroke();
  ctx.setLineDash([]);

  // Центральное тактическое кольцо вокруг бонус-пада
  ctx.beginPath();
  ctx.arc(ARENA_CENTER.x, ARENA_CENTER.y, 132, 0, Math.PI * 2);
  ctx.stroke();

  // Вращающиеся прицельные дуги полигона
  ctx.save();
  ctx.translate(ARENA_CENTER.x, ARENA_CENTER.y);
  ctx.rotate(nowMs * 0.0005);
  ctx.strokeStyle = 'rgba(255, 0, 229, 0.2)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + 0.22;
    ctx.beginPath();
    ctx.arc(0, 0, 148, a, a + 0.65);
    ctx.stroke();
  }
  ctx.restore();

  // Боковые стартовые зоны спавна (левый и правый фланг)
  ctx.strokeStyle = 'rgba(77, 184, 255, 0.22)';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, x + 36, ARENA_CENTER.y - 74, 106, 148, 12);
  ctx.stroke();
  roundRectPath(ctx, x + w - 142, ARENA_CENTER.y - 74, 106, 148, 12);
  ctx.stroke();

  ctx.font = '700 10px "Press Start 2P", monospace';
  ctx.fillStyle = 'rgba(0, 245, 212, 0.26)';
  ctx.textAlign = 'left';
  ctx.fillText('SECTOR A // Q3DM17', x + 24, y + 28);
  ctx.textAlign = 'right';
  ctx.fillText('UAC RANGE // SECTOR B', x + w - 24, y + h - 20);

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255, 0, 229, 0.22)';
  ctx.fillText('INSTAGIB • 1 HP', x + 24, y + h - 20);
  ctx.restore();
}

/* ================= ПРЕПЯТСТВИЯ, УКРЫТИЯ, БОНУСЫ И ПУЛИ ================= */
export function drawObstacles(
  ctx: CanvasRenderingContext2D,
  obstacles: readonly ArenaObstacle[],
  nowMs: number = 0
): void {
  for (const obs of obstacles) {
    ctx.save();
    const isPillar = obs.style === 'pillar';
    const isCrate = obs.style === 'crate';
    const isBratWall = obs.decal === 'БРАТ';
    const isStoCrate = obs.decal === 'СТО';

    const strokeColor = isPillar
      ? BRAND_PALETTE.magenta
      : isStoCrate
        ? BRAND_PALETTE.blue
        : isBratWall
          ? BRAND_PALETTE.yellow
          : isCrate
            ? BRAND_PALETTE.cyan
            : BRAND_PALETTE.gridHighlight;

    // Тёмная объёмная тень под укрытием
    ctx.fillStyle = 'rgba(8, 3, 18, 0.55)';
    roundRectPath(ctx, obs.x + 3, obs.y + 5, obs.w, obs.h, 8);
    ctx.fill();

    // Основной корпус укрытия
    const bodyGrad = ctx.createLinearGradient(obs.x, obs.y, obs.x, obs.y + obs.h);
    if (isPillar) {
      bodyGrad.addColorStop(0, '#2B164A');
      bodyGrad.addColorStop(1, '#190D2E');
    } else if (isCrate) {
      bodyGrad.addColorStop(0, '#231A3E');
      bodyGrad.addColorStop(1, '#150F29');
    } else {
      bodyGrad.addColorStop(0, '#271A45');
      bodyGrad.addColorStop(1, '#18102D');
    }

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = strokeColor;
    ctx.shadowBlur = 13;
    roundRectPath(ctx, obs.x, obs.y, obs.w, obs.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (isCrate) {
      // UAC / СТО ящик: предупреждающая полоса сверху и диагональные рёбра жёсткости
      drawHazardStripes(
        ctx,
        obs.x + 4,
        obs.y + 3,
        obs.w - 8,
        5,
        14,
        isStoCrate ? 'rgba(255, 217, 90, 0.45)' : 'rgba(0, 245, 212, 0.36)'
      );
      drawHazardStripes(
        ctx,
        obs.x + 4,
        obs.y + obs.h - 8,
        obs.w - 8,
        5,
        14,
        isStoCrate ? 'rgba(255, 217, 90, 0.45)' : 'rgba(0, 245, 212, 0.36)'
      );

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(obs.x + 8, obs.y + 10);
      ctx.lineTo(obs.x + obs.w - 8, obs.y + obs.h - 10);
      ctx.moveTo(obs.x + obs.w - 8, obs.y + 10);
      ctx.lineTo(obs.x + 8, obs.y + obs.h - 10);
      ctx.stroke();
    } else if (isPillar) {
      // Q3 колонна: вертикальные энергетические щели и пиксельные заклёпки
      const glowPulse = 0.45 + 0.25 * Math.sin(nowMs * 0.005 + obs.x);
      ctx.fillStyle = `rgba(255, 0, 229, ${glowPulse})`;
      ctx.fillRect(obs.x + 5, obs.y + 14, 3, obs.h - 28);
      ctx.fillRect(obs.x + obs.w - 8, obs.y + 14, 3, obs.h - 28);
    } else {
      // Тактическая стенка / БРАТ: предупреждающая кайма
      drawHazardStripes(
        ctx,
        obs.x + 5,
        obs.y + 3,
        obs.w - 10,
        4,
        14,
        isBratWall ? 'rgba(255, 217, 90, 0.5)' : 'rgba(157, 123, 255, 0.4)'
      );
    }

    // Внутренний контур и угловые пиксельные болты
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, obs.x + 5, obs.y + 5, obs.w - 10, obs.h - 10, 4);
    ctx.stroke();

    ctx.fillStyle = strokeColor;
    ctx.globalAlpha = 0.65;
    ctx.fillRect(obs.x + 5, obs.y + 5, 3, 3);
    ctx.fillRect(obs.x + obs.w - 8, obs.y + 5, 3, 3);
    ctx.fillRect(obs.x + 5, obs.y + obs.h - 8, 3, 3);
    ctx.fillRect(obs.x + obs.w - 8, obs.y + obs.h - 8, 3, 3);
    ctx.globalAlpha = 1;

    if (obs.decal) {
      const cx = obs.x + obs.w / 2;
      const cy = obs.y + obs.h / 2;

      // Тёмная плашка под декаль для идеальной читаемости
      ctx.fillStyle = 'rgba(14, 8, 28, 0.82)';
      const tagW = Math.min(obs.w - 10, obs.decal.length * 11 + 12);
      roundRectPath(ctx, cx - tagW / 2, cy - 9, tagW, 18, 4);
      ctx.fill();

      ctx.font = '700 10px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isPillar
        ? '#FF7AF0'
        : isBratWall || isStoCrate
          ? BRAND_PALETTE.yellow
          : BRAND_PALETTE.cyan;
      ctx.shadowColor = strokeColor;
      ctx.shadowBlur = 8;
      ctx.fillText(obs.decal, cx, cy + 1);
      ctx.shadowBlur = 0;
    }

    ctx.restore();
  }
}

export function drawBonusPad(
  ctx: CanvasRenderingContext2D,
  match: MatchState,
  nowMs: number
): void {
  const pad = match.bonusPad;
  if (!pad) return;

  const hasBonus = match.bonuses.length > 0;
  const progress = hasBonus
    ? 1
    : 1 - Math.max(0, Math.min(1, pad.nextSpawnInMs / pad.intervalMs));

  ctx.save();
  ctx.translate(pad.x, pad.y);

  const auraGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, 48);
  auraGrad.addColorStop(
    0,
    hasBonus ? 'rgba(255, 0, 229, 0.24)' : 'rgba(0, 245, 212, 0.12)'
  );
  auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(157, 123, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = hasBonus ? BRAND_PALETTE.magenta : BRAND_PALETTE.cyan;
  ctx.lineWidth = 3.8;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = hasBonus ? 16 : 8;
  ctx.beginPath();
  ctx.arc(0, 0, 42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  ctx.stroke();
  ctx.shadowBlur = 0;

  if (!hasBonus) {
    ctx.globalAlpha = 0.45 + Math.sin(nowMs * 0.005) * 0.15;
    ctx.font = '700 9px "Press Start 2P", monospace';
    ctx.fillStyle = BRAND_PALETTE.cyan;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('3X ОГОНЬ', 0, 0);
  }

  ctx.restore();
}

export function drawBonuses(
  ctx: CanvasRenderingContext2D,
  bonuses: readonly BonusEntity[],
  nowMs: number
): void {
  for (const bonus of bonuses) {
    const bob = Math.sin(nowMs * 0.006) * 5;
    const color = BRAND_PALETTE.magenta;

    ctx.save();
    ctx.translate(bonus.x, bonus.y + bob);

    // Вращающийся внешний голографический ромб
    ctx.save();
    ctx.rotate(nowMs * 0.0025);
    ctx.strokeStyle = 'rgba(255, 0, 229, 0.45)';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, -23, -23, 46, 46, 10);
    ctx.stroke();
    ctx.restore();

    ctx.shadowColor = color;
    ctx.shadowBlur = 20;
    ctx.fillStyle = 'rgba(22, 11, 40, 0.94)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, -18, -18, 36, 36, 9);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.font = '700 12px "Press Start 2P", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('3X', 0, 1);

    ctx.restore();
  }
}

export function drawBullets(ctx: CanvasRenderingContext2D, match: MatchState): void {
  if (match.bullets.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  for (const bullet of match.bullets) {
    const speed = Math.hypot(bullet.vx, bullet.vy) || 1;
    const dirX = bullet.vx / speed;
    const dirY = bullet.vy / speed;

    const longTailX = bullet.x - dirX * 36;
    const longTailY = bullet.y - dirY * 36;
    const midTailX = bullet.x - dirX * 18;
    const midTailY = bullet.y - dirY * 18;

    // Внешний мягкий неоновый шлейф пули
    const tailGrad = ctx.createLinearGradient(longTailX, longTailY, bullet.x, bullet.y);
    tailGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    tailGrad.addColorStop(1, bullet.color);
    ctx.strokeStyle = tailGrad;
    ctx.lineWidth = bullet.radius * 2.5;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(longTailX, longTailY);
    ctx.lineTo(bullet.x, bullet.y);
    ctx.stroke();

    // Насыщенное ядро трассера
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = bullet.color;
    ctx.lineWidth = bullet.radius * 1.5;
    ctx.beginPath();
    ctx.moveTo(midTailX, midTailY);
    ctx.lineTo(bullet.x, bullet.y);
    ctx.stroke();

    // Раскалённый белый наконечник
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, bullet.radius * 0.82, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
