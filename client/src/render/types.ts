import { BRAND_PALETTE } from '../../../shared/constants';
import type {
  ArkavrikSkinId,
  CraftPartType,
  MatchState,
  MatchVisualEvent,
} from '../../../shared/types';

export const SPRITE_DRAW_SIZE = 92;

export const CRAFT_PART_COLORS: Record<CraftPartType, string> = {
  spring: BRAND_PALETTE.cyan,
  screwdriver: BRAND_PALETTE.yellow,
  tape: BRAND_PALETTE.blue,
};

export const CRAFT_PART_SHORT: Record<CraftPartType, string> = {
  spring: 'ПРУЖ.',
  screwdriver: 'ОТВ.',
  tape: 'СКОТЧ',
};

export interface SpriteAsset {
  status: 'loading' | 'ready' | 'error';
  image: HTMLImageElement;
  flashCanvas: HTMLCanvasElement | null;
}

export interface DashAfterimage {
  x: number;
  y: number;
  facing: 1 | -1;
  alpha: number;
}

export interface VisualPlayer {
  id: string;
  nickname: string;
  skin: ArkavrikSkinId;
  auraColor: string;
  renderX: number;
  renderY: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  isMoving: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  hasGun: boolean;
  aimAngle: number;
  tripleShotLeftMs: number;
  dashCooldownLeftMs: number;
  dashCooldownTotalMs: number;
  isDashing: boolean;
  carryingPart: CraftPartType | null;
  craftedCount: number;
  seatedChairId: string | null;
  roundSubWins: number;
  alarmLocked: boolean;
  tournamentScore: number;
  walkPhase: number;
  idlePhase: number;
  squashX: number;
  squashY: number;
  flashAlpha: number;
  dashTrail: DashAfterimage[];
  dashTrailTimer: number;
}

export type ParticleShape = 'square' | 'spark' | 'star';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  shape?: ParticleShape;
  rotation?: number;
  vRot?: number;
}

export interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  subText?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface MuzzleFlash {
  x: number;
  y: number;
  angle: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export interface KoFlyout {
  skin: ArkavrikSkinId;
  auraColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
}

export type SpecialOverlayKind = 'groundhog' | 'craft_brat' | 'fatality' | 'meatboy';

export interface SpecialOverlayEffect {
  kind: SpecialOverlayKind;
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface RendererCallbacks {
  onMatchEvent?: (
    event: MatchVisualEvent,
    isLocalPlayer: boolean,
    match: MatchState | null
  ) => void;
}
