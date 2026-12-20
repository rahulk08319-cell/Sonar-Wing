export interface Vec2 {
  x: number;
  y: number;
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Stalactite {
  id: number;
  x: number;
  y: number;
  radius: number;
  vertices: Vec2[];
  segments: Segment[];
  isWallBlock?: boolean;
}

export type EchoSurfaceType =
  | 'wall'
  | 'stalactite'
  | 'moving'
  | 'crystal'
  | 'owl'
  | 'moth'
  | 'boss'
  | 'relic'
  | 'door';

export interface ScheduledWallEcho {
  x: number;
  y: number;
  dist: number;
  angle: number;
  triggered: boolean;
}

export interface MovingObstacle {
  id: number;
  kind: 'boulder' | 'pendulum';
  // For boulder: oscillates between ax,ay and bx,by
  // For pendulum: anchor at ax,ay, length = armLength, swings +/- swingAngle around baseAngle
  ax: number;
  ay: number;
  bx: number;
  by: number;
  armLength: number;
  baseAngle: number;
  swingAngle: number;
  speed: number;
  phase: number;
  radius: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Moth {
  id: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  phase: number;
  collected: boolean;
  echoTimer: number; // lingers briefly after being pinged by sonar
  isBossNest?: boolean;
  bossId?: number;
  isRareStash?: boolean;
  doorId?: number;
}

export type BossBatState = 'dormant' | 'active' | 'telegraph' | 'stunned' | 'pacified';

export interface BossBat {
  id: number;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  state: BossBatState;
  phase: number;
  waveCooldown: number;
  waveInterval: number;
  telegraphTimer: number;
  vulnerableGraceTimer: number;
  stunTimer: number;
  stunCount: number;
  maxStunsToPacify: number;
  echoTimer: number;
  wingBeatTimer: number;
  nestCleared: boolean;
}

export interface BossWave {
  id: number;
  bossId: number;
  x: number;
  y: number;
  radius: number;
  prevRadius: number;
  maxRadius: number;
  speed: number;
  age: number;
  duration: number;
  hitPlayer: boolean;
}

export interface AncientRelic {
  id: number;
  x: number;
  y: number;
  phase: number;
  collected: boolean;
  discovered: boolean;
  echoTimer: number;
  relicName: string;
  bonusScore: number;
  pulsesRestored: number;
}

export interface Owl {
  id: number;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  state: 'sleeping' | 'hunting' | 'patrol';
  wakeThreshold: number; // loudness >= this wakes the owl
  targetX: number;
  targetY: number;
  loudestHeard: number;
  alertTimer: number;
  echoTimer: number;
}

export interface SideTunnel {
  id: number;
  side: 'top' | 'bottom';
  mouthX: number;
  mouthY: number;
  innerX: number;
  innerY: number;
  depth: number;
}

export type EcholocationAbilityId = 'none' | 'sonar_beam' | 'wave_burst' | 'phantom_decoy';

export interface PhantomDecoy {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  angle: number;
  age: number;
  duration: number;
  pingTimer: number;
  pingCount: number;
  alpha: number;
  phase: number;
}

export interface AcousticReflectionTap {
  x: number;
  y: number;
  nx: number;
  ny: number;
  incidenceCos: number;
  virtualX: number;
  virtualY: number;
  virtualZ: number;
  totalDist: number;
  wallDist: number;
  delaySec: number;
  pan: number;
  elevationPan: number;
  dampingHz: number;
  gain: number;
  order: 1 | 2;
  surface: 'wall' | 'stalactite' | 'door';
}

export interface AcousticEnvironmentProfile {
  avgWallDist: number;
  corridorWidth: number;
  enclosure: number; // 0 = wide open chamber, 1 = tight narrow tunnel
  openness: number; // 0 = sealed/tight, 1 = wide openings / side alcoves
  inAlcove: boolean;
  reverbWetScale: number;
  reverbTailSec: number;
  preDelaySec: number;
  dampingHz: number;
  taps: AcousticReflectionTap[];
}

export type EchoNote = 0 | 1 | 2 | 3; // 0 = LOW, 1 = MID, 2 = HIGH, 3 = APEX

export type PuzzleScaleId =
  | 'pentatonic_d'
  | 'harmonic_lydian'
  | 'aeolian_e'
  | 'hirajoshi'
  | 'dorian_g'
  | 'mixolydian_a'
  | 'phrygian_f'
  | 'lydian_b'
  | 'kumoi_c'
  | 'whole_tone_ab';

export interface PuzzleDoor {
  id: number;
  tunnelId: number;
  side: 'top' | 'bottom';
  x: number;
  y: number;
  width: number;
  thickness: number;
  scaleId: PuzzleScaleId;
  scaleLabel: string;
  motifLabel?: string;
  phrases: EchoNote[][];
  phraseRhythms?: number[][];
  tempoSec?: number;
  phaseIndex: number;
  sequence: EchoNote[];
  inputProgress: number;
  state: 'locked' | 'unlocking' | 'unlocked';
  openProgress: number; // 0 = sealed, 1 = fully open
  revealed: boolean;
  revealTimer: number;
  echoTimer: number;
  chimeActiveIndex: number;
  chimeTimer: number;
  chimeTotalDuration?: number;
  chimeNoteTimes?: number[];
  pendingChimeDelay: number;
  phaseFlashTimer: number;
  errorFlashTimer: number;
  matchFlashTimer: number;
  lastMatchedIndex: number;
}

export interface SwarmBat {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  angle: number;
  leadOffset: number;
  lateralOffset: number;
  phase: number;
  chirpTimer: number;
  flutterTimer: number;
  shimmerPulse: number; // 0..1 visual ring pulse when chirping
  warnFlash: number; // 0..1 flares brighter when player nears hazard/boundary
  scale: number;
  colorVariant: 'cyan' | 'violet' | 'mint';
}

export interface AbyssHazard {
  id: number;
  x: number;
  y: number;
  baseY: number;
  radius: number;
  driftAmp: number;
  driftSpeed: number;
  phase: number;
  echoTimer: number;
  kind: 'vortex' | 'rift';
}

export interface Crystal {
  id: number;
  x: number;
  y: number;
  phase: number;
  collected: boolean;
  echoTimer: number;
  pulsesRestored: number;
  colorVariant: 'cyan' | 'magenta';
  isInTunnel: boolean;
  doorId?: number;
}

export interface CrystalBurst {
  x: number;
  y: number;
  age: number;
  duration: number;
  radius: number;
  colorHex: number;
}

export interface SonarPulse {
  id: number;
  x: number;
  y: number;
  radius: number;
  prevRadius: number;
  maxRadius: number;
  speed: number;
  loudness: number; // 0.35 (quick) to 1.0 (full charge)
  age: number;
  fadeDuration: number; // ~1.2s
  isPreview: boolean;
  isLoud: boolean;
  isSongNote?: boolean;
  isDecoyPing?: boolean;
  notePitch?: EchoNote;
  customColorHex?: number;
  isBeam?: boolean;
  beamAngle?: number;
  beamHalfAngle?: number;
  isWaveBurst?: boolean;
  visibilityPoly: Vec2[];
  wallEchoes: ScheduledWallEcho[];
  hitStalactiteIds: Set<number>;
  hitMovingIds: Set<number>;
  hitMothIds: Set<number>;
  hitOwlIds: Set<number>;
  hitCrystalIds: Set<number>;
  hitBossIds: Set<number>;
  hitRelicIds: Set<number>;
  hitDoorIds: Set<number>;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface GridCell {
  col: number;
  row: number;
}

export type EditorTool =
  | 'wall'
  | 'stalactite'
  | 'moth'
  | 'crystal'
  | 'owl'
  | 'start'
  | 'exit'
  | 'erase';

export interface CustomCaveBlueprint {
  id: string;
  name: string;
  cols: number;
  rows: number;
  cellSize: number;
  pulseBudget: number;
  start: GridCell;
  exit: GridCell;
  walls: GridCell[];
  stalactites: GridCell[];
  moths: GridCell[];
  crystals: GridCell[];
  owls: GridCell[];
  updatedAt: number;
}

export interface CaveData {
  seed: number;
  caveKey?: string;
  customId?: string;
  customName?: string;
  levelIndex: number;
  isDaily: boolean;
  isSwarmAbyss?: boolean;
  dailyDate: string;
  width: number;
  height: number;
  start: Vec2;
  exit: Vec2;
  exitRadius: number;
  pulseBudget: number;
  topWall: Vec2[];
  bottomWall: Vec2[];
  wallSegments: Segment[];
  stalactites: Stalactite[];
  movingObstacles: MovingObstacle[];
  moths: Moth[];
  owls: Owl[];
  bossBats: BossBat[];
  crystals: Crystal[];
  relics: AncientRelic[];
  puzzleDoors: PuzzleDoor[];
  sideTunnels: SideTunnel[];
  centerline: Vec2[];
}

export type ScreenMode = 'title' | 'playing' | 'cleared' | 'gameover' | 'editor';
export type PlayMode = 'campaign' | 'daily' | 'custom' | 'swarm';

export interface DailyLeaderboardEntry {
  pulses: number;
  moths: number;
  totalMoths: number;
  timeSec: number;
  timestamp: number;
}

export interface GlobalLeaderboardEntry {
  rank: number;
  tag: string;
  pulses: number;
  moths: number;
  totalMoths: number;
  timeSec: number;
  isPlayer: boolean;
}

export interface GhostBat {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  alpha: number;
  phase: number;
  orbitRadius: number;
  orbitSpeed: number;
  targetMothId: number | null;
}

export interface SaveData {
  schemaVersion: number;
  highestLevel: number;
  totalMoths: number;
  dailyCavesCompleted: number;
  dailyStreak: number;
  maxDailyStreak: number;
  lastDailyDate: string;
  bestDailyPulses: number | null;
  bestSwarmDistance: number;
  bestSwarmScore: number;
  bestSwarmCheckpoints: number;
  bestScore: number;
  bossesPacified: number;
  bossNestsCleared: number;
  relicsCollected: number;
  unlockedBadges: string[];
  playerTag: string;
  selectedSkinId: string;
  selectedTrailId: string;
  selectedAbilityId: EcholocationAbilityId;
  dailyBoards: Record<string, DailyLeaderboardEntry[]>;
  campaignBestPulses: Record<string, number>;
  customCaves: CustomCaveBlueprint[];
  customBoards: Record<string, DailyLeaderboardEntry[]>;
  muted: boolean;
}

export interface GameStateSnapshot {
  screen: ScreenMode;
  mode: PlayMode;
  level: number;
  score: number;
  lives: number;
  pulsesLeft: number;
  pulsesUsed: number;
  mothsCollected: number;
  totalMoths: number;
  crystalsCollected: number;
  totalCrystals: number;
  relicsCollected: number;
  totalRelics: number;
  relicsDiscovered: number;
  totalRelicsLifetime: number;
  puzzleDoorsUnlocked: number;
  totalPuzzleDoors: number;
  nearPuzzleDoor?: boolean;
  nearPuzzleDoorPhase?: number;
  nearPuzzleDoorTotalPhases?: number;
  nearPuzzleDoorScale?: string;
  nearPuzzleDoorMotif?: string;
  nearPuzzleDoorSeqLen?: number;
  dailyStreak: number;
  dailyDate: string;
  dailySeedCode?: string;
  failReason: string;
  customCaveName?: string;
  swarmDistance?: number;
  swarmCheckpoints?: number;
  swarmBestDistance?: number;
  swarmBestScore?: number;
  bestScore?: number;
  swarmBatsActive?: number;
  abyssHazardsActive?: number;
  player: {
    x: number;
    y: number;
    vx: number;
    vy: number;
  };
  owlsAwake: number;
  bossCount?: number;
  bossState?: string;
  bossWavesActive?: number;
  bossRoarCount?: number;
  sonarScrambled?: boolean;
  echoCount?: number;
  owlWakeCount?: number;
  owlWingBeatCount?: number;
  isHumming?: boolean;
  ghostBatsActive?: number;
  phantomDecoyActive?: boolean;
  phantomDecoyTimeLeft?: number;
  phantomDecoyPos?: { x: number; y: number } | null;
  caveDepth?: number;
  caveDripCount?: number;
  windPitchHz?: number;
  acousticEnclosure?: number;
  acousticOpenness?: number;
  acousticAvgWallDist?: number;
  acousticCorridorWidth?: number;
  acousticReverbTailSec?: number;
  acousticReflectionCount?: number;
  selectedSkinId?: string;
  selectedTrailId?: string;
  selectedAbilityId?: EcholocationAbilityId;
  abilityCooldown?: number;
  abilityMaxCooldown?: number;
  abilityReady?: boolean;
  abilityUsesCount?: number;
  totalMothsLifetime?: number;
  dailyCavesCompleted?: number;
  unlockedBadgesCount?: number;
  totalBadgesCount?: number;
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startCampaign(level?: number): void;
  startDaily(): void;
  startSwarm(): void;
  openEditor(): void;
  startCustomCave(blueprint?: CustomCaveBlueprint): void;
  emitPulse(charge?: number): void;
  singNote?(note: EchoNote): void;
  setHum?(active: boolean): void;
  triggerAbility?(): boolean;
  selectAbility?(id: EcholocationAbilityId): void;
  openCustomize?(): void;
  openAbilities?(): void;
  openBadges?(): void;
  teleportToBoss?(): void;
  teleportToRelic?(): void;
  teleportToPuzzleDoor?(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete(key: string): Promise<void>;
        clear(): Promise<void>;
        keys(): Promise<string[]>;
        onAutoSave?: (
          callback: (reason: string) => Record<string, unknown> | unknown | void,
          options?: { intervalMs?: number; key?: string }
        ) => () => void;
      };
      gamepad?: {
        setControls?: (config: unknown) => void;
      };
    };
  }
}
