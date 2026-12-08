import type {
  ArkavrikSkinId,
  ArkavrikSkinMeta,
  LobbyGameMode,
  LobbyModeOption,
  MinigameId,
  MinigameMeta,
} from './types';

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;

export const ARENA_BOUNDS = {
  left: 76,
  right: ARENA_WIDTH - 76,
  top: 120,
  bottom: ARENA_HEIGHT - 56,
} as const;

export const ARENA_CENTER = {
  x: ARENA_WIDTH / 2,
  y: (ARENA_BOUNDS.top + ARENA_BOUNDS.bottom) / 2,
} as const;

export const ROOM_CODE_LENGTH = 5;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const MIN_PLAYERS_TO_START = 2;
export const MAX_PLAYERS_PER_ROOM = 5;
export const MAX_NICKNAME_LENGTH = 16;

export const COUNTDOWN_SECONDS = 3;
export const ROUND_INTRO_DURATION_MS = 3_000;
export const ROUND_RESULTS_DURATION_MS = 3_000;

export const SERVER_TICK_HZ = 25;
export const SERVER_TICK_MS = Math.round(1000 / SERVER_TICK_HZ);

export const PLAYER_MOVE_SPEED = 350;
export const PLAYER_RADIUS = 30;
export const DASH_COOLDOWN_MS = 1_500;
export const DASH_DURATION_MS = 160;
export const DASH_SPEED = 840;
export const PUSH_KNOCKBACK_SPEED = 760;
export const KNOCKBACK_DAMPING_PER_SEC = 8.5;

export const TOURNAMENT_RANK_POINTS: readonly number[] = [3, 2, 1];

export const SAWS_DURATION_MS = 75_000;
export const SAWS_SPAWN_INTERVAL_NORMAL_MS = 15_000;
export const SAWS_SPAWN_INTERVAL_TURBO_MS = 10_000;
export const SAWS_TURBO_THRESHOLD_MS = 45_000;
export const SAWS_WARNING_LEAD_MS = 2_000;
export const SAW_RADIUS = 24;
export const SAW_GENERATOR_RADIUS = 44;
export const SAW_BASE_SPEED = 355;
export const SAW_SPEED_STEP = 22;

export const SHOOTOUT_DURATION_MS = 50_000;
export const SHOOTOUT_MAX_HP = 1;
export const SHOOTOUT_FIRE_COOLDOWN_MS = 420;
export const SHOOTOUT_BULLET_SPEED = 940;
export const SHOOTOUT_BULLET_RADIUS = 6;
export const SHOOTOUT_BONUS_INTERVAL_MS = 12_000;
export const SHOOTOUT_BONUS_RADIUS = 24;
export const SHOOTOUT_TRIPLE_SHOT_DURATION_MS = 5_000;
export const SHOOTOUT_TRIPLE_SHOT_SPREAD_RAD = 0.16;
export const SHOOTOUT_FATALITY_SLOWMO_MS = 600;
export const SHOOTOUT_SLOWMO_SCALE = 0.28;
export const SHOOTOUT_HIT_KNOCKBACK = 210;

export const CRAFTGUN_DURATION_MS = 60_000;
export const CRAFTGUN_MAX_HP = 2;
export const CRAFTGUN_FIRE_COOLDOWN_MS = 450;
export const CRAFTGUN_PART_RADIUS = 19;
export const CRAFTGUN_WORKBENCH_RADIUS = 48;
export const CRAFTGUN_DROP_LOCK_MS = 550;

export const CHAIRS_DURATION_MS = 90_000;
export const CHAIRS_MUSIC_MIN_MS = 4_000;
export const CHAIRS_MUSIC_MAX_MS = 8_000;
export const CHAIRS_SIT_TIMEOUT_MS = 4_000;
export const CHAIRS_KO_REVEAL_MS = 1_750;
export const CHAIR_RADIUS = 25;
export const CHAIR_GRAB_DISTANCE = 72;

export const ALARM_DURATION_MS = 95_000;
export const ALARM_TARGET_MIN_MS = 4_000;
export const ALARM_TARGET_MAX_MS = 7_000;
export const ALARM_HIDE_AFTER_MS = 2_000;
export const ALARM_TIMEOUT_AFTER_TARGET_MS = 3_000;
export const ALARM_REVEAL_DURATION_MS = 2_800;
export const ALARM_PERFECT_THRESHOLD_MS = 150;
export const ALARM_STOP_RADIUS = 96;
export const ALARM_DIAL_RADIUS = 250;

export const BRAND_PALETTE = {
  bgDeep: '#140B24',
  bgPanel: '#1A102E',
  bgCanvas: '#181622',
  gridPrimary: '#7B5CE6',
  gridHighlight: '#9D7BFF',
  titleStart: '#FFB38A',
  titleEnd: '#FF69B4',
  cyan: '#00F5D4',
  blue: '#4DB8FF',
  magenta: '#FF00E5',
  lime: '#B8FF00',
  yellow: '#FFD95A',
  danger: '#FF3B6B',
} as const;

export const MINIGAME_META: Record<MinigameId, MinigameMeta> = {
  alarm: {
    id: 'alarm',
    title: 'БУДИЛЬНИК',
    shortRule: 'Отсчитай время в уме, встань на кнопку STOP и нажми E или Space ближе всех к цели!',
    controlsHint: 'WASD — бег • E / Space в зоне STOP — стоп • Space вне зоны / Shift — толчок',
    durationMs: ALARM_DURATION_MS,
    accentColor: BRAND_PALETTE.yellow,
    badgeText: 'ТАЙМИНГ',
  },
  craftgun: {
    id: 'craftgun',
    title: 'СОБЕРИ ПУШКУ',
    shortRule: 'Собери Пружину, Отвёртку и Скотч на свой верстак, скрафти самострел и выбей соперников!',
    controlsHint: 'WASD — бег • Space — толчок (выбить деталь) / выстрел • ЛКМ — прицел и огонь',
    durationMs: CRAFTGUN_DURATION_MS,
    accentColor: BRAND_PALETTE.blue,
    badgeText: 'КРАФТ + ШУТЕР',
  },
  shootout: {
    id: 'shootout',
    title: 'ПЕРЕСТРЕЛКА',
    shortRule: 'Прячься за укрытиями, хватай Тройной выстрел в центре — 1 попадание и соперник выбывает!',
    controlsHint: 'WASD — бег • Мышь + ЛКМ / Space — выстрел • Shift — рывок',
    durationMs: SHOOTOUT_DURATION_MS,
    accentColor: BRAND_PALETTE.cyan,
    badgeText: 'ШУТЕР 1 HP',
  },
  chairs: {
    id: 'chairs',
    title: 'УСПЕЙ СЕСТЬ НА СТУЛ',
    shortRule: 'Кружи по танцполу, толкай соперников и займи зелёный стул, как только стихнет музыка!',
    controlsHint: 'WASD — бег • Space — толчок • Набежать / Space / E — сесть на стул',
    durationMs: CHAIRS_DURATION_MS,
    accentColor: BRAND_PALETTE.lime,
    badgeText: 'РЕАКЦИЯ',
  },
  saws: {
    id: 'saws',
    title: 'ПИЛЫ',
    shortRule: 'Уворачивайся от рикошетящих пил и толкай соперников под удар!',
    controlsHint: 'WASD / Стрелки — бег • Space — рывок-толчок',
    durationMs: SAWS_DURATION_MS,
    accentColor: BRAND_PALETTE.danger,
    badgeText: 'ВЫЖИВАНИЕ',
  },
};

export const TOURNAMENT_MINIGAME_ORDER: readonly MinigameId[] = [
  'alarm',
  'craftgun',
  'shootout',
  'chairs',
  'saws',
];

export const LOBBY_MODE_OPTIONS: readonly LobbyModeOption[] = [
  {
    id: 'tournament',
    title: 'ПАТИ-ТУРНИР',
    subtitle: 'Все 5 мини-игр подряд: Будильник → Пушка → Перестрелка → Стулья → Пилы (+3/+2/+1)',
    badge: '5 ИГР',
    accentColor: BRAND_PALETTE.yellow,
  },
  {
    id: 'alarm',
    title: 'БЫСТРАЯ: БУДИЛЬНИК',
    subtitle: 'Слепой секундомер ??.??: попади точнее всех в кнопку STOP (4–7 сек)',
    badge: '1 РАУНД',
    accentColor: BRAND_PALETTE.yellow,
  },
  {
    id: 'craftgun',
    title: 'БЫСТРАЯ: СОБЕРИ ПУШКУ',
    subtitle: 'Неоновый гараж: 3 детали на верстак, выбивание толчком и самострел (60 сек)',
    badge: '1 РАУНД',
    accentColor: BRAND_PALETTE.blue,
  },
  {
    id: 'shootout',
    title: 'БЫСТРАЯ: ПЕРЕСТРЕЛКА',
    subtitle: 'Неоновый полигон: 1 HP (один выстрел — выбывание), укрытия и 3X-огонь в центре (50 сек)',
    badge: '1 РАУНД',
    accentColor: BRAND_PALETTE.cyan,
  },
  {
    id: 'chairs',
    title: 'БЫСТРАЯ: СТУЛЬЯ',
    subtitle: 'Неоновый танцпол: музыкальные стулья с барьером и вылетом K.O.!',
    badge: '1 РАУНД',
    accentColor: BRAND_PALETTE.lime,
  },
  {
    id: 'saws',
    title: 'БЫСТРАЯ: ПИЛЫ',
    subtitle: 'Механический цех: рикошетящие пилы и толчки на выживание (75 сек)',
    badge: '1 РАУНД',
    accentColor: BRAND_PALETTE.danger,
  },
];

export const VALID_LOBBY_MODES: readonly LobbyGameMode[] = [
  'tournament',
  'alarm',
  'craftgun',
  'shootout',
  'chairs',
  'saws',
];

export function isMarmokNickname(nickname: string): boolean {
  return nickname.trim().toLowerCase() === 'marmok';
}

export const ARKAVRIK_SKINS: readonly ArkavrikSkinMeta[] = [
  {
    id: 'base',
    label: 'Аркаврик',
    tagline: 'Классический неон',
    spritePath: '/assets/arkavrik/base.png',
    auraColor: BRAND_PALETTE.cyan,
  },
  {
    id: 'emo',
    label: 'Эмо-Аркаврик',
    tagline: 'Голубая чёлка',
    spritePath: '/assets/arkavrik/emo.png',
    auraColor: BRAND_PALETTE.blue,
  },
  {
    id: 'scientist',
    label: 'Учёный',
    tagline: 'Очки и пробирка',
    spritePath: '/assets/arkavrik/scientist.png',
    auraColor: BRAND_PALETTE.lime,
  },
  {
    id: 'tennis',
    label: 'Теннисист',
    tagline: 'Неоновая ракетка',
    spritePath: '/assets/arkavrik/tennis.png',
    auraColor: BRAND_PALETTE.magenta,
  },
  {
    id: 'gentleman',
    label: 'Джентльмен',
    tagline: 'Бабочка и цветок',
    spritePath: '/assets/arkavrik/gentleman.png',
    auraColor: BRAND_PALETTE.yellow,
  },
  {
    id: 'marmok',
    label: 'Мармок',
    tagline: 'Луший! Секретный скин',
    spritePath: '/assets/arkavrik/marmok.png',
    auraColor: '#FF2A3C',
    secret: true,
  },
] as const;

export const PUBLIC_ARKAVRIK_SKINS: readonly ArkavrikSkinMeta[] = ARKAVRIK_SKINS.filter(
  (skin) => !skin.secret
);

export const SKIN_BY_ID: Record<ArkavrikSkinId, ArkavrikSkinMeta> = {
  base: ARKAVRIK_SKINS[0],
  emo: ARKAVRIK_SKINS[1],
  scientist: ARKAVRIK_SKINS[2],
  tennis: ARKAVRIK_SKINS[3],
  gentleman: ARKAVRIK_SKINS[4],
  marmok: ARKAVRIK_SKINS[5],
};
