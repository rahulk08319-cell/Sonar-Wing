import { PlayMode, SaveData } from './types';

export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'mythic';

export interface RunAchievementContext {
  mode: PlayMode;
  caveCleared?: boolean;
  pulsesUsed?: number;
  hadBoss?: boolean;
  hitByBossWave?: boolean;
  pacifiedBossNow?: boolean;
  clearedBossNestNow?: boolean;
}

export interface BadgeDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  tier: BadgeTier;
  rewardLabel?: string;
  getProgress: (save: SaveData) => { current: number; target: number; ratio: number; label: string };
  checkUnlock: (save: SaveData, ctx?: RunAchievementContext) => boolean;
}

export const ACHIEVEMENT_BADGES: BadgeDef[] = [
  {
    id: 'first_daily',
    name: 'DAWN FLYER',
    description: 'Complete your first Daily Cave run.',
    icon: '☀',
    tier: 'bronze',
    getProgress: (save) => {
      const cur = Math.min(1, save.dailyCavesCompleted);
      return { current: cur, target: 1, ratio: cur, label: `${cur}/1 DAILY` };
    },
    checkUnlock: (save) => save.dailyCavesCompleted >= 1,
  },
  {
    id: 'daily_efficiency_8',
    name: 'ECHO ECONOMIST',
    description: 'Clear a Daily Cave using 8 or fewer sonar pulses.',
    icon: '◎',
    tier: 'silver',
    rewardLabel: 'UNLOCKS AMETHYST ECHO SKIN',
    getProgress: (save) => {
      const best = save.bestDailyPulses;
      const met = best !== null && best <= 8;
      return {
        current: met ? 1 : 0,
        target: 1,
        ratio: met ? 1 : 0,
        label: best !== null ? `BEST ${best}P / ≤8P` : 'TARGET ≤8 PULSES',
      };
    },
    checkUnlock: (save, ctx) =>
      (save.bestDailyPulses !== null && save.bestDailyPulses <= 8) ||
      Boolean(ctx?.caveCleared && ctx.mode === 'daily' && (ctx.pulsesUsed ?? 99) <= 8),
  },
  {
    id: 'daily_efficiency_5',
    name: 'WHISPER MASTER',
    description: 'Clear a Daily Cave using 5 or fewer sonar pulses.',
    icon: '✦',
    tier: 'gold',
    rewardLabel: 'UNLOCKS SOLAR FLARE TRAIL',
    getProgress: (save) => {
      const best = save.bestDailyPulses;
      const met = best !== null && best <= 5;
      return {
        current: met ? 1 : 0,
        target: 1,
        ratio: met ? 1 : 0,
        label: best !== null ? `BEST ${best}P / ≤5P` : 'TARGET ≤5 PULSES',
      };
    },
    checkUnlock: (save, ctx) =>
      (save.bestDailyPulses !== null && save.bestDailyPulses <= 5) ||
      Boolean(ctx?.caveCleared && ctx.mode === 'daily' && (ctx.pulsesUsed ?? 99) <= 5),
  },
  {
    id: 'streak_3',
    name: 'THREE-NIGHT VIGIL',
    description: 'Reach a 3-day Daily Cave streak.',
    icon: '◈',
    tier: 'silver',
    getProgress: (save) => {
      const cur = Math.min(3, Math.max(save.dailyStreak, save.maxDailyStreak));
      return { current: cur, target: 3, ratio: cur / 3, label: `${cur}/3 DAYS` };
    },
    checkUnlock: (save) => Math.max(save.dailyStreak, save.maxDailyStreak) >= 3,
  },
  {
    id: 'streak_7',
    name: 'SEVEN-NIGHT SOVEREIGN',
    description: 'Reach a 7-day Daily Cave streak.',
    icon: '♛',
    tier: 'mythic',
    rewardLabel: 'UNLOCKS ASTRAL CROWN SKIN',
    getProgress: (save) => {
      const cur = Math.min(7, Math.max(save.dailyStreak, save.maxDailyStreak));
      return { current: cur, target: 7, ratio: cur / 7, label: `${cur}/7 DAYS` };
    },
    checkUnlock: (save) => Math.max(save.dailyStreak, save.maxDailyStreak) >= 7,
  },
  {
    id: 'boss_pacify',
    name: 'ANCIENT HARMONIST',
    description: 'Stun and pacify a Giant Ancient Boss Bat with timed sonar.',
    icon: '❖',
    tier: 'gold',
    rewardLabel: 'UNLOCKS CRIMSON RESONANCE TRAIL',
    getProgress: (save) => {
      const cur = Math.min(1, save.bossesPacified);
      return { current: cur, target: 1, ratio: cur, label: `${cur}/1 PACIFIED` };
    },
    checkUnlock: (save, ctx) => save.bossesPacified >= 1 || Boolean(ctx?.pacifiedBossNow),
  },
  {
    id: 'boss_nest_clear',
    name: 'NEST RAIDER',
    description: 'Collect all glowing moths guarded in a Boss Nest.',
    icon: '✧',
    tier: 'silver',
    getProgress: (save) => {
      const cur = Math.min(1, save.bossNestsCleared);
      return { current: cur, target: 1, ratio: cur, label: `${cur}/1 NEST` };
    },
    checkUnlock: (save, ctx) => save.bossNestsCleared >= 1 || Boolean(ctx?.clearedBossNestNow),
  },
  {
    id: 'boss_evade',
    name: 'PHANTOM GLIDER',
    description: 'Clear a Boss Cavern without being hit by a boss shockwave.',
    icon: '☾',
    tier: 'gold',
    getProgress: (save) => {
      const has = save.unlockedBadges.includes('boss_evade');
      return { current: has ? 1 : 0, target: 1, ratio: has ? 1 : 0, label: has ? 'COMPLETED' : '0/1 RUN' };
    },
    checkUnlock: (_save, ctx) =>
      Boolean(ctx?.caveCleared && ctx.hadBoss && !ctx.hitByBossWave),
  },
  {
    id: 'moth_collector_25',
    name: 'LUMEN KEEPER',
    description: 'Collect 25 glowing moths across all caverns.',
    icon: '✺',
    tier: 'bronze',
    getProgress: (save) => {
      const cur = Math.min(25, save.totalMoths);
      return { current: cur, target: 25, ratio: cur / 25, label: `${cur}/25 MOTHS` };
    },
    checkUnlock: (save) => save.totalMoths >= 25,
  },
  {
    id: 'deep_explorer',
    name: 'ABYSSAL NAVIGATOR',
    description: 'Reach Cave 05 in Campaign mode.',
    icon: '▼',
    tier: 'silver',
    getProgress: (save) => {
      const cur = Math.min(5, save.highestLevel);
      return { current: cur, target: 5, ratio: cur / 5, label: `CAVE ${cur}/5` };
    },
    checkUnlock: (save) => save.highestLevel >= 5,
  },
  {
    id: 'relic_seeker',
    name: 'RELIC SEEKER',
    description: 'Discover and collect 3 hidden Ancient Relics in deep cavern alcoves.',
    icon: '☥',
    tier: 'gold',
    getProgress: (save) => {
      const cur = Math.min(3, save.relicsCollected || 0);
      return { current: cur, target: 3, ratio: cur / 3, label: `${cur}/3 RELICS` };
    },
    checkUnlock: (save) => (save.relicsCollected || 0) >= 3,
  },
];

export function hasBadge(save: SaveData, badgeId: string): boolean {
  return Array.isArray(save.unlockedBadges) && save.unlockedBadges.includes(badgeId);
}

export function countUnlockedBadges(save: SaveData): { unlocked: number; total: number } {
  let unlocked = 0;
  for (const b of ACHIEVEMENT_BADGES) {
    if (hasBadge(save, b.id)) unlocked += 1;
  }
  return { unlocked, total: ACHIEVEMENT_BADGES.length };
}

/**
 * Evaluates all achievement milestones against save + optional run context.
 * Mutates save.unlockedBadges with any newly earned badges and returns them.
 */
export function evaluateAchievements(
  save: SaveData,
  ctx?: RunAchievementContext
): BadgeDef[] {
  if (!Array.isArray(save.unlockedBadges)) {
    save.unlockedBadges = [];
  }
  const newlyUnlocked: BadgeDef[] = [];
  for (const badge of ACHIEVEMENT_BADGES) {
    if (save.unlockedBadges.includes(badge.id)) continue;
    if (badge.checkUnlock(save, ctx)) {
      save.unlockedBadges.push(badge.id);
      newlyUnlocked.push(badge);
    }
  }
  return newlyUnlocked;
}
