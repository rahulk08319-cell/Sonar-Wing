import {
  ACHIEVEMENT_BADGES,
  countUnlockedBadges,
  hasBadge,
} from './achievements';
import {
  BAT_SKINS,
  countUnlockedAbilities,
  countUnlockedCosmetics,
  ECHOLOCATION_ABILITIES,
  formatUnlockRequirement,
  getEcholocationAbility,
  getUnlockProgress,
  isUnlockSatisfied,
  WING_TRAILS,
} from './cosmetics';
import {
  formatDailySeedCode,
  formatShortDate,
  getEffectiveDailyStreak,
  getGlobalDailyLeaderboard,
  sanitizePlayerTag,
} from './platform';
import { formatLocaleInt, getUiStrings } from './i18n';
import {
  CaveData,
  CustomCaveBlueprint,
  DailyLeaderboardEntry,
  EcholocationAbilityId,
  EchoNote,
  GlobalLeaderboardEntry,
  PlayMode,
  PuzzleDoor,
  SaveData,
  ScreenMode,
} from './types';

export interface UIStateSnapshot {
  screen: ScreenMode;
  mode: PlayMode;
  cave: CaveData;
  pulsesLeft: number;
  pulsesUsed: number;
  mothsCollected: number;
  crystalsCollected: number;
  relicsCollected: number;
  score: number;
  swarmDistance: number;
  swarmCheckpoints: number;
  nearPuzzleDoor: PuzzleDoor | null;
  abilityCooldown: number;
  abilityMaxCooldown: number;
  rechargeFlashTimer: number;
  lastPulsesRestored: number;
  elapsedSec: number;
  isCharging: boolean;
  chargeRatio: number;
  isHumming: boolean;
  ghostBatsActive: number;
  sonarScrambled: boolean;
  bossBannerText: string;
  bossBannerTimer: number;
  unlockToastText: string;
  unlockToastTimer: number;
  failReason: string;
  save: SaveData;
  muted: boolean;
  lastRunIsBest: boolean;
  lastRunRank: number;
  canReviveWithAd: boolean;
  canDoubleScoreWithAd: boolean;
  adInProgress: boolean;
  systemPaused: boolean;
}

export interface UICallbacks {
  onStartCampaign: () => void;
  onStartDaily: () => void;
  onStartSwarm: () => void;
  onOpenEditor: () => void;
  onPlayCustomCave: (bp: CustomCaveBlueprint) => void;
  onEditCustomCave: (bp: CustomCaveBlueprint) => void;
  onNextLevel: () => void;
  onRetry: () => void;
  onEditCustom: () => void;
  onMenu: () => void;
  onReviveWithAd: () => void;
  onDoubleScoreWithAd: () => void;
  onToggleMute: () => void;
  onUpdatePlayerTag: (tag: string) => void;
  onSelectSkin: (skinId: string) => void;
  onSelectTrail: (trailId: string) => void;
  onSelectAbility: (abilityId: EcholocationAbilityId) => void;
  onTriggerAbility: () => void;
  onPulsePointerDown: (e: PointerEvent) => void;
  onPulsePointerUp: (e: PointerEvent) => void;
  onHumPointerDown: (e: PointerEvent) => void;
  onHumPointerUp: (e: PointerEvent) => void;
  onSingNote: (note: EchoNote) => void;
  onReplayDoorMelody: () => void;
}

type LeaderboardTab = 'daily' | 'custom' | 'campaign';
type CustomizeTab = 'abilities' | 'skins' | 'trails' | 'badges';

export class UIController {
  private callbacks: UICallbacks;
  private hudPlaying: HTMLElement;
  private titleOverlay: HTMLElement;
  private editorOverlay: HTMLElement;
  private clearedOverlay: HTMLElement;
  private gameoverOverlay: HTMLElement;
  private dailyModalOverlay: HTMLElement;
  private customizeModalOverlay: HTMLElement;

  private hudPulsePanel: HTMLElement;
  private hudCaveLabel: HTMLElement;
  private hudPulseCount: HTMLElement;
  private hudPips: HTMLElement;
  private hudMothText: HTMLElement;
  private hudRelicPanel: HTMLElement;
  private hudRelicText: HTMLElement;
  private hudRechargeToast: HTMLElement;
  private hudUnlockToast: HTMLElement;
  private hudHint: HTMLElement;
  private chargeBanner: HTMLElement;
  private humBanner: HTMLElement;
  private bossBanner: HTMLElement;
  private puzzleSongBar: HTMLElement;
  private puzzleSongTitle: HTMLElement;
  private puzzleGlyphRow: HTMLElement;
  private lastPuzzleSig = '';
  private abilityBtn: HTMLButtonElement;
  private abilityBtnFill: HTMLElement;
  private abilityBtnTitle: HTMLElement;
  private abilityBtnSub: HTMLElement;
  private pulseBtn: HTMLButtonElement;
  private pulseBtnSub: HTMLElement;
  private humBtn: HTMLButtonElement;
  private humBtnSub: HTMLElement;
  private btnHudEdit: HTMLButtonElement;

  private btnHudMute: HTMLButtonElement;
  private btnTitleMute: HTMLButtonElement;
  private btnStartCampaign: HTMLButtonElement;
  private btnStartDaily: HTMLButtonElement;
  private btnStartSwarm: HTMLButtonElement;
  private btnOpenCustomize: HTMLButtonElement;
  private btnOpenBadges: HTMLButtonElement;
  private btnOpenEditor: HTMLButtonElement;
  private btnTitleDailyBoard: HTMLButtonElement;
  private titleStreak: HTMLElement;
  private titleSubtitle: HTMLElement;
  private titleControlsMain: HTMLElement;
  private titleControlsWarn: HTMLElement;

  private customizeModalTitle: HTMLElement;
  private customizeProgress: HTMLElement;
  private customizeGrid: HTMLElement;
  private custTabAbilities: HTMLButtonElement;
  private custTabSkins: HTMLButtonElement;
  private custTabTrails: HTMLButtonElement;
  private custTabBadges: HTMLButtonElement;
  private activeCustomizeTab: CustomizeTab = 'abilities';

  private dailyModalTitle: HTMLElement;
  private dailyModalStreak: HTMLElement;
  private dailyModalBoardTitle: HTMLElement;
  private dailyModalRows: HTMLElement;
  private lbCallsignBar: HTMLElement;
  private lbCallsignInput: HTMLInputElement;
  private btnDailyModalFly: HTMLButtonElement;
  private lbTabDaily: HTMLButtonElement;
  private lbTabCustom: HTMLButtonElement;
  private lbTabCampaign: HTMLButtonElement;
  private activeLbTab: LeaderboardTab = 'daily';

  private clearedTitle: HTMLElement;
  private clearedStats: HTMLElement;
  private clearedSub: HTMLElement;
  private dailyBoardBox: HTMLElement;
  private dailyBoardTitle: HTMLElement;
  private dailyBoardRows: HTMLElement;
  private btnClearedNext: HTMLButtonElement;
  private btnClearedBoard: HTMLButtonElement;
  private btnClearedEdit: HTMLButtonElement;
  private btnClearedMenu: HTMLButtonElement;
  private btnClearedDouble: HTMLButtonElement;
  private clearedAdNote: HTMLElement;

  private gameoverTitle: HTMLElement;
  private gameoverReason: HTMLElement;
  private gameoverStats: HTMLElement;
  private btnGameoverRetry: HTMLButtonElement;
  private btnGameoverBoard: HTMLButtonElement;
  private btnGameoverEdit: HTMLButtonElement;
  private btnGameoverMenu: HTMLButtonElement;
  private btnGameoverRevive: HTMLButtonElement;
  private btnGameoverDouble: HTMLButtonElement;
  private gameoverAdNote: HTMLElement;

  private pauseOverlay: HTMLElement;
  private pauseTitle: HTMLElement;
  private pauseSub: HTMLElement;

  private lastScreen: ScreenMode | null = null;
  private lastCaveKey = '';
  private lastTitleSig = '';
  private lastResultSig = '';
  private lastPipCount = -1;
  private lastPulsesLeft = -1;
  private lastMoths = -1;
  private lastRelics = -1;
  private lastMuted: boolean | null = null;
  private lastSnapshot: UIStateSnapshot | null = null;

  constructor(callbacks: UICallbacks) {
    this.callbacks = callbacks;
    const req = <T extends HTMLElement>(id: string): T => {
      const el = document.getElementById(id);
      if (!el) throw new Error(`Missing UI element #${id}`);
      return el as T;
    };

    this.hudPlaying = req('hud-playing');
    this.titleOverlay = req('title-overlay');
    this.editorOverlay = req('editor-overlay');
    this.clearedOverlay = req('cleared-overlay');
    this.gameoverOverlay = req('gameover-overlay');
    this.dailyModalOverlay = req('daily-modal-overlay');
    this.customizeModalOverlay = req('customize-modal-overlay');

    this.hudPulsePanel = req('hud-pulse-panel');
    this.hudCaveLabel = req('hud-cave-label');
    this.hudPulseCount = req('hud-pulse-count');
    this.hudPips = req('hud-pips');
    this.hudMothText = req('hud-moth-text');
    this.hudRelicPanel = req('hud-relic-panel');
    this.hudRelicText = req('hud-relic-text');
    this.hudRechargeToast = req('hud-recharge-toast');
    this.hudUnlockToast = req('hud-unlock-toast');
    this.hudHint = req('hud-hint');
    this.chargeBanner = req('charge-banner');
    this.humBanner = req('hum-banner');
    this.bossBanner = req('boss-banner');
    this.puzzleSongBar = req('puzzle-song-bar');
    this.puzzleSongTitle = req('puzzle-song-title');
    this.puzzleGlyphRow = req('puzzle-glyph-row');
    this.abilityBtn = req('ability-btn');
    this.abilityBtnFill = req('ability-btn-fill');
    this.abilityBtnTitle = req('ability-btn-title');
    this.abilityBtnSub = req('ability-btn-sub');
    this.pulseBtn = req('pulse-btn');
    this.pulseBtnSub = req('pulse-btn-sub');
    this.humBtn = req('hum-btn');
    this.humBtnSub = req('hum-btn-sub');
    this.btnHudEdit = req('btn-hud-edit');

    this.btnHudMute = req('btn-hud-mute');
    this.btnTitleMute = req('btn-title-mute');
    this.btnStartCampaign = req('btn-start-campaign');
    this.btnStartDaily = req('btn-start-daily');
    this.btnStartSwarm = req('btn-start-swarm');
    this.btnOpenCustomize = req('btn-open-customize');
    this.btnOpenBadges = req('btn-open-badges');
    this.btnOpenEditor = req('btn-open-editor');
    this.btnTitleDailyBoard = req('btn-title-daily-board');
    this.titleStreak = req('title-streak');
    this.titleSubtitle = req('title-subtitle');
    this.titleControlsMain = req('title-controls-main');
    this.titleControlsWarn = req('title-controls-warn');

    this.customizeModalTitle = req('customize-modal-title');
    this.customizeProgress = req('customize-progress');
    this.customizeGrid = req('customize-grid');
    this.custTabAbilities = req('cust-tab-abilities');
    this.custTabSkins = req('cust-tab-skins');
    this.custTabTrails = req('cust-tab-trails');
    this.custTabBadges = req('cust-tab-badges');

    this.dailyModalTitle = req('daily-modal-title');
    this.dailyModalStreak = req('daily-modal-streak');
    this.dailyModalBoardTitle = req('daily-modal-board-title');
    this.dailyModalRows = req('daily-modal-rows');
    this.lbCallsignBar = req('lb-callsign-bar');
    this.lbCallsignInput = req('lb-callsign-input');
    this.btnDailyModalFly = req('btn-daily-modal-fly');
    this.lbTabDaily = req('lb-tab-daily');
    this.lbTabCustom = req('lb-tab-custom');
    this.lbTabCampaign = req('lb-tab-campaign');

    this.clearedTitle = req('cleared-title');
    this.clearedStats = req('cleared-stats');
    this.clearedSub = req('cleared-sub');
    this.dailyBoardBox = req('daily-board-box');
    this.dailyBoardTitle = req('daily-board-title');
    this.dailyBoardRows = req('daily-board-rows');
    this.btnClearedNext = req('btn-cleared-next');
    this.btnClearedBoard = req('btn-cleared-board');
    this.btnClearedEdit = req('btn-cleared-edit');
    this.btnClearedMenu = req('btn-cleared-menu');
    this.btnClearedDouble = req('btn-cleared-double');
    this.clearedAdNote = req('cleared-ad-note');

    this.gameoverTitle = req('gameover-title');
    this.gameoverReason = req('gameover-reason');
    this.gameoverStats = req('gameover-stats');
    this.btnGameoverRetry = req('btn-gameover-retry');
    this.btnGameoverBoard = req('btn-gameover-board');
    this.btnGameoverEdit = req('btn-gameover-edit');
    this.btnGameoverMenu = req('btn-gameover-menu');
    this.btnGameoverRevive = req('btn-gameover-revive');
    this.btnGameoverDouble = req('btn-gameover-double');
    this.gameoverAdNote = req('gameover-ad-note');

    this.pauseOverlay = req('pause-overlay');
    this.pauseTitle = req('pause-title');
    this.pauseSub = req('pause-sub');

    const openDailyBoard = () => {
      this.customizeModalOverlay.classList.add('hidden');
      this.activeLbTab = 'daily';
      if (this.lastSnapshot) this.populateLeaderboardModal(this.lastSnapshot);
      this.dailyModalOverlay.classList.remove('hidden');
    };

    // Bind button events
    this.btnStartCampaign.addEventListener('click', () => {
      this.dailyModalOverlay.classList.add('hidden');
      this.customizeModalOverlay.classList.add('hidden');
      callbacks.onStartCampaign();
    });
    this.btnStartDaily.addEventListener('click', () => {
      this.dailyModalOverlay.classList.add('hidden');
      this.customizeModalOverlay.classList.add('hidden');
      callbacks.onStartDaily();
    });
    this.btnStartSwarm.addEventListener('click', () => {
      this.dailyModalOverlay.classList.add('hidden');
      this.customizeModalOverlay.classList.add('hidden');
      callbacks.onStartSwarm();
    });
    this.btnOpenCustomize.addEventListener('click', () => {
      this.openCustomizeModal('abilities');
    });
    this.btnOpenBadges.addEventListener('click', () => {
      this.openCustomizeModal('badges');
    });
    this.btnOpenEditor.addEventListener('click', () => {
      this.dailyModalOverlay.classList.add('hidden');
      this.customizeModalOverlay.classList.add('hidden');
      callbacks.onOpenEditor();
    });
    this.btnTitleDailyBoard.addEventListener('click', openDailyBoard);
    this.btnClearedBoard.addEventListener('click', openDailyBoard);
    this.btnGameoverBoard.addEventListener('click', openDailyBoard);
    this.lbTabDaily.addEventListener('click', () => this.switchLeaderboardTab('daily'));
    this.lbTabCustom.addEventListener('click', () => this.switchLeaderboardTab('custom'));
    this.lbTabCampaign.addEventListener('click', () => this.switchLeaderboardTab('campaign'));

    this.custTabAbilities.addEventListener('click', () => {
      this.activeCustomizeTab = 'abilities';
      if (this.lastSnapshot) this.populateCustomizeModal(this.lastSnapshot);
    });
    this.custTabSkins.addEventListener('click', () => {
      this.activeCustomizeTab = 'skins';
      if (this.lastSnapshot) this.populateCustomizeModal(this.lastSnapshot);
    });
    this.custTabTrails.addEventListener('click', () => {
      this.activeCustomizeTab = 'trails';
      if (this.lastSnapshot) this.populateCustomizeModal(this.lastSnapshot);
    });
    this.custTabBadges.addEventListener('click', () => {
      this.activeCustomizeTab = 'badges';
      if (this.lastSnapshot) this.populateCustomizeModal(this.lastSnapshot);
    });
    req('btn-customize-close').addEventListener('click', () => {
      this.customizeModalOverlay.classList.add('hidden');
    });

    this.lbCallsignInput.addEventListener('input', () => {
      const clean = sanitizePlayerTag(this.lbCallsignInput.value);
      if (this.lbCallsignInput.value !== clean) {
        this.lbCallsignInput.value = clean;
      }
      callbacks.onUpdatePlayerTag(clean);
      if (this.lastSnapshot) {
        this.populateLeaderboardModal(this.lastSnapshot);
        if (this.lastSnapshot.screen === 'cleared' && this.lastSnapshot.mode === 'daily') {
          this.updateClearedContent(this.lastSnapshot);
        }
      }
    });

    req('btn-daily-modal-close').addEventListener('click', () => {
      this.dailyModalOverlay.classList.add('hidden');
    });
    this.btnDailyModalFly.addEventListener('click', () => {
      this.dailyModalOverlay.classList.add('hidden');
      if (this.activeLbTab === 'custom') {
        callbacks.onOpenEditor();
      } else if (this.activeLbTab === 'campaign') {
        callbacks.onStartCampaign();
      } else {
        callbacks.onStartDaily();
      }
    });

    this.btnHudMute.addEventListener('click', () => callbacks.onToggleMute());
    this.btnTitleMute.addEventListener('click', () => callbacks.onToggleMute());
    this.btnHudEdit.addEventListener('click', () => callbacks.onEditCustom());
    this.btnClearedEdit.addEventListener('click', () => callbacks.onEditCustom());
    this.btnGameoverEdit.addEventListener('click', () => callbacks.onEditCustom());
    req('btn-hud-menu').addEventListener('click', () => callbacks.onMenu());
    this.btnClearedMenu.addEventListener('click', () => callbacks.onMenu());
    this.btnGameoverMenu.addEventListener('click', () => callbacks.onMenu());
    this.btnGameoverRetry.addEventListener('click', () => callbacks.onRetry());
    this.btnClearedNext.addEventListener('click', () => callbacks.onNextLevel());
    this.btnClearedDouble.addEventListener('click', () => callbacks.onDoubleScoreWithAd());
    this.btnGameoverRevive.addEventListener('click', () => callbacks.onReviveWithAd());
    this.btnGameoverDouble.addEventListener('click', () => callbacks.onDoubleScoreWithAd());

    this.abilityBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    this.abilityBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onTriggerAbility();
    });

    this.pulseBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      callbacks.onPulsePointerDown(e);
    });
    this.pulseBtn.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      callbacks.onPulsePointerUp(e);
    });
    this.pulseBtn.addEventListener('pointercancel', (e) => {
      e.stopPropagation();
      callbacks.onPulsePointerUp(e);
    });

    this.humBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      callbacks.onHumPointerDown(e);
    });
    this.humBtn.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      callbacks.onHumPointerUp(e);
    });
    this.humBtn.addEventListener('pointercancel', (e) => {
      e.stopPropagation();
      callbacks.onHumPointerUp(e);
    });
    this.humBtn.addEventListener('pointerleave', (e) => {
      if (e.buttons === 0) return;
      e.stopPropagation();
      callbacks.onHumPointerUp(e);
    });

    const noteIds: [string, EchoNote][] = [
      ['btn-note-0', 0],
      ['btn-note-1', 1],
      ['btn-note-2', 2],
      ['btn-note-3', 3],
    ];
    for (const [id, note] of noteIds) {
      const btn = req<HTMLButtonElement>(id);
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onSingNote(note);
      });
    }

    const btnReplay = req<HTMLButtonElement>('btn-note-replay');
    btnReplay.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    btnReplay.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onReplayDoorMelody();
    });
  }

  public openCustomizeModal(tab: CustomizeTab = 'abilities'): void {
    this.dailyModalOverlay.classList.add('hidden');
    this.activeCustomizeTab = tab;
    if (this.lastSnapshot) {
      this.populateCustomizeModal(this.lastSnapshot);
    }
    this.customizeModalOverlay.classList.remove('hidden');
  }

  private populateCustomizeModal(s: UIStateSnapshot): void {
    this.custTabAbilities.classList.toggle('active', this.activeCustomizeTab === 'abilities');
    this.custTabSkins.classList.toggle('active', this.activeCustomizeTab === 'skins');
    this.custTabTrails.classList.toggle('active', this.activeCustomizeTab === 'trails');
    this.custTabBadges.classList.toggle('active', this.activeCustomizeTab === 'badges');

    this.customizeModalTitle.textContent =
      this.activeCustomizeTab === 'abilities'
        ? 'ECHOLOCATION ABILITIES'
        : this.activeCustomizeTab === 'badges'
          ? 'ACHIEVEMENT BADGES'
          : 'SKINS & TRAILS';

    const badgeCounts = countUnlockedBadges(s.save);
    const abCounts = countUnlockedAbilities(s.save);
    const dailyLbl = s.save.dailyCavesCompleted === 1 ? 'DAILY' : 'DAILIES';
    this.customizeProgress.textContent = `⫸ ${abCounts.unlocked}/${abCounts.total} ABILITIES  •  ★ ${badgeCounts.unlocked}/${badgeCounts.total} BADGES  •  ✦ ${s.save.totalMoths} MOTHS  •  ☀ ${s.save.dailyCavesCompleted} ${dailyLbl}`;
    this.customizeGrid.innerHTML = '';

    if (this.activeCustomizeTab === 'abilities') {
      for (const ab of ECHOLOCATION_ABILITIES) {
        const unlocked = isUnlockSatisfied(ab.unlock, s.save);
        const equipped = s.save.selectedAbilityId === ab.id;

        const card = document.createElement('div');
        card.className = `cosmetic-card${equipped ? ' equipped' : ''}${!unlocked ? ' locked' : ''}`;

        const iconEl = document.createElement('div');
        iconEl.className = 'badge-icon tier-gold';
        iconEl.style.background = `radial-gradient(circle at 35% 30%, ${ab.swatchPrimary}66, ${ab.swatchSecondary}44)`;
        iconEl.style.borderColor = ab.swatchPrimary;
        iconEl.style.color = '#ffffff';
        iconEl.textContent = ab.icon;

        const info = document.createElement('div');
        info.className = 'cosmetic-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'cosmetic-name';
        nameEl.textContent = `${ab.name}  •  ${ab.cooldownSec.toFixed(0)}S CD`;

        const descEl = document.createElement('div');
        descEl.className = 'cosmetic-desc';
        descEl.textContent = ab.subtitle;

        info.append(nameEl, descEl);

        if (unlocked) {
          const hintEl = document.createElement('div');
          hintEl.className = 'badge-reward';
          hintEl.textContent = 'TRIGGER IN-GAME: Q / E OR HUD BUTTON (FREE OF PULSE COST)';
          info.appendChild(hintEl);
        } else {
          const reqEl = document.createElement('div');
          reqEl.className = 'cosmetic-req';
          reqEl.textContent = formatUnlockRequirement(ab.unlock, s.save);
          info.appendChild(reqEl);

          const prog = getUnlockProgress(ab.unlock, s.save);
          const bar = document.createElement('div');
          bar.className = 'cosmetic-progress-bar';
          const fill = document.createElement('div');
          fill.className = 'cosmetic-progress-fill';
          fill.style.width = `${Math.round(prog.ratio * 100)}%`;
          bar.appendChild(fill);
          info.appendChild(bar);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `cosmetic-action-btn${equipped ? ' equipped' : ''}`;
        if (equipped) {
          btn.textContent = 'EQUIPPED';
          btn.disabled = true;
        } else if (unlocked) {
          btn.textContent = 'EQUIP';
          btn.addEventListener('click', () => {
            this.callbacks.onSelectAbility(ab.id);
            if (this.lastSnapshot) this.populateCustomizeModal(this.lastSnapshot);
          });
        } else {
          btn.textContent = 'LOCKED';
          btn.disabled = true;
        }

        card.append(iconEl, info, btn);
        this.customizeGrid.appendChild(card);
      }
      return;
    }

    if (this.activeCustomizeTab === 'badges') {
      for (const badge of ACHIEVEMENT_BADGES) {
        const earned = hasBadge(s.save, badge.id);
        const prog = badge.getProgress(s.save);

        const card = document.createElement('div');
        card.className = `cosmetic-card${earned ? ' equipped' : ' locked'}`;

        const iconEl = document.createElement('div');
        iconEl.className = `badge-icon tier-${badge.tier}`;
        iconEl.textContent = badge.icon;

        const info = document.createElement('div');
        info.className = 'cosmetic-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'cosmetic-name';
        nameEl.textContent = badge.name;

        const descEl = document.createElement('div');
        descEl.className = 'cosmetic-desc';
        descEl.textContent = badge.description;

        info.append(nameEl, descEl);

        if (badge.rewardLabel) {
          const rewEl = document.createElement('div');
          rewEl.className = 'badge-reward';
          rewEl.textContent = `★ ${badge.rewardLabel}`;
          info.appendChild(rewEl);
        }

        if (!earned) {
          const reqEl = document.createElement('div');
          reqEl.className = 'cosmetic-req';
          reqEl.textContent = prog.label;
          info.appendChild(reqEl);

          const bar = document.createElement('div');
          bar.className = 'cosmetic-progress-bar';
          const fill = document.createElement('div');
          fill.className = 'cosmetic-progress-fill';
          fill.style.width = `${Math.round(prog.ratio * 100)}%`;
          bar.appendChild(fill);
          info.appendChild(bar);
        }

        const status = document.createElement('div');
        status.className = `badge-status ${earned ? 'earned' : 'pending'}`;
        status.textContent = earned ? 'EARNED' : 'LOCKED';

        card.append(iconEl, info, status);
        this.customizeGrid.appendChild(card);
      }
      return;
    }

    if (this.activeCustomizeTab === 'skins') {
      for (const skin of BAT_SKINS) {
        const unlocked = isUnlockSatisfied(skin.unlock, s.save);
        const equipped = s.save.selectedSkinId === skin.id;

        const card = document.createElement('div');
        card.className = `cosmetic-card${equipped ? ' equipped' : ''}${!unlocked ? ' locked' : ''}`;

        const swatch = document.createElement('div');
        swatch.className = 'cosmetic-swatch';
        swatch.style.background = skin.isPrismatic
          ? 'conic-gradient(#38f9d7, #c084fc, #ffd166, #ff4d79, #38f9d7)'
          : `radial-gradient(circle at 35% 30%, ${skin.swatchPrimary}, ${skin.swatchSecondary})`;
        swatch.style.boxShadow = `0 0 14px ${skin.swatchPrimary}88`;

        const info = document.createElement('div');
        info.className = 'cosmetic-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'cosmetic-name';
        nameEl.textContent = skin.name;

        const descEl = document.createElement('div');
        descEl.className = 'cosmetic-desc';
        descEl.textContent = skin.subtitle;

        info.append(nameEl, descEl);

        if (!unlocked) {
          const reqEl = document.createElement('div');
          reqEl.className = 'cosmetic-req';
          reqEl.textContent = formatUnlockRequirement(skin.unlock, s.save);
          info.appendChild(reqEl);

          const prog = getUnlockProgress(skin.unlock, s.save);
          const bar = document.createElement('div');
          bar.className = 'cosmetic-progress-bar';
          const fill = document.createElement('div');
          fill.className = 'cosmetic-progress-fill';
          fill.style.width = `${Math.round(prog.ratio * 100)}%`;
          bar.appendChild(fill);
          info.appendChild(bar);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `cosmetic-action-btn${equipped ? ' equipped' : ''}`;
        if (equipped) {
          btn.textContent = 'EQUIPPED';
          btn.disabled = true;
        } else if (unlocked) {
          btn.textContent = 'EQUIP';
          btn.addEventListener('click', () => {
            this.callbacks.onSelectSkin(skin.id);
            if (this.lastSnapshot) this.populateCustomizeModal(this.lastSnapshot);
          });
        } else {
          btn.textContent = 'LOCKED';
          btn.disabled = true;
        }

        card.append(swatch, info, btn);
        this.customizeGrid.appendChild(card);
      }
      return;
    }

    for (const trail of WING_TRAILS) {
      const unlocked = isUnlockSatisfied(trail.unlock, s.save);
      const equipped = s.save.selectedTrailId === trail.id;

      const card = document.createElement('div');
      card.className = `cosmetic-card${equipped ? ' equipped' : ''}${!unlocked ? ' locked' : ''}`;

      const swatch = document.createElement('div');
      swatch.className = 'cosmetic-swatch';
      swatch.style.background = trail.isPrismatic
        ? 'linear-gradient(135deg, #38f9d7, #c084fc, #ffd166, #ff4d79)'
        : `linear-gradient(135deg, ${trail.swatchPrimary}, ${trail.swatchSecondary})`;
      swatch.style.boxShadow = `0 0 14px ${trail.swatchPrimary}88`;

      const info = document.createElement('div');
      info.className = 'cosmetic-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'cosmetic-name';
      nameEl.textContent = trail.name;

      const descEl = document.createElement('div');
      descEl.className = 'cosmetic-desc';
      descEl.textContent = trail.subtitle;

      info.append(nameEl, descEl);

      if (!unlocked) {
        const reqEl = document.createElement('div');
        reqEl.className = 'cosmetic-req';
        reqEl.textContent = formatUnlockRequirement(trail.unlock, s.save);
        info.appendChild(reqEl);

        const prog = getUnlockProgress(trail.unlock, s.save);
        const bar = document.createElement('div');
        bar.className = 'cosmetic-progress-bar';
        const fill = document.createElement('div');
        fill.className = 'cosmetic-progress-fill';
        fill.style.width = `${Math.round(prog.ratio * 100)}%`;
        bar.appendChild(fill);
        info.appendChild(bar);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cosmetic-action-btn${equipped ? ' equipped' : ''}`;
      if (equipped) {
        btn.textContent = 'EQUIPPED';
        btn.disabled = true;
      } else if (unlocked) {
        btn.textContent = 'EQUIP';
        btn.addEventListener('click', () => {
          this.callbacks.onSelectTrail(trail.id);
          if (this.lastSnapshot) this.populateCustomizeModal(this.lastSnapshot);
        });
      } else {
        btn.textContent = 'LOCKED';
        btn.disabled = true;
      }

      card.append(swatch, info, btn);
      this.customizeGrid.appendChild(card);
    }
  }

  private switchLeaderboardTab(tab: LeaderboardTab): void {
    this.activeLbTab = tab;
    if (this.lastSnapshot) {
      this.populateLeaderboardModal(this.lastSnapshot);
    }
  }

  public applyLocalization(): void {
    const t = getUiStrings();
    this.titleSubtitle.textContent = t.titleSubtitle;
    this.titleControlsMain.textContent = t.controlsMain;
    this.titleControlsWarn.textContent = t.controlsWarn;
    this.hudHint.textContent = t.hudHint;
    this.btnOpenEditor.textContent = t.caveEditor;
    this.btnTitleDailyBoard.textContent = t.leaderboard;
    this.btnClearedBoard.textContent = t.board;
    this.btnClearedEdit.textContent = t.editCave;
    this.btnClearedMenu.textContent = t.menu;
    this.btnGameoverRetry.textContent = t.retry;
    this.btnGameoverBoard.textContent = t.board;
    this.btnGameoverEdit.textContent = t.editCave;
    this.btnGameoverMenu.textContent = t.menu;
    this.gameoverTitle.textContent = t.sonarLost;
    this.pauseTitle.textContent = t.pausedTitle;
    this.pauseSub.textContent = t.pausedSub;
    this.btnClearedDouble.textContent = t.doubleScoreAd;
    this.btnGameoverRevive.textContent = t.reviveAd;
    this.btnGameoverDouble.textContent = t.doubleScoreAd;
    if (this.lastSnapshot) {
      this.updateTitleContent(this.lastSnapshot);
      if (this.lastSnapshot.screen === 'cleared') {
        this.updateClearedContent(this.lastSnapshot);
      } else if (this.lastSnapshot.screen === 'gameover') {
        this.updateGameOverContent(this.lastSnapshot);
      }
    }
  }

  public setAdButtonsBusy(busy: boolean): void {
    const t = getUiStrings();
    const btns = [this.btnClearedDouble, this.btnGameoverRevive, this.btnGameoverDouble];
    for (const btn of btns) {
      btn.disabled = busy;
    }
    this.btnClearedNext.disabled = busy;
    this.btnClearedMenu.disabled = busy;
    this.btnGameoverRetry.disabled = busy;
    this.btnGameoverMenu.disabled = busy;
    if (busy) {
      this.btnClearedDouble.textContent = t.adLoading;
      this.btnGameoverRevive.textContent = t.adLoading;
      this.btnGameoverDouble.textContent = t.adLoading;
    } else {
      this.btnClearedDouble.textContent = t.doubleScoreAd;
      this.btnGameoverRevive.textContent = t.reviveAd;
      this.btnGameoverDouble.textContent = t.doubleScoreAd;
    }
  }

  public syncMuted(muted: boolean): void {
    if (muted === this.lastMuted) return;
    this.lastMuted = muted;
    const lbl = muted ? 'MUTE' : 'SFX';
    this.btnHudMute.textContent = lbl;
    this.btnTitleMute.textContent = lbl;
  }

  public setSystemPaused(paused: boolean): void {
    this.pauseOverlay.classList.toggle('hidden', !paused);
  }

  public showAdFeedback(target: 'cleared' | 'gameover', message: string): void {
    const el = target === 'cleared' ? this.clearedAdNote : this.gameoverAdNote;
    if (!message) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden');
  }

  public sync(s: UIStateSnapshot): void {
    this.lastSnapshot = s;
    this.pauseOverlay.classList.toggle('hidden', !s.systemPaused);
    const screenChanged = s.screen !== this.lastScreen;
    const curCaveKey = `${s.mode}:${s.cave.caveKey ?? s.cave.seed}`;
    const caveChanged = curCaveKey !== this.lastCaveKey;

    if (screenChanged) {
      this.lastScreen = s.screen;
      this.lastResultSig = '';
      this.clearedAdNote.classList.add('hidden');
      this.gameoverAdNote.classList.add('hidden');
      this.hudPlaying.classList.toggle('hidden', s.screen !== 'playing');
      this.titleOverlay.classList.toggle('hidden', s.screen !== 'title');
      this.editorOverlay.classList.toggle('hidden', s.screen !== 'editor');
      this.clearedOverlay.classList.toggle('hidden', s.screen !== 'cleared');
      this.gameoverOverlay.classList.toggle('hidden', s.screen !== 'gameover');
      if (s.screen === 'playing' || s.screen === 'editor') {
        this.dailyModalOverlay.classList.add('hidden');
        this.customizeModalOverlay.classList.add('hidden');
      }

      if (s.screen === 'title') {
        this.updateTitleContent(s);
      } else if (s.screen === 'cleared') {
        this.updateClearedContent(s);
      } else if (s.screen === 'gameover') {
        this.updateGameOverContent(s);
      }
    }

    if (s.screen === 'cleared' || s.screen === 'gameover') {
      const resultSig = `${s.screen}|${s.score}|${s.save.bestScore}|${s.canReviveWithAd ? 1 : 0}|${s.canDoubleScoreWithAd ? 1 : 0}|${s.adInProgress ? 1 : 0}`;
      if (resultSig !== this.lastResultSig) {
        this.lastResultSig = resultSig;
        if (s.screen === 'cleared') {
          this.updateClearedContent(s);
        } else {
          this.updateGameOverContent(s);
        }
      }
    }

    if (s.screen === 'playing' && (screenChanged || caveChanged)) {
      this.lastCaveKey = curCaveKey;
      this.updatePlayingCaveLabel(s);
      this.btnHudEdit.classList.toggle('hidden', s.mode !== 'custom');
      this.lastPulsesLeft = -1;
      this.lastMoths = -1;
      this.lastRelics = -1;
      this.lastPipCount = -1;
    }

    if (s.muted !== this.lastMuted) {
      this.lastMuted = s.muted;
      const lbl = s.muted ? 'MUTE' : 'SFX';
      this.btnHudMute.textContent = lbl;
      this.btnTitleMute.textContent = lbl;
    }

    // Cosmetic unlock celebration toast (visible on both playing & cleared screens)
    if (s.unlockToastTimer > 0 && s.unlockToastText) {
      this.hudUnlockToast.classList.remove('hidden');
      this.hudUnlockToast.classList.toggle('top-toast', s.screen !== 'playing');
      this.hudUnlockToast.textContent = `★ UNLOCKED: ${s.unlockToastText}`;
      this.hudUnlockToast.style.opacity = Math.min(1, s.unlockToastTimer * 1.4).toFixed(2);
    } else {
      this.hudUnlockToast.classList.add('hidden');
    }

    if (s.screen === 'title') {
      const todayBoard = s.save.dailyBoards[s.cave.dailyDate] || [];
      const bestPulse = todayBoard.length > 0 ? todayBoard[0].pulses : -1;
      const streak = getEffectiveDailyStreak(s.save);
      const badgeLen = Array.isArray(s.save.unlockedBadges) ? s.save.unlockedBadges.length : 0;
      const titleSig = `${s.save.highestLevel}|${streak}|${bestPulse}|${s.cave.dailyDate}|${s.save.customCaves.length}|${s.save.totalMoths}|${s.save.dailyCavesCompleted}|${s.save.selectedSkinId}|${s.save.selectedTrailId}|${s.save.selectedAbilityId}|${badgeLen}|${s.save.bestSwarmDistance || 0}`;
      if (titleSig !== this.lastTitleSig) {
        this.lastTitleSig = titleSig;
        this.updateTitleContent(s);
        if (!this.dailyModalOverlay.classList.contains('hidden')) {
          this.populateLeaderboardModal(s);
        }
        if (!this.customizeModalOverlay.classList.contains('hidden')) {
          this.populateCustomizeModal(s);
        }
      }
      return;
    }

    if (s.screen === 'playing') {
      this.syncPlayingHUD(s);
    }
  }

  private updatePlayingCaveLabel(s: UIStateSnapshot): void {
    if (s.mode === 'swarm') {
      const bestDist = Math.max(s.save.bestSwarmDistance || 0, s.swarmDistance);
      this.hudCaveLabel.textContent = `BLIND SWARM • ${s.swarmDistance}M • CP ${s.swarmCheckpoints}${bestDist > 0 ? ` • BEST ${bestDist}M` : ''}`;
    } else if (s.mode === 'daily') {
      const board = s.save.dailyBoards[s.cave.dailyDate] || [];
      const best = board.length > 0 ? ` • BEST ${board[0].pulses}P` : '';
      this.hudCaveLabel.textContent = `DAILY • ${formatShortDate(s.cave.dailyDate)}${best}`;
    } else if (s.mode === 'custom') {
      const board = s.cave.customId ? s.save.customBoards[s.cave.customId] || [] : [];
      const best = board.length > 0 ? ` • BEST ${board[0].pulses}P` : '';
      this.hudCaveLabel.textContent = `${s.cave.customName || 'CUSTOM'}${best}`;
    } else {
      const bestP = s.save.campaignBestPulses[String(s.cave.levelIndex)];
      const best = Number.isFinite(bestP) ? ` • BEST ${bestP}P` : '';
      this.hudCaveLabel.textContent = `CAVE ${String(s.cave.levelIndex).padStart(2, '0')}${best}`;
    }
  }

  private updateTitleContent(s: UIStateSnapshot): void {
    const t = getUiStrings();
    this.btnStartCampaign.textContent =
      s.save.highestLevel > 1
        ? `${t.playCavePrefix} ${String(s.save.highestLevel).padStart(2, '0')}`
        : t.play;
    this.btnStartDaily.textContent = `${t.dailyCave} • ${formatShortDate(s.cave.dailyDate)}`;
    this.btnStartSwarm.textContent =
      (s.save.bestSwarmDistance || 0) > 0
        ? `${t.blindSwarm} • BEST ${s.save.bestSwarmDistance}M`
        : `${t.blindSwarm} • ABYSS`;
    const counts = countUnlockedCosmetics(s.save);
    this.btnOpenCustomize.textContent = `${t.loadout} • ${counts.unlocked}/${counts.total}`;
    const badgeCounts = countUnlockedBadges(s.save);
    this.btnOpenBadges.textContent = `${t.badges} • ${badgeCounts.unlocked}/${badgeCounts.total}`;

    const globalDaily = getGlobalDailyLeaderboard(s.cave.dailyDate, s.save, s.cave.moths.length || 6);
    const streak = getEffectiveDailyStreak(s.save);
    const streakText = `DAILY STREAK: ${streak} ${streak === 1 ? 'DAY' : 'DAYS'}`;
    const bestText = globalDaily.playerBest
      ? `  •  BEST: ${globalDaily.playerBest.pulses}P (GLOBAL #${globalDaily.playerGlobalRank})`
      : `  •  SEED #${formatDailySeedCode(s.cave.dailyDate)}`;
    this.titleStreak.textContent = streakText + bestText;
  }

  private populateLeaderboardModal(s: UIStateSnapshot): void {
    this.lbTabDaily.classList.toggle('active', this.activeLbTab === 'daily');
    this.lbTabCustom.classList.toggle('active', this.activeLbTab === 'custom');
    this.lbTabCampaign.classList.toggle('active', this.activeLbTab === 'campaign');
    this.lbCallsignBar.classList.toggle('hidden', this.activeLbTab !== 'daily');
    this.dailyModalRows.innerHTML = '';

    if (this.activeLbTab === 'daily') {
      const streak = getEffectiveDailyStreak(s.save);
      const seedCode = formatDailySeedCode(s.cave.dailyDate);
      const globalDaily = getGlobalDailyLeaderboard(s.cave.dailyDate, s.save, s.cave.moths.length || 6);

      if (document.activeElement !== this.lbCallsignInput) {
        this.lbCallsignInput.value = s.save.playerTag;
      }

      this.dailyModalTitle.textContent = `DAILY • ${formatShortDate(s.cave.dailyDate)}`;
      const personalSummary = globalDaily.playerBest
        ? `YOUR BEST: ${globalDaily.playerBest.pulses}P (GLOBAL #${globalDaily.playerGlobalRank})`
        : 'NOT CLEARED YET';
      this.dailyModalStreak.textContent = `STREAK: ${streak} ${streak === 1 ? 'DAY' : 'DAYS'}  •  ${personalSummary}`;
      this.dailyModalBoardTitle.textContent = `GLOBAL FEWEST PULSES  •  SEED #${seedCode}`;
      this.btnDailyModalFly.textContent = 'FLY DAILY';

      this.renderGlobalBoardRows(this.dailyModalRows, globalDaily.entries, 8);
      return;
    }

    if (this.activeLbTab === 'custom') {
      this.dailyModalTitle.textContent = 'CUSTOM CAVERNS';
      this.dailyModalStreak.textContent = `${s.save.customCaves.length} SAVED CUSTOM ${s.save.customCaves.length === 1 ? 'CAVE' : 'CAVES'}`;
      this.dailyModalBoardTitle.textContent = 'FEWEST PULSES BY CUSTOM CAVE';
      this.btnDailyModalFly.textContent = 'CAVE EDITOR';

      if (s.save.customCaves.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'daily-board-row';
        empty.textContent = 'NO SAVED CUSTOM CAVES — OPEN THE CAVE EDITOR TO BUILD ONE!';
        this.dailyModalRows.appendChild(empty);
        return;
      }

      for (const bp of s.save.customCaves) {
        const board = s.save.customBoards[bp.id] || [];
        const bestText =
          board.length > 0
            ? `BEST: ${board[0].pulses}P • ✦ ${board[0].moths}/${board[0].totalMoths} • ${board[0].timeSec.toFixed(1)}s`
            : 'NO CLEARS YET';
        const row = document.createElement('div');
        row.className = 'lb-custom-row';

        const info = document.createElement('div');
        const nameEl = document.createElement('div');
        nameEl.className = 'ed-saved-name';
        nameEl.textContent = bp.name;
        const metaEl = document.createElement('div');
        metaEl.className = 'ed-saved-meta';
        metaEl.textContent = bestText;
        info.append(nameEl, metaEl);

        const actions = document.createElement('div');
        actions.className = 'ed-saved-actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'ed-mini-btn';
        editBtn.textContent = 'EDIT';
        editBtn.addEventListener('click', () => {
          this.dailyModalOverlay.classList.add('hidden');
          this.callbacks.onEditCustomCave(bp);
        });

        const flyBtn = document.createElement('button');
        flyBtn.type = 'button';
        flyBtn.className = 'ed-mini-btn primary';
        flyBtn.textContent = 'FLY';
        flyBtn.addEventListener('click', () => {
          this.dailyModalOverlay.classList.add('hidden');
          this.callbacks.onPlayCustomCave(bp);
        });

        actions.append(editBtn, flyBtn);
        row.append(info, actions);
        this.dailyModalRows.appendChild(row);
      }
      return;
    }

    // Campaign fewest-pulses records
    this.dailyModalTitle.textContent = 'CAMPAIGN RECORDS';
    this.dailyModalStreak.textContent = `HIGHEST CAVE REACHED: CAVE ${String(s.save.highestLevel).padStart(2, '0')} • ✦ ${s.save.totalMoths} MOTHS`;
    this.dailyModalBoardTitle.textContent = 'FEWEST PULSES PER CAVE';
    this.btnDailyModalFly.textContent = 'PLAY CAMPAIGN';

    const levels = Object.keys(s.save.campaignBestPulses)
      .map((k) => parseInt(k, 10))
      .filter((n) => Number.isFinite(n) && n >= 1)
      .sort((a, b) => a - b);

    if (levels.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'daily-board-row';
      empty.textContent = 'CLEAR CAVE 01 TO RECORD YOUR FEWEST-PULSES SCORE!';
      this.dailyModalRows.appendChild(empty);
      return;
    }

    levels.forEach((lvl, idx) => {
      const bestP = s.save.campaignBestPulses[String(lvl)];
      const div = document.createElement('div');
      div.className = idx === 0 ? 'daily-board-row top' : 'daily-board-row';
      div.textContent = `CAVE ${String(lvl).padStart(2, '0')}   •   BEST: ${String(bestP).padStart(2, ' ')} PULSES`;
      this.dailyModalRows.appendChild(div);
    });
  }

  private renderGlobalBoardRows(
    container: HTMLElement,
    entries: GlobalLeaderboardEntry[],
    maxRows: number
  ): void {
    container.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'lb-row lb-head';
    head.innerHTML =
      '<span>RNK</span><span>PILOT</span><span class="lb-col-num">PULSES</span><span class="lb-col-num">MOTHS</span><span class="lb-col-num">TIME</span>';
    container.appendChild(head);

    const visible = entries.slice(0, maxRows);
    const playerEntry = entries.find((e) => e.isPlayer);
    if (playerEntry && !visible.some((e) => e.isPlayer)) {
      visible[visible.length - 1] = playerEntry;
    }

    visible.forEach((entry) => {
      const row = document.createElement('div');
      let cls = 'lb-row';
      if (entry.rank === 1) cls += ' top';
      if (entry.isPlayer) cls += ' player-row';
      row.className = cls;

      const rnk = document.createElement('span');
      rnk.textContent = `#${entry.rank}`;

      const tag = document.createElement('span');
      tag.className = 'lb-tag';
      tag.textContent = entry.isPlayer ? `${entry.tag} ★` : entry.tag;

      const pulses = document.createElement('span');
      pulses.className = 'lb-col-num';
      pulses.textContent = `${entry.pulses}P`;

      const moths = document.createElement('span');
      moths.className = 'lb-col-num';
      moths.textContent = `✦${entry.moths}/${entry.totalMoths}`;

      const time = document.createElement('span');
      time.className = 'lb-col-num';
      time.textContent = `${entry.timeSec.toFixed(1)}s`;

      row.append(rnk, tag, pulses, moths, time);
      container.appendChild(row);
    });
  }

  private renderBoardRows(container: HTMLElement, board: DailyLeaderboardEntry[]): void {
    container.innerHTML = '';
    board.slice(0, 5).forEach((entry, idx) => {
      const div = document.createElement('div');
      div.className = idx === 0 ? 'daily-board-row top' : 'daily-board-row';
      div.textContent = `#${idx + 1}   ${String(entry.pulses).padStart(2, ' ')} PULSES   •   ✦ ${entry.moths}/${entry.totalMoths}   •   ${entry.timeSec.toFixed(1)}s`;
      container.appendChild(div);
    });
  }

  private updateClearedContent(s: UIStateSnapshot): void {
    const t = getUiStrings();
    this.btnClearedEdit.classList.toggle('hidden', s.mode !== 'custom');
    this.btnClearedBoard.classList.toggle('hidden', s.mode !== 'daily');
    this.btnClearedDouble.classList.toggle('hidden', !s.canDoubleScoreWithAd);

    if (s.mode === 'daily') {
      this.clearedTitle.textContent = 'DAILY CAVE CLEARED';
      this.btnClearedNext.textContent = t.runAgain;
      const globalDaily = getGlobalDailyLeaderboard(s.cave.dailyDate, s.save, s.cave.moths.length || 6);
      const rankBadge = s.lastRunIsBest
        ? `  ★ NEW PB • GLOBAL #${globalDaily.playerGlobalRank}`
        : globalDaily.playerGlobalRank > 0
          ? `  •  GLOBAL #${globalDaily.playerGlobalRank}`
          : '';
      this.clearedSub.textContent = `DAILY STREAK: ${s.save.dailyStreak} ${s.save.dailyStreak === 1 ? 'DAY' : 'DAYS'}${rankBadge}`;
      this.clearedSub.style.color = '#ffd166';
      this.dailyBoardBox.classList.remove('hidden');
      this.dailyBoardTitle.textContent = `GLOBAL DAILY — FEWEST PULSES (${formatShortDate(s.cave.dailyDate)} • #${formatDailySeedCode(s.cave.dailyDate)})`;
      this.renderGlobalBoardRows(this.dailyBoardRows, globalDaily.entries, 5);
    } else if (s.mode === 'custom') {
      this.clearedTitle.textContent = `${s.cave.customName || 'CUSTOM CAVE'} CLEARED`;
      this.btnClearedNext.textContent = t.runAgain;
      this.clearedSub.textContent = s.lastRunIsBest
        ? '★ NEW #1 FEWEST-PULSES RECORD ON THIS CAVERN!'
        : s.lastRunRank > 0
          ? `RANK #${s.lastRunRank} — Try shaving off another sonar pulse!`
          : 'Try shaving off another sonar pulse!';
      this.clearedSub.style.color = s.lastRunIsBest ? '#ffd166' : '#8ceae0';
      const board: DailyLeaderboardEntry[] = s.cave.customId
        ? s.save.customBoards[s.cave.customId] || []
        : [];
      if (board.length > 0) {
        this.dailyBoardBox.classList.remove('hidden');
        this.dailyBoardTitle.textContent = 'CUSTOM CAVERN — FEWEST PULSES';
        this.renderBoardRows(this.dailyBoardRows, board);
      } else {
        this.dailyBoardBox.classList.add('hidden');
      }
    } else {
      this.clearedTitle.textContent = `CAVE ${String(s.cave.levelIndex).padStart(2, '0')} CLEARED`;
      this.btnClearedNext.textContent = t.nextCave;
      const bestP = s.save.campaignBestPulses[String(s.cave.levelIndex)];
      const bestStr = Number.isFinite(bestP) ? `BEST: ${bestP} PULSES` : '';
      this.clearedSub.textContent = s.lastRunIsBest
        ? `${bestStr}  ★ NEW FEWEST-PULSES RECORD!`
        : `${bestStr}  •  Deeper caverns grow twistier with more sound-shadows.`;
      this.clearedSub.style.color = s.lastRunIsBest ? '#ffd166' : '#8ceae0';
      this.dailyBoardBox.classList.add('hidden');
    }

    const relicPart =
      s.cave.relics.length > 0
        ? `   •   RELICS: ${s.relicsCollected}/${s.cave.relics.length}`
        : '';
    const bestScore = Math.max(s.save.bestScore || 0, s.score);
    this.clearedStats.textContent = `PULSES: ${s.pulsesUsed}   •   MOTHS: ${s.mothsCollected}/${s.cave.moths.length}${relicPart}   •   ${s.elapsedSec.toFixed(1)}s   •   SCORE: ${formatLocaleInt(s.score)} (${t.bestScoreLabel}: ${formatLocaleInt(bestScore)})`;
  }

  private updateGameOverContent(s: UIStateSnapshot): void {
    const t = getUiStrings();
    this.btnGameoverEdit.classList.toggle('hidden', s.mode !== 'custom');
    this.btnGameoverBoard.classList.toggle('hidden', s.mode !== 'daily');
    this.btnGameoverRevive.classList.toggle('hidden', !s.canReviveWithAd);
    this.btnGameoverDouble.classList.toggle('hidden', !s.canDoubleScoreWithAd);
    this.gameoverTitle.textContent = t.sonarLost;
    this.gameoverReason.textContent = s.failReason || 'CAVE IMPACT';
    const bestScore = Math.max(s.save.bestScore || 0, s.score);
    if (s.mode === 'swarm') {
      const pbTag = s.lastRunIsBest ? '  ★ NEW RECORD!' : '';
      this.gameoverStats.textContent = `DEPTH: ${s.swarmDistance}M (CP ${s.swarmCheckpoints})  •  MOTHS: ${s.mothsCollected}  •  SCORE: ${formatLocaleInt(s.score)}${pbTag}  •  ${t.bestScoreLabel}: ${formatLocaleInt(bestScore)}`;
    } else {
      this.gameoverStats.textContent = `PULSES USED: ${s.pulsesUsed}   •   MOTHS: ${s.mothsCollected}/${s.cave.moths.length}   •   SCORE: ${formatLocaleInt(s.score)}`;
    }
  }

  private syncPlayingHUD(s: UIStateSnapshot): void {
    if (s.mode === 'swarm') {
      this.updatePlayingCaveLabel(s);
    }

    const budget = s.cave.pulseBudget;
    const maxPips = Math.min(14, budget);
    if (maxPips !== this.lastPipCount || s.pulsesLeft !== this.lastPulsesLeft) {
      this.lastPipCount = maxPips;
      this.lastPulsesLeft = s.pulsesLeft;

      this.hudPulseCount.textContent = `PULSES ${s.pulsesLeft}/${budget}`;
      const isLow = s.pulsesLeft <= 2;
      this.hudPulseCount.classList.toggle('low', isLow);

      const filledCount = Math.ceil((s.pulsesLeft / budget) * maxPips);
      if (this.hudPips.childElementCount !== maxPips) {
        this.hudPips.innerHTML = '';
        for (let i = 0; i < maxPips; i++) {
          const pip = document.createElement('div');
          pip.className = 'hud-pip';
          this.hudPips.appendChild(pip);
        }
      }
      for (let i = 0; i < maxPips; i++) {
        const el = this.hudPips.children[i] as HTMLElement;
        el.classList.toggle('filled', i < filledCount);
        el.classList.toggle('low', isLow && i < filledCount);
      }

      this.pulseBtn.classList.toggle('empty', s.pulsesLeft <= 0);
    }

    if (s.mode === 'swarm') {
      const compact = window.innerWidth < 560;
      this.hudMothText.textContent = compact
        ? `${s.mothsCollected} • ${s.score}`
        : `MOTHS ${s.mothsCollected} • ${s.score} PTS`;
    } else if (s.mothsCollected !== this.lastMoths) {
      this.lastMoths = s.mothsCollected;
      const compact = window.innerWidth < 560;
      this.hudMothText.textContent = compact
        ? `${s.mothsCollected}/${s.cave.moths.length}`
        : `MOTHS ${s.mothsCollected}/${s.cave.moths.length}`;
    }

    const totalRelics = s.cave.relics.length;
    this.hudRelicPanel.classList.toggle('hidden', totalRelics === 0);
    if (totalRelics > 0 && s.relicsCollected !== this.lastRelics) {
      this.lastRelics = s.relicsCollected;
      const compact = window.innerWidth < 560;
      this.hudRelicText.textContent = compact
        ? `${s.relicsCollected}/${totalRelics}`
        : `RELICS ${s.relicsCollected}/${totalRelics}`;
    }

    // Crystal sonar recharge toast & pulse panel highlight
    const showRecharge = s.rechargeFlashTimer > 0;
    this.hudPulsePanel.classList.toggle('recharged', s.rechargeFlashTimer > 1.2);
    if (showRecharge) {
      this.hudRechargeToast.classList.remove('hidden');
      this.hudRechargeToast.textContent =
        s.lastPulsesRestored > 0
          ? `◆ +${s.lastPulsesRestored} SONAR RECHARGED`
          : '◆ TUNNEL ILLUMINATED';
      this.hudRechargeToast.style.opacity = Math.min(1, s.rechargeFlashTimer * 1.4).toFixed(2);
    } else {
      this.hudRechargeToast.classList.add('hidden');
    }

    // Charge state feedback
    const loudness = 0.35 + s.chargeRatio * 0.65;
    const isLoud = s.isCharging && loudness >= 0.62;
    this.pulseBtn.classList.toggle('charging', s.isCharging && !s.sonarScrambled);
    this.pulseBtn.classList.toggle('loud', isLoud || s.sonarScrambled);
    this.pulseBtnSub.textContent = s.sonarScrambled
      ? 'JAMMED'
      : s.isCharging
        ? 'RELEASE'
        : 'HOLD';

    // Boss / Relic / Puzzle Door / Blind Swarm / Sonar Scramble banner takes priority when active
    const showBossBanner = s.sonarScrambled || (s.bossBannerTimer > 0 && Boolean(s.bossBannerText));
    this.bossBanner.classList.toggle('hidden', !showBossBanner);
    if (showBossBanner) {
      const txt = s.sonarScrambled ? 'SONAR SCRAMBLED • RECOVERING...' : s.bossBannerText;
      this.bossBanner.textContent = txt;
      this.bossBanner.classList.toggle(
        'pacified',
        !s.sonarScrambled &&
          (txt.includes('PACIFIED') ||
            txt.includes('CLEARED') ||
            txt.includes('RELIC') ||
            txt.includes('UNLOCKED') ||
            txt.includes('ECHO DOOR') ||
            txt.includes('PHANTOM DECOY') ||
            txt.includes('PHRASE') ||
            txt.includes('BLIND SWARM') ||
            txt.includes('CHECKPOINT') ||
            txt.includes('COUNTER STUN'))
      );
      this.bossBanner.style.opacity = s.sonarScrambled
        ? '1'
        : Math.min(1, s.bossBannerTimer * 1.4).toFixed(2);
    }

    this.chargeBanner.classList.toggle('hidden', !isLoud || showBossBanner);

    // Hum & Spectral Ghost Bat feedback (avoid overlapping chargeBanner or bossBanner)
    this.humBtn.classList.toggle('active', s.isHumming);
    this.humBtnSub.textContent = s.isHumming ? 'GUIDING' : 'HOLD';
    const showHumBanner = s.isHumming && !isLoud && !showBossBanner;
    this.humBanner.classList.toggle('hidden', !showHumBanner);
    if (showHumBanner) {
      const mothsLeft = s.cave.moths.length - s.mothsCollected;
      this.humBanner.textContent =
        mothsLeft > 0
          ? 'SPECTRAL GUIDES • LEADING TO HIDDEN MOTH'
          : 'ALL MOTHS FOUND • GUIDING TO EXIT';
    }

    // Active Echolocation Ability HUD button & cooldown indicator
    const equippedAb = getEcholocationAbility(s.save.selectedAbilityId);
    if (equippedAb) {
      this.abilityBtn.classList.remove('hidden');
      const cooling = s.abilityCooldown > 0.05;
      this.abilityBtn.classList.toggle('cooling', cooling);
      this.abilityBtnTitle.textContent = equippedAb.shortName;
      this.abilityBtnSub.textContent = cooling ? `${s.abilityCooldown.toFixed(1)}S` : 'Q / E';
      const readyFrac =
        s.abilityMaxCooldown > 0
          ? Math.max(0, Math.min(1, 1 - s.abilityCooldown / s.abilityMaxCooldown))
          : 1;
      this.abilityBtnFill.style.height = `${Math.round(readyFrac * 100)}%`;
      this.abilityBtn.style.borderColor = cooling ? '' : equippedAb.swatchPrimary;
    } else {
      this.abilityBtn.classList.add('hidden');
    }

    // Contextual Ancient Echo Puzzle Door Song Bar
    const nearDoor = s.nearPuzzleDoor && s.nearPuzzleDoor.state === 'locked' ? s.nearPuzzleDoor : null;
    this.puzzleSongBar.classList.toggle('hidden', !nearDoor);
    if (nearDoor) {
      const isErr = nearDoor.errorFlashTimer > 0;
      this.puzzleSongBar.classList.toggle('error', isErr);
      const phaseNum = nearDoor.phaseIndex + 1;
      const totalPhases = nearDoor.phrases.length;
      const sig = `${nearDoor.id}|${phaseNum}|${nearDoor.inputProgress}|${nearDoor.chimeActiveIndex}|${isErr ? 1 : 0}`;
      if (sig !== this.lastPuzzleSig) {
        this.lastPuzzleSig = sig;
        const motifTag = nearDoor.motifLabel ? ` • ${nearDoor.motifLabel}` : '';
        this.puzzleSongTitle.textContent = `ECHO DOOR • ${phaseNum}/${totalPhases} • ${nearDoor.scaleLabel}${motifTag}`;
        this.puzzleGlyphRow.innerHTML = '';
        for (let k = 0; k < nearDoor.sequence.length; k++) {
          const note = nearDoor.sequence[k];
          const g = document.createElement('div');
          let cls = `puzzle-glyph pitch-${note}`;
          if (isErr) {
            cls += ' error';
          } else if (nearDoor.chimeActiveIndex === k) {
            cls += ' chiming';
          } else if (k < nearDoor.inputProgress) {
            cls += ' matched';
          }
          g.className = cls;
          this.puzzleGlyphRow.appendChild(g);
        }
      }
    } else {
      this.lastPuzzleSig = '';
    }

    // Subtle control hint fade (hide when puzzle song bar is open so bottom stays clean)
    if (s.elapsedSec < 7.5 && !nearDoor) {
      const alpha = Math.min(1, (7.5 - s.elapsedSec) / 1.5);
      this.hudHint.style.opacity = alpha.toFixed(2);
      this.hudHint.classList.remove('hidden');
    } else {
      this.hudHint.classList.add('hidden');
    }
  }
}
