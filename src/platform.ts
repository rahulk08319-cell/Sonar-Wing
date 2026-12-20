import {
  BAT_SKINS,
  DEFAULT_ABILITY_ID,
  DEFAULT_SKIN_ID,
  DEFAULT_TRAIL_ID,
  ECHOLOCATION_ABILITIES,
  WING_TRAILS,
} from './cosmetics';
import {
  CustomCaveBlueprint,
  DailyLeaderboardEntry,
  EcholocationAbilityId,
  GlobalLeaderboardEntry,
  GridCell,
  SaveData,
} from './types';
import { ensureWellFormedUtf16, isSaveWithinSizeLimit, ytPlayables } from './ytPlayables';

const STORAGE_KEY = 'sonar_wing_save_v1';
const memoryFallback = new Map<string, string>();
let cloudSaveTimer: number | null = null;
let cloudPendingData: SaveData | null = null;
let cloudSaveInFlight: Promise<void> | null = null;

export const DEFAULT_SAVE: SaveData = {
  schemaVersion: 6,
  highestLevel: 1,
  totalMoths: 0,
  dailyCavesCompleted: 0,
  dailyStreak: 0,
  maxDailyStreak: 0,
  lastDailyDate: '',
  bestDailyPulses: null,
  bestSwarmDistance: 0,
  bestSwarmScore: 0,
  bestSwarmCheckpoints: 0,
  bestScore: 0,
  bossesPacified: 0,
  bossNestsCleared: 0,
  relicsCollected: 0,
  unlockedBadges: [],
  playerTag: '',
  selectedSkinId: DEFAULT_SKIN_ID,
  selectedTrailId: DEFAULT_TRAIL_ID,
  selectedAbilityId: DEFAULT_ABILITY_ID,
  dailyBoards: {},
  campaignBestPulses: {},
  customCaves: [],
  customBoards: {},
  muted: false,
};

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateString(): string {
  const now = new Date();
  now.setDate(now.getDate() - 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
  return `${months[mIdx]} ${parts[2]}`;
}

/**
 * Returns the active daily streak (0 if the player missed yesterday and hasn't cleared today).
 */
export function getEffectiveDailyStreak(save: SaveData, today = getTodayDateString()): number {
  if (save.dailyStreak <= 0 || !save.lastDailyDate) return 0;
  if (save.lastDailyDate === today || save.lastDailyDate === getYesterdayDateString()) {
    return save.dailyStreak;
  }
  return 0;
}

export function dateToSeed(dateStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1337;
}

export function formatDailySeedCode(dateStr: string): string {
  const seed = dateToSeed(`sonar-wing-${dateStr}`);
  return (seed & 0xffffff).toString(16).toUpperCase().padStart(6, '0');
}

export function sanitizePlayerTag(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 10);
}

function readLocalFallback(): unknown {
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Sandboxed iframe blocks localStorage; fall back to in-memory map
  }
  const mem = memoryFallback.get(STORAGE_KEY);
  if (mem) {
    try {
      return JSON.parse(mem);
    } catch {
      return null;
    }
  }
  return null;
}

function writeLocalFallback(data: SaveData): void {
  const serialized = JSON.stringify(data);
  memoryFallback.set(STORAGE_KEY, serialized);
  try {
    window.localStorage?.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignore SecurityError in sandboxed iframes
  }
}

function sanitizeCell(c: unknown, cols: number, rows: number): GridCell | null {
  if (!c || typeof c !== 'object') return null;
  const obj = c as Record<string, unknown>;
  const col = Number(obj.col);
  const row = Number(obj.row);
  if (!Number.isFinite(col) || !Number.isFinite(row)) return null;
  return {
    col: Math.max(0, Math.min(cols - 1, Math.floor(col))),
    row: Math.max(0, Math.min(rows - 1, Math.floor(row))),
  };
}

function sanitizeCellList(list: unknown, cols: number, rows: number, maxLen: number): GridCell[] {
  if (!Array.isArray(list)) return [];
  const out: GridCell[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const cell = sanitizeCell(item, cols, rows);
    if (!cell) continue;
    const key = `${cell.col},${cell.row}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cell);
    if (out.length >= maxLen) break;
  }
  return out;
}

export function sanitizeBlueprint(raw: unknown): CustomCaveBlueprint | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const cols = Number.isFinite(Number(obj.cols))
    ? Math.max(16, Math.min(44, Math.floor(Number(obj.cols))))
    : 28;
  const rows = Number.isFinite(Number(obj.rows))
    ? Math.max(10, Math.min(18, Math.floor(Number(obj.rows))))
    : 14;
  const cellSize = Number.isFinite(Number(obj.cellSize))
    ? Math.max(56, Math.min(96, Math.floor(Number(obj.cellSize))))
    : 76;
  const pulseBudget = Number.isFinite(Number(obj.pulseBudget))
    ? Math.max(4, Math.min(30, Math.floor(Number(obj.pulseBudget))))
    : 12;

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 40)
      : `cave_${Date.now().toString(36)}`;
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 28)
      : 'CUSTOM CAVERN';

  const start = sanitizeCell(obj.start, cols, rows) ?? { col: 1, row: Math.floor(rows / 2) };
  const exit = sanitizeCell(obj.exit, cols, rows) ?? { col: cols - 2, row: Math.floor(rows / 2) };

  return {
    id,
    name,
    cols,
    rows,
    cellSize,
    pulseBudget,
    start,
    exit,
    walls: sanitizeCellList(obj.walls, cols, rows, 320),
    stalactites: sanitizeCellList(obj.stalactites, cols, rows, 120),
    moths: sanitizeCellList(obj.moths, cols, rows, 32),
    crystals: sanitizeCellList(obj.crystals, cols, rows, 24),
    owls: sanitizeCellList(obj.owls, cols, rows, 16),
    updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : Date.now(),
  };
}

function hydrateBoards(rawBoards: unknown): Record<string, DailyLeaderboardEntry[]> {
  const boards: Record<string, DailyLeaderboardEntry[]> = {};
  if (rawBoards && typeof rawBoards === 'object') {
    for (const [k, v] of Object.entries(rawBoards as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        boards[k] = v
          .filter((e): e is DailyLeaderboardEntry => Boolean(e && typeof e === 'object'))
          .map((e) => ({
            pulses: Number.isFinite(e.pulses) ? e.pulses : 99,
            moths: Number.isFinite(e.moths) ? e.moths : 0,
            totalMoths: Number.isFinite(e.totalMoths) ? e.totalMoths : 5,
            timeSec: Number.isFinite(e.timeSec) ? e.timeSec : 0,
            timestamp: Number.isFinite(e.timestamp) ? e.timestamp : 0,
          }))
          .slice(0, 5);
      }
    }
  }
  return boards;
}

function hydrateSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_SAVE,
      unlockedBadges: [],
      dailyBoards: {},
      campaignBestPulses: {},
      customCaves: [],
      customBoards: {},
    };
  }
  const obj = raw as Record<string, unknown>;
  const boards = hydrateBoards(obj.dailyBoards);
  const customBoards = hydrateBoards(obj.customBoards);

  const campaignBestPulses: Record<string, number> = {};
  if (obj.campaignBestPulses && typeof obj.campaignBestPulses === 'object') {
    for (const [k, v] of Object.entries(obj.campaignBestPulses as Record<string, unknown>)) {
      if (Number.isFinite(Number(v)) && Number(v) >= 0) {
        campaignBestPulses[k] = Math.floor(Number(v));
      }
    }
  }

  const customCaves: CustomCaveBlueprint[] = [];
  if (Array.isArray(obj.customCaves)) {
    for (const item of obj.customCaves) {
      const clean = sanitizeBlueprint(item);
      if (clean) customCaves.push(clean);
      if (customCaves.length >= 12) break;
    }
  }

  const dailyStreak =
    Number.isFinite(obj.dailyStreak) && (obj.dailyStreak as number) >= 0
      ? Math.floor(obj.dailyStreak as number)
      : 0;
  const maxDailyStreak = Math.max(
    dailyStreak,
    Number.isFinite(obj.maxDailyStreak) && (obj.maxDailyStreak as number) >= 0
      ? Math.floor(obj.maxDailyStreak as number)
      : 0
  );
  const rawDailyCompleted =
    Number.isFinite(obj.dailyCavesCompleted) && (obj.dailyCavesCompleted as number) >= 0
      ? Math.floor(obj.dailyCavesCompleted as number)
      : 0;
  const inferredDailies = Math.max(Object.keys(boards).length, dailyStreak);

  // Infer bestDailyPulses from existing dailyBoards if upgrading from older save
  let bestDailyPulses: number | null =
    Number.isFinite(obj.bestDailyPulses) && (obj.bestDailyPulses as number) >= 0
      ? Math.floor(obj.bestDailyPulses as number)
      : null;
  for (const entries of Object.values(boards)) {
    for (const entry of entries) {
      if (Number.isFinite(entry.pulses)) {
        bestDailyPulses =
          bestDailyPulses === null ? entry.pulses : Math.min(bestDailyPulses, entry.pulses);
      }
    }
  }

  const unlockedBadges: string[] = [];
  if (Array.isArray(obj.unlockedBadges)) {
    const seen = new Set<string>();
    for (const b of obj.unlockedBadges) {
      if (typeof b === 'string' && b.trim().length > 0 && !seen.has(b)) {
        seen.add(b);
        unlockedBadges.push(b);
      }
    }
  }

  const selectedAbilityId: EcholocationAbilityId =
    typeof obj.selectedAbilityId === 'string' &&
    ECHOLOCATION_ABILITIES.some((a) => a.id === obj.selectedAbilityId)
      ? (obj.selectedAbilityId as EcholocationAbilityId)
      : DEFAULT_ABILITY_ID;

  return {
    schemaVersion: 6,
    highestLevel:
      Number.isFinite(obj.highestLevel) && (obj.highestLevel as number) >= 1
        ? Math.floor(obj.highestLevel as number)
        : 1,
    totalMoths:
      Number.isFinite(obj.totalMoths) && (obj.totalMoths as number) >= 0
        ? Math.floor(obj.totalMoths as number)
        : 0,
    dailyCavesCompleted: Math.max(rawDailyCompleted, inferredDailies),
    dailyStreak,
    maxDailyStreak,
    lastDailyDate: typeof obj.lastDailyDate === 'string' ? obj.lastDailyDate : '',
    bestDailyPulses,
    bestSwarmDistance:
      Number.isFinite(obj.bestSwarmDistance) && (obj.bestSwarmDistance as number) >= 0
        ? Math.floor(obj.bestSwarmDistance as number)
        : 0,
    bestSwarmScore:
      Number.isFinite(obj.bestSwarmScore) && (obj.bestSwarmScore as number) >= 0
        ? Math.floor(obj.bestSwarmScore as number)
        : 0,
    bestSwarmCheckpoints:
      Number.isFinite(obj.bestSwarmCheckpoints) && (obj.bestSwarmCheckpoints as number) >= 0
        ? Math.floor(obj.bestSwarmCheckpoints as number)
        : 0,
    bestScore: Math.max(
      Number.isFinite(obj.bestSwarmScore) && (obj.bestSwarmScore as number) >= 0
        ? Math.floor(obj.bestSwarmScore as number)
        : 0,
      Number.isFinite(obj.bestScore) && (obj.bestScore as number) >= 0
        ? Math.floor(obj.bestScore as number)
        : 0
    ),
    bossesPacified:
      Number.isFinite(obj.bossesPacified) && (obj.bossesPacified as number) >= 0
        ? Math.floor(obj.bossesPacified as number)
        : 0,
    bossNestsCleared:
      Number.isFinite(obj.bossNestsCleared) && (obj.bossNestsCleared as number) >= 0
        ? Math.floor(obj.bossNestsCleared as number)
        : 0,
    relicsCollected:
      Number.isFinite(obj.relicsCollected) && (obj.relicsCollected as number) >= 0
        ? Math.floor(obj.relicsCollected as number)
        : 0,
    unlockedBadges,
    playerTag: sanitizePlayerTag(obj.playerTag),
    selectedSkinId:
      typeof obj.selectedSkinId === 'string' && BAT_SKINS.some((s) => s.id === obj.selectedSkinId)
        ? obj.selectedSkinId
        : DEFAULT_SKIN_ID,
    selectedTrailId:
      typeof obj.selectedTrailId === 'string' && WING_TRAILS.some((t) => t.id === obj.selectedTrailId)
        ? obj.selectedTrailId
        : DEFAULT_TRAIL_ID,
    selectedAbilityId,
    dailyBoards: boards,
    campaignBestPulses,
    customCaves,
    customBoards,
    muted: Boolean(obj.muted),
  };
}

function trimSaveFields(data: SaveData): void {
  // Trim old daily boards to keep storage compact (keep latest 7 dates)
  const keys = Object.keys(data.dailyBoards).sort();
  while (keys.length > 7) {
    const oldest = keys.shift();
    if (oldest) delete data.dailyBoards[oldest];
  }
  // Keep at most 12 custom caves
  if (data.customCaves.length > 12) {
    data.customCaves = data.customCaves.slice(0, 12);
  }
}

function serializeSaveForCloud(data: SaveData): string | null {
  trimSaveFields(data);
  let json = ensureWellFormedUtf16(JSON.stringify(data));
  if (isSaveWithinSizeLimit(json)) return json;

  const trimmedCaves: SaveData = {
    ...data,
    customCaves: data.customCaves.slice(0, 4),
    customBoards: {},
  };
  json = ensureWellFormedUtf16(JSON.stringify(trimmedCaves));
  if (isSaveWithinSizeLimit(json)) return json;

  const minimal: SaveData = {
    ...trimmedCaves,
    customCaves: [],
    dailyBoards: {},
  };
  json = ensureWellFormedUtf16(JSON.stringify(minimal));
  return isSaveWithinSizeLimit(json) ? json : null;
}

async function performCloudSave(data: SaveData): Promise<void> {
  const payload = serializeSaveForCloud(data);
  if (!payload) {
    ytPlayables.logWarning();
    return;
  }
  await ytPlayables.saveData(payload);
}

export async function loadSaveData(): Promise<SaveData> {
  if (ytPlayables.isInPlayablesEnv()) {
    try {
      const raw = await ytPlayables.loadData(2500);
      if (raw) {
        return hydrateSave(JSON.parse(raw));
      }
    } catch {
      ytPlayables.logWarning();
    }
    return hydrateSave(null);
  }

  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      const result = await Promise.race([
        storage.get(STORAGE_KEY, null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
      ]);
      if (result) return hydrateSave(result);
    } catch {
      // Fall through to local fallback
    }
  }
  return hydrateSave(readLocalFallback());
}

export function saveGameData(data: SaveData, immediate = false): void {
  trimSaveFields(data);

  if (ytPlayables.isInPlayablesEnv()) {
    cloudPendingData = data;
    if (immediate) {
      void flushSaveData(data);
      return;
    }
    if (cloudSaveTimer === null) {
      cloudSaveTimer = window.setTimeout(() => {
        cloudSaveTimer = null;
        void flushSaveData();
      }, 250);
    }
    return;
  }

  const storage = window.pillowfort?.storage;
  if (storage) {
    storage.set(STORAGE_KEY, data).catch(() => {
      writeLocalFallback(data);
    });
  } else {
    writeLocalFallback(data);
  }
}

export async function flushSaveData(data?: SaveData): Promise<void> {
  if (cloudSaveTimer !== null) {
    window.clearTimeout(cloudSaveTimer);
    cloudSaveTimer = null;
  }
  if (data) {
    cloudPendingData = data;
  }
  if (!ytPlayables.isInPlayablesEnv()) {
    if (cloudPendingData) {
      saveGameData(cloudPendingData);
      cloudPendingData = null;
    }
    return;
  }
  if (cloudSaveInFlight) {
    await cloudSaveInFlight;
  }
  const toWrite = cloudPendingData;
  if (!toWrite) return;
  cloudPendingData = null;
  cloudSaveInFlight = performCloudSave(toWrite).finally(() => {
    cloudSaveInFlight = null;
  });
  await cloudSaveInFlight;
}

export function recordBestScore(save: SaveData, rawScore: number): boolean {
  const cleanScore = Number.isFinite(rawScore)
    ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(rawScore)))
    : 0;
  if (cleanScore > (save.bestScore || 0)) {
    save.bestScore = cleanScore;
    return true;
  }
  return false;
}

export function registerAutoSave(getSave: () => SaveData): () => void {
  const storage = window.pillowfort?.storage;
  if (storage?.onAutoSave) {
    return storage.onAutoSave(() => ({ [STORAGE_KEY]: getSave() }), { intervalMs: 15000 });
  }
  return () => {};
}

function insertLeaderboardEntry(
  existing: DailyLeaderboardEntry[],
  pulses: number,
  moths: number,
  totalMoths: number,
  timeSec: number
): { board: DailyLeaderboardEntry[]; isNewBest: boolean; rank: number } {
  const board = [...existing];
  const entry: DailyLeaderboardEntry = {
    pulses,
    moths,
    totalMoths,
    timeSec: Math.round(timeSec * 10) / 10,
    timestamp: Date.now(),
  };
  board.push(entry);
  // Sort ascending by fewest pulses, then descending by moths, then ascending by time
  board.sort((a, b) => {
    if (a.pulses !== b.pulses) return a.pulses - b.pulses;
    if (b.moths !== a.moths) return b.moths - a.moths;
    return a.timeSec - b.timeSec;
  });
  const trimmed = board.slice(0, 5);
  const rank = trimmed.findIndex((e) => e.timestamp === entry.timestamp);
  return {
    board: trimmed,
    isNewBest: rank === 0,
    rank: rank >= 0 ? rank + 1 : 0,
  };
}

const GLOBAL_CALLSIGN_POOL = [
  'VEX_ECHO',
  'NYX_WING',
  'UMBRA_07',
  'SONIC_K',
  'DRIFT_9',
  'KESTREL',
  'SHADE_X',
  'GLINT_4',
  'PIP_08',
  'ORBIT_M',
  'VELVET',
  'CAVE_FOX',
  'PING_ZERO',
  'NOCT_5',
  'LUMEN_R',
  'ECHO_ACE',
];

function seededPrng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds today's deterministic Global Daily Challenge Leaderboard (ranked ascending by fewest pulses),
 * merging date-seeded global rivals with the player's own best daily score.
 */
export function getGlobalDailyLeaderboard(
  dateStr: string,
  save: SaveData,
  defaultTotalMoths = 6
): {
  entries: GlobalLeaderboardEntry[];
  playerGlobalRank: number;
  playerBest: DailyLeaderboardEntry | null;
} {
  const playerBoard = save.dailyBoards[dateStr] || [];
  const playerBest = playerBoard.length > 0 ? playerBoard[0] : null;
  const totalMoths = playerBest?.totalMoths ?? defaultTotalMoths;

  const rng = seededPrng(dateToSeed(`sonar-wing-global-v1-${dateStr}`));
  const pool = [...GLOBAL_CALLSIGN_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  // Deterministic pulse curve for today's global rivals (3..10 pulses)
  const basePulses = [3, 4, 4, 5, 6, 7, 9];
  const raw: Omit<GlobalLeaderboardEntry, 'rank'>[] = basePulses.map((baseP, idx) => {
    const jitter = idx >= 1 && rng() < 0.38 ? 1 : 0;
    const pulses = baseP + jitter;
    const moths = Math.max(
      1,
      Math.min(totalMoths, totalMoths - Math.floor(rng() * (idx < 3 ? 2 : 3)))
    );
    const timeSec = Math.round((16.5 + idx * 3.4 + rng() * 6.5) * 10) / 10;
    return {
      tag: pool[idx % pool.length],
      pulses,
      moths,
      totalMoths,
      timeSec,
      isPlayer: false,
    };
  });

  if (playerBest) {
    const displayTag = save.playerTag ? save.playerTag : 'YOU';
    raw.push({
      tag: displayTag,
      pulses: playerBest.pulses,
      moths: playerBest.moths,
      totalMoths: playerBest.totalMoths,
      timeSec: playerBest.timeSec,
      isPlayer: true,
    });
  }

  // Sort ascending by fewest pulses, then descending by moths, then ascending by time
  raw.sort((a, b) => {
    if (a.pulses !== b.pulses) return a.pulses - b.pulses;
    if (b.moths !== a.moths) return b.moths - a.moths;
    if (a.timeSec !== b.timeSec) return a.timeSec - b.timeSec;
    return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
  });

  const entries: GlobalLeaderboardEntry[] = raw.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
  const playerEntry = entries.find((e) => e.isPlayer);

  return {
    entries,
    playerGlobalRank: playerEntry ? playerEntry.rank : 0,
    playerBest,
  };
}

export function recordDailyCompletion(
  save: SaveData,
  dateStr: string,
  pulses: number,
  moths: number,
  totalMoths: number,
  timeSec: number
): { isNewBest: boolean; rank: number; globalRank: number } {
  const yesterday = getYesterdayDateString();
  if (save.lastDailyDate !== dateStr) {
    if (save.lastDailyDate === yesterday) {
      save.dailyStreak += 1;
    } else {
      save.dailyStreak = 1;
    }
    save.lastDailyDate = dateStr;
  }
  save.maxDailyStreak = Math.max(save.maxDailyStreak || 0, save.dailyStreak);
  save.dailyCavesCompleted = (save.dailyCavesCompleted || 0) + 1;
  save.bestDailyPulses =
    save.bestDailyPulses === null || save.bestDailyPulses === undefined
      ? pulses
      : Math.min(save.bestDailyPulses, pulses);

  const res = insertLeaderboardEntry(
    save.dailyBoards[dateStr] || [],
    pulses,
    moths,
    totalMoths,
    timeSec
  );
  save.dailyBoards[dateStr] = res.board;
  saveGameData(save);
  const globalBoard = getGlobalDailyLeaderboard(dateStr, save, totalMoths);
  return {
    isNewBest: res.isNewBest,
    rank: res.rank,
    globalRank: globalBoard.playerGlobalRank,
  };
}

export function recordCampaignBest(
  save: SaveData,
  levelIndex: number,
  pulses: number
): { isNewBest: boolean; prevBest: number | null } {
  const key = String(levelIndex);
  const prev = save.campaignBestPulses[key];
  const prevBest = Number.isFinite(prev) ? prev : null;
  const isNewBest = prevBest === null || pulses < prevBest;
  if (isNewBest) {
    save.campaignBestPulses[key] = pulses;
  }
  return { isNewBest, prevBest };
}

export function recordCustomCompletion(
  save: SaveData,
  caveId: string,
  pulses: number,
  moths: number,
  totalMoths: number,
  timeSec: number
): { isNewBest: boolean; rank: number } {
  const res = insertLeaderboardEntry(
    save.customBoards[caveId] || [],
    pulses,
    moths,
    totalMoths,
    timeSec
  );
  save.customBoards[caveId] = res.board;
  saveGameData(save);
  return { isNewBest: res.isNewBest, rank: res.rank };
}

export function recordSwarmRun(
  save: SaveData,
  distance: number,
  score: number,
  checkpoints: number
): { isNewBestDistance: boolean; isNewBestScore: boolean } {
  const cleanDist = Math.max(0, Math.floor(distance));
  const cleanScore = Math.max(0, Math.floor(score));
  const cleanCp = Math.max(0, Math.floor(checkpoints));
  const isNewBestDistance = cleanDist > (save.bestSwarmDistance || 0);
  const isNewBestScore = cleanScore > (save.bestSwarmScore || 0);
  if (isNewBestDistance) save.bestSwarmDistance = cleanDist;
  if (isNewBestScore) save.bestSwarmScore = cleanScore;
  recordBestScore(save, cleanScore);
  if (cleanCp > (save.bestSwarmCheckpoints || 0)) save.bestSwarmCheckpoints = cleanCp;
  saveGameData(save, true);
  return { isNewBestDistance, isNewBestScore };
}

export function upsertCustomCave(save: SaveData, blueprint: CustomCaveBlueprint): void {
  const clean = sanitizeBlueprint({ ...blueprint, updatedAt: Date.now() });
  if (!clean) return;
  const idx = save.customCaves.findIndex((c) => c.id === clean.id);
  if (idx >= 0) {
    save.customCaves[idx] = clean;
  } else {
    save.customCaves.unshift(clean);
  }
  if (save.customCaves.length > 12) {
    save.customCaves = save.customCaves.slice(0, 12);
  }
  saveGameData(save);
}

export function deleteCustomCave(save: SaveData, caveId: string): void {
  save.customCaves = save.customCaves.filter((c) => c.id !== caveId);
  delete save.customBoards[caveId];
  saveGameData(save);
}

/**
 * Encodes a CustomCaveBlueprint into a compact shareable string ("SW1:...").
 */
export function encodeCaveCode(bp: CustomCaveBlueprint): string {
  const pack = (cells: GridCell[]) => cells.map((c) => [c.col, c.row]);
  const payload = {
    v: 1,
    n: bp.name,
    c: bp.cols,
    r: bp.rows,
    p: bp.pulseBudget,
    s: [bp.start.col, bp.start.row],
    e: [bp.exit.col, bp.exit.row],
    w: pack(bp.walls),
    t: pack(bp.stalactites),
    m: pack(bp.moths),
    x: pack(bp.crystals),
    o: pack(bp.owls),
  };
  const json = JSON.stringify(payload);
  try {
    const b64 = btoa(unescape(encodeURIComponent(json)));
    return `SW1:${b64}`;
  } catch {
    return json;
  }
}

/**
 * Decodes either a "SW1:..." share code or raw CustomCaveBlueprint JSON.
 */
export function decodeCaveCode(input: string): CustomCaveBlueprint | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    let rawObj: Record<string, unknown>;
    if (trimmed.startsWith('SW1:')) {
      const b64 = trimmed.slice(4);
      const json = decodeURIComponent(escape(atob(b64)));
      rawObj = JSON.parse(json) as Record<string, unknown>;
    } else {
      rawObj = JSON.parse(trimmed) as Record<string, unknown>;
    }

    if (rawObj.v === 1 && Array.isArray(rawObj.s) && Array.isArray(rawObj.e)) {
      const unpack = (arr: unknown): GridCell[] =>
        Array.isArray(arr)
          ? arr
              .filter((p): p is [number, number] => Array.isArray(p) && p.length >= 2)
              .map(([col, row]) => ({ col, row }))
          : [];
      return sanitizeBlueprint({
        id: `imp_${Date.now().toString(36)}`,
        name: typeof rawObj.n === 'string' ? rawObj.n : 'IMPORTED CAVE',
        cols: rawObj.c,
        rows: rawObj.r,
        cellSize: 76,
        pulseBudget: rawObj.p,
        start: { col: rawObj.s[0], row: rawObj.s[1] },
        exit: { col: rawObj.e[0], row: rawObj.e[1] },
        walls: unpack(rawObj.w),
        stalactites: unpack(rawObj.t),
        moths: unpack(rawObj.m),
        crystals: unpack(rawObj.x),
        owls: unpack(rawObj.o),
        updatedAt: Date.now(),
      });
    }
    return sanitizeBlueprint({ ...rawObj, id: `imp_${Date.now().toString(36)}` });
  } catch {
    return null;
  }
}
