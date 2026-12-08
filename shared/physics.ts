import type { ArenaObstacle } from './types';

export interface ArenaBoundsRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function resolveCircleObstacles(
  x: number,
  y: number,
  radius: number,
  obstacles: readonly ArenaObstacle[],
  bounds: ArenaBoundsRect
): { x: number; y: number } {
  let rx = clamp(x, bounds.left + radius, bounds.right - radius);
  let ry = clamp(y, bounds.top + radius, bounds.bottom - radius);

  for (let pass = 0; pass < 2; pass += 1) {
    for (const obs of obstacles) {
      const closestX = clamp(rx, obs.x, obs.x + obs.w);
      const closestY = clamp(ry, obs.y, obs.y + obs.h);
      const dx = rx - closestX;
      const dy = ry - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          rx += (dx / dist) * push;
          ry += (dy / dist) * push;
        } else {
          // Центр внутри AABB: выталкиваем к ближайшей грани
          const leftPen = rx - obs.x;
          const rightPen = obs.x + obs.w - rx;
          const topPen = ry - obs.y;
          const bottomPen = obs.y + obs.h - ry;
          const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
          if (minPen === leftPen) {
            rx = obs.x - radius;
          } else if (minPen === rightPen) {
            rx = obs.x + obs.w + radius;
          } else if (minPen === topPen) {
            ry = obs.y - radius;
          } else {
            ry = obs.y + obs.h + radius;
          }
        }
      }
    }

    rx = clamp(rx, bounds.left + radius, bounds.right - radius);
    ry = clamp(ry, bounds.top + radius, bounds.bottom - radius);
  }

  return { x: rx, y: ry };
}

export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  pad: number = 0
): number | null {
  const minX = rx - pad;
  const maxX = rx + rw + pad;
  const minY = ry - pad;
  const maxY = ry + rh + pad;

  const dx = x2 - x1;
  const dy = y2 - y1;

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (x1 < minX || x1 > maxX) return null;
  } else {
    const invD = 1 / dx;
    let t1 = (minX - x1) * invD;
    let t2 = (maxX - x1) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (y1 < minY || y1 > maxY) return null;
  } else {
    const invD = 1 / dy;
    let t1 = (minY - y1) * invD;
    let t2 = (maxY - y1) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin;
}

export function segmentIntersectsCircle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  radius: number
): number | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const fx = x1 - cx;
  const fy = y1 - cy;

  const a = dx * dx + dy * dy;
  if (a < 1e-8) {
    return fx * fx + fy * fy <= radius * radius ? 0 : null;
  }

  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;

  if (c <= 0) {
    return 0;
  }

  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) {
    return null;
  }

  const sqrtDisc = Math.sqrt(discriminant);
  const t1 = (-b - sqrtDisc) / (2 * a);
  if (t1 >= 0 && t1 <= 1) {
    return t1;
  }
  return null;
}

export function raycastObstacles(
  x: number,
  y: number,
  angle: number,
  maxDist: number,
  obstacles: readonly ArenaObstacle[],
  bounds: ArenaBoundsRect,
  pad: number = 0
): { hitX: number; hitY: number; dist: number; hitObstacle: boolean } {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const endX = x + cos * maxDist;
  const endY = y + sin * maxDist;

  let bestT = 1;
  let hitObstacle = false;

  if (Math.abs(cos) > 1e-8) {
    const tLeft = (bounds.left + pad - x) / (cos * maxDist);
    const tRight = (bounds.right - pad - x) / (cos * maxDist);
    if (tLeft >= 0 && tLeft < bestT) bestT = tLeft;
    if (tRight >= 0 && tRight < bestT) bestT = tRight;
  }
  if (Math.abs(sin) > 1e-8) {
    const tTop = (bounds.top + pad - y) / (sin * maxDist);
    const tBottom = (bounds.bottom - pad - y) / (sin * maxDist);
    if (tTop >= 0 && tTop < bestT) bestT = tTop;
    if (tBottom >= 0 && tBottom < bestT) bestT = tBottom;
  }

  for (const obs of obstacles) {
    const t = segmentIntersectsRect(x, y, endX, endY, obs.x, obs.y, obs.w, obs.h, pad);
    if (t !== null && t < bestT) {
      bestT = t;
      hitObstacle = true;
    }
  }

  const dist = bestT * maxDist;
  return {
    hitX: x + cos * dist,
    hitY: y + sin * dist,
    dist,
    hitObstacle,
  };
}
