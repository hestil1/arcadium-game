import type {
  MatchState,
  MatchVisualEvent,
  MinigameId,
  PlayerActionPayload,
  PlayerInputPayload,
  PlayerMatchState,
  RoundEndReason,
} from '../../shared/types';

export interface InternalPlayerState extends PlayerMatchState {
  dashTimeLeftMs: number;
  dashDirX: number;
  dashDirY: number;
  dashHitIds: Set<string>;
  knockbackVx: number;
  knockbackVy: number;
  shootCooldownLeftMs: number;
  eliminatedOrder: number;
  roundsWon: number;
  lastPushedBy: string | null;
  lastPushedAtMs: number;
}

export interface RoundRankItem {
  playerId: string;
  tieGroupKey: string;
  statLabel: string;
}

export interface MinigameContext {
  state: MatchState;
  players: InternalPlayerState[];
  inputs: Map<string, PlayerInputPayload>;
  nowMs: number;
  nextEntityId: (prefix: string) => string;
  emitEvent: (ev: Omit<MatchVisualEvent, 'id'>) => void;
  eliminatePlayer: (
    player: InternalPlayerState,
    killerId?: string,
    label?: string
  ) => void;
  triggerBanner: (text: string, color: string, durationMs: number) => void;
  triggerSlowMo: (durationMs: number) => void;
  custom: Record<string, unknown>;
}

export interface MinigameDefinition {
  id: MinigameId;
  setupRound: (ctx: MinigameContext) => void;
  stepRound: (
    ctx: MinigameContext,
    dt: number
  ) => { roundEnded: boolean; endReason?: RoundEndReason };
  handleAction?: (
    ctx: MinigameContext,
    player: InternalPlayerState,
    action: PlayerActionPayload
  ) => void;
  rankRoundPlayers: (ctx: MinigameContext) => RoundRankItem[];
}
