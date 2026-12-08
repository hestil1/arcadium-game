export type ArkavrikSkinId =
  | 'base'
  | 'emo'
  | 'scientist'
  | 'tennis'
  | 'gentleman'
  | 'marmok';

export interface ArkavrikSkinMeta {
  id: ArkavrikSkinId;
  label: string;
  tagline: string;
  spritePath: string;
  auraColor: string;
  secret?: boolean;
}

export type RoomPhase = 'LOBBY' | 'COUNTDOWN' | 'PLAYING' | 'RESULTS';

export type MinigameId = 'alarm' | 'craftgun' | 'shootout' | 'chairs' | 'saws';

export type LobbyGameMode = 'tournament' | MinigameId;

export type MatchRoundPhase = 'ROUND_INTRO' | 'PLAYING' | 'ROUND_RESULTS';

export type MatchEndReason = 'COMPLETED' | 'NOT_ENOUGH_PLAYERS';

export type RoundEndReason = 'LAST_SURVIVOR' | 'TIME_UP' | 'NOT_ENOUGH_PLAYERS';

export interface MinigameMeta {
  id: MinigameId;
  title: string;
  shortRule: string;
  controlsHint: string;
  durationMs: number;
  accentColor: string;
  badgeText: string;
}

export interface LobbyModeOption {
  id: LobbyGameMode;
  title: string;
  subtitle: string;
  badge: string;
  accentColor: string;
}

export interface LobbyPlayer {
  id: string;
  nickname: string;
  skin: ArkavrikSkinId;
  auraColor: string;
  isHost: boolean;
  ready: boolean;
  joinedAt: number;
}

export interface PlayerInputPayload {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  aimAngle?: number;
}

export type PlayerActionKind = 'dash' | 'shoot' | 'context';

export interface PlayerActionPayload {
  kind: PlayerActionKind;
  aimAngle?: number;
}

export type ObstacleStyle = 'pillar' | 'crate' | 'wall';

export interface ArenaObstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style: ObstacleStyle;
  decal?: string;
}

export interface SawEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  variant: 'neon' | 'meatboy';
}

export interface BulletEntity {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
}

export type BonusKind = 'triple_shot';

export interface BonusEntity {
  id: string;
  kind: BonusKind;
  x: number;
  y: number;
  radius: number;
}

export interface SawGeneratorState {
  x: number;
  y: number;
  radius: number;
  warningLeftMs: number;
  nextSpawnInMs: number;
  totalSpawned: number;
}

export interface BonusPadState {
  x: number;
  y: number;
  nextSpawnInMs: number;
  intervalMs: number;
}

export type CraftPartType = 'spring' | 'screwdriver' | 'tape';

export interface CraftPartEntity {
  id: string;
  type: CraftPartType;
  x: number;
  y: number;
  pickupLockPlayerId: string | null;
  pickupLockLeftMs: number;
}

export interface CraftWorkbenchState {
  playerId: string;
  nickname: string;
  auraColor: string;
  x: number;
  y: number;
  parts: Record<CraftPartType, boolean>;
  completed: boolean;
}

export type ChairsSubPhase = 'MUSIC' | 'SIT' | 'KO_REVEAL';

export interface ChairEntity {
  id: string;
  x: number;
  y: number;
  occupantId: string | null;
}

export interface ChairsState {
  subPhase: ChairsSubPhase;
  circleNumber: number;
  subPhaseTimeLeftMs: number;
  bestOfTwoMode: boolean;
  targetWins: number;
  barrierRadius: number;
  chairs: ChairEntity[];
  lastKoPlayerIds: string[];
  lastWinnerId: string | null;
}

export type AlarmSubPhase = 'COUNTING' | 'REVEAL';

export interface AlarmPlayerRecord {
  playerId: string;
  locked: boolean;
  lockedMs: number | null;
  signedDiffMs: number | null;
  absDiffMs: number | null;
  isPerfect: boolean;
  isLoser: boolean;
  isBest: boolean;
}

export interface AlarmState {
  subPhase: AlarmSubPhase;
  attemptNumber: number;
  targetMs: number;
  elapsedMs: number;
  hideAfterMs: number;
  isHidden: boolean;
  stopX: number;
  stopY: number;
  stopRadius: number;
  bestOfTwoMode: boolean;
  targetWins: number;
  revealTimeLeftMs: number;
  records: AlarmPlayerRecord[];
  groundhogTriggered: boolean;
}

export type MatchVisualEventType =
  | 'dash'
  | 'push'
  | 'shoot'
  | 'bullet_wall'
  | 'damage'
  | 'saw_warning'
  | 'saw_spawn'
  | 'saw_bounce'
  | 'eliminated'
  | 'bonus_spawn'
  | 'bonus_pickup'
  | 'easter_egg'
  | 'fatality'
  | 'part_pickup'
  | 'part_drop'
  | 'part_deposit'
  | 'craft_complete'
  | 'music_stop'
  | 'chair_sit'
  | 'ko'
  | 'clock_glitch'
  | 'clock_tick'
  | 'alarm_lock'
  | 'alarm_ring'
  | 'groundhog';

export interface MatchVisualEvent {
  id: number;
  type: MatchVisualEventType;
  x: number;
  y: number;
  color: string;
  playerId?: string;
  targetId?: string;
  text?: string;
  angle?: number;
  partType?: CraftPartType;
}

export interface PlayerMatchState {
  id: string;
  nickname: string;
  skin: ArkavrikSkinId;
  auraColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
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
  kills: number;
  pushes: number;
  damageDealt: number;
  survivalMs: number;
}

export interface RoundSummaryEntry {
  rank: number;
  id: string;
  nickname: string;
  skin: ArkavrikSkinId;
  auraColor: string;
  roundPoints: number;
  totalTournamentPoints: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  kills: number;
  pushes: number;
  survivalMs: number;
  statLabel: string;
}

export interface RoundSummary {
  roundIndex: number;
  roundsTotal: number;
  minigameId: MinigameId;
  minigameTitle: string;
  reason: RoundEndReason;
  winnerIds: string[];
  entries: RoundSummaryEntry[];
}

export interface MatchState {
  matchId: number;
  mode: LobbyGameMode;
  roundIndex: number;
  roundsTotal: number;
  minigameId: MinigameId;
  minigameTitle: string;
  minigameRule: string;
  controlsHint: string;
  roundPhase: MatchRoundPhase;
  roundPhaseTimeLeftMs: number;
  roundPhaseDurationMs: number;
  roundElapsedMs: number;
  timeLeftMs: number;
  durationMs: number;
  slowMoLeftMs: number;
  bannerText: string | null;
  bannerColor: string | null;
  bannerLeftMs: number;
  sawGenerator: SawGeneratorState | null;
  bonusPad: BonusPadState | null;
  obstacles: ArenaObstacle[];
  saws: SawEntity[];
  bullets: BulletEntity[];
  bonuses: BonusEntity[];
  craftParts: CraftPartEntity[];
  workbenches: CraftWorkbenchState[];
  chairsState: ChairsState | null;
  alarmState: AlarmState | null;
  players: PlayerMatchState[];
  roundSummary: RoundSummary | null;
  recentEvents: MatchVisualEvent[];
}

export interface MatchResultEntry {
  rank: number;
  id: string;
  nickname: string;
  skin: ArkavrikSkinId;
  auraColor: string;
  score: number;
  kills: number;
  pushes: number;
  roundsWon: number;
  isWinner: boolean;
  stillConnected: boolean;
}

export interface MatchResults {
  matchId: number;
  mode: LobbyGameMode;
  endReason: MatchEndReason;
  winnerIds: string[];
  entries: MatchResultEntry[];
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  selectedMode: LobbyGameMode;
  hostId: string;
  players: LobbyPlayer[];
  countdownSeconds: number;
  match: MatchState | null;
  results: MatchResults | null;
  minPlayers: number;
  maxPlayers: number;
}

export type RoomNoticeKind = 'info' | 'warning' | 'error' | 'host';

export interface RoomNotice {
  id: string;
  kind: RoomNoticeKind;
  message: string;
  timestamp: number;
}

export type AckResponse<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface RoomJoinedData {
  playerId: string;
  room: RoomSnapshot;
}

export interface CreateRoomPayload {
  nickname: string;
  skin?: ArkavrikSkinId;
}

export interface JoinRoomPayload {
  code: string;
  nickname: string;
  skin?: ArkavrikSkinId;
}

export interface SelectSkinPayload {
  skin: ArkavrikSkinId;
}

export interface SelectModePayload {
  mode: LobbyGameMode;
}

export interface ToggleReadyPayload {
  ready?: boolean;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: CreateRoomPayload,
    ack?: (res: AckResponse<RoomJoinedData>) => void
  ) => void;
  'room:join': (
    payload: JoinRoomPayload,
    ack?: (res: AckResponse<RoomJoinedData>) => void
  ) => void;
  'room:leave': (ack?: (res: AckResponse) => void) => void;
  'lobby:select_skin': (
    payload: SelectSkinPayload,
    ack?: (res: AckResponse) => void
  ) => void;
  'lobby:select_mode': (
    payload: SelectModePayload,
    ack?: (res: AckResponse) => void
  ) => void;
  'lobby:toggle_ready': (
    payload: ToggleReadyPayload,
    ack?: (res: AckResponse) => void
  ) => void;
  'room:start': (ack?: (res: AckResponse) => void) => void;
  'room:rematch': (ack?: (res: AckResponse) => void) => void;
  'room:return_to_lobby': (ack?: (res: AckResponse) => void) => void;
  'player:input': (payload: PlayerInputPayload) => void;
  'player:action': (payload: PlayerActionPayload) => void;
}

export interface ServerToClientEvents {
  'room:state': (snapshot: RoomSnapshot) => void;
  'match:state': (match: MatchState) => void;
  'room:notice': (notice: RoomNotice) => void;
}
