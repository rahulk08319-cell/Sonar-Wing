import {
  ACHIEVEMENT_BADGES,
  countUnlockedBadges,
  evaluateAchievements,
  RunAchievementContext,
} from './achievements';
import { SoundEngine } from './audio';
import { CaveEditorController } from './caveEditor';
import {
  buildCustomCaveData,
  createStarterBlueprint,
  generateCave,
  generateSwarmAbyss,
  getAbyssCorridorAtX,
  refreshSwarmAbyssWalls,
  updateMovingObstacles,
} from './caveGen';
import {
  ECHOLOCATION_ABILITIES,
  getBatSkin,
  getEcholocationAbility,
  getNewlyUnlockedLabels,
  getWingTrail,
  isUnlockSatisfied,
} from './cosmetics';
import {
  DEFAULT_SAVE,
  deleteCustomCave,
  flushSaveData,
  formatDailySeedCode,
  getEffectiveDailyStreak,
  getTodayDateString,
  loadSaveData,
  recordBestScore,
  recordCampaignBest,
  recordCustomCompletion,
  recordDailyCompletion,
  recordSwarmRun,
  registerAutoSave,
  sanitizePlayerTag,
  saveGameData,
  upsertCustomCave,
} from './platform';
import { Assets3D, SonarRenderer3D } from './renderer3D';
import { getUiStrings, setActiveLocale } from './i18n';
import { REWARD_IDS, ytPlayables } from './ytPlayables';
import {
  castSafeProjectionPoint,
  checkBatObstacleHit,
  computeVisibilityPolygon,
  findClosestWallPoint,
  hasAcousticLineOfSight,
  isPointInBeamCone,
  sampleAcousticEnvironment,
  sampleWallEchoPoints,
} from './sonar';
import {
  AbyssHazard,
  BossWave,
  CaveData,
  CrystalBurst,
  CustomCaveBlueprint,
  EcholocationAbilityId,
  EchoNote,
  GameHandle,
  GameStateSnapshot,
  GhostBat,
  Particle,
  PhantomDecoy,
  PlayMode,
  PuzzleDoor,
  SaveData,
  ScreenMode,
  SonarPulse,
  SwarmBat,
} from './types';
import { UIController } from './ui';

export class SonarWingGame {
  private canvas: HTMLCanvasElement;
  private renderer: SonarRenderer3D;
  private ui: UIController;
  private editor: CaveEditorController;
  private audio: SoundEngine;
  private save: SaveData = {
    ...DEFAULT_SAVE,
    unlockedBadges: [],
    dailyBoards: {},
    campaignBestPulses: {},
    customCaves: [],
    customBoards: {},
  };
  private unsubAutoSave: () => void = () => {};
  private unsubPlayablesAudio: () => void = () => {};
  private unsubPlayablesPause: () => void = () => {};
  private unsubPlayablesResume: () => void = () => {};

  private screen: ScreenMode = 'title';
  private mode: PlayMode = 'campaign';
  private level = 1;
  private cave: CaveData;
  private activeCustomBlueprint: CustomCaveBlueprint | null = null;

  // Bat physics state
  private batX = 140;
  private batY = 500;
  private batVx = 0;
  private batVy = 0;
  private batAngle = 0;
  private batAlive = true;
  private readonly batRadius = 13;

  // Camera & juice
  private cameraX = 0;
  private cameraY = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private time = 0;
  private elapsedSec = 0;
  private titlePulseCooldown = 0.25;
  private dripTimer = 2.6;
  private caveDepth = 0;
  private acousticSampleTimer = 0;

  // Sonar, crystals, boss waves & progression state
  private pulses: SonarPulse[] = [];
  private bossWaves: BossWave[] = [];
  private crystalBursts: CrystalBurst[] = [];
  private nextPulseId = 1;
  private nextBossWaveId = 1;
  private particles: Particle[] = [];
  private pulsesLeft = 12;
  private pulsesUsed = 0;
  private mothsCollected = 0;
  private crystalsCollected = 0;
  private relicsCollected = 0;
  private rechargeFlashTimer = 0;
  private lastPulsesRestored = 0;
  private unlockToastText = '';
  private unlockToastTimer = 0;
  private bossBannerText = '';
  private bossBannerTimer = 0;
  private sonarScrambleTimer = 0;
  private sonarTrailReact = 0;
  private sonarTrailReactColor = 0x00f5d4;
  private hitByBossWaveThisRun = false;
  private score = 0;
  private runStartScore = 0;
  private failReason = '';
  private lastRunRank = 0;
  private lastRunIsBest = false;
  private revivedThisRun = false;
  private doubledScoreThisRun = false;
  private activeShieldTimer = 0;

  // Active unlockable echolocation abilities state
  private abilityCooldown = 0;
  private abilityMaxCooldown = 8.5;
  private abilityUsesCount = 0;
  private pendingWaveBurstRings: Array<{ delay: number; colorHex: number; maxRadius: number }> = [];
  private phantomDecoys: PhantomDecoy[] = [];
  private nextDecoyId = 1;
  private gamepadAbilityWasDown = false;

  // Hum-to-summon spectral ghost bat companions
  private ghostBats: GhostBat[] = [];
  private humPointerDown = false;
  private humForced = false;
  private gamepadHumDown = false;
  private isHumming = false;
  private humStrength = 0;
  private ghostsSummonedChimePlayed = false;

  // Blind Swarm endless abyss challenge mode state
  private swarmBats: SwarmBat[] = [];
  private abyssHazards: AbyssHazard[] = [];
  private swarmDistance = 0;
  private swarmCheckpoints = 0;
  private swarmNextSpawnX = 520;
  private swarmLastWallAnchorX = 0;
  private swarmNextEntityId = 10000;

  // Spatial owl cue timers
  private owlFlapTimers = new Map<number, number>();
  private owlHootTimers = new Map<number, number>();

  // Input state
  private pointerDown = false;
  private pointerId: number | null = null;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerWorldX = 0;
  private pointerWorldY = 0;
  private pointerDragged = false;
  private pointerHoldTime = 0;
  private pointerOnPulseBtn = false;

  private keys = new Set<string>();
  private spaceCharging = false;
  private spaceHoldTime = 0;
  private gamepadPulseWasDown = false;
  private gamepadX = 0;
  private gamepadY = 0;

  // Loop
  private rafId = 0;
  private lastFrameMs = 0;
  private paused = false;
  private systemPaused = false;
  private adInProgress = false;

  constructor(canvas: HTMLCanvasElement, assets: Assets3D, preloadedSave?: SaveData) {
    this.canvas = canvas;
    this.audio = new SoundEngine(preloadedSave?.muted ?? false, ytPlayables.isAudioEnabled());
    this.renderer = new SonarRenderer3D(canvas, assets);

    this.editor = new CaveEditorController({
      onTestFly: (bp) => this.startCustomCave(bp),
      onSaveCave: (bp) => upsertCustomCave(this.save, bp),
      onDeleteCave: (caveId) => deleteCustomCave(this.save, caveId),
      onBack: () => this.returnToTitle(),
      getSave: () => this.save,
    });

    this.ui = new UIController({
      onStartCampaign: () => this.startRun('campaign', this.save.highestLevel),
      onStartDaily: () => this.startRun('daily', 3),
      onStartSwarm: () => this.startSwarmRun(),
      onOpenEditor: () => this.openEditor(),
      onPlayCustomCave: (bp) => this.startCustomCave(bp),
      onEditCustomCave: (bp) => this.openEditor(bp),
      onNextLevel: () => {
        void this.handleNextLevelFromUi();
      },
      onRetry: () => {
        void this.handleRetryFromUi();
      },
      onEditCustom: () => this.openEditor(this.activeCustomBlueprint ?? undefined),
      onMenu: () => {
        void this.handleMenuFromUi();
      },
      onReviveWithAd: () => {
        void this.handleReviveWithAd();
      },
      onDoubleScoreWithAd: () => {
        void this.handleDoubleScoreWithAd();
      },
      onToggleMute: () => this.toggleMute(),
      onUpdatePlayerTag: (tag: string) => {
        this.save.playerTag = sanitizePlayerTag(tag);
        saveGameData(this.save);
      },
      onSelectSkin: (skinId: string) => {
        const skin = getBatSkin(skinId);
        if (!isUnlockSatisfied(skin.unlock, this.save)) return;
        this.audio.unlock();
        this.audio.playUiConfirm();
        this.save.selectedSkinId = skin.id;
        saveGameData(this.save);
        this.spawnParticles(this.batX, this.batY, skin.swatchPrimary, 18, 120);
      },
      onSelectTrail: (trailId: string) => {
        const trail = getWingTrail(trailId);
        if (!isUnlockSatisfied(trail.unlock, this.save)) return;
        this.audio.unlock();
        this.audio.playUiConfirm();
        this.save.selectedTrailId = trail.id;
        saveGameData(this.save);
        this.spawnParticles(this.batX, this.batY, trail.swatchPrimary, 18, 125);
      },
      onSelectAbility: (abilityId: EcholocationAbilityId) => {
        this.selectAbility(abilityId);
      },
      onTriggerAbility: () => {
        this.audio.unlock();
        this.triggerActiveAbility();
      },
      onPulsePointerDown: (e) => {
        this.audio.unlock();
        if (this.screen !== 'playing' || !this.batAlive) return;
        this.pointerDown = true;
        this.pointerId = e.pointerId;
        this.pointerOnPulseBtn = true;
        this.pointerDragged = false;
        this.pointerHoldTime = 0;
      },
      onPulsePointerUp: (e) => {
        if (!this.pointerDown || !this.pointerOnPulseBtn) return;
        if (this.pointerId !== null && e.pointerId !== this.pointerId) return;
        if (this.screen === 'playing' && this.batAlive) {
          const charge = this.pointerHoldTime > 0.1 ? this.getChargeRatio() : 0;
          this.emitSonarPulse(charge, false);
        }
        this.pointerDown = false;
        this.pointerId = null;
        this.pointerOnPulseBtn = false;
        this.pointerHoldTime = 0;
      },
      onHumPointerDown: () => {
        this.audio.unlock();
        if (this.screen !== 'playing' || !this.batAlive) return;
        this.humPointerDown = true;
      },
      onHumPointerUp: () => {
        this.humPointerDown = false;
      },
      onSingNote: (note: EchoNote) => {
        this.audio.unlock();
        this.singEchoNote(note);
      },
      onReplayDoorMelody: () => {
        this.audio.unlock();
        this.replayNearestDoorMelody();
      },
    });

    const today = getTodayDateString();
    this.cave = generateCave(2, false, today);
    this.resetBatToStart();
    this.positionTitlePreview();

    if (preloadedSave) {
      this.applyLoadedSave(preloadedSave);
    } else {
      void this.hydrateStorage();
    }

    this.bindEvents();
    this.bindPlayablesLifecycle();
    this.registerWindowHandle();
    this.ui.applyLocalization();

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public applyLocalization(): void {
    this.ui.applyLocalization();
    this.syncUiNow();
  }

  private clearActiveInputs(): void {
    this.pointerDown = false;
    this.pointerId = null;
    this.pointerDragged = false;
    this.pointerHoldTime = 0;
    this.pointerOnPulseBtn = false;
    this.spaceCharging = false;
    this.spaceHoldTime = 0;
    this.humPointerDown = false;
    this.gamepadHumDown = false;
    this.keys.clear();
  }

  private pauseLoopForSystem(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private resumeLoopIfNeeded(): void {
    if (this.rafId === 0 && !this.systemPaused && !this.adInProgress) {
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private bindPlayablesLifecycle(): void {
    const initialAudioEnabled = ytPlayables.isAudioEnabled();
    this.audio.setSystemAudioEnabled(initialAudioEnabled);
    this.ui.syncMuted(this.audio.isMuted());

    this.unsubPlayablesAudio = ytPlayables.onAudioEnabledChange((enabled) => {
      this.audio.setSystemAudioEnabled(enabled);
      this.ui.syncMuted(this.audio.isMuted());
    });

    this.unsubPlayablesPause = ytPlayables.onPause(() => {
      this.systemPaused = true;
      this.paused = true;
      this.pauseLoopForSystem();
      this.clearActiveInputs();
      this.audio.setSystemPaused(true);
      this.ui.setSystemPaused(true);
      this.ui.syncMuted(this.audio.isMuted());
      void flushSaveData(this.save);
    });

    this.unsubPlayablesResume = ytPlayables.onResume(() => {
      this.systemPaused = false;
      this.ui.setSystemPaused(false);
      if (!this.adInProgress) {
        this.paused = false;
        this.audio.setSystemPaused(false);
      }
      this.lastFrameMs = performance.now();
      this.audio.setSystemAudioEnabled(ytPlayables.isAudioEnabled());
      this.ui.syncMuted(this.audio.isMuted());
      this.resumeLoopIfNeeded();
      void ytPlayables.getLanguage().then((tag) => {
        setActiveLocale(tag);
        this.ui.applyLocalization();
      });
    });
  }

  private async showInterstitialAdSafe(): Promise<void> {
    if (this.adInProgress) return;
    if (!ytPlayables.canRequestInterstitial()) return;
    this.adInProgress = true;
    this.paused = true;
    this.pauseLoopForSystem();
    this.clearActiveInputs();
    this.audio.setSystemPaused(true);
    this.ui.setAdButtonsBusy(true);
    try {
      await ytPlayables.requestInterstitialAd();
    } finally {
      this.adInProgress = false;
      this.lastFrameMs = performance.now();
      this.ui.setAdButtonsBusy(false);
      if (!this.systemPaused) {
        this.paused = false;
        this.audio.setSystemAudioEnabled(ytPlayables.isAudioEnabled());
        this.audio.setSystemPaused(false);
        this.resumeLoopIfNeeded();
      }
    }
  }

  private async handleNextLevelFromUi(): Promise<void> {
    if (this.adInProgress || this.systemPaused) return;
    if (this.screen === 'cleared') {
      await this.showInterstitialAdSafe();
    }
    if (this.mode === 'swarm') {
      this.startSwarmRun();
    } else if (this.mode === 'custom' && this.activeCustomBlueprint) {
      this.startCustomCave(this.activeCustomBlueprint);
    } else {
      const nextLevel = this.mode === 'daily' ? 3 : this.cave.levelIndex + 1;
      const preserveScore = this.mode === 'campaign' && this.screen === 'cleared';
      this.startRun(this.mode, nextLevel, preserveScore);
    }
  }

  private async handleRetryFromUi(): Promise<void> {
    if (this.adInProgress || this.systemPaused) return;
    if (this.screen === 'gameover' && this.elapsedSec >= 5) {
      await this.showInterstitialAdSafe();
    }
    if (this.mode === 'swarm') {
      this.startSwarmRun();
    } else if (this.mode === 'custom' && this.activeCustomBlueprint) {
      this.startCustomCave(this.activeCustomBlueprint);
    } else {
      this.startRun(this.mode, this.cave.levelIndex, false, this.screen === 'gameover' || this.screen === 'playing');
    }
  }

  private async handleMenuFromUi(): Promise<void> {
    if (this.adInProgress || this.systemPaused) return;
    if ((this.screen === 'gameover' || this.screen === 'cleared') && this.elapsedSec >= 5) {
      await this.showInterstitialAdSafe();
    }
    this.returnToTitle();
  }

  private findSafeRevivePosition(): { x: number; y: number } {
    if (this.mode === 'swarm') {
      const corridor = getAbyssCorridorAtX(this.batX, this.cave.seed);
      return { x: this.batX, y: corridor.centerY };
    }
    let bestPt = this.cave.start;
    let bestScore = Infinity;
    for (const pt of this.cave.centerline) {
      if (pt.x > this.batX + 24) continue;
      if (checkBatObstacleHit(pt.x, pt.y, this.batRadius + 4, this.cave)) continue;
      const d = Math.hypot(this.batX - pt.x, this.batY - pt.y);
      if (d < bestScore) {
        bestScore = d;
        bestPt = pt;
      }
    }
    if (bestScore === Infinity) {
      for (const pt of this.cave.centerline) {
        if (!checkBatObstacleHit(pt.x, pt.y, this.batRadius + 4, this.cave)) {
          return pt;
        }
      }
    }
    return bestPt;
  }

  private async handleReviveWithAd(): Promise<void> {
    if (this.adInProgress || this.systemPaused || this.revivedThisRun || this.screen !== 'gameover') {
      return;
    }
    this.adInProgress = true;
    this.paused = true;
    this.pauseLoopForSystem();
    this.clearActiveInputs();
    this.audio.setSystemPaused(true);
    this.ui.setAdButtonsBusy(true);

    let earned = false;
    try {
      earned = await ytPlayables.requestRewardedAd(REWARD_IDS.REVIVE_RUN);
    } finally {
      this.adInProgress = false;
      this.lastFrameMs = performance.now();
      this.ui.setAdButtonsBusy(false);
      if (!this.systemPaused) {
        this.paused = false;
        this.audio.setSystemAudioEnabled(ytPlayables.isAudioEnabled());
        this.audio.setSystemPaused(false);
        this.resumeLoopIfNeeded();
      }
    }

    if (!earned) {
      this.ui.showAdFeedback('gameover', getUiStrings().adUnavailable);
      return;
    }

    this.revivedThisRun = true;
    this.batAlive = true;
    this.screen = 'playing';
    this.failReason = '';
    this.sonarScrambleTimer = 0;
    this.activeShieldTimer = 2.6;
    this.pulsesLeft = Math.min(this.cave.pulseBudget, Math.max(0, this.pulsesLeft) + 4);

    const safePos = this.findSafeRevivePosition();
    this.batX = safePos.x;
    this.batY = safePos.y;
    this.batVx = this.mode === 'swarm' ? 140 : 0;
    this.batVy = 0;
    this.batAngle = 0;

    // Give breathing room around nearby owls and void hazards
    for (const owl of this.cave.owls) {
      if (Math.hypot(owl.x - this.batX, owl.y - this.batY) < 260) {
        owl.state = 'sleeping';
        owl.x = owl.homeX;
        owl.y = owl.homeY;
        owl.vx = 0;
        owl.vy = 0;
        owl.loudestHeard = 0;
      }
    }
    if (this.mode === 'swarm') {
      for (const hz of this.abyssHazards) {
        if (Math.hypot(hz.x - this.batX, hz.y - this.batY) < 200) {
          hz.echoTimer = 2.5;
        }
      }
    }

    this.audio.unlock();
    this.audio.playCrystalCollect(this.batX, this.batY);
    this.spawnParticles(this.batX, this.batY, '#00f5d4', 28, 175);
    this.emitSonarPulse(0.85, true);
    this.bossBannerText = getUiStrings().reviveApplied;
    this.bossBannerTimer = 2.8;
    this.syncUiNow();
  }

  private async handleDoubleScoreWithAd(): Promise<void> {
    if (
      this.adInProgress ||
      this.systemPaused ||
      this.doubledScoreThisRun ||
      this.score <= 0 ||
      (this.screen !== 'cleared' && (this.screen !== 'gameover' || this.mode !== 'swarm'))
    ) {
      return;
    }

    const screenTarget: 'cleared' | 'gameover' = this.screen === 'cleared' ? 'cleared' : 'gameover';
    this.adInProgress = true;
    this.paused = true;
    this.pauseLoopForSystem();
    this.clearActiveInputs();
    this.audio.setSystemPaused(true);
    this.ui.setAdButtonsBusy(true);

    let earned = false;
    try {
      earned = await ytPlayables.requestRewardedAd(REWARD_IDS.DOUBLE_SCORE);
    } finally {
      this.adInProgress = false;
      this.lastFrameMs = performance.now();
      this.ui.setAdButtonsBusy(false);
      if (!this.systemPaused) {
        this.paused = false;
        this.audio.setSystemAudioEnabled(ytPlayables.isAudioEnabled());
        this.audio.setSystemPaused(false);
        this.resumeLoopIfNeeded();
      }
    }

    if (!earned) {
      this.ui.showAdFeedback(screenTarget, getUiStrings().adUnavailable);
      return;
    }

    this.doubledScoreThisRun = true;
    this.score = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(this.score * 2));
    this.runStartScore = this.score;
    if (this.mode === 'swarm') {
      this.save.bestSwarmScore = Math.max(this.save.bestSwarmScore || 0, this.score);
    }
    recordBestScore(this.save, this.score);
    saveGameData(this.save, true);
    void ytPlayables.sendScore(this.score);
    this.audio.unlock();
    this.audio.playExitFanfare();
    this.ui.showAdFeedback(screenTarget, getUiStrings().doubleScoreApplied);
    this.syncUiNow();
  }

  private toggleMute(): void {
    this.audio.unlock();
    const nextUserMuted = !this.audio.isUserMuted();
    this.save.muted = nextUserMuted;
    this.audio.setMuted(nextUserMuted);
    this.ui.syncMuted(this.audio.isMuted());
    saveGameData(this.save);
  }

  private selectAbility(abilityId: EcholocationAbilityId): void {
    if (abilityId === 'none') {
      this.save.selectedAbilityId = 'none';
      saveGameData(this.save);
      return;
    }
    const ab = getEcholocationAbility(abilityId);
    if (!ab || !isUnlockSatisfied(ab.unlock, this.save)) return;
    this.audio.unlock();
    this.audio.playUiConfirm();
    this.save.selectedAbilityId = ab.id;
    this.abilityMaxCooldown = ab.cooldownSec;
    this.abilityCooldown = 0;
    saveGameData(this.save);
    this.spawnParticles(this.batX, this.batY, ab.swatchPrimary, 18, 130);
  }

  private autoEquipNewlyUnlockedAbility(): void {
    if (this.save.selectedAbilityId !== 'none') return;
    for (const ab of ECHOLOCATION_ABILITIES) {
      if (isUnlockSatisfied(ab.unlock, this.save)) {
        this.save.selectedAbilityId = ab.id;
        this.abilityMaxCooldown = ab.cooldownSec;
        this.abilityCooldown = 0;
        break;
      }
    }
  }

  private positionTitlePreview(): void {
    const midIdx = Math.floor(this.cave.centerline.length * 0.42);
    const pt = this.cave.centerline[midIdx] ?? this.cave.start;
    this.batX = pt.x;
    this.batY = pt.y;
    this.cameraX = this.batX - this.renderer.width * 0.5;
    this.cameraY = this.batY - this.renderer.height * 0.5;
    this.titlePulseCooldown = 0.08;
  }

  private applyLoadedSave(loaded: SaveData): void {
    this.save = loaded;
    this.autoEquipNewlyUnlockedAbility();
    const ab = getEcholocationAbility(this.save.selectedAbilityId);
    if (ab) this.abilityMaxCooldown = ab.cooldownSec;
    this.audio.setMuted(this.save.muted);
    this.unsubAutoSave = registerAutoSave(() => this.save);
  }

  private async hydrateStorage(): Promise<void> {
    const loaded = await loadSaveData();
    this.applyLoadedSave(loaded);
  }

  private registerWindowHandle(): void {
    const self = this;
    const handle: GameHandle = {
      get state(): GameStateSnapshot {
        return self.getStateSnapshot();
      },
      sim: (seconds: number) => {
        const steps = Math.max(1, Math.round(seconds * 60));
        const dt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          this.step(dt);
        }
        this.renderFrame();
      },
      pause: () => {
        this.paused = true;
      },
      resume: () => {
        this.paused = false;
        this.lastFrameMs = performance.now();
      },
      startCampaign: (lvl?: number) => {
        this.startRun('campaign', lvl ?? this.save.highestLevel);
      },
      startDaily: () => {
        this.startRun('daily', 3);
      },
      startSwarm: () => {
        this.startSwarmRun();
      },
      openEditor: () => {
        this.openEditor();
      },
      startCustomCave: (bp?: CustomCaveBlueprint) => {
        this.startCustomCave(bp ?? this.activeCustomBlueprint ?? createStarterBlueprint());
      },
      emitPulse: (charge = 0) => {
        this.emitSonarPulse(Math.max(0, Math.min(1, charge)), false);
      },
      singNote: (note: EchoNote) => {
        this.singEchoNote(note);
      },
      setHum: (active: boolean) => {
        this.humForced = Boolean(active);
      },
      triggerAbility: () => {
        return this.triggerActiveAbility();
      },
      selectAbility: (id: EcholocationAbilityId) => {
        if (id !== 'none') {
          this.save.selectedAbilityId = id;
          const ab = getEcholocationAbility(id);
          if (ab) this.abilityMaxCooldown = ab.cooldownSec;
          this.abilityCooldown = 0;
        } else {
          this.save.selectedAbilityId = 'none';
        }
      },
      openCustomize: () => {
        this.ui.openCustomizeModal('skins');
      },
      openAbilities: () => {
        this.ui.openCustomizeModal('abilities');
      },
      openBadges: () => {
        this.ui.openCustomizeModal('badges');
      },
      teleportToBoss: () => {
        const boss = this.cave.bossBats[0];
        if (boss && this.screen === 'playing') {
          this.batX = boss.homeX - 185;
          this.batY = boss.homeY;
          this.batVx = 0;
          this.batVy = 0;
          this.emitSonarPulse(0.65, true);
        }
      },
      teleportToRelic: () => {
        const relic = this.cave.relics.find((r) => !r.collected) ?? this.cave.relics[0];
        if (relic && this.screen === 'playing') {
          const tun = this.cave.sideTunnels.find(
            (t) => Math.abs(t.innerX - relic.x) < 40
          );
          const offsetY = tun ? (tun.side === 'top' ? 95 : -95) : 0;
          this.batX = relic.x;
          this.batY = relic.y + offsetY;
          this.batVx = 0;
          this.batVy = 0;
        }
      },
      teleportToPuzzleDoor: () => {
        const door = this.cave.puzzleDoors.find((d) => d.state === 'locked') ?? this.cave.puzzleDoors[0];
        if (door && this.screen === 'playing') {
          const offsetY = door.side === 'top' ? 88 : -88;
          this.batX = door.x;
          this.batY = door.y + offsetY;
          this.batVx = 0;
          this.batVy = 0;
          this.revealPuzzleDoor(door, true);
        }
      },
    };
    window.game = handle;
  }

  public getStateSnapshot(): GameStateSnapshot {
    const owlsAwake = this.cave.owls.filter((o) => o.state !== 'sleeping').length;
    const ghostBatsActive = this.ghostBats.filter((g) => g.alpha > 0.1).length;
    const badgeCounts = countUnlockedBadges(this.save);
    const primaryBoss = this.cave.bossBats[0];
    const relicsDiscovered = this.cave.relics.filter((r) => r.discovered).length;
    const puzzleDoorsUnlocked = this.cave.puzzleDoors.filter((d) => d.state !== 'locked').length;
    const nearDoor = this.getNearestLockedPuzzleDoor(280);
    const equippedAb = getEcholocationAbility(this.save.selectedAbilityId);
    const activeDecoy = this.phantomDecoys[this.phantomDecoys.length - 1] ?? null;
    return {
      screen: this.screen,
      mode: this.mode,
      level: this.cave.levelIndex,
      score: this.score,
      lives: this.batAlive ? 1 : 0,
      pulsesLeft: this.pulsesLeft,
      pulsesUsed: this.pulsesUsed,
      mothsCollected: this.mothsCollected,
      totalMoths: this.cave.moths.length,
      crystalsCollected: this.crystalsCollected,
      totalCrystals: this.cave.crystals.length,
      relicsCollected: this.relicsCollected,
      totalRelics: this.cave.relics.length,
      relicsDiscovered,
      totalRelicsLifetime: this.save.relicsCollected || 0,
      puzzleDoorsUnlocked,
      totalPuzzleDoors: this.cave.puzzleDoors.length,
      nearPuzzleDoor: Boolean(nearDoor),
      nearPuzzleDoorPhase: nearDoor ? nearDoor.phaseIndex + 1 : 0,
      nearPuzzleDoorTotalPhases: nearDoor ? nearDoor.phrases.length : 0,
      nearPuzzleDoorScale: nearDoor ? nearDoor.scaleLabel : '',
      nearPuzzleDoorMotif: nearDoor ? (nearDoor.motifLabel ?? '') : '',
      nearPuzzleDoorSeqLen: nearDoor ? nearDoor.sequence.length : 0,
      dailyStreak: getEffectiveDailyStreak(this.save),
      dailyDate: this.cave.dailyDate,
      dailySeedCode: formatDailySeedCode(this.cave.dailyDate),
      failReason: this.failReason,
      customCaveName: this.cave.customName,
      swarmDistance: this.swarmDistance,
      swarmCheckpoints: this.swarmCheckpoints,
      swarmBestDistance: this.save.bestSwarmDistance || 0,
      swarmBestScore: this.save.bestSwarmScore || 0,
      bestScore: Math.max(this.save.bestScore || 0, this.score),
      swarmBatsActive: this.mode === 'swarm' ? this.swarmBats.length : 0,
      abyssHazardsActive: this.mode === 'swarm' ? this.abyssHazards.length : 0,
      player: {
        x: Math.round(this.batX * 10) / 10,
        y: Math.round(this.batY * 10) / 10,
        vx: Math.round(this.batVx * 10) / 10,
        vy: Math.round(this.batVy * 10) / 10,
      },
      owlsAwake,
      bossCount: this.cave.bossBats.length,
      bossState: primaryBoss ? primaryBoss.state : 'none',
      bossWavesActive: this.bossWaves.length,
      bossRoarCount: this.audio.getBossRoarCount(),
      sonarScrambled: this.sonarScrambleTimer > 0.45,
      echoCount: this.audio.getEchoTriggerCount(),
      owlWakeCount: this.audio.getOwlWakeCount(),
      owlWingBeatCount: this.audio.getOwlWingBeatCount(),
      isHumming: this.isHumming,
      ghostBatsActive,
      phantomDecoyActive: Boolean(activeDecoy),
      phantomDecoyTimeLeft: activeDecoy
        ? Math.round(Math.max(0, activeDecoy.duration - activeDecoy.age) * 100) / 100
        : 0,
      phantomDecoyPos: activeDecoy
        ? { x: Math.round(activeDecoy.x), y: Math.round(activeDecoy.y) }
        : null,
      caveDepth: Math.round(this.caveDepth * 1000) / 1000,
      caveDripCount: this.audio.getCaveDripCount(),
      windPitchHz: this.audio.getWindPitchHz(),
      acousticEnclosure: this.audio.getAcousticEnclosure(),
      acousticOpenness: this.audio.getAcousticOpenness(),
      acousticAvgWallDist: this.audio.getAcousticAvgWallDist(),
      acousticCorridorWidth: this.audio.getAcousticCorridorWidth(),
      acousticReverbTailSec: this.audio.getAcousticReverbTailSec(),
      acousticReflectionCount: this.audio.getAcousticReflectionCount(),
      selectedSkinId: this.save.selectedSkinId,
      selectedTrailId: this.save.selectedTrailId,
      selectedAbilityId: this.save.selectedAbilityId,
      abilityCooldown: Math.round(this.abilityCooldown * 100) / 100,
      abilityMaxCooldown: this.abilityMaxCooldown,
      abilityReady: Boolean(equippedAb) && this.abilityCooldown <= 0.01,
      abilityUsesCount: this.abilityUsesCount,
      totalMothsLifetime: this.save.totalMoths,
      dailyCavesCompleted: this.save.dailyCavesCompleted,
      unlockedBadgesCount: badgeCounts.unlocked,
      totalBadgesCount: ACHIEVEMENT_BADGES.length,
    };
  }

  private resetBatToStart(): void {
    this.batX = this.cave.start.x;
    this.batY = this.cave.start.y;
    this.batVx = 0;
    this.batVy = 0;
    this.batAngle = 0;
    this.batAlive = true;
    this.dripTimer = 0.85;
    this.pulses = [];
    this.bossWaves = [];
    this.crystalBursts = [];
    this.particles = [];
    this.pulsesLeft = this.cave.pulseBudget;
    this.pulsesUsed = 0;
    this.mothsCollected = 0;
    this.crystalsCollected = 0;
    this.relicsCollected = 0;
    this.rechargeFlashTimer = 0;
    this.lastPulsesRestored = 0;
    this.bossBannerText = '';
    this.bossBannerTimer = 0;
    this.sonarScrambleTimer = 0;
    this.sonarTrailReact = 0;
    this.sonarTrailReactColor = 0x00f5d4;
    this.hitByBossWaveThisRun = false;
    this.elapsedSec = 0;
    this.failReason = '';
    this.abilityCooldown = 0;
    this.pendingWaveBurstRings = [];
    this.phantomDecoys = [];
    this.acousticSampleTimer = 0;
    const equippedAb = getEcholocationAbility(this.save.selectedAbilityId);
    this.abilityMaxCooldown = equippedAb ? equippedAb.cooldownSec : 8.5;
    this.owlFlapTimers.clear();
    this.owlHootTimers.clear();
    this.pointerDown = false;
    this.pointerDragged = false;
    this.pointerHoldTime = 0;
    this.pointerOnPulseBtn = false;
    this.spaceCharging = false;
    this.spaceHoldTime = 0;
    this.humPointerDown = false;
    this.humForced = false;
    this.gamepadHumDown = false;
    this.isHumming = false;
    this.humStrength = 0;
    this.ghostsSummonedChimePlayed = false;
    this.swarmBats = [];
    this.abyssHazards = [];
    this.swarmDistance = 0;
    this.swarmCheckpoints = 0;
    this.swarmNextSpawnX = 520;
    this.swarmLastWallAnchorX = this.batX;
    this.ghostBats = [
      {
        id: 0,
        x: this.batX,
        y: this.batY,
        vx: 0,
        vy: 0,
        angle: 0,
        alpha: 0,
        phase: 0,
        orbitRadius: 42,
        orbitSpeed: 2.35,
        targetMothId: null,
      },
      {
        id: 1,
        x: this.batX,
        y: this.batY,
        vx: 0,
        vy: 0,
        angle: 0,
        alpha: 0,
        phase: Math.PI,
        orbitRadius: 58,
        orbitSpeed: -1.95,
        targetMothId: null,
      },
    ];
  }

  public startRun(
    mode: PlayMode,
    levelIndex: number,
    preserveCampaignScore = false,
    fromRetry = false
  ): void {
    if (mode === 'swarm') {
      this.startSwarmRun();
      return;
    }
    this.audio.unlock();
    this.revivedThisRun = false;
    this.doubledScoreThisRun = false;
    this.activeShieldTimer = 0;
    if (preserveCampaignScore) {
      this.runStartScore = this.score;
    } else if (fromRetry) {
      this.score = this.runStartScore;
    } else {
      this.score = 0;
      this.runStartScore = 0;
    }
    this.mode = mode;
    this.level = Math.max(1, levelIndex);
    const today = getTodayDateString();
    this.cave = generateCave(this.level, mode === 'daily', today);
    this.screen = 'playing';
    this.resetBatToStart();
    this.audio.updateListener(this.batX, this.batY);
    // Free dramatic Orientation Preview Pulse when entering a cave!
    this.emitSonarPulse(1.0, true);
    this.syncUiNow();
  }

  public startSwarmRun(): void {
    this.audio.unlock();
    this.revivedThisRun = false;
    this.doubledScoreThisRun = false;
    this.activeShieldTimer = 0;
    this.mode = 'swarm';
    this.level = 1;
    const today = getTodayDateString();
    const seed = ((Date.now() ^ 0x5f3759df) >>> 0) || 424242;
    this.cave = generateSwarmAbyss(seed, today);
    this.screen = 'playing';
    this.score = 0;
    this.runStartScore = 0;
    this.resetBatToStart();

    // Spawn a guiding flock of 9 spectral bats stretched ahead and around the safe corridor
    const variants: Array<'cyan' | 'violet' | 'mint'> = ['cyan', 'violet', 'mint'];
    const leadOffsets = [72, 125, 175, 225, 275, 330, 385, 445, 510];
    for (let i = 0; i < leadOffsets.length; i++) {
      const lead = leadOffsets[i];
      const sx = this.batX + lead;
      const b = getAbyssCorridorAtX(sx, this.cave.seed);
      const lat = ((i % 3) - 1) * 44;
      this.swarmBats.push({
        id: i + 1,
        x: sx,
        y: b.centerY + lat,
        z: 0.35 + ((i % 3) - 1) * 0.45,
        vx: 160,
        vy: 0,
        angle: 0,
        leadOffset: lead,
        lateralOffset: lat,
        phase: i * 1.15,
        chirpTimer: 0.45 + i * 0.24,
        flutterTimer: 0.35 + i * 0.19,
        shimmerPulse: 0,
        warnFlash: 0,
        scale: i < 2 ? 0.84 : 0.68 + (i % 3) * 0.08,
        colorVariant: variants[i % variants.length],
      });
    }

    this.swarmNextSpawnX = this.batX + 460;
    this.spawnSwarmChunkAhead();
    this.audio.updateListener(this.batX, this.batY);
    this.bossBannerText = '◈ BLIND SWARM • FOLLOW THE SPECTRAL FLOCK THROUGH THE ABYSS';
    this.bossBannerTimer = 3.8;
    // Soft preview shimmer pulse to orient the player in the endless void
    this.emitSonarPulse(0.65, true);
    this.syncUiNow();
  }

  private spawnSwarmChunkAhead(): void {
    const horizonX = this.batX + 1950;
    while (this.swarmNextSpawnX < horizonX) {
      const x = this.swarmNextSpawnX;
      const b = getAbyssCorridorAtX(x, this.cave.seed);
      const depthFactor = Math.min(1, Math.max(0, (x - 200) / 14000));
      const hash = Math.abs(Math.sin(x * 0.0173 + this.cave.seed * 0.0011));
      const hash2 = Math.abs(Math.cos(x * 0.0291 + this.cave.seed * 0.0023));

      // Place a drifting abyssal void rift offset toward one side of the corridor so a clear safe gap exists
      const hazardSide = hash < 0.5 ? -1 : 1;
      const hazardRadius = 28 + hash2 * 16 + depthFactor * 8;
      const maxOffset = Math.max(36, b.halfWidth - hazardRadius - 42);
      const hazardY = b.centerY + hazardSide * (maxOffset * (0.42 + hash2 * 0.48));

      this.abyssHazards.push({
        id: this.swarmNextEntityId++,
        x,
        y: hazardY,
        baseY: hazardY,
        radius: hazardRadius,
        driftAmp: 14 + hash * 22,
        driftSpeed: 1.15 + hash2 * 1.1 + depthFactor * 0.45,
        phase: hash * Math.PI * 2,
        echoTimer: 0,
        kind: hash2 < 0.55 ? 'vortex' : 'rift',
      });

      // Spawn a glowing moth on the safe opposite side of the corridor (along the swarm's path!)
      const safeY = b.centerY - hazardSide * Math.min(maxOffset * 0.58, 72);
      if (this.cave.moths.length < 18) {
        this.cave.moths.push({
          id: this.swarmNextEntityId++,
          baseX: x + 45,
          baseY: safeY,
          x: x + 45,
          y: safeY,
          phase: hash2 * Math.PI * 2,
          collected: false,
          echoTimer: 0,
        });
      }

      // Occasionally spawn a sonar crystal along the safe current to restore pulses
      if (hash > 0.72 && this.cave.crystals.length < 10) {
        const cx = x + 165;
        const cb = getAbyssCorridorAtX(cx, this.cave.seed);
        this.cave.crystals.push({
          id: this.swarmNextEntityId++,
          x: cx,
          y: cb.centerY + (hash2 - 0.5) * (cb.halfWidth * 0.5),
          phase: hash * Math.PI * 2,
          collected: false,
          echoTimer: 0,
          pulsesRestored: 2,
          colorVariant: hash2 > 0.5 ? 'cyan' : 'magenta',
          isInTunnel: false,
        });
      }

      const spacing = Math.max(255, 390 - depthFactor * 115) + hash2 * 95;
      this.swarmNextSpawnX += spacing;
    }

    // Prune far-behind entities so memory stays O(1) over infinite distance
    const cullX = this.batX - 900;
    this.abyssHazards = this.abyssHazards.filter((h) => h.x > cullX);
    this.cave.moths = this.cave.moths.filter((m) => !m.collected && m.baseX > cullX);
    this.cave.crystals = this.cave.crystals.filter((c) => !c.collected && c.x > cullX);
  }

  private updateBlindSwarm(dt: number): void {
    // 1. Track endless distance & 100m checkpoints
    const distMeters = Math.floor(Math.max(0, (this.batX - this.cave.start.x) / 14));
    if (distMeters > this.swarmDistance) {
      const gained = distMeters - this.swarmDistance;
      this.swarmDistance = distMeters;
      this.score += gained * 2;
      const nextCp = Math.floor(this.swarmDistance / 100);
      if (nextCp > this.swarmCheckpoints) {
        this.swarmCheckpoints = nextCp;
        this.score += 250;
        const restored = Math.min(2, this.cave.pulseBudget - this.pulsesLeft);
        this.pulsesLeft += restored;
        if (restored > 0) {
          this.lastPulsesRestored = restored;
          this.rechargeFlashTimer = 2.4;
        }
        this.audio.playSwarmCheckpoint(this.swarmCheckpoints);
        this.spawnParticles(this.batX, this.batY, '#7afcff', 28, 185);
        this.spawnParticles(this.batX, this.batY, '#c084fc', 18, 145);
        this.bossBannerText = `◈ ABYSS CHECKPOINT ${this.swarmCheckpoints} • ${this.swarmCheckpoints * 100}M (+250 PTS)`;
        this.bossBannerTimer = 3.2;
      }
    }

    // 2. Refresh rolling boundary walls & spawn upcoming hazards/collectibles
    if (Math.abs(this.batX - this.swarmLastWallAnchorX) > 340) {
      this.swarmLastWallAnchorX = this.batX;
      refreshSwarmAbyssWalls(this.cave, this.batX);
    }
    this.spawnSwarmChunkAhead();

    // 3. Animate drifting abyssal void rifts
    for (const hz of this.abyssHazards) {
      hz.y = hz.baseY + Math.sin(this.time * hz.driftSpeed + hz.phase) * hz.driftAmp;
      if (hz.echoTimer > 0) hz.echoTimer = Math.max(0, hz.echoTimer - dt);
    }

    // Check if player is dangerously close to boundary or a void rift so flock warns urgently
    const playerBounds = getAbyssCorridorAtX(this.batX, this.cave.seed);
    const edgeClearance = Math.min(
      Math.abs(this.batY - playerBounds.topY),
      Math.abs(playerBounds.bottomY - this.batY)
    );
    let minHazClear = 999;
    for (const hz of this.abyssHazards) {
      const d = Math.hypot(hz.x - this.batX, hz.y - this.batY) - hz.radius;
      if (d < minHazClear) minHazClear = d;
    }
    const playerDanger = edgeClearance < 58 || minHazClear < 68;

    // 4. Steer the spectral bat flock smoothly along the safe corridor & around every abyssal void rift
    for (let i = 0; i < this.swarmBats.length; i++) {
      const sb = this.swarmBats[i];
      if (sb.shimmerPulse > 0) sb.shimmerPulse = Math.max(0, sb.shimmerPulse - dt * 1.45);
      if (sb.warnFlash > 0) sb.warnFlash = Math.max(0, sb.warnFlash - dt * 1.8);

      const targetX = Math.max(this.batX + sb.leadOffset, sb.x + 28 * dt);
      const b = getAbyssCorridorAtX(targetX, this.cave.seed);
      const weave = Math.sin(this.time * 2.1 + sb.phase) * 28;
      let targetY = b.centerY + sb.lateralOffset * 0.55 + weave;

      // Active hazard avoidance: curve cleanly through the safe gap away from any nearby void rift!
      for (const hz of this.abyssHazards) {
        const dx = targetX - hz.x;
        if (Math.abs(dx) > hz.radius + 170) continue;
        const dy = targetY - hz.y;
        const dist = Math.hypot(dx, dy);
        const avoidR = hz.radius + 88;
        if (dist < avoidR) {
          // Steer toward whichever side of the corridor has more room away from the rift
          const preferSign = hz.y > b.centerY ? -1 : 1;
          const push = (1 - dist / avoidR) * 145;
          targetY += preferSign * push;
        }
      }

      // Keep flock comfortably inside the safe corridor
      const pad = 42;
      targetY = Math.max(b.topY + pad, Math.min(b.bottomY - pad, targetY));

      // Gentle boids separation from fellow spectral bats
      let sepX = 0;
      let sepY = 0;
      for (let j = 0; j < this.swarmBats.length; j++) {
        if (i === j) continue;
        const other = this.swarmBats[j];
        const sdx = sb.x - other.x;
        const sdy = sb.y - other.y;
        const sd = Math.hypot(sdx, sdy);
        if (sd > 0.1 && sd < 48) {
          const w = (48 - sd) / 48;
          sepX += (sdx / sd) * w * 85;
          sepY += (sdy / sd) * w * 85;
        }
      }

      const dx = targetX - sb.x + sepX;
      const dy = targetY - sb.y + sepY;
      const dist = Math.hypot(dx, dy);
      const maxSpd = 385;
      const desiredVx = dist > 3 ? (dx / dist) * Math.min(maxSpd, dist * 4.2) : 0;
      const desiredVy = dist > 3 ? (dy / dist) * Math.min(maxSpd, dist * 4.2) : 0;
      const steer = 1 - Math.exp(-5.8 * dt);
      sb.vx += (desiredVx - sb.vx) * steer;
      sb.vy += (desiredVy - sb.vy) * steer;
      sb.x += sb.vx * dt;
      sb.y += sb.vy * dt;

      if (Math.hypot(sb.vx, sb.vy) > 15) {
        const targetAng = Math.atan2(sb.vy, sb.vx);
        let diff = targetAng - sb.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        sb.angle += diff * Math.min(1, dt * 10);
      }

      // Subtle 3D positional spectral chirps & shimmer rings to guide the player in pitch darkness
      const distToBat = Math.hypot(sb.x - this.batX, sb.y - this.batY);
      sb.chirpTimer -= dt * (playerDanger && distToBat < 260 ? 1.85 : 1.0);
      if (sb.chirpTimer <= 0) {
        sb.chirpTimer = 1.35 + ((i * 0.37) % 1.1) + Math.random() * 0.55;
        if (distToBat < 520) {
          const urgency = playerDanger && distToBat < 260 ? 0.85 : 0;
          const pitchScale = 0.86 + (i % 5) * 0.08;
          sb.shimmerPulse = 1.0;
          if (urgency > 0) sb.warnFlash = 1.0;
          this.audio.playSwarmBatChirp(sb.x, sb.y, pitchScale, urgency);
        }
      }

      // Whisper-soft 3D positional wing flutters from the closest flanking spectral bats
      sb.flutterTimer -= dt;
      if (sb.flutterTimer <= 0) {
        sb.flutterTimer = 0.68 + Math.random() * 0.55;
        if (distToBat < 280) {
          const closeness = Math.max(0.1, 1 - distToBat / 280);
          this.audio.playSwarmWingFlutter(sb.x, sb.y, closeness);
        }
      }
    }
  }

  public openEditor(bp?: CustomCaveBlueprint): void {
    this.audio.unlock();
    this.screen = 'editor';
    this.audio.updateWallProximity(null, null, 999, 0, false);
    const target = bp ?? this.activeCustomBlueprint ?? this.save.customCaves[0] ?? createStarterBlueprint();
    this.activeCustomBlueprint = target;
    this.syncUiNow();
    // Wait one tick after UI reveals #editor-overlay so canvas measures real layout size
    requestAnimationFrame(() => {
      this.editor.open(target);
    });
  }

  public startCustomCave(bp: CustomCaveBlueprint): void {
    this.audio.unlock();
    this.revivedThisRun = false;
    this.doubledScoreThisRun = false;
    this.activeShieldTimer = 0;
    this.score = 0;
    this.runStartScore = 0;
    this.activeCustomBlueprint = JSON.parse(JSON.stringify(bp)) as CustomCaveBlueprint;
    this.mode = 'custom';
    this.level = 1;
    this.cave = buildCustomCaveData(this.activeCustomBlueprint);
    this.screen = 'playing';
    this.resetBatToStart();
    this.audio.updateListener(this.batX, this.batY);
    this.emitSonarPulse(1.0, true);
    this.syncUiNow();
  }

  private returnToTitle(): void {
    this.screen = 'title';
    const today = getTodayDateString();
    this.cave = generateCave(Math.max(2, this.save.highestLevel), false, today);
    this.resetBatToStart();
    this.positionTitlePreview();
    this.syncUiNow();
  }

  public triggerActiveAbility(): boolean {
    if (this.screen !== 'playing' || !this.batAlive) return false;
    if (this.sonarScrambleTimer > 0.45) return false;
    const ab = getEcholocationAbility(this.save.selectedAbilityId);
    if (!ab) return false;
    if (this.abilityCooldown > 0.01) return false;

    this.abilityMaxCooldown = ab.cooldownSec;
    this.abilityCooldown = ab.cooldownSec;
    this.abilityUsesCount += 1;

    const env = sampleAcousticEnvironment(this.batX, this.batY, this.batX, this.batY, this.cave, 16, 6);

    if (ab.id === 'phantom_decoy') {
      // Aim toward pointer if aiming/dragging, otherwise along the bat's facing/flight direction
      let aimAngle = this.batAngle;
      if (
        this.pointerDown &&
        !this.pointerOnPulseBtn &&
        Math.hypot(this.pointerWorldX - this.batX, this.pointerWorldY - this.batY) > 20
      ) {
        aimAngle = Math.atan2(this.pointerWorldY - this.batY, this.pointerWorldX - this.batX);
      }

      const target = castSafeProjectionPoint(this.batX, this.batY, aimAngle, 175, this.cave, 28);
      if (this.phantomDecoys.length >= 2) {
        this.phantomDecoys.shift();
      }
      this.phantomDecoys.push({
        id: this.nextDecoyId++,
        x: this.batX,
        y: this.batY,
        vx: Math.cos(aimAngle) * 260,
        vy: Math.sin(aimAngle) * 260,
        targetX: target.x,
        targetY: target.y,
        angle: aimAngle,
        age: 0,
        duration: 4.8,
        pingTimer: 0.14,
        pingCount: 0,
        alpha: 1,
        phase: this.time * 1.7,
      });

      this.sonarTrailReact = 1.0;
      this.sonarTrailReactColor = 0xa78bfa;
      this.spawnParticles(this.batX, this.batY, '#a78bfa', 22, 165);
      this.spawnParticles(this.batX, this.batY, '#38fff0', 14, 130);
      this.triggerShake(2.8, 0.12);
      this.audio.playPhantomDecoyCast(this.batX, this.batY, env);
      if (this.bossBannerTimer <= 0.1) {
        this.bossBannerText = '◈ PHANTOM DECOY PROJECTED • LURING PREDATORS';
        this.bossBannerTimer = 2.4;
      }
      return true;
    }

    if (ab.id === 'sonar_beam') {
      // Focused long-range forward cyan-gold sonar cone that pierces deep caverns without waking owls outside the cone
      const maxRadius = 960;
      const beamHalfAngle = 0.4; // ~23 degrees half-angle (46 degree cone)
      const poly = computeVisibilityPolygon(this.batX, this.batY, maxRadius, this.cave, 236, 36);
      const allWallEchoes = sampleWallEchoPoints(this.batX, this.batY, maxRadius, this.cave, 18, 8);
      const beamWallEchoes = allWallEchoes.filter((we) =>
        isPointInBeamCone(we.x, we.y, this.batX, this.batY, this.batAngle, beamHalfAngle)
      );

      this.pulses.push({
        id: this.nextPulseId++,
        x: this.batX,
        y: this.batY,
        radius: 18,
        prevRadius: 18,
        maxRadius,
        speed: 980,
        loudness: 0.52, // Focused acoustic beam: reveals owls inside cone without waking distant sleeping owls
        age: 0,
        fadeDuration: 1.55,
        isPreview: false,
        isLoud: false,
        isBeam: true,
        beamAngle: this.batAngle,
        beamHalfAngle,
        customColorHex: 0x38fff0,
        visibilityPoly: poly,
        wallEchoes: beamWallEchoes,
        hitStalactiteIds: new Set<number>(),
        hitMovingIds: new Set<number>(),
        hitMothIds: new Set<number>(),
        hitOwlIds: new Set<number>(),
        hitCrystalIds: new Set<number>(),
        hitBossIds: new Set<number>(),
        hitRelicIds: new Set<number>(),
        hitDoorIds: new Set<number>(),
      });

      this.sonarTrailReact = 1.0;
      this.sonarTrailReactColor = 0xffd166;
      this.spawnParticles(this.batX, this.batY, '#38fff0', 18, 175);
      this.spawnParticles(this.batX, this.batY, '#ffd166', 14, 155);
      this.triggerShake(3.2, 0.14);
      this.audio.playDirectionalBeam(this.batX, this.batY, env);
      return true;
    }

    // 'wave_burst': Rapid 3-ring wide-area sonar surge illuminating deep caverns and revealing hidden relics/moths/hazards
    this.emitWaveBurstRing(0x38fff0, 920);
    this.pendingWaveBurstRings.push(
      { delay: 0.14, colorHex: 0xc084fc, maxRadius: 880 },
      { delay: 0.28, colorHex: 0xffd166, maxRadius: 840 }
    );
    this.sonarTrailReact = 1.0;
    this.sonarTrailReactColor = 0xc084fc;
    this.spawnParticles(this.batX, this.batY, '#c084fc', 24, 195);
    this.spawnParticles(this.batX, this.batY, '#38fff0', 18, 165);
    this.triggerShake(4.8, 0.2);
    this.audio.playSonarWaveBurst(this.batX, this.batY, env);
    return true;
  }

  private emitDecoyEchoPing(decoy: PhantomDecoy): void {
    const maxRadius = 340;
    const poly = computeVisibilityPolygon(decoy.x, decoy.y, maxRadius, this.cave, 156, 26);
    const wallEchoes = sampleWallEchoPoints(decoy.x, decoy.y, maxRadius, this.cave, 12, 4);
    this.pulses.push({
      id: this.nextPulseId++,
      x: decoy.x,
      y: decoy.y,
      radius: 14,
      prevRadius: 14,
      maxRadius,
      speed: 560,
      loudness: 0.86, // Loud spectral lure for woken owls & boss bats
      age: 0,
      fadeDuration: 1.12,
      isPreview: false,
      isLoud: false,
      isDecoyPing: true,
      customColorHex: decoy.pingCount % 2 === 0 ? 0xa78bfa : 0x38fff0,
      visibilityPoly: poly,
      wallEchoes,
      hitStalactiteIds: new Set<number>(),
      hitMovingIds: new Set<number>(),
      hitMothIds: new Set<number>(),
      hitOwlIds: new Set<number>(),
      hitCrystalIds: new Set<number>(),
      hitBossIds: new Set<number>(),
      hitRelicIds: new Set<number>(),
      hitDoorIds: new Set<number>(),
    });

    const decoyEnv = sampleAcousticEnvironment(decoy.x, decoy.y, this.batX, this.batY, this.cave, 12, 4);
    this.audio.playPhantomDecoyChirp(decoy.x, decoy.y, decoyEnv);
    this.spawnParticles(decoy.x, decoy.y, '#a78bfa', 12, 110);
    this.spawnParticles(decoy.x, decoy.y, '#38fff0', 8, 85);
  }

  private updatePhantomDecoys(dt: number): void {
    for (let i = this.phantomDecoys.length - 1; i >= 0; i--) {
      const d = this.phantomDecoys[i];
      d.age += dt;
      if (d.age >= d.duration) {
        this.spawnParticles(d.x, d.y, '#a78bfa', 22, 135);
        this.spawnParticles(d.x, d.y, '#38fff0', 12, 95);
        this.phantomDecoys.splice(i, 1);
        continue;
      }

      // Smooth fade-out in final 0.7s
      const timeLeft = d.duration - d.age;
      d.alpha = timeLeft < 0.7 ? Math.max(0, timeLeft / 0.7) : Math.min(1, d.age / 0.18);

      // Glide swiftly to target projection point, then hover with subtle ghostly figure-8 drift
      const hoverX = d.targetX + Math.sin(this.time * 2.2 + d.phase) * 18;
      const hoverY = d.targetY + Math.cos(this.time * 3.1 + d.phase) * 14;
      const dx = hoverX - d.x;
      const dy = hoverY - d.y;
      const dist = Math.hypot(dx, dy);
      const maxSpd = d.age < 0.55 ? 360 : 125;
      const desiredVx = dist > 3 ? (dx / dist) * Math.min(maxSpd, dist * 4.2) : 0;
      const desiredVy = dist > 3 ? (dy / dist) * Math.min(maxSpd, dist * 4.2) : 0;
      const steer = 1 - Math.exp(-7.5 * dt);
      d.vx += (desiredVx - d.vx) * steer;
      d.vy += (desiredVy - d.vy) * steer;
      d.x += d.vx * dt;
      d.y += d.vy * dt;

      if (Math.hypot(d.vx, d.vy) > 14) {
        const targetAng = Math.atan2(d.vy, d.vx);
        let diff = targetAng - d.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        d.angle += diff * Math.min(1, dt * 10);
      }

      // Emit rhythmic echoing sonar rings & ghostly chirps while active
      d.pingTimer -= dt;
      if (d.pingTimer <= 0 && timeLeft > 0.35) {
        d.pingTimer = 0.96;
        this.emitDecoyEchoPing(d);
        d.pingCount += 1;
      }
    }
  }

  private getNearestActiveDecoy(fromX: number, fromY: number, maxRange: number): PhantomDecoy | null {
    let best: PhantomDecoy | null = null;
    let bestDist = maxRange;
    for (const d of this.phantomDecoys) {
      if (d.alpha <= 0.08) continue;
      const dist = Math.hypot(d.x - fromX, d.y - fromY);
      if (dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    return best;
  }

  private emitWaveBurstRing(colorHex: number, maxRadius: number): void {
    const poly = computeVisibilityPolygon(this.batX, this.batY, maxRadius, this.cave, 224, 42);
    const wallEchoes = sampleWallEchoPoints(this.batX, this.batY, maxRadius, this.cave, 16, 6);
    this.pulses.push({
      id: this.nextPulseId++,
      x: this.batX,
      y: this.batY,
      radius: 18,
      prevRadius: 18,
      maxRadius,
      speed: 780,
      loudness: 0.56, // Wide surge reveals hazards & relics without waking every sleeping owl
      age: 0,
      fadeDuration: 1.5,
      isPreview: false,
      isLoud: false,
      isWaveBurst: true,
      customColorHex: colorHex,
      visibilityPoly: poly,
      wallEchoes,
      hitStalactiteIds: new Set<number>(),
      hitMovingIds: new Set<number>(),
      hitMothIds: new Set<number>(),
      hitOwlIds: new Set<number>(),
      hitCrystalIds: new Set<number>(),
      hitBossIds: new Set<number>(),
      hitRelicIds: new Set<number>(),
      hitDoorIds: new Set<number>(),
    });
  }

  public emitSonarPulse(chargeRatio: number, isPreview: boolean): void {
    if (!isPreview) {
      if (this.screen !== 'playing' || !this.batAlive) return;
      if (this.sonarScrambleTimer > 0.45) return; // Briefly scrambled by Boss shockwave!
      if (this.pulsesLeft <= 0) return;
      this.pulsesLeft -= 1;
      this.pulsesUsed += 1;
    }

    const clamped = Math.max(0, Math.min(1, chargeRatio));
    const loudness = isPreview ? 0.45 : 0.35 + clamped * 0.65;
    const isLoud = !isPreview && loudness >= 0.62;

    const maxRadius = isPreview
      ? 980
      : 260 + clamped * 480; // 260px quick ping -> 740px full loud pulse!

    const speed = isPreview ? 1150 : 480 + clamped * 260;
    const fadeDuration = isPreview ? 1.5 : 1.18 + clamped * 0.16; // ~1.2s smooth fade

    const poly = computeVisibilityPolygon(
      this.batX,
      this.batY,
      maxRadius,
      this.cave,
      isPreview ? 256 : 216,
      isPreview ? 62 : 28
    );

    const wallEchoes =
      this.screen === 'playing'
        ? sampleWallEchoPoints(
            this.batX,
            this.batY,
            maxRadius,
            this.cave,
            isPreview ? 12 : 16,
            isPreview ? 4 : 6
          )
        : [];

    this.pulses.push({
      id: this.nextPulseId++,
      x: this.batX,
      y: this.batY,
      radius: 16,
      prevRadius: 16,
      maxRadius,
      speed,
      loudness,
      age: 0,
      fadeDuration,
      isPreview,
      isLoud,
      visibilityPoly: poly,
      wallEchoes,
      hitStalactiteIds: new Set<number>(),
      hitMovingIds: new Set<number>(),
      hitMothIds: new Set<number>(),
      hitOwlIds: new Set<number>(),
      hitCrystalIds: new Set<number>(),
      hitBossIds: new Set<number>(),
      hitRelicIds: new Set<number>(),
      hitDoorIds: new Set<number>(),
    });

    // Reactive wing trail glow flares brightly in sync with emitted sonar pulse!
    this.sonarTrailReact = isPreview ? 0.68 : Math.min(1.0, 0.84 + clamped * 0.16);
    this.sonarTrailReactColor = isLoud ? 0xff3b5c : 0x00f5d4;

    const ringColor = isLoud ? '#ff3b5c' : '#00f5d4';
    this.spawnParticles(this.batX, this.batY, ringColor, isPreview ? 16 : isLoud ? 20 : 10, isLoud ? 185 : 120);

    if (!isPreview && isLoud) {
      this.triggerShake(5.0 * clamped, 0.2);
    }
    const sonarEnv = sampleAcousticEnvironment(this.batX, this.batY, this.batX, this.batY, this.cave, 16, 6);
    this.audio.playSonar(loudness, isPreview, this.batX, this.batY, sonarEnv);
  }

  private getNearestLockedPuzzleDoor(maxDist = 280): PuzzleDoor | null {
    let best: PuzzleDoor | null = null;
    let bestDist = maxDist;
    for (const door of this.cave.puzzleDoors) {
      if (door.state !== 'locked') continue;
      const d = Math.hypot(door.x - this.batX, door.y - this.batY);
      if (d < bestDist) {
        bestDist = d;
        best = door;
      }
    }
    return best;
  }

  private revealPuzzleDoor(door: PuzzleDoor, playChime: boolean): void {
    const firstReveal = !door.revealed;
    door.revealed = true;
    door.revealTimer = Math.max(door.revealTimer, 12.0);
    door.echoTimer = Math.max(door.echoTimer, 4.5);

    if (playChime && door.state === 'locked' && door.chimeTimer <= 0) {
      door.chimeActiveIndex = 0;
      const doorEnv = sampleAcousticEnvironment(door.x, door.y, this.batX, this.batY, this.cave, 12, 5);
      const activeRhythm = door.phraseRhythms?.[door.phaseIndex];
      const tempo = door.tempoSec ?? 0.30;
      const timing = this.audio.playPuzzleDoorSequence(
        door.sequence,
        door.x,
        door.y,
        door.scaleId,
        doorEnv,
        activeRhythm,
        tempo
      );
      door.chimeNoteTimes = timing.noteTimes;
      door.chimeTotalDuration = timing.totalDuration;
      door.chimeTimer = timing.totalDuration;
      this.spawnParticles(door.x, door.y, '#7afcff', 14, 80);
    }
    if (firstReveal && this.bossBannerTimer <= 0.1) {
      this.bossBannerText = `❖ ANCIENT ECHO DOOR (${door.scaleLabel}) • SING NOTES 1-4 / Z-X-C-V`;
      this.bossBannerTimer = 3.4;
    }
  }

  public replayNearestDoorMelody(): void {
    if (this.screen !== 'playing' || !this.batAlive) return;
    const door = this.getNearestLockedPuzzleDoor(340);
    if (!door) return;
    door.chimeTimer = 0;
    door.pendingChimeDelay = 0;
    this.revealPuzzleDoor(door, true);
  }

  public singEchoNote(note: EchoNote): void {
    if (this.screen !== 'playing' || !this.batAlive) return;
    if (this.sonarScrambleTimer > 0.45) return;

    const noteHexList = [0x38bdf8, 0x00f5d4, 0xffd166, 0xe879f9];
    const noteCssList = ['#38bdf8', '#00f5d4', '#ffd166', '#e879f9'];
    const noteHex = noteHexList[note] ?? 0x00f5d4;
    const noteCss = noteCssList[note] ?? '#00f5d4';

    // Harmonize with the nearest locked Ancient Echo Door's musical scale!
    const door = this.getNearestLockedPuzzleDoor(320);
    const activeScale = door ? door.scaleId : 'pentatonic_d';
    const singEnv = sampleAcousticEnvironment(this.batX, this.batY, this.batX, this.batY, this.cave, 10, 3);

    // Play resonant harmonic note with geometric cave reverb
    this.audio.playEchoNote(note, this.batX, this.batY, false, 0, activeScale, singEnv);

    // Emit a colored mini-sonar ring (free melodic call, does not wake sleeping owls)
    const maxRadius = 215;
    const poly = computeVisibilityPolygon(this.batX, this.batY, maxRadius, this.cave, 144, 24);
    this.pulses.push({
      id: this.nextPulseId++,
      x: this.batX,
      y: this.batY,
      radius: 14,
      prevRadius: 14,
      maxRadius,
      speed: 520,
      loudness: 0.32,
      age: 0,
      fadeDuration: 0.92,
      isPreview: false,
      isLoud: false,
      isSongNote: true,
      notePitch: note,
      customColorHex: noteHex,
      visibilityPoly: poly,
      wallEchoes: [],
      hitStalactiteIds: new Set<number>(),
      hitMovingIds: new Set<number>(),
      hitMothIds: new Set<number>(),
      hitOwlIds: new Set<number>(),
      hitCrystalIds: new Set<number>(),
      hitBossIds: new Set<number>(),
      hitRelicIds: new Set<number>(),
      hitDoorIds: new Set<number>(),
    });

    this.sonarTrailReact = 0.85;
    this.sonarTrailReactColor = noteHex;
    this.spawnParticles(this.batX, this.batY, noteCss, 12, 115);

    if (!door) return;

    door.revealed = true;
    door.revealTimer = Math.max(door.revealTimer, 12.0);
    door.echoTimer = Math.max(door.echoTimer, 4.5);

    const expected = door.sequence[door.inputProgress];
    if (note === expected) {
      door.lastMatchedIndex = door.inputProgress;
      door.inputProgress += 1;
      door.matchFlashTimer = 0.55;
      door.errorFlashTimer = 0;

      // Subtle harmonic confirmation bloom rising in brilliance toward phrase completion
      if (door.inputProgress < door.sequence.length) {
        const progressRatio = door.inputProgress / Math.max(1, door.sequence.length);
        this.audio.playPuzzleNoteMatch(note, progressRatio, door.x, door.y, door.scaleId, singEnv);
      }

      // Burst matching colored rune sparks at the door
      const runeFrac = (door.lastMatchedIndex + 0.5) / Math.max(1, door.sequence.length) - 0.5;
      const runeX = door.x + runeFrac * (door.width * 0.82);
      this.spawnParticles(runeX, door.y, noteCss, 18, 125);

      if (door.inputProgress >= door.sequence.length) {
        const doorEnv = sampleAcousticEnvironment(door.x, door.y, this.batX, this.batY, this.cave, 12, 5);

        // Multi-step call-and-response: advance to next phrase if one remains!
        if (door.phaseIndex + 1 < door.phrases.length) {
          door.phaseIndex += 1;
          door.sequence = [...door.phrases[door.phaseIndex]];
          door.inputProgress = 0;
          door.lastMatchedIndex = -1;
          door.phaseFlashTimer = 0.85;
          door.chimeTimer = 0;
          door.pendingChimeDelay = 0.62; // Auto-chime the escalating response phrase!
          this.score += 100;
          this.audio.playPuzzlePhaseComplete(door.x, door.y, door.scaleId, doorEnv, door.phaseIndex);
          this.spawnParticles(door.x, door.y, '#ffd166', 24, 155);
          this.spawnParticles(door.x, door.y, '#00f5d4', 16, 130);
          this.bossBannerText = `❖ PHRASE ${door.phaseIndex}/${door.phrases.length} HARMONIZED • LISTEN FOR PHRASE ${door.phaseIndex + 1}!`;
          this.bossBannerTimer = 2.8;
          return;
        }

        // All phrases harmonized! Unlock the stone gate with scale-matched resolution chimes!
        door.state = 'unlocking';
        door.openProgress = 0.01;
        this.score += 350;
        this.audio.playPuzzleDoorUnlock(door.x, door.y, door.scaleId, doorEnv);
        this.triggerShake(5.8, 0.32);

        const dir = door.side === 'top' ? -1 : 1;
        this.crystalBursts.push({
          x: door.x,
          y: door.y + dir * 56,
          age: 0,
          duration: 4.8,
          radius: 320,
          colorHex: 0xffd166,
        });

        this.spawnParticles(door.x, door.y, '#ffd166', 36, 210);
        this.spawnParticles(door.x, door.y, '#00f5d4', 24, 175);

        // Immediately illuminate the rare moth stash and crystal inside the newly opened alcove
        for (const m of this.cave.moths) {
          if (m.doorId === door.id && !m.collected) {
            m.echoTimer = Math.max(m.echoTimer, 5.0);
          }
        }
        for (const c of this.cave.crystals) {
          if (c.doorId === door.id && !c.collected) {
            c.echoTimer = Math.max(c.echoTimer, 5.0);
          }
        }

        this.bossBannerText = '❖ ECHO DOOR UNLOCKED • RARE MOTH STASH REVEALED (+350 PTS)';
        this.bossBannerTimer = 3.6;
      }
    } else {
      // Wrong note: flash red/amber and reset current phrase progress so player can try again
      door.inputProgress = 0;
      door.errorFlashTimer = 0.68;
      door.matchFlashTimer = 0;
      this.audio.playPuzzleDoorError(door.x, door.y);
      this.spawnParticles(door.x, door.y, '#ff476c', 18, 130);
    }
  }

  private lastDoorBumpTime = -1;

  private updatePuzzleDoors(dt: number): void {
    for (const door of this.cave.puzzleDoors) {
      if (door.revealTimer > 0) door.revealTimer = Math.max(0, door.revealTimer - dt);
      if (door.echoTimer > 0) door.echoTimer = Math.max(0, door.echoTimer - dt);
      if (door.phaseFlashTimer > 0) door.phaseFlashTimer = Math.max(0, door.phaseFlashTimer - dt);
      if (door.errorFlashTimer > 0) door.errorFlashTimer = Math.max(0, door.errorFlashTimer - dt);
      if (door.matchFlashTimer > 0) door.matchFlashTimer = Math.max(0, door.matchFlashTimer - dt);

      // Delayed auto-chime for Phrase 2/3 after previous phrase completes
      if (door.pendingChimeDelay > 0 && door.state === 'locked') {
        door.pendingChimeDelay = Math.max(0, door.pendingChimeDelay - dt);
        if (door.pendingChimeDelay <= 0) {
          this.revealPuzzleDoor(door, true);
        }
      }

      // Step visual chime highlight across runes in exact sync with rhythmic audio playback
      if (door.chimeTimer > 0) {
        door.chimeTimer = Math.max(0, door.chimeTimer - dt);
        const totalDur = door.chimeTotalDuration ?? door.sequence.length * 0.32 + 0.12;
        const elapsed = totalDur - door.chimeTimer;
        if (door.chimeNoteTimes && door.chimeNoteTimes.length === door.sequence.length) {
          let activeIdx = -1;
          for (let k = 0; k < door.chimeNoteTimes.length; k++) {
            if (elapsed >= door.chimeNoteTimes[k]) activeIdx = k;
          }
          door.chimeActiveIndex = activeIdx;
        } else {
          const idx = Math.floor(elapsed / 0.32);
          door.chimeActiveIndex = idx >= 0 && idx < door.sequence.length ? idx : -1;
        }
        if (door.chimeTimer <= 0) {
          door.chimeActiveIndex = -1;
        }
      }

      if (door.state === 'unlocking') {
        door.openProgress = Math.min(1, door.openProgress + dt * 0.95);
        if (door.openProgress >= 1) {
          door.state = 'unlocked';
        }
        continue;
      }

      if (door.state === 'locked') {
        const dist = Math.hypot(this.batX - door.x, this.batY - door.y);
        // Auto-reveal & play melody chime when player flies close to inspect the door
        if (dist < 220 && !door.revealed) {
          this.revealPuzzleDoor(door, true);
        }

        // Solid physical barrier while sealed: softly bounce bat back into corridor instead of killing
        const halfW = door.width * 0.5 + this.batRadius;
        const halfH = door.thickness * 0.5 + this.batRadius;
        if (Math.abs(this.batX - door.x) < halfW && Math.abs(this.batY - door.y) < halfH) {
          const corridorDir = door.side === 'top' ? 1 : -1;
          this.batY = door.y + corridorDir * (halfH + 2);
          if (this.batVy * corridorDir < 0) {
            this.batVy = corridorDir * Math.max(85, Math.abs(this.batVy) * 0.45);
          }
          if (this.time - this.lastDoorBumpTime > 0.35) {
            this.lastDoorBumpTime = this.time;
            this.audio.playPuzzleDoorBump(door.x, door.y);
            this.spawnParticles(this.batX, door.y, '#7afcff', 10, 75);
            if (!door.revealed) {
              this.revealPuzzleDoor(door, true);
            }
          }
        }
      }
    }
  }

  private triggerShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private spawnParticles(x: number, y: number, color: string, count: number, speed = 110): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.4,
        maxLife: 0.75,
        size: 2.0 + Math.random() * 2.5,
        color,
      });
    }
  }

  private loop = (nowMs: number): void => {
    if (this.systemPaused || this.adInProgress) {
      this.rafId = 0;
      return;
    }
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (!this.paused) {
      this.step(dt);
    }
    this.renderFrame();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private step(dt: number): void {
    this.time += dt;
    updateMovingObstacles(this.cave, this.time, dt);

    // Keep 3D spatial audio listener synced to the bat
    this.audio.updateListener(this.batX, this.batY);

    // Compute cavern depth factor (0 = shallow cave mouth, 1 = deep resonant abyss)
    this.caveDepth = this.computeCaveDepth();
    this.audio.updateCaveDepth(this.caveDepth, this.screen === 'playing');

    // Periodically raycast surrounding cavern geometry to modulate 3D acoustic reverberations
    this.acousticSampleTimer -= dt;
    if (this.acousticSampleTimer <= 0) {
      this.acousticSampleTimer = 0.14;
      const roomEnv = sampleAcousticEnvironment(this.batX, this.batY, this.batX, this.batY, this.cave, 14, 5);
      this.audio.updateAcousticSpace(
        roomEnv.enclosure,
        roomEnv.avgWallDist,
        roomEnv.openness,
        roomEnv.corridorWidth,
        roomEnv.reverbTailSec,
        roomEnv.preDelaySec
      );
    }

    // Tick active echolocation ability cooldown and staggered Sonar Wave Burst rings
    if (this.abilityCooldown > 0) {
      this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
    }
    for (let i = this.pendingWaveBurstRings.length - 1; i >= 0; i--) {
      this.pendingWaveBurstRings[i].delay -= dt;
      if (this.pendingWaveBurstRings[i].delay <= 0) {
        const ring = this.pendingWaveBurstRings.splice(i, 1)[0];
        if (this.screen === 'playing' && this.batAlive) {
          this.emitWaveBurstRing(ring.colorHex, ring.maxRadius);
        }
      }
    }

    // Spatialized pitch-shifting echoing cave water drips (slightly more frequent in deeper damp caverns)
    this.dripTimer -= dt;
    if (this.dripTimer <= 0) {
      this.dripTimer = (2.1 - this.caveDepth * 0.55) + Math.random() * 2.4;
      if (this.screen === 'playing' || this.screen === 'title') {
        const dripX = this.batX + (Math.random() - 0.5) * 320;
        const dripY = this.batY + (Math.random() - 0.5) * 220;
        this.audio.playCaveDrip(dripX, dripY, this.caveDepth);
      }
    }

    if (this.unlockToastTimer > 0) {
      this.unlockToastTimer = Math.max(0, this.unlockToastTimer - dt);
    }
    if (this.bossBannerTimer > 0) {
      this.bossBannerTimer = Math.max(0, this.bossBannerTimer - dt);
    }
    if (this.sonarScrambleTimer > 0) {
      this.sonarScrambleTimer = Math.max(0, this.sonarScrambleTimer - dt);
    }
    if (this.sonarTrailReact > 0) {
      this.sonarTrailReact = Math.max(0, this.sonarTrailReact - dt * 1.15);
    }
    if (this.activeShieldTimer > 0) {
      this.activeShieldTimer = Math.max(0, this.activeShieldTimer - dt);
    }

    // Update moths gentle flutter
    for (const m of this.cave.moths) {
      if (m.collected) continue;
      m.x = m.baseX + Math.cos(this.time * 1.9 + m.phase) * 11;
      m.y = m.baseY + Math.sin(this.time * 2.6 + m.phase) * 9;
      if (m.echoTimer > 0) m.echoTimer = Math.max(0, m.echoTimer - dt);
    }

    // Update crystal & hidden ancient relic echo timers & localized tunnel light bursts
    for (const c of this.cave.crystals) {
      if (c.collected) continue;
      if (c.echoTimer > 0) c.echoTimer = Math.max(0, c.echoTimer - dt);
    }
    for (const r of this.cave.relics) {
      if (r.collected) continue;
      if (r.echoTimer > 0) r.echoTimer = Math.max(0, r.echoTimer - dt);
    }
    for (let i = this.crystalBursts.length - 1; i >= 0; i--) {
      this.crystalBursts[i].age += dt;
      if (this.crystalBursts[i].age >= this.crystalBursts[i].duration) {
        this.crystalBursts.splice(i, 1);
      }
    }
    if (this.rechargeFlashTimer > 0) {
      this.rechargeFlashTimer = Math.max(0, this.rechargeFlashTimer - dt);
    }

    // Title screen dramatic preview moment loop
    if (this.screen === 'title') {
      const midPt = this.cave.centerline[Math.floor(this.cave.centerline.length * 0.42)];
      this.batY = (midPt?.y ?? 580) + Math.sin(this.time * 1.8) * 18;
      this.batAngle = Math.sin(this.time * 1.8) * 0.12;
      this.titlePulseCooldown -= dt;
      if (this.titlePulseCooldown <= 0) {
        this.titlePulseCooldown = 3.0;
        this.emitSonarPulse(1.0, true);
      }
      this.isHumming = false;
      this.humStrength = 0;
      this.audio.updateHum(false, 0, this.caveDepth);
      this.audio.updateWallProximity(null, null, 999, 0, false);
      this.updatePulses(dt);
      this.updateParticles(dt);
      return;
    }

    if (this.screen === 'playing') {
      this.elapsedSec += dt;
      this.pollGamepad(dt);
      this.updateChargeState(dt);
      this.updateHumAndGhostBats(dt);
      this.updateBatPhysics(dt);
      if (this.mode === 'swarm') {
        this.updateBlindSwarm(dt);
      }
      this.updatePhantomDecoys(dt);
      this.updatePuzzleDoors(dt);
      this.updatePulses(dt);
      this.updateOwls(dt);
      this.updateBossBats(dt);
      this.updateBossWaves(dt);
      this.checkGameplayCollisions();

      // Spatialized wall-proximity acoustic cue so players hear close cave walls in the dark
      const closestWall = findClosestWallPoint(this.batX, this.batY, this.cave, 136);
      const batSpeed = Math.hypot(this.batVx, this.batVy);
      this.audio.updateWallProximity(
        closestWall ? closestWall.x : null,
        closestWall ? closestWall.y : null,
        closestWall ? closestWall.dist : 999,
        batSpeed,
        this.batAlive
      );
    } else {
      this.isHumming = false;
      this.humStrength = Math.max(0, this.humStrength - dt * 2.5);
      this.audio.updateHum(false, 0, this.caveDepth);
      this.audio.updateWallProximity(null, null, 999, 0, false);
      this.updatePulses(dt);
    }

    this.updateParticles(dt);

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
  }

  private computeCaveDepth(): number {
    if (this.mode === 'swarm') {
      return Math.max(0.45, Math.min(1, 0.45 + (this.swarmDistance / 600) * 0.55));
    }
    const span = Math.max(1, this.cave.exit.x - this.cave.start.x);
    const progress = Math.max(0, Math.min(1, (this.batX - this.cave.start.x) / span));
    const levelDepth = Math.min(0.42, (Math.max(1, this.cave.levelIndex) - 1) * 0.11);
    // Subtle extra resonance when tucked inside a side tunnel
    let tunnelBonus = 0;
    for (const t of this.cave.sideTunnels) {
      const d = Math.hypot(this.batX - t.innerX, this.batY - t.innerY);
      if (d < 160) {
        tunnelBonus = Math.max(tunnelBonus, (1 - d / 160) * 0.22);
      }
    }
    return Math.max(0, Math.min(1, progress * 0.68 + levelDepth + tunnelBonus));
  }

  private updateHumAndGhostBats(dt: number): void {
    const humInput =
      this.batAlive &&
      (this.keys.has('KeyH') ||
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.humPointerDown ||
        this.gamepadHumDown ||
        this.humForced);

    this.isHumming = humInput;

    if (humInput) {
      this.humStrength = Math.min(1, this.humStrength + dt * 2.2);
    } else {
      this.humStrength = Math.max(0, this.humStrength - dt * 1.9);
    }

    this.audio.updateHum(this.isHumming, this.humStrength, this.caveDepth);

    // Resonant humming softly awakens nearby hidden Ancient Relics tucked in side alcoves
    if (this.isHumming && this.humStrength > 0.2) {
      for (const r of this.cave.relics) {
        if (r.collected) continue;
        const d = Math.hypot(r.x - this.batX, r.y - this.batY);
        if (d < 260) {
          const firstReveal = !r.discovered;
          r.discovered = true;
          r.echoTimer = Math.max(r.echoTimer, 1.45);
          if (firstReveal) {
            this.audio.playSurfaceEcho('relic', r.x, r.y, d, 0.72);
            this.spawnParticles(r.x, r.y, '#ffd166', 12, 70);
            this.spawnParticles(r.x, r.y, '#38fff0', 8, 55);
          }
        }
      }
    }

    // Find nearest uncollected moth (including moths tucked in side tunnels)
    let nearestMoth: { id: number; x: number; y: number; dist: number } | null = null;
    for (const m of this.cave.moths) {
      if (m.collected) continue;
      const d = Math.hypot(m.x - this.batX, m.y - this.batY);
      if (!nearestMoth || d < nearestMoth.dist) {
        nearestMoth = { id: m.id, x: m.x, y: m.y, dist: d };
      }
    }

    // Play soft ethereal summon chime once when humming brings ghosts into view
    if (this.isHumming && this.humStrength > 0.28 && !this.ghostsSummonedChimePlayed) {
      this.ghostsSummonedChimePlayed = true;
      this.audio.playGhostSummon(this.batX, this.batY);
      this.spawnParticles(this.batX, this.batY, '#c084fc', 12, 85);
    } else if (!this.isHumming && this.humStrength <= 0.05) {
      this.ghostsSummonedChimePlayed = false;
    }

    for (let i = 0; i < this.ghostBats.length; i++) {
      const gb = this.ghostBats[i];

      if (this.isHumming && this.humStrength > 0.14) {
        // If previously invisible, materialize gracefully near the player bat
        if (gb.alpha <= 0.02) {
          const spawnAng = this.batAngle + (i === 0 ? -0.75 : 0.75);
          gb.x = this.batX + Math.cos(spawnAng) * 28;
          gb.y = this.batY + Math.sin(spawnAng) * 28;
          gb.vx = Math.cos(spawnAng) * 45;
          gb.vy = Math.sin(spawnAng) * 45;
          gb.angle = this.batAngle;
        }
        gb.alpha = Math.min(1, gb.alpha + dt * 2.1);

        // Determine guidance target: nearest uncollected moth, or exit if all moths collected
        const goalX = nearestMoth ? nearestMoth.x : this.cave.exit.x;
        const goalY = nearestMoth ? nearestMoth.y : this.cave.exit.y;
        gb.targetMothId = nearestMoth ? nearestMoth.id : null;

        const toGoalX = goalX - this.batX;
        const toGoalY = goalY - this.batY;
        const goalDist = Math.hypot(toGoalX, toGoalY);

        let desiredX: number;
        let desiredY: number;

        if (goalDist < 260) {
          // Close enough to fly directly to the moth and circle it unmistakably
          const orbAng = this.time * gb.orbitSpeed + gb.phase;
          const orbR = i === 0 ? 36 : 52;
          desiredX = goalX + Math.cos(orbAng) * orbR;
          desiredY = goalY + Math.sin(orbAng) * orbR;
        } else {
          // Lead ahead of the player along the vector toward the hidden moth
          const nx = toGoalX / Math.max(1, goalDist);
          const ny = toGoalY / Math.max(1, goalDist);
          const perpX = -ny;
          const perpY = nx;
          const leadDist = i === 0 ? 175 : 112;
          const weave = Math.sin(this.time * 2.6 + gb.phase) * (i === 0 ? 28 : 40);
          desiredX = this.batX + nx * leadDist + perpX * weave;
          desiredY = this.batY + ny * leadDist + perpY * weave;
        }

        const dx = desiredX - gb.x;
        const dy = desiredY - gb.y;
        const d = Math.hypot(dx, dy);
        const maxSpd = i === 0 ? 310 : 275;
        const desiredVx = d > 4 ? (dx / d) * Math.min(maxSpd, d * 3.8) : 0;
        const desiredVy = d > 4 ? (dy / d) * Math.min(maxSpd, d * 3.8) : 0;
        const steer = 1 - Math.exp(-6.5 * dt);
        gb.vx += (desiredVx - gb.vx) * steer;
        gb.vy += (desiredVy - gb.vy) * steer;
        gb.x += gb.vx * dt;
        gb.y += gb.vy * dt;

        // Point toward motion or toward the target moth when hovering
        if (Math.hypot(gb.vx, gb.vy) > 18) {
          const targetAng = Math.atan2(gb.vy, gb.vx);
          let diff = targetAng - gb.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          gb.angle += diff * Math.min(1, dt * 12);
        }

        // Softly illuminate hidden moth when a spectral guide circles near it
        if (nearestMoth && Math.hypot(gb.x - nearestMoth.x, gb.y - nearestMoth.y) < 115) {
          const mothObj = this.cave.moths.find((m) => m.id === nearestMoth!.id);
          if (mothObj && !mothObj.collected) {
            mothObj.echoTimer = Math.max(mothObj.echoTimer, 0.45);
          }
        }
      } else if (gb.alpha > 0) {
        // Fade smoothly back into mist when player stops humming
        gb.alpha = Math.max(0, gb.alpha - dt * 1.55);
        gb.vx *= Math.exp(-2.8 * dt);
        gb.vy = gb.vy * Math.exp(-2.8 * dt) - 18 * dt;
        gb.x += gb.vx * dt;
        gb.y += gb.vy * dt;
      }
    }
  }

  private updateChargeState(dt: number): void {
    const isCharging = this.isCurrentlyCharging();
    if (this.pointerDown && (this.pointerOnPulseBtn || !this.pointerDragged)) {
      this.pointerHoldTime += dt;
    }
    if (this.spaceCharging) {
      this.spaceHoldTime += dt;
    }
    if (isCharging && this.pulsesLeft > 0) {
      const ratio = this.getChargeRatio();
      if (ratio > 0.05) {
        this.audio.playChargeTick(ratio);
      }
    }
  }

  private isCurrentlyCharging(): boolean {
    if (this.screen !== 'playing' || !this.batAlive || this.pulsesLeft <= 0) return false;
    if (this.spaceCharging && this.spaceHoldTime > 0.14) return true;
    if (this.pointerDown && this.pointerOnPulseBtn && this.pointerHoldTime > 0.1) return true;
    if (this.pointerDown && !this.pointerDragged && !this.pointerOnPulseBtn && this.pointerHoldTime > 0.2) {
      return true;
    }
    return false;
  }

  private getChargeRatio(): number {
    const hold = this.spaceCharging
      ? Math.max(0, this.spaceHoldTime - 0.14)
      : Math.max(0, this.pointerHoldTime - (this.pointerOnPulseBtn ? 0.1 : 0.2));
    return Math.min(1, hold / 0.85);
  }

  private updateBatPhysics(dt: number): void {
    if (!this.batAlive) return;

    let inputX = this.gamepadX;
    let inputY = this.gamepadY;
    const maxAccel = 2150;
    const maxSpeed = 345;

    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) inputX -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) inputX += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) inputY -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) inputY += 1;

    let isThrusting = false;
    const inputLen = Math.hypot(inputX, inputY);

    if (inputLen > 0.05) {
      isThrusting = true;
      const throttle = Math.min(1, inputLen);
      const dirX = inputX / inputLen;
      const dirY = inputY / inputLen;

      // Decompose current velocity into parallel (along desired heading) and lateral (unwanted drift)
      const vParallel = this.batVx * dirX + this.batVy * dirY;
      const vPerpX = this.batVx - dirX * vParallel;
      const vPerpY = this.batVy - dirY * vParallel;

      // Aggressive lateral drift cancellation so dodging around stalactites feels razor-sharp
      const lateralDamp = Math.exp(-15.5 * dt);
      const nextPerpX = vPerpX * lateralDamp;
      const nextPerpY = vPerpY * lateralDamp;

      // Strong counter-steer braking when reversing direction, crisp acceleration forward
      const brakeBoost = vParallel < 0 ? 1.95 : 1.0;
      const nextParallel =
        (vParallel + maxAccel * throttle * brakeBoost * dt) * Math.exp(-6.2 * dt);

      this.batVx = dirX * nextParallel + nextPerpX;
      this.batVy = dirY * nextParallel + nextPerpY;

      if (Math.hypot(this.batVx, this.batVy) > 65) {
        this.audio.playWingFlap();
      }
    } else if (this.pointerDown && !this.pointerOnPulseBtn && this.pointerDragged) {
      // Ultra-tight PD velocity pursuit toward pointer for zero-overshoot precision dodging
      const dx = this.pointerWorldX - this.batX;
      const dy = this.pointerWorldY - this.batY;
      const dist = Math.hypot(dx, dy);
      if (dist > 5) {
        isThrusting = true;
        const speedFrac = Math.min(1, (dist - 3) / 62);
        const desiredVx = (dx / dist) * maxSpeed * speedFrac;
        const desiredVy = (dy / dist) * maxSpeed * speedFrac;
        const response = 1 - Math.exp(-20.0 * dt);
        this.batVx += (desiredVx - this.batVx) * response;
        this.batVy += (desiredVy - this.batVy) * response;

        if (dist > 28 && Math.hypot(this.batVx, this.batVy) > 70) {
          this.audio.playWingFlap();
        }
      } else {
        const settleDrag = Math.exp(-14.0 * dt);
        this.batVx *= settleDrag;
        this.batVy *= settleDrag;
      }
    }

    if (!isThrusting) {
      // Snappy air-brake coasting so releasing input stops quickly without drifting into stalactites
      const coastDrag = Math.exp(-10.5 * dt);
      this.batVx *= coastDrag;
      this.batVy *= coastDrag;
      if (Math.hypot(this.batVx, this.batVy) < 4) {
        this.batVx = 0;
        this.batVy = 0;
      }
    }

    const spd = Math.hypot(this.batVx, this.batVy);
    if (spd > maxSpeed) {
      this.batVx = (this.batVx / spd) * maxSpeed;
      this.batVy = (this.batVy / spd) * maxSpeed;
    }

    this.batX += this.batVx * dt;
    this.batY += this.batVy * dt;

    if (spd > 12) {
      const desiredAngle = Math.atan2(this.batVy, this.batVx);
      let diff = desiredAngle - this.batAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.batAngle += diff * Math.min(1, dt * 22);
    }
  }

  private updatePulses(dt: number): void {
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.age += dt;
      if (p.age >= p.fadeDuration) {
        this.pulses.splice(i, 1);
        continue;
      }

      p.prevRadius = p.radius;
      if (p.radius < p.maxRadius) {
        p.radius = Math.min(p.maxRadius, p.radius + p.speed * dt);
        p.visibilityPoly = computeVisibilityPolygon(
          p.x,
          p.y,
          p.radius + 16,
          this.cave,
          p.isPreview ? 236 : 196,
          p.isPreview ? 62 : 28
        );
      }

      if (this.screen === 'playing') {
        const previewScale = p.isPreview ? 0.68 : 1.0;
        const inPulseCone = (tx: number, ty: number): boolean => {
          if (!p.isBeam || p.beamAngle === undefined) return true;
          return isPointInBeamCone(tx, ty, p.x, p.y, p.beamAngle, p.beamHalfAngle ?? 0.4);
        };

        // 1. Directional cavern wall stone bounces timed to wavefront arrival (with geometric early reflections)
        for (const we of p.wallEchoes) {
          if (we.triggered || p.radius < we.dist) continue;
          we.triggered = true;
          const intensity =
            p.loudness * previewScale * Math.max(0.28, 1 - we.dist / (p.maxRadius * 1.15));
          const wallEnv = sampleAcousticEnvironment(we.x, we.y, this.batX, this.batY, this.cave, 8, 3);
          this.audio.playSurfaceEcho('wall', we.x, we.y, we.dist, intensity, wallEnv);
        }

        // 2. Stalactites & custom rock wall blocks
        for (const st of this.cave.stalactites) {
          if (p.hitStalactiteIds.has(st.id)) continue;
          if (!inPulseCone(st.x, st.y)) continue;
          const vx = st.x - p.x;
          const vy = st.y - p.y;
          const centerDist = Math.hypot(vx, vy);
          const surfDist = Math.max(0, centerDist - st.radius);
          if (surfDist > p.maxRadius || p.radius < surfDist) continue;
          if (centerDist < 1) {
            p.hitStalactiteIds.add(st.id);
            continue;
          }
          // Check acoustic line-of-sight to the front-facing surface point so st does not self-occlude
          const inv = 1 / centerDist;
          const surfX = st.x - vx * inv * (st.radius + 4);
          const surfY = st.y - vy * inv * (st.radius + 4);
          if (hasAcousticLineOfSight(p.x, p.y, surfX, surfY, this.cave)) {
            p.hitStalactiteIds.add(st.id);
            const intensity =
              p.loudness * previewScale * Math.max(0.3, 1 - surfDist / (p.maxRadius * 1.12));
            const stEnv =
              surfDist < 360
                ? sampleAcousticEnvironment(surfX, surfY, this.batX, this.batY, this.cave, 8, 3)
                : undefined;
            this.audio.playSurfaceEcho(
              st.isWallBlock ? 'wall' : 'stalactite',
              surfX,
              surfY,
              surfDist,
              intensity,
              stEnv
            );
          }
        }

        // 3. Moving obstacles (drifting boulders & swinging pendulums)
        for (const obs of this.cave.movingObstacles) {
          if (p.hitMovingIds.has(obs.id)) continue;
          if (!inPulseCone(obs.x, obs.y)) continue;
          const vx = obs.x - p.x;
          const vy = obs.y - p.y;
          const centerDist = Math.hypot(vx, vy);
          const surfDist = Math.max(0, centerDist - obs.radius);
          if (surfDist > p.maxRadius || p.radius < surfDist) continue;
          if (centerDist < 1) {
            p.hitMovingIds.add(obs.id);
            continue;
          }
          const inv = 1 / centerDist;
          const surfX = obs.x - vx * inv * (obs.radius + 4);
          const surfY = obs.y - vy * inv * (obs.radius + 4);
          if (hasAcousticLineOfSight(p.x, p.y, surfX, surfY, this.cave)) {
            p.hitMovingIds.add(obs.id);
            const intensity =
              p.loudness * previewScale * Math.max(0.34, 1 - surfDist / (p.maxRadius * 1.1));
            this.audio.playSurfaceEcho('moving', surfX, surfY, surfDist, intensity);
          }
        }

        // 3b. Drifting Abyssal Void Rifts in Blind Swarm mode
        if (this.mode === 'swarm') {
          for (const hz of this.abyssHazards) {
            if (!inPulseCone(hz.x, hz.y)) continue;
            const d = Math.hypot(hz.x - p.x, hz.y - p.y);
            if (d <= p.radius + hz.radius && d >= p.radius - 75) {
              hz.echoTimer = Math.max(hz.echoTimer, 2.6);
            }
          }
        }
      }

      if (!p.isPreview && this.screen === 'playing') {
        const inPulseCone = (tx: number, ty: number): boolean => {
          if (!p.isBeam || p.beamAngle === undefined) return true;
          return isPointInBeamCone(tx, ty, p.x, p.y, p.beamAngle, p.beamHalfAngle ?? 0.4);
        };
        const burstBonus = p.isWaveBurst ? 2.4 : p.isBeam ? 1.4 : 0;

        for (const m of this.cave.moths) {
          if (m.collected || p.hitMothIds.has(m.id)) continue;
          if (!inPulseCone(m.x, m.y)) continue;
          const dist = Math.hypot(m.x - p.x, m.y - p.y);
          if (dist <= p.radius + 14 && dist >= p.radius - 60) {
            if (hasAcousticLineOfSight(p.x, p.y, m.x, m.y, this.cave)) {
              p.hitMothIds.add(m.id);
              m.echoTimer = Math.max(m.echoTimer, 2.4 + burstBonus);
              const intensity = p.loudness * Math.max(0.45, 1 - dist / (p.maxRadius * 1.15));
              this.audio.playSurfaceEcho('moth', m.x, m.y, dist, intensity);
              this.spawnParticles(m.x, m.y, '#ffd166', 10, 65);
            }
          }
        }

        for (const c of this.cave.crystals) {
          if (c.collected || p.hitCrystalIds.has(c.id)) continue;
          if (!inPulseCone(c.x, c.y)) continue;
          const dist = Math.hypot(c.x - p.x, c.y - p.y);
          if (dist <= p.radius + 18 && dist >= p.radius - 65) {
            if (hasAcousticLineOfSight(p.x, p.y, c.x, c.y, this.cave)) {
              p.hitCrystalIds.add(c.id);
              c.echoTimer = Math.max(c.echoTimer, 3.2 + burstBonus);
              const intensity = p.loudness * Math.max(0.45, 1 - dist / (p.maxRadius * 1.15));
              this.audio.playSurfaceEcho('crystal', c.x, c.y, dist, intensity);
              const col = c.colorVariant === 'cyan' ? '#24fff0' : '#f466ff';
              this.spawnParticles(c.x, c.y, col, 12, 75);
            }
          }
        }

        // Hidden Ancient Relics tucked in deep cavern side alcoves (stay hidden until pinged!)
        for (const r of this.cave.relics) {
          if (r.collected || p.hitRelicIds.has(r.id)) continue;
          if (!inPulseCone(r.x, r.y)) continue;
          const dist = Math.hypot(r.x - p.x, r.y - p.y);
          if (dist <= p.radius + 22 && dist >= p.radius - 75) {
            // Sonar Wave Burst can also sense hidden relics even around tight alcove corners!
            if (p.isWaveBurst || hasAcousticLineOfSight(p.x, p.y, r.x, r.y, this.cave)) {
              p.hitRelicIds.add(r.id);
              const firstReveal = !r.discovered;
              r.discovered = true;
              r.echoTimer = Math.max(r.echoTimer, 4.8 + burstBonus);
              const intensity = p.loudness * Math.max(0.55, 1 - dist / (p.maxRadius * 1.15));
              this.audio.playSurfaceEcho('relic', r.x, r.y, dist, intensity);
              this.spawnParticles(r.x, r.y, '#ffd166', 16, 95);
              this.spawnParticles(r.x, r.y, '#38fff0', 10, 72);
              if (firstReveal && this.bossBannerTimer <= 0.1) {
                this.bossBannerText = 'ANCIENT RELIC DETECTED IN SIDE ALCOVE!';
                this.bossBannerTimer = 2.6;
              }
            }
          }
        }

        // Ancient Echo Puzzle Doors: pinging a sealed door reveals its glyph sequence & plays its melody chime
        for (const door of this.cave.puzzleDoors) {
          if (door.state !== 'locked' || p.hitDoorIds.has(door.id)) continue;
          if (!inPulseCone(door.x, door.y)) continue;
          const dist = Math.hypot(door.x - p.x, door.y - p.y);
          if (dist <= p.radius + 42 && dist >= p.radius - 95) {
            // Check acoustic line of sight to the corridor-facing front of the door
            const frontDir = door.side === 'top' ? 1 : -1;
            const frontY = door.y + frontDir * (door.thickness * 0.65);
            if (hasAcousticLineOfSight(p.x, p.y, door.x, frontY, this.cave)) {
              p.hitDoorIds.add(door.id);
              this.revealPuzzleDoor(door, !p.isSongNote);
            }
          }
        }

        for (const owl of this.cave.owls) {
          if (p.hitOwlIds.has(owl.id)) continue;
          if (!inPulseCone(owl.x, owl.y)) continue;
          const dist = Math.hypot(owl.x - p.x, owl.y - p.y);
          if (dist <= p.radius + owl.radius) {
            if (hasAcousticLineOfSight(p.x, p.y, owl.x, owl.y, this.cave)) {
              p.hitOwlIds.add(owl.id);
              owl.echoTimer = Math.max(owl.echoTimer, 1.6 + burstBonus);
              let wokeOwl = false;
              if (p.isDecoyPing) {
                // Phantom Decoy pings strongly lure already-awake owls without waking sleeping owls
                if (owl.state !== 'sleeping') {
                  owl.state = 'hunting';
                  owl.targetX = p.x;
                  owl.targetY = p.y;
                  owl.loudestHeard = Math.max(owl.loudestHeard, 1.0);
                  owl.alertTimer = Math.max(owl.alertTimer, 6.5);
                }
              } else if (
                p.loudness >= owl.wakeThreshold ||
                (owl.state !== 'sleeping' && p.loudness >= owl.loudestHeard * 0.85)
              ) {
                const wasSleeping = owl.state === 'sleeping';
                owl.state = 'hunting';
                owl.targetX = p.x;
                owl.targetY = p.y;
                owl.loudestHeard = Math.max(owl.loudestHeard, p.loudness);
                owl.alertTimer = 7.5;
                if (wasSleeping) {
                  wokeOwl = true;
                  this.audio.playOwlWake(owl.x, owl.y);
                  this.owlFlapTimers.set(owl.id, 0.42);
                  this.triggerShake(6, 0.25);
                  this.spawnParticles(owl.x, owl.y, '#ff3b5c', 22, 165);
                }
              }
              // Play subtle feathered/low-chirp echo whenever sonar washes over an owl without waking it
              if (!wokeOwl) {
                const intensity = p.loudness * Math.max(0.4, 1 - dist / (p.maxRadius * 1.1));
                this.audio.playSurfaceEcho('owl', owl.x, owl.y, dist, intensity);
              }
            }
          }
        }

        // 4. Giant Ancient Echoing Boss Bats (timed sonar counter-stun / pacify!)
        for (const boss of this.cave.bossBats) {
          if (p.hitBossIds.has(boss.id)) continue;
          if (!inPulseCone(boss.x, boss.y)) continue;
          const dist = Math.hypot(boss.x - p.x, boss.y - p.y);
          if (dist <= p.radius + boss.radius) {
            if (hasAcousticLineOfSight(p.x, p.y, boss.x, boss.y, this.cave)) {
              p.hitBossIds.add(boss.id);
              boss.echoTimer = Math.max(boss.echoTimer, 2.0 + burstBonus);

              if (boss.state === 'dormant') {
                boss.state = 'active';
                boss.waveCooldown = 1.25;
                const bossEnv = sampleAcousticEnvironment(boss.x, boss.y, this.batX, this.batY, this.cave, 12, 5);
                this.audio.playBossScreech(boss.x, boss.y, false, bossEnv);
                this.bossBannerText = 'ANCIENT BOSS BAT AWAKENED • TIME SONAR TO COUNTER';
                this.bossBannerTimer = 3.2;
                this.spawnParticles(boss.x, boss.y, '#ff476c', 22, 165);
                continue;
              }

              // Fair, rewarding stun window: during telegraph inhale, post-roar grace window, or with a loud charged pulse
              const inTimedWindow =
                boss.state === 'telegraph' ||
                (boss.state === 'active' && boss.vulnerableGraceTimer > 0);
              const canCounter =
                inTimedWindow ||
                (boss.state === 'active' && p.isLoud);

              if (canCounter) {
                const stunDelta = inTimedWindow && p.isLoud ? 2 : 1;
                boss.stunCount += stunDelta;
                boss.vulnerableGraceTimer = 0;
                if (boss.stunCount >= boss.maxStunsToPacify) {
                  boss.state = 'pacified';
                  boss.telegraphTimer = 0;
                  boss.stunTimer = 0;
                  this.score += 350;
                  const restored = Math.min(2, this.cave.pulseBudget - this.pulsesLeft);
                  this.pulsesLeft += restored;
                  if (restored > 0) {
                    this.lastPulsesRestored = restored;
                    this.rechargeFlashTimer = 2.4;
                  }
                  this.audio.playBossStun(boss.x, boss.y, true);
                  this.triggerShake(7, 0.28);
                  this.spawnParticles(boss.x, boss.y, '#00f5d4', 36, 210);
                  this.spawnParticles(boss.x, boss.y, '#ffd166', 20, 155);
                  this.bossBannerText = 'ANCIENT GUARDIAN PACIFIED • +350 PTS & +2 PULSES';
                  this.bossBannerTimer = 3.5;

                  this.save.bossesPacified = (this.save.bossesPacified || 0) + 1;
                  this.checkAchievementsAndToast({
                    mode: this.mode,
                    pacifiedBossNow: true,
                  });
                } else {
                  boss.state = 'stunned';
                  boss.stunTimer = 4.8;
                  boss.telegraphTimer = 0;
                  this.score += 150;
                  const restored = Math.min(1, this.cave.pulseBudget - this.pulsesLeft);
                  this.pulsesLeft += restored;
                  if (restored > 0) {
                    this.lastPulsesRestored = restored;
                    this.rechargeFlashTimer = 1.8;
                  }
                  this.audio.playBossStun(boss.x, boss.y, false);
                  this.triggerShake(5.5, 0.22);
                  this.spawnParticles(boss.x, boss.y, '#ffd166', 26, 185);
                  this.spawnParticles(boss.x, boss.y, '#00f5d4', 12, 130);
                  this.bossBannerText = 'COUNTER STUN! +1 PULSE • STRIKE AGAIN OR CLAIM NEST';
                  this.bossBannerTimer = 3.0;
                }
              } else {
                const intensity = p.loudness * Math.max(0.45, 1 - dist / (p.maxRadius * 1.1));
                this.audio.playSurfaceEcho('boss', boss.x, boss.y, dist, intensity);
              }
            }
          }
        }
      }
    }
  }

  private checkAchievementsAndToast(
    ctx?: RunAchievementContext,
    prevRelics = this.save.relicsCollected,
    prevLevel = this.save.highestLevel
  ): void {
    const prevMoths = this.save.totalMoths;
    const prevDailies = this.save.dailyCavesCompleted;
    const prevBadges = [...(this.save.unlockedBadges || [])];
    const newBadges = evaluateAchievements(this.save, ctx);
    const newCosmetics = getNewlyUnlockedLabels(
      prevMoths,
      prevDailies,
      this.save,
      prevBadges,
      prevRelics,
      prevLevel
    );
    this.autoEquipNewlyUnlockedAbility();
    recordBestScore(this.save, this.score);
    saveGameData(this.save, true);
    void ytPlayables.sendScore(this.score);

    const parts: string[] = [];
    for (const b of newBadges) {
      parts.push(`BADGE: ${b.name}`);
    }
    for (const c of newCosmetics) {
      parts.push(c);
    }
    if (parts.length > 0) {
      this.unlockToastText = parts.join(' + ');
      this.unlockToastTimer = 5.2;
      this.audio.playBadgeUnlock();
    }
  }

  private updateBossBats(dt: number): void {
    for (const boss of this.cave.bossBats) {
      if (boss.echoTimer > 0) boss.echoTimer = Math.max(0, boss.echoTimer - dt);
      const batDist = Math.hypot(this.batX - boss.x, this.batY - boss.y);

      if (boss.state === 'dormant') {
        if (batDist < 510) {
          boss.state = 'active';
          boss.waveCooldown = 1.25;
          const bossEnv = sampleAcousticEnvironment(boss.x, boss.y, this.batX, this.batY, this.cave, 12, 5);
          this.audio.playBossScreech(boss.x, boss.y, false, bossEnv);
          this.bossBannerText = 'ANCIENT BOSS BAT AWAKENED • TIME SONAR TO COUNTER';
          this.bossBannerTimer = 3.2;
          this.spawnParticles(boss.x, boss.y, '#ff476c', 22, 165);
        }
        continue;
      }

      // Hovering figure-8 guardian patrol around its moth nest — or drawn toward an active Phantom Decoy!
      const decoy =
        boss.state === 'active' || boss.state === 'telegraph'
          ? this.getNearestActiveDecoy(boss.x, boss.y, 680)
          : null;

      const hoverSpeed = boss.state === 'pacified' ? 0.55 : boss.state === 'stunned' ? 0.35 : 0.95;
      const ampX = boss.state === 'pacified' ? 24 : 54;
      const ampY = boss.state === 'pacified' ? 18 : 44;
      let targetX = boss.homeX + Math.sin(this.time * hoverSpeed + boss.phase) * ampX;
      let targetY = boss.homeY + Math.sin(this.time * hoverSpeed * 1.7 + boss.phase) * ampY;

      if (decoy) {
        // Pull the ancient boss bat toward the Phantom Decoy's echoing illusion (clamped near its chamber)
        const toDecX = decoy.x - boss.homeX;
        const toDecY = decoy.y - boss.homeY;
        const toDecDist = Math.hypot(toDecX, toDecY) || 1;
        const lurePull = Math.min(110, toDecDist * 0.65);
        targetX = boss.homeX + (toDecX / toDecDist) * lurePull + Math.sin(this.time * 2.1 + boss.phase) * 20;
        targetY = boss.homeY + (toDecY / toDecDist) * lurePull + Math.cos(this.time * 2.5 + boss.phase) * 16;
      }

      const prevX = boss.x;
      const prevY = boss.y;
      const follow = 1 - Math.exp(-(decoy ? 4.4 : 3.4) * dt);
      boss.x += (targetX - boss.x) * follow;
      boss.y += (targetY - boss.y) * follow;
      if (dt > 0.0001) {
        boss.vx = (boss.x - prevX) / dt;
        boss.vy = (boss.y - prevY) / dt;
      }

      // Face toward the Phantom Decoy when distracted, otherwise toward the player bat when active
      const focusX = decoy ? decoy.x : this.batX;
      const focusY = decoy ? decoy.y : this.batY;
      const desiredAngle =
        boss.state === 'pacified'
          ? Math.atan2(boss.vy, boss.vx || -1)
          : Math.atan2(focusY - boss.y, focusX - boss.x);
      let diff = desiredAngle - boss.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      boss.angle += diff * Math.min(1, dt * 5.5);

      // Deep echoing 3D positional wing beats
      if (batDist < 780 && boss.state !== 'stunned') {
        boss.wingBeatTimer -= dt;
        if (boss.wingBeatTimer <= 0) {
          boss.wingBeatTimer = boss.state === 'pacified' ? 1.35 : 0.86;
          const closeness = Math.max(0.1, 1 - batDist / 780);
          this.audio.playBossWingBeat(boss.x, boss.y, closeness);
        }
      }

      if (boss.state === 'pacified') continue;

      if (boss.vulnerableGraceTimer > 0) {
        boss.vulnerableGraceTimer = Math.max(0, boss.vulnerableGraceTimer - dt);
      }

      if (boss.state === 'stunned') {
        boss.stunTimer -= dt;
        if (boss.stunTimer <= 0) {
          boss.state = 'active';
          boss.waveCooldown = 1.55;
        }
        continue;
      }

      if (boss.state === 'active') {
        // Distracted boss bats hesitate longer before unleashing their next shockwave
        boss.waveCooldown -= dt * (decoy ? 0.52 : 1.0);
        if (boss.waveCooldown <= 0 && (batDist < 700 || Boolean(decoy))) {
          boss.state = 'telegraph';
          boss.telegraphTimer = 1.15;
          const bossEnv = sampleAcousticEnvironment(boss.x, boss.y, this.batX, this.batY, this.cave, 16, 6);
          this.audio.playBossScreech(boss.x, boss.y, true, bossEnv);
        }
        continue;
      }

      if (boss.state === 'telegraph') {
        boss.telegraphTimer -= dt;
        if (boss.telegraphTimer <= 0) {
          boss.state = 'active';
          boss.waveCooldown = boss.waveInterval;
          boss.vulnerableGraceTimer = 0.35;
          const waveSpeed = 345 + Math.min(45, Math.max(0, this.cave.levelIndex - 3) * 14);
          const maxRadius = 490;
          const duration = (maxRadius - 28) / waveSpeed + 0.16;
          this.bossWaves.push({
            id: this.nextBossWaveId++,
            bossId: boss.id,
            x: boss.x,
            y: boss.y,
            radius: 28,
            prevRadius: 28,
            maxRadius,
            speed: waveSpeed,
            age: 0,
            duration,
            hitPlayer: false,
          });
          const bossEnv = sampleAcousticEnvironment(boss.x, boss.y, this.batX, this.batY, this.cave, 16, 6);
          this.audio.playBossWaveEmit(boss.x, boss.y, bossEnv);
          this.triggerShake(5.5, 0.24);
          this.spawnParticles(boss.x, boss.y, '#ff476c', 22, 195);
          this.spawnParticles(boss.x, boss.y, '#ffd166', 10, 145);
        }
      }
    }
  }

  private updateBossWaves(dt: number): void {
    for (let i = this.bossWaves.length - 1; i >= 0; i--) {
      const w = this.bossWaves[i];
      w.age += dt;
      if (w.age >= w.duration) {
        this.bossWaves.splice(i, 1);
        continue;
      }
      w.prevRadius = w.radius;
      w.radius = Math.min(w.maxRadius, w.radius + w.speed * dt);

      // Crisp hitbox aligned to the razor neon rim; dissipating tail at maxRadius does not cause cheap hits
      const activeHitbox = w.radius < w.maxRadius - 6 && w.age < w.duration - 0.1;
      if (!w.hitPlayer && this.batAlive && activeHitbox) {
        const dx = this.batX - w.x;
        const dy = this.batY - w.y;
        const dist = Math.hypot(dx, dy);
        const onRim = Math.abs(dist - w.radius) < 16 || (w.prevRadius <= dist && w.radius >= dist);
        if (dist <= w.maxRadius && onRim) {
          w.hitPlayer = true;
          this.hitByBossWaveThisRun = true;
          const inv = 1 / Math.max(1, dist);
          // Push player bat outward and briefly scramble their sonar!
          this.batVx += dx * inv * 290;
          this.batVy += dy * inv * 290;
          this.sonarScrambleTimer = 1.65;
          this.audio.playSonarDisrupt();
          this.triggerShake(8.5, 0.3);
          this.spawnParticles(this.batX, this.batY, '#ff3b5c', 22, 180);
          this.bossBannerText = 'SONAR SCRAMBLED BY BOSS SHOCKWAVE!';
          this.bossBannerTimer = 1.8;
        }
      }
    }
  }

  private updateOwls(dt: number): void {
    for (const owl of this.cave.owls) {
      if (owl.echoTimer > 0) owl.echoTimer = Math.max(0, owl.echoTimer - dt);
      const batDist = Math.hypot(this.batX - owl.x, this.batY - owl.y);

      if (owl.state === 'sleeping') {
        // Subtle distant hoot when bat approaches a resting owl so attentive players hear danger
        if (batDist < 310) {
          const prevHoot = this.owlHootTimers.get(owl.id) ?? 1.8;
          const nextHoot = prevHoot - dt;
          if (nextHoot <= 0) {
            this.owlHootTimers.set(owl.id, 3.6 + Math.random() * 2.2);
            this.audio.playOwlHoot(owl.x, owl.y);
          } else {
            this.owlHootTimers.set(owl.id, nextHoot);
          }
        }

        if (batDist < 95) {
          owl.state = 'hunting';
          owl.targetX = this.batX;
          owl.targetY = this.batY;
          owl.alertTimer = 6;
          this.audio.playOwlWake(owl.x, owl.y);
          this.owlFlapTimers.set(owl.id, 0.42);
          this.spawnParticles(owl.x, owl.y, '#ff3b5c', 16, 130);
        }
        continue;
      }

      // Rhythmic 3D positional wing-beats & eerie hoots while hunting or circling in the dark
      const maxWingHearDist = 680;
      if (batDist < maxWingHearDist) {
        const closeness = Math.max(0, 1 - batDist / maxWingHearDist);
        const owlSpeed = Math.hypot(owl.vx, owl.vy);
        const speedRatio = Math.min(1.4, Math.max(0.55, owlSpeed / 185));
        const prevFlap = this.owlFlapTimers.get(owl.id) ?? 0.2;
        const nextFlap = prevFlap - dt;
        if (nextFlap <= 0) {
          const flapInterval = Math.max(0.22, 0.50 - closeness * 0.21 - (speedRatio - 0.8) * 0.08);
          this.owlFlapTimers.set(owl.id, flapInterval);
          this.audio.playOwlWingBeat(owl.x, owl.y, closeness, speedRatio);
        } else {
          this.owlFlapTimers.set(owl.id, nextFlap);
        }

        const prevHoot = this.owlHootTimers.get(owl.id) ?? 1.2;
        const nextHoot = prevHoot - dt;
        if (nextHoot <= 0) {
          this.owlHootTimers.set(owl.id, 2.2 + Math.random() * 1.6);
          this.audio.playOwlHoot(owl.x, owl.y);
        } else {
          this.owlHootTimers.set(owl.id, nextHoot);
        }
      }

      // Aggressive/woken owls prioritize hunting an active Phantom Decoy over the player!
      const decoy = this.getNearestActiveDecoy(owl.x, owl.y, 620);
      if (decoy) {
        owl.targetX = decoy.x;
        owl.targetY = decoy.y;
        owl.alertTimer = Math.max(owl.alertTimer, 3.0);
      } else if (batDist < 145) {
        owl.targetX = this.batX;
        owl.targetY = this.batY;
      }

      const dx = owl.targetX - owl.x;
      const dy = owl.targetY - owl.y;
      const dist = Math.hypot(dx, dy);

      const speed = 195 + Math.min(55, this.cave.levelIndex * 10);
      if (dist > 12) {
        const desiredVx = (dx / dist) * speed;
        const desiredVy = (dy / dist) * speed;
        const steer = 1 - Math.exp(-4.5 * dt);
        owl.vx += (desiredVx - owl.vx) * steer;
        owl.vy += (desiredVy - owl.vy) * steer;
      } else {
        owl.vx *= Math.exp(-3 * dt);
        owl.vy *= Math.exp(-3 * dt);
        owl.alertTimer -= dt;
        if (owl.alertTimer <= 0) {
          owl.targetX = owl.homeX;
          owl.targetY = owl.homeY;
          if (Math.hypot(owl.x - owl.homeX, owl.y - owl.homeY) < 28) {
            owl.state = 'sleeping';
            owl.loudestHeard = 0;
          }
        }
      }

      owl.x += owl.vx * dt;
      owl.y += owl.vy * dt;
      if (Math.hypot(owl.vx, owl.vy) > 12) {
        owl.angle = Math.atan2(owl.vy, owl.vx);
      }
    }
  }

  private checkGameplayCollisions(): void {
    if (!this.batAlive) return;

    for (const m of this.cave.moths) {
      if (m.collected) continue;
      if (Math.hypot(this.batX - m.x, this.batY - m.y) < this.batRadius + 20) {
        m.collected = true;
        this.mothsCollected += 1;
        this.score += m.isRareStash ? 200 : m.isBossNest ? 150 : 100;
        this.audio.playMothCollect(m.x, m.y);
        this.spawnParticles(m.x, m.y, m.isRareStash ? '#38fff0' : '#ffd166', m.isRareStash ? 34 : 28, 175);

        // Immediately count toward lifetime moths & check for newly unlocked badges/skins/trails
        const prevMoths = this.save.totalMoths;
        const prevDailies = this.save.dailyCavesCompleted;
        const prevBadges = [...(this.save.unlockedBadges || [])];
        this.save.totalMoths += 1;

        let clearedBossNestNow = false;
        if (m.isBossNest && m.bossId !== undefined) {
          const boss = this.cave.bossBats.find((b) => b.id === m.bossId);
          if (boss && !boss.nestCleared) {
            const remaining = this.cave.moths.filter(
              (other) => other.bossId === m.bossId && !other.collected
            ).length;
            if (remaining === 0) {
              boss.nestCleared = true;
              clearedBossNestNow = true;
              this.score += 250;
              this.save.bossNestsCleared = (this.save.bossNestsCleared || 0) + 1;
              if (boss.state !== 'pacified') {
                boss.state = 'pacified';
                this.audio.playBossStun(boss.x, boss.y, true);
              }
              this.spawnParticles(boss.x, boss.y, '#ffd166', 32, 190);
              this.bossBannerText = 'BOSS MOTH NEST CLEARED • +250 BONUS!';
              this.bossBannerTimer = 3.2;
            }
          }
        }

        const newBadges = evaluateAchievements(this.save, {
          mode: this.mode,
          clearedBossNestNow,
        });
        const unlocked = getNewlyUnlockedLabels(prevMoths, prevDailies, this.save, prevBadges);
        this.autoEquipNewlyUnlockedAbility();
        saveGameData(this.save);
        const toastParts = [
          ...newBadges.map((b) => `BADGE: ${b.name}`),
          ...unlocked,
        ];
        if (toastParts.length > 0) {
          this.unlockToastText = toastParts.join(' + ');
          this.unlockToastTimer = 4.8;
          this.audio.playBadgeUnlock();
        }

        // If ghost bats were guiding toward this moth, burst spectral mist as they redirect/fade
        for (const gb of this.ghostBats) {
          if (gb.alpha > 0.1 && gb.targetMothId === m.id) {
            this.spawnParticles(gb.x, gb.y, '#c084fc', 12, 95);
            gb.targetMothId = null;
          }
        }
      }
    }

    // Collectible Glowing Crystals: recharge sonar energy & illuminate the hidden side tunnel!
    for (const c of this.cave.crystals) {
      if (c.collected) continue;
      if (Math.hypot(this.batX - c.x, this.batY - c.y) < this.batRadius + 24) {
        c.collected = true;
        this.crystalsCollected += 1;
        this.score += 150;

        const restored = Math.min(c.pulsesRestored, this.cave.pulseBudget - this.pulsesLeft);
        this.pulsesLeft += restored;
        this.lastPulsesRestored = restored;
        this.rechargeFlashTimer = 2.4;

        const isCyan = c.colorVariant === 'cyan';
        const burstHex = isCyan ? 0x26ffee : 0xff66ee;
        this.crystalBursts.push({
          x: c.x,
          y: c.y,
          age: 0,
          duration: 3.8,
          radius: 280,
          colorHex: burstHex,
        });

        this.audio.playCrystalCollect(c.x, c.y);
        this.spawnParticles(c.x, c.y, isCyan ? '#24fff0' : '#f466ff', 34, 195);
        this.spawnParticles(c.x, c.y, '#fff2b2', 14, 115);
      }
    }

    // Hidden Ancient Relics: major bonus score, +1 moth credit, +3 sonar pulses, golden alcove light burst!
    for (const r of this.cave.relics) {
      if (r.collected) continue;
      if (Math.hypot(this.batX - r.x, this.batY - r.y) < this.batRadius + 26) {
        const prevRelics = this.save.relicsCollected || 0;
        r.collected = true;
        r.discovered = true;
        this.relicsCollected += 1;
        this.score += r.bonusScore;
        this.save.relicsCollected = prevRelics + 1;
        this.save.totalMoths += 1;

        const restored = Math.min(r.pulsesRestored, this.cave.pulseBudget - this.pulsesLeft);
        this.pulsesLeft += restored;
        this.lastPulsesRestored = restored;
        this.rechargeFlashTimer = 2.6;

        this.crystalBursts.push({
          x: r.x,
          y: r.y,
          age: 0,
          duration: 4.4,
          radius: 340,
          colorHex: 0xffd166,
        });

        this.audio.playRelicCollect(r.x, r.y);
        this.triggerShake(4.5, 0.18);
        this.spawnParticles(r.x, r.y, '#ffd166', 40, 215);
        this.spawnParticles(r.x, r.y, '#38fff0', 24, 165);
        this.bossBannerText =
          restored > 0
            ? `◆ ANCIENT RELIC: ${r.relicName} • +${r.bonusScore} PTS & +${restored} PULSES`
            : `◆ ANCIENT RELIC: ${r.relicName} • +${r.bonusScore} PTS & +1 MOTH`;
        this.bossBannerTimer = 3.6;

        this.checkAchievementsAndToast({ mode: this.mode }, prevRelics, this.save.highestLevel);
      }
    }

    if (
      this.mode !== 'swarm' &&
      Math.hypot(this.batX - this.cave.exit.x, this.batY - this.cave.exit.y) < this.cave.exitRadius + 6
    ) {
      this.onCaveCleared();
      return;
    }

    if (this.mode === 'swarm') {
      const b = getAbyssCorridorAtX(this.batX, this.cave.seed);
      if (this.activeShieldTimer > 0) {
        if (this.batY - this.batRadius <= b.topY) {
          this.batY = b.topY + this.batRadius + 2;
          this.batVy = Math.max(0, this.batVy);
        } else if (this.batY + this.batRadius >= b.bottomY) {
          this.batY = b.bottomY - this.batRadius - 2;
          this.batVy = Math.min(0, this.batVy);
        }
        return;
      }
      for (const hz of this.abyssHazards) {
        if (Math.hypot(this.batX - hz.x, this.batY - hz.y) < this.batRadius + hz.radius * 0.86) {
          this.onBatFail('CONSUMED BY ABYSSAL VOID RIFT');
          return;
        }
      }
      if (this.batY - this.batRadius <= b.topY || this.batY + this.batRadius >= b.bottomY) {
        this.onBatFail('LOST IN THE PITCH-BLACK ABYSS');
        return;
      }
      return;
    }

    if (this.activeShieldTimer > 0) {
      const hitShield = checkBatObstacleHit(this.batX, this.batY, this.batRadius, this.cave);
      if (hitShield) {
        const wallPt = findClosestWallPoint(this.batX, this.batY, this.cave, 120);
        if (wallPt) {
          const dx = this.batX - wallPt.x;
          const dy = this.batY - wallPt.y;
          const len = Math.hypot(dx, dy) || 1;
          this.batX += (dx / len) * 6;
          this.batY += (dy / len) * 6;
          this.batVx = (dx / len) * 110;
          this.batVy = (dy / len) * 110;
        }
      }
      return;
    }

    for (const owl of this.cave.owls) {
      if (Math.hypot(this.batX - owl.x, this.batY - owl.y) < this.batRadius + owl.radius * 0.82) {
        this.onBatFail('HUNTED BY CAVERN OWL');
        return;
      }
    }

    for (const boss of this.cave.bossBats) {
      if (boss.state === 'pacified' || boss.state === 'stunned') continue;
      if (Math.hypot(this.batX - boss.x, this.batY - boss.y) < this.batRadius + boss.radius * 0.68) {
        this.onBatFail('STRUCK BY ANCIENT BOSS BAT');
        return;
      }
    }

    const hit = checkBatObstacleHit(this.batX, this.batY, this.batRadius, this.cave);
    if (hit) {
      const reason =
        hit === 'wall'
          ? 'STRUCK CAVE WALL'
          : hit === 'stalactite'
            ? 'STRUCK STALACTITE'
            : 'CRUSHED BY MOVING ROCK';
      this.onBatFail(reason);
    }
  }

  private onCaveCleared(): void {
    this.screen = 'cleared';
    this.audio.playExitFanfare();
    this.spawnParticles(this.batX, this.batY, '#5bffb0', 44, 220);
    this.emitSonarPulse(1.0, true);

    this.score += 250 + this.pulsesLeft * 25;

    const prevMoths = this.save.totalMoths;
    const prevDailies = this.save.dailyCavesCompleted;
    const prevRelics = this.save.relicsCollected || 0;
    const prevLevel = this.save.highestLevel || 1;
    const prevBadges = [...(this.save.unlockedBadges || [])];

    if (this.mode === 'daily') {
      const res = recordDailyCompletion(
        this.save,
        this.cave.dailyDate,
        this.pulsesUsed,
        this.mothsCollected,
        this.cave.moths.length,
        this.elapsedSec
      );
      this.lastRunIsBest = res.isNewBest;
      this.lastRunRank = res.globalRank;
    } else if (this.mode === 'custom' && this.cave.customId) {
      if (
        this.activeCustomBlueprint &&
        !this.save.customCaves.some((c) => c.id === this.cave.customId)
      ) {
        upsertCustomCave(this.save, this.activeCustomBlueprint);
      }
      const res = recordCustomCompletion(
        this.save,
        this.cave.customId,
        this.pulsesUsed,
        this.mothsCollected,
        this.cave.moths.length,
        this.elapsedSec
      );
      this.lastRunIsBest = res.isNewBest;
      this.lastRunRank = res.rank;
    } else {
      const campRes = recordCampaignBest(this.save, this.cave.levelIndex, this.pulsesUsed);
      this.lastRunIsBest = campRes.isNewBest;
      this.lastRunRank = 0;
      if (this.cave.levelIndex + 1 > this.save.highestLevel) {
        this.save.highestLevel = this.cave.levelIndex + 1;
      }
    }

    const newBadges = evaluateAchievements(this.save, {
      mode: this.mode,
      caveCleared: true,
      pulsesUsed: this.pulsesUsed,
      hadBoss: this.cave.bossBats.length > 0,
      hitByBossWave: this.hitByBossWaveThisRun,
    });
    const newCosmetics = getNewlyUnlockedLabels(
      prevMoths,
      prevDailies,
      this.save,
      prevBadges,
      prevRelics,
      prevLevel
    );
    this.autoEquipNewlyUnlockedAbility();
    recordBestScore(this.save, this.score);
    saveGameData(this.save, true);
    void ytPlayables.sendScore(this.score);

    const toastParts = [
      ...newBadges.map((b) => `BADGE: ${b.name}`),
      ...newCosmetics,
    ];
    if (toastParts.length > 0) {
      this.unlockToastText = toastParts.join(' + ');
      this.unlockToastTimer = 5.4;
      this.audio.playBadgeUnlock();
    }
  }

  private onBatFail(reason: string): void {
    this.batAlive = false;
    this.failReason = reason;
    if (this.mode === 'swarm') {
      const res = recordSwarmRun(
        this.save,
        this.swarmDistance,
        this.score,
        this.swarmCheckpoints
      );
      this.lastRunIsBest = res.isNewBestDistance || res.isNewBestScore;
    } else {
      this.lastRunIsBest = false;
      if (recordBestScore(this.save, this.score)) {
        saveGameData(this.save, true);
      }
    }
    if (this.score > 0) {
      void ytPlayables.sendScore(this.score);
    }
    this.screen = 'gameover';
    this.audio.playWallHit();
    this.triggerShake(10, 0.35);
    this.spawnParticles(this.batX, this.batY, '#ff5a7a', 36, 200);
    this.emitSonarPulse(0.65, true);
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.exp(-3.5 * dt);
      pt.vy *= Math.exp(-3.5 * dt);
    }
  }

  private pollGamepad(_dt: number): void {
    this.gamepadX = 0;
    this.gamepadY = 0;
    this.gamepadHumDown = false;
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const gp = pads[0];
    if (!gp) return;

    const deadzone = 0.14;
    const rawX = gp.axes[0] || 0;
    const rawY = gp.axes[1] || 0;
    this.gamepadX = Math.abs(rawX) > deadzone ? rawX : 0;
    this.gamepadY = Math.abs(rawY) > deadzone ? rawY : 0;

    const pulseBtn = Boolean(gp.buttons[0]?.pressed || gp.buttons[5]?.pressed);
    if (pulseBtn && !this.gamepadPulseWasDown) {
      this.spaceCharging = true;
      this.spaceHoldTime = 0;
    } else if (!pulseBtn && this.gamepadPulseWasDown && this.spaceCharging) {
      const charge = this.spaceHoldTime > 0.14 ? this.getChargeRatio() : 0;
      this.spaceCharging = false;
      this.spaceHoldTime = 0;
      this.emitSonarPulse(charge, false);
    }
    this.gamepadPulseWasDown = pulseBtn;

    this.gamepadHumDown = Boolean(gp.buttons[1]?.pressed || gp.buttons[4]?.pressed);

    const abilityBtn = Boolean(gp.buttons[2]?.pressed || gp.buttons[3]?.pressed);
    if (abilityBtn && !this.gamepadAbilityWasDown) {
      this.triggerActiveAbility();
    }
    this.gamepadAbilityWasDown = abilityBtn;
  }

  private syncUiNow(
    isCharging = this.isCurrentlyCharging(),
    chargeRatio = this.getChargeRatio(),
    ghostBatsActive = this.ghostBats.filter((g) => g.alpha > 0.1).length
  ): void {
    this.ui.sync({
      screen: this.screen,
      mode: this.mode,
      cave: this.cave,
      pulsesLeft: this.pulsesLeft,
      pulsesUsed: this.pulsesUsed,
      mothsCollected: this.mothsCollected,
      crystalsCollected: this.crystalsCollected,
      relicsCollected: this.relicsCollected,
      score: this.score,
      swarmDistance: this.swarmDistance,
      swarmCheckpoints: this.swarmCheckpoints,
      nearPuzzleDoor: this.getNearestLockedPuzzleDoor(280),
      abilityCooldown: this.abilityCooldown,
      abilityMaxCooldown: this.abilityMaxCooldown,
      rechargeFlashTimer: this.rechargeFlashTimer,
      lastPulsesRestored: this.lastPulsesRestored,
      elapsedSec: this.elapsedSec,
      isCharging,
      chargeRatio,
      isHumming: this.isHumming,
      ghostBatsActive,
      sonarScrambled: this.sonarScrambleTimer > 0.45,
      bossBannerText: this.bossBannerText,
      bossBannerTimer: this.bossBannerTimer,
      unlockToastText: this.unlockToastText,
      unlockToastTimer: this.unlockToastTimer,
      failReason: this.failReason,
      save: this.save,
      muted: this.audio.isMuted(),
      lastRunIsBest: this.lastRunIsBest,
      lastRunRank: this.lastRunRank,
      canReviveWithAd: !this.revivedThisRun,
      canDoubleScoreWithAd:
        !this.doubledScoreThisRun &&
        this.score > 0 &&
        (this.screen === 'cleared' || (this.screen === 'gameover' && this.mode === 'swarm')),
      adInProgress: this.adInProgress,
      systemPaused: this.systemPaused,
    });
  }

  private renderFrame(): void {
    const shakeX = this.shakeTimer > 0 ? (Math.random() * 2 - 1) * this.shakeIntensity : 0;
    const shakeY = this.shakeTimer > 0 ? (Math.random() * 2 - 1) * this.shakeIntensity : 0;
    const isCharging = this.isCurrentlyCharging();
    const chargeRatio = this.getChargeRatio();
    const ghostBatsActive = this.ghostBats.filter((g) => g.alpha > 0.1).length;

    this.renderer.render({
      screen: this.screen,
      mode: this.mode,
      cave: this.cave,
      batX: this.batX,
      batY: this.batY,
      batVx: this.batVx,
      batVy: this.batVy,
      batAngle: this.batAngle,
      batAlive: this.batAlive,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      shakeX,
      shakeY,
      time: this.time,
      pulses: this.pulses,
      bossWaves: this.bossWaves,
      crystalBursts: this.crystalBursts,
      particles: this.particles,
      ghostBats: this.ghostBats,
      phantomDecoys: this.phantomDecoys,
      swarmBats: this.swarmBats,
      abyssHazards: this.abyssHazards,
      isHumming: this.isHumming,
      humStrength: this.humStrength,
      sonarScrambleTimer: this.sonarScrambleTimer,
      sonarTrailReact: this.sonarTrailReact,
      sonarTrailReactColor: this.sonarTrailReactColor,
      pulsesLeft: this.pulsesLeft,
      pulsesUsed: this.pulsesUsed,
      mothsCollected: this.mothsCollected,
      elapsedSec: this.elapsedSec,
      isCharging,
      chargeRatio,
      pointerActive: this.pointerDown && !this.pointerOnPulseBtn && this.pointerDragged,
      pointerWorldX: this.pointerWorldX,
      pointerWorldY: this.pointerWorldY,
      failReason: this.failReason,
      save: this.save,
      muted: this.audio.isMuted(),
      lastRunRank: this.lastRunRank,
      lastRunIsBest: this.lastRunIsBest,
    });

    this.syncUiNow(isCharging, chargeRatio, ghostBatsActive);
  }

  private bindEvents(): void {
    const getPos = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    window.addEventListener('resize', () => {
      this.renderer.resize();
    });

    // Guarantee WebAudio + ambient wind & drips start on the very first user gesture anywhere
    const unlockOnce = () => {
      this.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce, true);
      window.removeEventListener('touchstart', unlockOnce, true);
      window.removeEventListener('keydown', unlockOnce, true);
    };
    window.addEventListener('pointerdown', unlockOnce, true);
    window.addEventListener('touchstart', unlockOnce, true);
    window.addEventListener('keydown', unlockOnce, true);

    this.canvas.addEventListener('pointerdown', (e: PointerEvent) => {
      if (this.systemPaused || this.adInProgress) return;
      this.audio.unlock();
      if (this.screen !== 'playing' || !this.batAlive) return;

      const { x, y } = getPos(e);
      const world = this.renderer.screenToCaveCoords(x, y);

      this.pointerDown = true;
      this.pointerId = e.pointerId;
      this.pointerDownX = x;
      this.pointerDownY = y;
      this.pointerWorldX = world.x;
      this.pointerWorldY = world.y;
      this.pointerDragged = false;
      this.pointerHoldTime = 0;
      this.pointerOnPulseBtn = false;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if synthetic event lacks capture
      }
    });

    this.canvas.addEventListener('pointermove', (e: PointerEvent) => {
      if (!this.pointerDown || this.pointerOnPulseBtn) return;
      if (this.pointerId !== null && e.pointerId !== this.pointerId) return;

      const { x, y } = getPos(e);
      const world = this.renderer.screenToCaveCoords(x, y);
      this.pointerWorldX = world.x;
      this.pointerWorldY = world.y;
      if (Math.hypot(x - this.pointerDownX, y - this.pointerDownY) > 6) {
        this.pointerDragged = true;
      }
    });

    const finishPointer = (e: PointerEvent) => {
      if (!this.pointerDown || this.pointerOnPulseBtn) return;
      if (this.pointerId !== null && e.pointerId !== this.pointerId) return;

      if (this.screen === 'playing' && this.batAlive && !this.pointerDragged) {
        const charge = this.pointerHoldTime > 0.2 ? this.getChargeRatio() : 0;
        this.emitSonarPulse(charge, false);
      }
      this.pointerDown = false;
      this.pointerId = null;
      this.pointerDragged = false;
      this.pointerHoldTime = 0;
    };

    this.canvas.addEventListener('pointerup', finishPointer);
    this.canvas.addEventListener('pointercancel', finishPointer);

    const restartCurrent = () => {
      if (this.screen === 'gameover') {
        void this.handleRetryFromUi();
        return;
      }
      if (this.mode === 'swarm') {
        this.startSwarmRun();
      } else if (this.mode === 'custom' && this.activeCustomBlueprint) {
        this.startCustomCave(this.activeCustomBlueprint);
      } else {
        this.startRun(this.mode, this.cave.levelIndex, false, true);
      }
    };

    const advanceAfterClear = () => {
      void this.handleNextLevelFromUi();
    };

    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (this.systemPaused || this.adInProgress) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      this.audio.unlock();
      this.keys.add(e.code);

      if (this.screen === 'editor') {
        if (e.code === 'Escape') {
          this.returnToTitle();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (this.screen === 'title') {
          this.startRun('campaign', this.save.highestLevel);
          return;
        }
        if (this.screen === 'gameover') {
          restartCurrent();
          return;
        }
        if (this.screen === 'cleared') {
          advanceAfterClear();
          return;
        }
        if (this.screen === 'playing' && !this.spaceCharging && !e.repeat) {
          this.spaceCharging = true;
          this.spaceHoldTime = 0;
        }
      } else if (e.code === 'Enter') {
        if (this.screen === 'title') {
          this.startRun('campaign', this.save.highestLevel);
        } else if (this.screen === 'gameover') {
          restartCurrent();
        } else if (this.screen === 'cleared') {
          advanceAfterClear();
        }
      } else if (e.code === 'KeyM') {
        this.toggleMute();
      } else if (e.code === 'KeyR' && this.screen === 'playing') {
        restartCurrent();
      } else if (this.screen === 'playing' && !e.repeat) {
        if (e.code === 'KeyQ' || e.code === 'KeyE') {
          this.triggerActiveAbility();
        } else if (e.code === 'Digit1' || e.code === 'Numpad1' || e.code === 'KeyZ') {
          this.singEchoNote(0);
        } else if (e.code === 'Digit2' || e.code === 'Numpad2' || e.code === 'KeyX') {
          this.singEchoNote(1);
        } else if (e.code === 'Digit3' || e.code === 'Numpad3' || e.code === 'KeyC') {
          this.singEchoNote(2);
        } else if (e.code === 'Digit4' || e.code === 'Numpad4' || e.code === 'KeyV') {
          this.singEchoNote(3);
        }
      }
    });

    window.addEventListener('keyup', (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && this.spaceCharging) {
        const charge = this.spaceHoldTime > 0.14 ? this.getChargeRatio() : 0;
        this.spaceCharging = false;
        this.spaceHoldTime = 0;
        this.emitSonarPulse(charge, false);
      }
    });
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.unsubAutoSave();
    this.unsubPlayablesAudio();
    this.unsubPlayablesPause();
    this.unsubPlayablesResume();
    this.renderer.dispose();
  }
}
