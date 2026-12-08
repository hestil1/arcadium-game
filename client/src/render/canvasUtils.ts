import { ARKAVRIK_SKINS } from '../../../shared/constants';
import type { ArkavrikSkinId } from '../../../shared/types';
import type { SpriteAsset } from './types';

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawHazardStripes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  stripePitch: number,
  stripeColor: string,
  bgColor?: string
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (bgColor) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(x, y, w, h);
  }

  ctx.fillStyle = stripeColor;
  const bandW = stripePitch * 0.48;
  for (let sx = x - h - stripePitch; sx < x + w + h + stripePitch; sx += stripePitch) {
    ctx.beginPath();
    ctx.moveTo(sx, y + h);
    ctx.lineTo(sx + bandW, y + h);
    ctx.lineTo(sx + bandW + h, y);
    ctx.lineTo(sx + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawIndustrialGear(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  teeth: number,
  angle: number,
  strokeColor: string,
  fillColor: string,
  lineWidth: number = 2
): void {
  const rootR = outerR * 0.84;
  const innerRimR = outerR * 0.54;
  const hubR = outerR * 0.22;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const step = (Math.PI * 2) / teeth;
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.52;
    const a3 = a0 + step * 0.7;
    if (i === 0) {
      ctx.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    } else {
      ctx.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    }
    ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR);
  }
  ctx.closePath();

  ctx.fillStyle = fillColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, innerRimR, 0, Math.PI * 2);
  ctx.stroke();

  const spokes = Math.min(6, Math.max(4, Math.floor(teeth / 3)));
  for (let s = 0; s < spokes; s += 1) {
    const sa = (s * Math.PI * 2) / spokes;
    ctx.beginPath();
    ctx.moveTo(Math.cos(sa) * hubR, Math.sin(sa) * hubR);
    ctx.lineTo(Math.cos(sa) * innerRimR, Math.sin(sa) * innerRimR);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function drawStarPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rotation: number
): void {
  ctx.beginPath();
  const total = points * 2;
  for (let i = 0; i < total; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rotation + (i * Math.PI) / points;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

export function createWhiteMaskCanvas(image: HTMLImageElement): HTMLCanvasElement {
  const offscreen = document.createElement('canvas');
  offscreen.width = image.naturalWidth || 256;
  offscreen.height = image.naturalHeight || 256;
  const octx = offscreen.getContext('2d');
  if (octx) {
    octx.imageSmoothingEnabled = false;
    octx.drawImage(image, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = '#FFFFFF';
    octx.fillRect(0, 0, offscreen.width, offscreen.height);
  }
  return offscreen;
}

export function preloadArkavrikSprites(): Map<ArkavrikSkinId, SpriteAsset> {
  const sprites = new Map<ArkavrikSkinId, SpriteAsset>();

  for (const skin of ARKAVRIK_SKINS) {
    const image = new Image();
    const asset: SpriteAsset = {
      status: 'loading',
      image,
      flashCanvas: null,
    };
    sprites.set(skin.id, asset);

    image.onload = () => {
      asset.status = 'ready';
      asset.flashCanvas = createWhiteMaskCanvas(image);
    };
    image.onerror = () => {
      console.error(`[GameRenderer] Failed to load Arkavrik sprite: ${skin.spritePath}`);
      asset.status = 'error';
    };
    image.src = skin.spritePath;
  }

  return sprites;
}
