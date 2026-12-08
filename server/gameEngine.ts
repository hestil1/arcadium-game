import {
  BRAND_PALETTE,
  DASH_COOLDOWN_MS,
  MINIGAME_META,
  ROUND_INTRO_DURATION_MS,
  ROUND_RESULTS_DURATION_MS,
  SHOOTOUT_SLOWMO_SCALE,
  TOURNAMENT_MINIGAME_ORDER,
  TOURNAMENT_RANK_POINTS,
} from '../shared/constants';
import { clamp } from '../shared/physics';
import type {
  LobbyGameMode,
  LobbyPlayer,
  MatchEndReason,
  MatchResultEntry,
  MatchResults,
  MatchState,
  MatchVisualEvent,
  MinigameId,
  PlayerActionPayload,
  PlayerInputPayload,
  PlayerMatchState,
  RoundEndReason,
  RoundSummaryEntry,
} from '../shared/types';
import { getMinigameDefinition } from './minigames/registry';
import { DEFAULT_PLAYER_INPUT } from './minigames/sharedMechanics';
import type { InternalPlayerState, MinigameContext } from './minigames/types';

interface TimedVisualEvent {
  event: MatchVisualEvent;
  emittedAt: number;
}

export interface MatchRuntime {
  state: MatchState;
  mode: LobbyGameMode;
  roundQueue: MinigameId[];
  players: InternalPlayerState[];
  inputs: Map<string, PlayerInputPayload>;
  departedPlayers: Map<string, InternalPlayerState>;
  eventLog: TimedVisualEvent[];
  eventSeq: number;
  entitySeq: number;
  eliminationSeq: number;
  custom: Record<string, unknown>;
}

const EVENT_RETENTION_MS = 1_200;

function toPublicPlayerState(p: InternalPlayerState): PlayerMatchState {
  return {
    id: p.id,
    nickname: p.nickname,
    skin: p.skin,
    auraColor: p.auraColor,
    x: p.x,
    y: p.y,
    vx: p.vx,
    vy: p.vy,
    facing: p.facing,
    isMoving: p.isMoving,
    alive: p.alive,
    hp: p.hp,
    maxHp: p.maxHp,
    hasGun: p.hasGun,
    aimAngle: p.aimAngle,
    tripleShotLeftMs: p.tripleShotLeftMs,
    dashCooldownLeftMs: p.dashCooldownLeftMs,
    dashCooldownTotalMs: p.dashCooldownTotalMs,
    isDashing: p.isDashing,
    carryingPart: p.carryingPart,
    craftedCount: p.craftedCount,
    seatedChairId: p.seatedChairId,
    roundSubWins: p.roundSubWins,
    alarmLocked: p.alarmLocked,
    tournamentScore: p.tournamentScore,
    kills: p.kills,
    pushes: p.pushes,
    damageDealt: p.damageDealt,
    survivalMs: p.survivalMs,
  };
}

function buildRoundQueue(mode: LobbyGameMode): MinigameId[] {
  if (mode === 'tournament') {
    return [...TOURNAMENT_MINIGAME_ORDER];
  }
  return [mode];
}

function createMinigameContext(runtime: MatchRuntime, nowMs: number): MinigameContext {
  return {
    state: runtime.state,
    players: runtime.players,
    inputs: runtime.inputs,
    nowMs,
    nextEntityId: (prefix: string) => {
      runtime.entitySeq += 1;
      return `${prefix}-${runtime.entitySeq}`;
    },
    emitEvent: (ev) => {
      runtime.eventSeq += 1;
      runtime.eventLog.push({
        event: {
          ...ev,
          id: runtime.eventSeq,
        },
        emittedAt: nowMs,
      });
    },
    eliminatePlayer: (player, _killerId, label) => {
      if (!player.alive) return;
      runtime.eliminationSeq += 1;
      player.alive = false;
      player.vx = 0;
      player.vy = 0;
      player.isMoving = false;
      player.isDashing = false;
      player.dashTimeLeftMs = 0;
      player.eliminatedOrder = runtime.eliminationSeq;

      runtime.eventSeq += 1;
      runtime.eventLog.push({
        event: {
          id: runtime.eventSeq,
          type: 'eliminated',
          x: player.x,
          y: player.y,
          color: player.auraColor,
          playerId: player.id,
          text: label ?? 'ВЫБЫЛ!',
        },
        emittedAt: nowMs,
      });
    },
    triggerBanner: (text, color, durationMs) => {
      runtime.state.bannerText = text;
      runtime.state.bannerColor = color;
      runtime.state.bannerLeftMs = durationMs;
    },
    triggerSlowMo: (durationMs) => {
      runtime.state.slowMoLeftMs = Math.max(runtime.state.slowMoLeftMs, durationMs);
    },
    custom: runtime.custom,
  };
}

function setupCurrentRound(runtime: MatchRuntime, nowMs: number): void {
  const minigameId = runtime.roundQueue[runtime.state.roundIndex];
  const meta = MINIGAME_META[minigameId];
  const def = getMinigameDefinition(minigameId);

  runtime.eliminationSeq = 0;
  runtime.custom = {};

  for (const player of runtime.players) {
    player.vx = 0;
    player.vy = 0;
    player.isMoving = false;
    player.alive = true;
    player.hp = 1;
    player.maxHp = 1;
    player.hasGun = false;
    player.aimAngle = 0;
    player.tripleShotLeftMs = 0;
    player.dashCooldownLeftMs = 0;
    player.dashCooldownTotalMs = DASH_COOLDOWN_MS;
    player.isDashing = false;
    player.carryingPart = null;
    player.craftedCount = 0;
    player.seatedChairId = null;
    player.roundSubWins = 0;
    player.alarmLocked = false;
    player.dashTimeLeftMs = 0;
    player.dashDirX = 1;
    player.dashDirY = 0;
    player.dashHitIds.clear();
    player.knockbackVx = 0;
    player.knockbackVy = 0;
    player.shootCooldownLeftMs = 0;
    player.eliminatedOrder = 0;
    player.survivalMs = 0;
    player.lastPushedBy = null;
    player.lastPushedAtMs = 0;
  }

  runtime.state.minigameId = minigameId;
  runtime.state.minigameTitle = meta.title;
  runtime.state.minigameRule = meta.shortRule;
  runtime.state.controlsHint = meta.controlsHint;
  runtime.state.roundPhase = 'ROUND_INTRO';
  runtime.state.roundPhaseTimeLeftMs = ROUND_INTRO_DURATION_MS;
  runtime.state.roundPhaseDurationMs = ROUND_INTRO_DURATION_MS;
  runtime.state.roundElapsedMs = 0;
  runtime.state.durationMs = meta.durationMs;
  runtime.state.timeLeftMs = meta.durationMs;
  runtime.state.slowMoLeftMs = 0;
  runtime.state.bannerText = null;
  runtime.state.bannerColor = null;
  runtime.state.bannerLeftMs = 0;
  runtime.state.sawGenerator = null;
  runtime.state.bonusPad = null;
  runtime.state.obstacles = [];
  runtime.state.saws = [];
  runtime.state.bullets = [];
  runtime.state.bonuses = [];
  runtime.state.craftParts = [];
  runtime.state.workbenches = [];
  runtime.state.chairsState = null;
  runtime.state.alarmState = null;
  runtime.state.roundSummary = null;

  const ctx = createMinigameContext(runtime, nowMs);
  def.setupRound(ctx);
  runtime.custom = ctx.custom;
  runtime.state.players = runtime.players.map(toPublicPlayerState);
}

export function createInitialMatchState(
  players: readonly LobbyPlayer[],
  matchId: number,
  mode: LobbyGameMode = 'tournament'
): MatchRuntime {
  const roundQueue = buildRoundQueue(mode);
  const firstMinigameId = roundQueue[0];
  const firstMeta = MINIGAME_META[firstMinigameId];
  const nowMs = Date.now();

  const internalPlayers: InternalPlayerState[] = players.map((player) => ({
    id: player.id,
    nickname: player.nickname,
    skin: player.skin,
    auraColor: player.auraColor,
    x: 640,
    y: 392,
    vx: 0,
    vy: 0,
    facing: 1,
    isMoving: false,
    alive: true,
    hp: 1,
    maxHp: 1,
    hasGun: false,
    aimAngle: 0,
    tripleShotLeftMs: 0,
    dashCooldownLeftMs: 0,
    dashCooldownTotalMs: DASH_COOLDOWN_MS,
    isDashing: false,
    carryingPart: null,
    craftedCount: 0,
    seatedChairId: null,
    roundSubWins: 0,
    alarmLocked: false,
    tournamentScore: 0,
    kills: 0,
    pushes: 0,
    damageDealt: 0,
    survivalMs: 0,
    dashTimeLeftMs: 0,
    dashDirX: 1,
    dashDirY: 0,
    dashHitIds: new Set<string>(),
    knockbackVx: 0,
    knockbackVy: 0,
    shootCooldownLeftMs: 0,
    eliminatedOrder: 0,
    roundsWon: 0,
    lastPushedBy: null,
    lastPushedAtMs: 0,
  }));

  const inputs = new Map<string, PlayerInputPayload>();
  for (const player of players) {
    inputs.set(player.id, { ...DEFAULT_PLAYER_INPUT });
  }

  const state: MatchState = {
    matchId,
    mode,
    roundIndex: 0,
    roundsTotal: roundQueue.length,
    minigameId: firstMinigameId,
    minigameTitle: firstMeta.title,
    minigameRule: firstMeta.shortRule,
    controlsHint: firstMeta.controlsHint,
    roundPhase: 'ROUND_INTRO',
    roundPhaseTimeLeftMs: ROUND_INTRO_DURATION_MS,
    roundPhaseDurationMs: ROUND_INTRO_DURATION_MS,
    roundElapsedMs: 0,
    timeLeftMs: firstMeta.durationMs,
    durationMs: firstMeta.durationMs,
    slowMoLeftMs: 0,
    bannerText: null,
    bannerColor: null,
    bannerLeftMs: 0,
    sawGenerator: null,
    bonusPad: null,
    obstacles: [],
    saws: [],
    bullets: [],
    bonuses: [],
    craftParts: [],
    workbenches: [],
    chairsState: null,
    alarmState: null,
    players: [],
    roundSummary: null,
    recentEvents: [],
  };

  const runtime: MatchRuntime = {
    state,
    mode,
    roundQueue,
    players: internalPlayers,
    inputs,
    departedPlayers: new Map<string, InternalPlayerState>(),
    eventLog: [],
    eventSeq: 0,
    entitySeq: 0,
    eliminationSeq: 0,
    custom: {},
  };

  setupCurrentRound(runtime, nowMs);
  return runtime;
}

export function setPlayerInput(
  runtime: MatchRuntime,
  playerId: string,
  input: PlayerInputPayload
): void {
  if (!runtime.inputs.has(playerId)) {
    return;
  }
  const prev = runtime.inputs.get(playerId) ?? DEFAULT_PLAYER_INPUT;
  runtime.inputs.set(playerId, {
    up: Boolean(input.up),
    down: Boolean(input.down),
    left: Boolean(input.left),
    right: Boolean(input.right),
    aimAngle:
      typeof input.aimAngle === 'number' && Number.isFinite(input.aimAngle)
        ? input.aimAngle
        : prev.aimAngle,
  });
}

export function triggerPlayerAction(
  runtime: MatchRuntime,
  playerId: string,
  action: PlayerActionPayload,
  nowMs: number
): void {
  if (runtime.state.roundPhase !== 'PLAYING') {
    return;
  }
  const player = runtime.players.find((p) => p.id === playerId);
  if (!player || !player.alive) {
    return;
  }

  const def = getMinigameDefinition(runtime.state.minigameId);
  if (!def.handleAction) {
    return;
  }

  const ctx = createMinigameContext(runtime, nowMs);
  def.handleAction(ctx, player, action);
  runtime.custom = ctx.custom;
}

export function removePlayerFromMatch(runtime: MatchRuntime, playerId: string): void {
  const index = runtime.players.findIndex((p) => p.id === playerId);
  if (index !== -1) {
    const [removed] = runtime.players.splice(index, 1);
    removed.vx = 0;
    removed.vy = 0;
    removed.isMoving = false;
    removed.alive = false;
    runtime.departedPlayers.set(playerId, removed);
  }
  runtime.inputs.delete(playerId);
  runtime.state.players = runtime.players.map(toPublicPlayerState);
}

function finalizeCurrentRound(
  runtime: MatchRuntime,
  reason: RoundEndReason,
  nowMs: number
): void {
  const ctx = createMinigameContext(runtime, nowMs);
  const def = getMinigameDefinition(runtime.state.minigameId);
  const ranked = def.rankRoundPlayers(ctx);

  const entries: RoundSummaryEntry[] = [];
  let currentRank = 1;
  let prevTieKey: string | null = null;

  ranked.forEach((item, index) => {
    const player = runtime.players.find((p) => p.id === item.playerId);
    if (!player) return;

    if (prevTieKey !== null && item.tieGroupKey !== prevTieKey) {
      currentRank = index + 1;
    }
    prevTieKey = item.tieGroupKey;

    const roundPoints = TOURNAMENT_RANK_POINTS[currentRank - 1] ?? 0;
    player.tournamentScore += roundPoints;
    if (currentRank === 1) {
      player.roundsWon += 1;
    }

    entries.push({
      rank: currentRank,
      id: player.id,
      nickname: player.nickname,
      skin: player.skin,
      auraColor: player.auraColor,
      roundPoints,
      totalTournamentPoints: player.tournamentScore,
      alive: player.alive,
      hp: player.hp,
      maxHp: player.maxHp,
      kills: player.kills,
      pushes: player.pushes,
      survivalMs: player.survivalMs,
      statLabel: item.statLabel,
    });
  });

  const winnerIds = entries.filter((e) => e.rank === 1).map((e) => e.id);

  runtime.state.roundPhase = 'ROUND_RESULTS';
  runtime.state.roundPhaseTimeLeftMs = ROUND_RESULTS_DURATION_MS;
  runtime.state.roundPhaseDurationMs = ROUND_RESULTS_DURATION_MS;
  runtime.state.slowMoLeftMs = 0;
  runtime.state.bullets = [];
  runtime.state.roundSummary = {
    roundIndex: runtime.state.roundIndex,
    roundsTotal: runtime.state.roundsTotal,
    minigameId: runtime.state.minigameId,
    minigameTitle: runtime.state.minigameTitle,
    reason,
    winnerIds,
    entries,
  };
  runtime.state.players = runtime.players.map(toPublicPlayerState);
}

export function stepMatch(
  runtime: MatchRuntime,
  dtSeconds: number,
  nowMs: number
): { finished: boolean; roundPhaseChanged: boolean } {
  const dt = clamp(dtSeconds, 0, 0.05);
  const prevRoundPhase = runtime.state.roundPhase;

  runtime.eventLog = runtime.eventLog.filter(
    (entry) => nowMs - entry.emittedAt <= EVENT_RETENTION_MS
  );

  if (runtime.state.bannerLeftMs > 0) {
    runtime.state.bannerLeftMs = Math.max(0, runtime.state.bannerLeftMs - dt * 1000);
    if (runtime.state.bannerLeftMs <= 0) {
      runtime.state.bannerText = null;
      runtime.state.bannerColor = null;
    }
  }

  if (runtime.state.roundPhase === 'ROUND_INTRO') {
    runtime.state.roundPhaseTimeLeftMs = Math.max(
      0,
      runtime.state.roundPhaseTimeLeftMs - dt * 1000
    );
    if (runtime.state.roundPhaseTimeLeftMs <= 0) {
      runtime.state.roundPhase = 'PLAYING';
      runtime.state.roundPhaseTimeLeftMs = runtime.state.durationMs;
      runtime.state.roundPhaseDurationMs = runtime.state.durationMs;
      runtime.state.timeLeftMs = runtime.state.durationMs;
      runtime.state.roundElapsedMs = 0;
    }
  } else if (runtime.state.roundPhase === 'PLAYING') {
    const isSlowMo = runtime.state.slowMoLeftMs > 0;
    if (isSlowMo) {
      runtime.state.slowMoLeftMs = Math.max(
        0,
        runtime.state.slowMoLeftMs - dt * 1000
      );
    }
    const simDt = isSlowMo ? dt * SHOOTOUT_SLOWMO_SCALE : dt;

    runtime.state.roundElapsedMs += simDt * 1000;
    runtime.state.timeLeftMs = Math.max(0, runtime.state.timeLeftMs - simDt * 1000);
    runtime.state.roundPhaseTimeLeftMs = runtime.state.timeLeftMs;

    const ctx = createMinigameContext(runtime, nowMs);
    const def = getMinigameDefinition(runtime.state.minigameId);
    const { roundEnded, endReason } = def.stepRound(ctx, simDt);
    runtime.custom = ctx.custom;

    if (roundEnded) {
      finalizeCurrentRound(runtime, endReason ?? 'TIME_UP', nowMs);
    }
  } else if (runtime.state.roundPhase === 'ROUND_RESULTS') {
    runtime.state.roundPhaseTimeLeftMs = Math.max(
      0,
      runtime.state.roundPhaseTimeLeftMs - dt * 1000
    );
    if (runtime.state.roundPhaseTimeLeftMs <= 0) {
      if (runtime.state.roundIndex + 1 < runtime.roundQueue.length) {
        runtime.state.roundIndex += 1;
        setupCurrentRound(runtime, nowMs);
      } else {
        runtime.state.recentEvents = runtime.eventLog.map((e) => e.event);
        runtime.state.players = runtime.players.map(toPublicPlayerState);
        return {
          finished: true,
          roundPhaseChanged: runtime.state.roundPhase !== prevRoundPhase,
        };
      }
    }
  }

  runtime.state.recentEvents = runtime.eventLog.map((e) => e.event);
  runtime.state.players = runtime.players.map(toPublicPlayerState);

  return {
    finished: false,
    roundPhaseChanged: runtime.state.roundPhase !== prevRoundPhase,
  };
}

export function buildMatchResults(
  runtime: MatchRuntime,
  endReason: MatchEndReason
): MatchResults {
  const combined: Array<{ player: InternalPlayerState; stillConnected: boolean }> = [
    ...runtime.players.map((player) => ({ player, stillConnected: true })),
    ...Array.from(runtime.departedPlayers.values()).map((player) => ({
      player,
      stillConnected: false,
    })),
  ];

  combined.sort((a, b) => {
    if (a.stillConnected !== b.stillConnected) {
      return a.stillConnected ? -1 : 1;
    }
    if (b.player.tournamentScore !== a.player.tournamentScore) {
      return b.player.tournamentScore - a.player.tournamentScore;
    }
    if (b.player.roundsWon !== a.player.roundsWon) {
      return b.player.roundsWon - a.player.roundsWon;
    }
    if (b.player.kills !== a.player.kills) {
      return b.player.kills - a.player.kills;
    }
    if (b.player.pushes !== a.player.pushes) {
      return b.player.pushes - a.player.pushes;
    }
    return a.player.nickname.localeCompare(b.player.nickname, 'ru');
  });

  const activeOnly = combined.filter((item) => item.stillConnected);
  const topScore = activeOnly.length > 0 ? activeOnly[0].player.tournamentScore : -1;

  const entries: MatchResultEntry[] = combined.map((item, idx) => {
    const isWinner =
      item.stillConnected &&
      (endReason === 'NOT_ENOUGH_PLAYERS'
        ? activeOnly.length === 1
        : item.player.tournamentScore === topScore);

    return {
      rank: idx + 1,
      id: item.player.id,
      nickname: item.player.nickname,
      skin: item.player.skin,
      auraColor: item.player.auraColor,
      score: item.player.tournamentScore,
      kills: item.player.kills,
      pushes: item.player.pushes,
      roundsWon: item.player.roundsWon,
      isWinner,
      stillConnected: item.stillConnected,
    };
  });

  return {
    matchId: runtime.state.matchId,
    mode: runtime.mode,
    endReason,
    winnerIds: entries.filter((entry) => entry.isWinner).map((entry) => entry.id),
    entries,
  };
}

export function cloneMatchState(state: MatchState): MatchState {
  return {
    ...state,
    sawGenerator: state.sawGenerator ? { ...state.sawGenerator } : null,
    bonusPad: state.bonusPad ? { ...state.bonusPad } : null,
    obstacles: state.obstacles.map((o) => ({ ...o })),
    saws: state.saws.map((s) => ({ ...s })),
    bullets: state.bullets.map((b) => ({ ...b })),
    bonuses: state.bonuses.map((b) => ({ ...b })),
    craftParts: state.craftParts.map((part) => ({ ...part })),
    workbenches: state.workbenches.map((wb) => ({
      ...wb,
      parts: { ...wb.parts },
    })),
    chairsState: state.chairsState
      ? {
          ...state.chairsState,
          chairs: state.chairsState.chairs.map((c) => ({ ...c })),
          lastKoPlayerIds: [...state.chairsState.lastKoPlayerIds],
        }
      : null,
    alarmState: state.alarmState
      ? {
          ...state.alarmState,
          records: state.alarmState.records.map((r) => ({ ...r })),
        }
      : null,
    players: state.players.map((p) => ({ ...p })),
    roundSummary: state.roundSummary
      ? {
          ...state.roundSummary,
          winnerIds: [...state.roundSummary.winnerIds],
          entries: state.roundSummary.entries.map((e) => ({ ...e })),
        }
      : null,
    recentEvents: state.recentEvents.map((ev) => ({ ...ev })),
  };
}

export const DEFAULT_TOURNAMENT_BANNER_COLOR = BRAND_PALETTE.yellow;
