import { EcholocationAbilityId, SaveData } from './types';

export type UnlockRequirement =
  | { type: 'default' }
  | { type: 'moths'; count: number }
  | { type: 'daily'; count: number }
  | { type: 'relics'; count: number }
  | { type: 'level'; level: number }
  | { type: 'badge'; badgeId: string; badgeName: string }
  | { type: 'any'; label: string; reqs: UnlockRequirement[] };

export interface EcholocationAbilityDef {
  id: Exclude<EcholocationAbilityId, 'none'>;
  name: string;
  shortName: string;
  subtitle: string;
  cooldownSec: number;
  icon: string;
  swatchPrimary: string;
  swatchSecondary: string;
  unlock: UnlockRequirement;
}

export type WingTrailMotionStyle = 'ribbon' | 'ember' | 'pollen' | 'mist' | 'prism' | 'flare' | 'resonance';

export interface BatSkinDef {
  id: string;
  name: string;
  subtitle: string;
  bodyHex: number;
  emissiveHex: number;
  rimHex: number;
  lightHex: number;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  swatchPrimary: string;
  swatchSecondary: string;
  isPrismatic?: boolean;
  unlock: UnlockRequirement;
}

export interface WingTrailDef {
  id: string;
  name: string;
  subtitle: string;
  tipRgb: [number, number, number];
  coreRgb: [number, number, number];
  sizeScale: number;
  lifeScale: number;
  motionStyle: WingTrailMotionStyle;
  swatchPrimary: string;
  swatchSecondary: string;
  isPrismatic?: boolean;
  unlock: UnlockRequirement;
}

export const DEFAULT_SKIN_ID = 'midnight_cyan';
export const DEFAULT_TRAIL_ID = 'cyan_sonar';
export const DEFAULT_ABILITY_ID: EcholocationAbilityId = 'phantom_decoy';

export const ECHOLOCATION_ABILITIES: EcholocationAbilityDef[] = [
  {
    id: 'phantom_decoy',
    name: 'PHANTOM DECOY',
    shortName: 'DECOY',
    subtitle: 'Projects a glowing spectral bat illusion ahead that emits echoing sonar rings, luring aggressive owls and boss bats away.',
    cooldownSec: 8.5,
    icon: '◈',
    swatchPrimary: '#a78bfa',
    swatchSecondary: '#38fff0',
    unlock: { type: 'default' },
  },
  {
    id: 'sonar_beam',
    name: 'DIRECTIONAL BEAM',
    shortName: 'BEAM',
    subtitle: 'Focused long-range cyan-gold sonar cone that pierces deep caverns without waking owls outside the beam.',
    cooldownSec: 7.0,
    icon: '⫸',
    swatchPrimary: '#38fff0',
    swatchSecondary: '#ffd166',
    unlock: {
      type: 'any',
      label: 'COLLECT 3 MOTHS OR REACH CAVE 02',
      reqs: [
        { type: 'moths', count: 3 },
        { type: 'level', level: 2 },
      ],
    },
  },
  {
    id: 'wave_burst',
    name: 'SONAR WAVE BURST',
    shortName: 'BURST',
    subtitle: 'Unleashes a rapid 3-ring wide-area surge illuminating deep caverns and revealing hidden relics, moths & hazards.',
    cooldownSec: 10.0,
    icon: '◎',
    swatchPrimary: '#c084fc',
    swatchSecondary: '#00f5d4',
    unlock: {
      type: 'any',
      label: 'FIND 1 RELIC, 8 MOTHS, OR 1 DAILY CAVE',
      reqs: [
        { type: 'relics', count: 1 },
        { type: 'moths', count: 8 },
        { type: 'daily', count: 1 },
      ],
    },
  },
];

export const BAT_SKINS: BatSkinDef[] = [
  {
    id: 'midnight_cyan',
    name: 'MIDNIGHT CYAN',
    subtitle: 'Classic bioluminescent sonar coat',
    bodyHex: 0x102230,
    emissiveHex: 0x00f5d4,
    rimHex: 0x00f5d4,
    lightHex: 0x00f5d4,
    emissiveIntensity: 0.42,
    roughness: 0.44,
    metalness: 0.25,
    swatchPrimary: '#00f5d4',
    swatchSecondary: '#0c2334',
    unlock: { type: 'default' },
  },
  {
    id: 'crimson_dusk',
    name: 'CRIMSON DUSK',
    subtitle: 'Deep ruby wings with ember edge glow',
    bodyHex: 0x450d1e,
    emissiveHex: 0xff3b6b,
    rimHex: 0xff5c8a,
    lightHex: 0xff4d73,
    emissiveIntensity: 0.66,
    roughness: 0.34,
    metalness: 0.38,
    swatchPrimary: '#ff3b6b',
    swatchSecondary: '#3b0b18',
    unlock: { type: 'moths', count: 5 },
  },
  {
    id: 'golden_echo',
    name: 'GOLDEN ECHO',
    subtitle: 'Gilded cavern plumage bathed in mothlight',
    bodyHex: 0x4a340b,
    emissiveHex: 0xffd166,
    rimHex: 0xffe27a,
    lightHex: 0xffd166,
    emissiveIntensity: 0.68,
    roughness: 0.22,
    metalness: 0.76,
    swatchPrimary: '#ffd166',
    swatchSecondary: '#3c2908',
    unlock: { type: 'daily', count: 1 },
  },
  {
    id: 'spectral_violet',
    name: 'SPECTRAL VIOLET',
    subtitle: 'Phantom indigo coat tuned to ghost echoes',
    bodyHex: 0x261046,
    emissiveHex: 0xc084fc,
    rimHex: 0xd8b4fe,
    lightHex: 0xb86bff,
    emissiveIntensity: 0.72,
    roughness: 0.28,
    metalness: 0.45,
    swatchPrimary: '#c084fc',
    swatchSecondary: '#22103c',
    unlock: { type: 'moths', count: 15 },
  },
  {
    id: 'obsidian_prism',
    name: 'OBSIDIAN PRISM',
    subtitle: 'Crystalline dark coat refracting shifting neon',
    bodyHex: 0x0b0f1c,
    emissiveHex: 0x38f9d7,
    rimHex: 0x7afcff,
    lightHex: 0x7afcff,
    emissiveIntensity: 0.78,
    roughness: 0.14,
    metalness: 0.86,
    swatchPrimary: '#38f9d7',
    swatchSecondary: '#c084fc',
    isPrismatic: true,
    unlock: { type: 'daily', count: 3 },
  },
  {
    id: 'amethyst_echo',
    name: 'AMETHYST ECHO',
    subtitle: 'Crystalline quartz armor earned by daily pulse mastery',
    bodyHex: 0x2b0e42,
    emissiveHex: 0xf472b6,
    rimHex: 0xf9a8d4,
    lightHex: 0xf472b6,
    emissiveIntensity: 0.76,
    roughness: 0.18,
    metalness: 0.72,
    swatchPrimary: '#f472b6',
    swatchSecondary: '#3b0764',
    unlock: { type: 'badge', badgeId: 'daily_efficiency_8', badgeName: 'ECHO ECONOMIST' },
  },
  {
    id: 'astral_crown',
    name: 'ASTRAL CROWN',
    subtitle: 'Celestial sovereign coat forged over seven nightly runs',
    bodyHex: 0x0f1b3d,
    emissiveHex: 0xffe066,
    rimHex: 0x7afcff,
    lightHex: 0xffe066,
    emissiveIntensity: 0.84,
    roughness: 0.12,
    metalness: 0.92,
    swatchPrimary: '#ffe066',
    swatchSecondary: '#38bdf8',
    isPrismatic: true,
    unlock: { type: 'badge', badgeId: 'streak_7', badgeName: 'SEVEN-NIGHT SOVEREIGN' },
  },
];

export const WING_TRAILS: WingTrailDef[] = [
  {
    id: 'cyan_sonar',
    name: 'SONAR CYAN',
    subtitle: 'Crisp teal-cyan echolocation ribbons',
    tipRgb: [0.04, 0.96, 0.92],
    coreRgb: [0.16, 1.0, 0.88],
    sizeScale: 1.05,
    lifeScale: 1.08,
    motionStyle: 'ribbon',
    swatchPrimary: '#00f5d4',
    swatchSecondary: '#008ca8',
    unlock: { type: 'default' },
  },
  {
    id: 'ember_drift',
    name: 'EMBER DRIFT',
    subtitle: 'Warm crimson sparks rising off each wingbeat',
    tipRgb: [1.0, 0.26, 0.42],
    coreRgb: [1.0, 0.58, 0.2],
    sizeScale: 1.15,
    lifeScale: 1.18,
    motionStyle: 'ember',
    swatchPrimary: '#ff476c',
    swatchSecondary: '#ff8e3c',
    unlock: { type: 'moths', count: 3 },
  },
  {
    id: 'gilded_dust',
    name: 'GILDED DUST',
    subtitle: 'Luminous golden moth-pollen shimmer wake',
    tipRgb: [1.0, 0.85, 0.34],
    coreRgb: [1.0, 0.96, 0.64],
    sizeScale: 1.18,
    lifeScale: 1.3,
    motionStyle: 'pollen',
    swatchPrimary: '#ffd166',
    swatchSecondary: '#ff9f1c',
    unlock: { type: 'daily', count: 1 },
  },
  {
    id: 'phantom_mist',
    name: 'PHANTOM MIST',
    subtitle: 'Ethereal violet-cyan ghostly wisps',
    tipRgb: [0.78, 0.46, 1.0],
    coreRgb: [0.52, 0.9, 1.0],
    sizeScale: 1.24,
    lifeScale: 1.35,
    motionStyle: 'mist',
    swatchPrimary: '#c084fc',
    swatchSecondary: '#67e8f9',
    unlock: { type: 'moths', count: 12 },
  },
  {
    id: 'prismatic_wave',
    name: 'PRISMATIC WAVE',
    subtitle: 'Iridescent shifting spectrum ribbons',
    tipRgb: [0.22, 0.98, 0.85],
    coreRgb: [0.95, 0.45, 1.0],
    sizeScale: 1.22,
    lifeScale: 1.32,
    motionStyle: 'prism',
    swatchPrimary: '#38f9d7',
    swatchSecondary: '#f472b6',
    isPrismatic: true,
    unlock: { type: 'daily', count: 3 },
  },
  {
    id: 'solar_flare',
    name: 'SOLAR FLARE',
    subtitle: 'Radiant gold-white plasma eddies that flare on sonar pings',
    tipRgb: [1.0, 0.78, 0.24],
    coreRgb: [1.0, 0.96, 0.78],
    sizeScale: 1.28,
    lifeScale: 1.36,
    motionStyle: 'flare',
    swatchPrimary: '#ffbe0b',
    swatchSecondary: '#ff5400',
    unlock: { type: 'badge', badgeId: 'daily_efficiency_5', badgeName: 'WHISPER MASTER' },
  },
  {
    id: 'crimson_resonance',
    name: 'CRIMSON RESONANCE',
    subtitle: 'Ancient boss-echo crimson wisps spiraling into cyan sparks',
    tipRgb: [1.0, 0.2, 0.36],
    coreRgb: [1.0, 0.62, 0.26],
    sizeScale: 1.3,
    lifeScale: 1.4,
    motionStyle: 'resonance',
    swatchPrimary: '#ff2e55',
    swatchSecondary: '#ff9e00',
    unlock: { type: 'badge', badgeId: 'boss_pacify', badgeName: 'ANCIENT HARMONIST' },
  },
];

export function isUnlockSatisfied(req: UnlockRequirement, save: SaveData): boolean {
  if (req.type === 'default') return true;
  if (req.type === 'moths') return save.totalMoths >= req.count;
  if (req.type === 'daily') return save.dailyCavesCompleted >= req.count;
  if (req.type === 'relics') return (save.relicsCollected || 0) >= req.count;
  if (req.type === 'level') return (save.highestLevel || 1) >= req.level;
  if (req.type === 'any') return req.reqs.some((r) => isUnlockSatisfied(r, save));
  return Array.isArray(save.unlockedBadges) && save.unlockedBadges.includes(req.badgeId);
}

export function getUnlockProgress(
  req: UnlockRequirement,
  save: SaveData
): { current: number; target: number; ratio: number } {
  if (req.type === 'default') {
    return { current: 1, target: 1, ratio: 1 };
  }
  if (req.type === 'any') {
    let best = { current: 0, target: 1, ratio: 0 };
    for (const r of req.reqs) {
      const p = getUnlockProgress(r, save);
      if (p.ratio >= best.ratio) best = p;
    }
    return best;
  }
  if (req.type === 'badge') {
    const has = Array.isArray(save.unlockedBadges) && save.unlockedBadges.includes(req.badgeId);
    return { current: has ? 1 : 0, target: 1, ratio: has ? 1 : 0 };
  }
  if (req.type === 'level') {
    const cur = Math.max(0, Math.min(save.highestLevel || 1, req.level));
    return { current: cur, target: req.level, ratio: req.level > 0 ? cur / req.level : 1 };
  }
  if (req.type === 'relics') {
    const cur = Math.max(0, Math.min(save.relicsCollected || 0, req.count));
    return { current: cur, target: req.count, ratio: req.count > 0 ? cur / req.count : 1 };
  }
  const raw = req.type === 'moths' ? save.totalMoths : save.dailyCavesCompleted;
  const current = Math.max(0, Math.min(raw, req.count));
  return {
    current,
    target: req.count,
    ratio: req.count > 0 ? current / req.count : 1,
  };
}

export function formatUnlockRequirement(req: UnlockRequirement, save: SaveData): string {
  if (req.type === 'default') return 'DEFAULT';
  if (req.type === 'any') return req.label;
  if (req.type === 'badge') {
    return `EARN BADGE: ${req.badgeName}`;
  }
  if (req.type === 'relics') {
    const cur = Math.min(save.relicsCollected || 0, req.count);
    return `FIND ${req.count} ${req.count === 1 ? 'RELIC' : 'RELICS'} (${cur}/${req.count})`;
  }
  if (req.type === 'level') {
    const cur = Math.min(save.highestLevel || 1, req.level);
    return `REACH CAVE ${String(req.level).padStart(2, '0')} (${cur}/${req.level})`;
  }
  if (req.type === 'moths') {
    const cur = Math.min(save.totalMoths, req.count);
    return `COLLECT ${req.count} MOTHS (${cur}/${req.count})`;
  }
  const cur = Math.min(save.dailyCavesCompleted, req.count);
  const label = req.count === 1 ? 'DAILY CAVE' : 'DAILY CAVES';
  return `COMPLETE ${req.count} ${label} (${cur}/${req.count})`;
}

export function countUnlockedAbilities(save: SaveData): { unlocked: number; total: number } {
  let unlocked = 0;
  for (const a of ECHOLOCATION_ABILITIES) {
    if (isUnlockSatisfied(a.unlock, save)) unlocked += 1;
  }
  return { unlocked, total: ECHOLOCATION_ABILITIES.length };
}

export function countUnlockedCosmetics(save: SaveData): { unlocked: number; total: number } {
  let unlocked = 0;
  for (const s of BAT_SKINS) {
    if (isUnlockSatisfied(s.unlock, save)) unlocked += 1;
  }
  for (const t of WING_TRAILS) {
    if (isUnlockSatisfied(t.unlock, save)) unlocked += 1;
  }
  for (const a of ECHOLOCATION_ABILITIES) {
    if (isUnlockSatisfied(a.unlock, save)) unlocked += 1;
  }
  return {
    unlocked,
    total: BAT_SKINS.length + WING_TRAILS.length + ECHOLOCATION_ABILITIES.length,
  };
}

export function getBatSkin(id: string | undefined): BatSkinDef {
  return BAT_SKINS.find((s) => s.id === id) ?? BAT_SKINS[0];
}

export function getWingTrail(id: string | undefined): WingTrailDef {
  return WING_TRAILS.find((t) => t.id === id) ?? WING_TRAILS[0];
}

export function getEcholocationAbility(
  id: EcholocationAbilityId | string | undefined
): EcholocationAbilityDef | null {
  if (!id || id === 'none') return null;
  return ECHOLOCATION_ABILITIES.find((a) => a.id === id) ?? null;
}

export function getNewlyUnlockedLabels(
  prevMoths: number,
  prevDailies: number,
  save: SaveData,
  prevBadges: string[] = save.unlockedBadges,
  prevRelics: number = save.relicsCollected,
  prevLevel: number = save.highestLevel
): string[] {
  const prevSave: SaveData = {
    ...save,
    totalMoths: prevMoths,
    dailyCavesCompleted: prevDailies,
    unlockedBadges: prevBadges,
    relicsCollected: prevRelics,
    highestLevel: prevLevel,
  };
  const unlocked: string[] = [];
  for (const ab of ECHOLOCATION_ABILITIES) {
    if (!isUnlockSatisfied(ab.unlock, prevSave) && isUnlockSatisfied(ab.unlock, save)) {
      unlocked.push(`${ab.name} ABILITY (Q/E)`);
    }
  }
  for (const skin of BAT_SKINS) {
    if (!isUnlockSatisfied(skin.unlock, prevSave) && isUnlockSatisfied(skin.unlock, save)) {
      unlocked.push(`${skin.name} SKIN`);
    }
  }
  for (const trail of WING_TRAILS) {
    if (!isUnlockSatisfied(trail.unlock, prevSave) && isUnlockSatisfied(trail.unlock, save)) {
      unlocked.push(`${trail.name} TRAIL`);
    }
  }
  return unlocked;
}
