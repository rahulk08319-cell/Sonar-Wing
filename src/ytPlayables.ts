/**
 * YouTube Playables SDK integration bridge for Sonar Wing 3D.
 * Safely wraps all required and recommended ytgame v1 APIs without ever
 * overriding the global ytgame namespace.
 */

export const MAX_YT_SAVE_BYTES = 3 * 1024 * 1024; // 3 MiB hard limit for ytgame.game.saveData

export const REWARD_IDS = {
  REVIVE_RUN: 'sonar-wing-revive-pulses-v1',
  DOUBLE_SCORE: 'sonar-wing-double-score-v1',
} as const;

type WellFormedString = string & {
  isWellFormed?: () => boolean;
  toWellFormed?: () => string;
};

/**
 * Ensures serialized save payloads are well-formed UTF-16 per ytgame.game.saveData requirements.
 */
export function ensureWellFormedUtf16(input: string): string {
  const s = input as WellFormedString;
  if (typeof s.isWellFormed === 'function') {
    if (s.isWellFormed()) return input;
    if (typeof s.toWellFormed === 'function') {
      return s.toWellFormed();
    }
  }
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += input[i] + input[i + 1];
        i++;
      } else {
        out += '\uFFFD';
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      out += '\uFFFD';
    } else {
      out += input[i];
    }
  }
  return out;
}

export function getUtf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return str.length * 2;
}

export function isSaveWithinSizeLimit(str: string): boolean {
  // Enforce <= 3 MiB under both UTF-8 and UTF-16 measurements
  return getUtf8ByteLength(str) <= MAX_YT_SAVE_BYTES && str.length * 2 <= MAX_YT_SAVE_BYTES;
}

class YouTubePlayablesBridge {
  private firstFrameSent = false;
  private gameReadySent = false;
  private healthHooksInstalled = false;
  private errorReportCount = 0;
  private lastErrorReportMs = 0;
  private warnReportCount = 0;
  private lastWarnReportMs = 0;
  private lastSentScore = -1;
  private lastInterstitialMs = 0;
  private loadDataSettled = false;
  private activeLoadPromise: Promise<string | null> | null = null;

  private getSdk(): typeof ytgame | undefined {
    return typeof ytgame !== 'undefined' ? ytgame : undefined;
  }

  public isSdkPresent(): boolean {
    return this.getSdk() !== undefined;
  }

  public isInPlayablesEnv(): boolean {
    const sdk = this.getSdk();
    return Boolean(sdk && sdk.IN_PLAYABLES_ENV);
  }

  public getSdkVersion(): string {
    const sdk = this.getSdk();
    return sdk && typeof sdk.SDK_VERSION === 'string' ? sdk.SDK_VERSION : 'local-stub';
  }

  public installHealthHooks(): void {
    if (this.healthHooksInstalled || typeof window === 'undefined') return;
    this.healthHooksInstalled = true;

    window.addEventListener('error', () => {
      this.logError();
    });
    window.addEventListener('unhandledrejection', () => {
      this.logWarning();
    });
  }

  public notifyFirstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    const sdk = this.getSdk();
    if (!sdk?.game?.firstFrameReady) return;
    try {
      sdk.game.firstFrameReady();
    } catch {
      this.logWarning();
    }
  }

  public notifyGameReady(): void {
    if (this.gameReadySent) return;
    if (!this.firstFrameSent) {
      this.notifyFirstFrameReady();
    }
    this.gameReadySent = true;
    const sdk = this.getSdk();
    if (!sdk?.game?.gameReady) return;
    try {
      sdk.game.gameReady();
    } catch {
      this.logWarning();
    }
  }

  public isAudioEnabled(): boolean {
    const sdk = this.getSdk();
    if (!sdk?.system?.isAudioEnabled) return true;
    try {
      return Boolean(sdk.system.isAudioEnabled());
    } catch {
      this.logWarning();
      return true;
    }
  }

  public onAudioEnabledChange(callback: (isAudioEnabled: boolean) => void): () => void {
    const sdk = this.getSdk();
    if (!sdk?.system?.onAudioEnabledChange) return () => {};
    try {
      return sdk.system.onAudioEnabledChange((enabled: boolean) => {
        callback(Boolean(enabled));
      });
    } catch {
      this.logWarning();
      return () => {};
    }
  }

  public onPause(callback: () => void): () => void {
    const sdk = this.getSdk();
    if (!sdk?.system?.onPause) return () => {};
    try {
      return sdk.system.onPause(() => {
        callback();
      });
    } catch {
      this.logWarning();
      return () => {};
    }
  }

  public onResume(callback: () => void): () => void {
    const sdk = this.getSdk();
    if (!sdk?.system?.onResume) return () => {};
    try {
      return sdk.system.onResume(() => {
        callback();
      });
    } catch {
      this.logWarning();
      return () => {};
    }
  }

  /**
   * Retrieves the user's BCP-47 language tag from YouTube settings (never navigator.language).
   * Must not be stored in cloud save.
   */
  public async getLanguage(timeoutMs = 1500): Promise<string> {
    const sdk = this.getSdk();
    if (!sdk?.system?.getLanguage) return 'en';
    try {
      const tag = await Promise.race([
        sdk.system.getLanguage(),
        new Promise<string>((resolve) => setTimeout(() => resolve('en'), timeoutMs)),
      ]);
      if (typeof tag === 'string' && tag.trim().length > 0) {
        return tag.trim();
      }
    } catch {
      this.logWarning();
    }
    return 'en';
  }

  public async loadData(timeoutMs = 3500): Promise<string | null> {
    const sdk = this.getSdk();
    if (!sdk?.IN_PLAYABLES_ENV || !sdk.game?.loadData) {
      this.loadDataSettled = true;
      return null;
    }
    if (this.activeLoadPromise) {
      return this.activeLoadPromise;
    }
    this.activeLoadPromise = (async () => {
      try {
        const raw = await Promise.race([
          sdk.game.loadData(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
        ]);
        if (typeof raw === 'string' && raw.trim().length > 0) {
          return raw;
        }
      } catch {
        this.logWarning();
      } finally {
        this.loadDataSettled = true;
      }
      return null;
    })();
    return this.activeLoadPromise;
  }

  public async saveData(serialized: string): Promise<boolean> {
    const sdk = this.getSdk();
    if (!sdk?.IN_PLAYABLES_ENV || !sdk.game?.saveData) return false;
    if (!this.loadDataSettled) {
      await this.loadData();
    }
    try {
      const wellFormed = ensureWellFormedUtf16(serialized);
      if (!isSaveWithinSizeLimit(wellFormed)) {
        this.logWarning();
        return false;
      }
      await sdk.game.saveData(wellFormed);
      return true;
    } catch {
      this.logWarning();
      return false;
    }
  }

  /**
   * Sends a single consistent integer score (0..Number.MAX_SAFE_INTEGER) to YouTube.
   */
  public async sendScore(rawScore: number): Promise<boolean> {
    const sdk = this.getSdk();
    if (!sdk?.engagement?.sendScore) return false;
    const cleanScore = Number.isFinite(rawScore)
      ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(rawScore)))
      : 0;
    if (cleanScore <= 0) return false;
    if (cleanScore === this.lastSentScore) return true;
    try {
      await sdk.engagement.sendScore({ value: cleanScore });
      this.lastSentScore = cleanScore;
      return true;
    } catch {
      this.logWarning();
      return false;
    }
  }

  public async openYTContent(
    id: string,
    contentType: 'VIDEO' | 'PLAYABLE' = 'VIDEO'
  ): Promise<boolean> {
    const sdk = this.getSdk();
    const trimmed = id.trim();
    if (!trimmed || !sdk?.engagement?.openYTContent) return false;
    try {
      const engagementObj = sdk.engagement as unknown as {
        ContentType?: { PLAYABLE?: ytgame.engagement.ContentType; VIDEO?: ytgame.engagement.ContentType };
      };
      const resolvedType = (
        contentType === 'PLAYABLE'
          ? (engagementObj.ContentType?.PLAYABLE ?? 'PLAYABLE')
          : (engagementObj.ContentType?.VIDEO ?? 'VIDEO')
      ) as ytgame.engagement.ContentType;
      await sdk.engagement.openYTContent({
        id: trimmed,
        contentType: resolvedType,
      });
      return true;
    } catch {
      this.logWarning();
      return false;
    }
  }

  public canRequestInterstitial(cooldownMs = 75_000): boolean {
    if (!this.isInPlayablesEnv()) return false;
    const now = Date.now();
    return this.lastInterstitialMs === 0 || now - this.lastInterstitialMs >= cooldownMs;
  }

  public async requestInterstitialAd(timeoutMs = 15_000): Promise<boolean> {
    const sdk = this.getSdk();
    if (!sdk?.ads?.requestInterstitialAd) return false;
    this.lastInterstitialMs = Date.now();
    try {
      await Promise.race([
        sdk.ads.requestInterstitialAd(),
        new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
      ]);
      return true;
    } catch {
      this.logWarning();
      return false;
    }
  }

  public async requestRewardedAd(rewardId: string, timeoutMs = 60_000): Promise<boolean> {
    const sdk = this.getSdk();
    const cleanId = rewardId.trim();
    if (!cleanId || !sdk?.ads?.requestRewardedAd) return false;
    try {
      const earned = await Promise.race([
        sdk.ads.requestRewardedAd(cleanId),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs)),
      ]);
      return Boolean(earned);
    } catch {
      this.logWarning();
      return false;
    }
  }

  public logError(): void {
    const now = Date.now();
    if (now - this.lastErrorReportMs < 3000 && this.errorReportCount >= 3) return;
    if (now - this.lastErrorReportMs >= 3000) {
      this.errorReportCount = 0;
      this.lastErrorReportMs = now;
    }
    this.errorReportCount++;
    const sdk = this.getSdk();
    if (!sdk?.health?.logError) return;
    try {
      sdk.health.logError();
    } catch {
      // Best-effort health reporting
    }
  }

  public logWarning(): void {
    const now = Date.now();
    if (now - this.lastWarnReportMs < 3000 && this.warnReportCount >= 4) return;
    if (now - this.lastWarnReportMs >= 3000) {
      this.warnReportCount = 0;
      this.lastWarnReportMs = now;
    }
    this.warnReportCount++;
    const sdk = this.getSdk();
    if (!sdk?.health?.logWarning) return;
    try {
      sdk.health.logWarning();
    } catch {
      // Best-effort health reporting
    }
  }
}

export const ytPlayables = new YouTubePlayablesBridge();
