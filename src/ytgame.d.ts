declare namespace ytgame {
  export const enum SdkErrorType {
    API_UNAVAILABLE = 'API_UNAVAILABLE',
    INVALID_PARAMS = 'INVALID_PARAMS',
    SIZE_LIMIT_EXCEEDED = 'SIZE_LIMIT_EXCEEDED',
    UNKNOWN = 'UNKNOWN',
  }

  export class SdkError extends Error {
    errorType: SdkErrorType;
  }

  export const IN_PLAYABLES_ENV: boolean;
  export const SDK_VERSION: string;

  export namespace ads {
    export function requestInterstitialAd(): Promise<void>;
    export function requestRewardedAd(rewardId: string): Promise<boolean>;
  }

  export namespace engagement {
    export const enum ContentType {
      PLAYABLE = 'PLAYABLE',
      VIDEO = 'VIDEO',
    }

    export interface Content {
      id: string;
      contentType?: ContentType;
    }

    export interface Score {
      value: number;
    }

    export function openYTContent(content: Content): Promise<void>;
    export function sendScore(score: Score): Promise<void>;
  }

  export namespace game {
    export function firstFrameReady(): void;
    export function gameReady(): void;
    export function loadData(): Promise<string>;
    export function saveData(data: string): Promise<void>;
  }

  export namespace health {
    export function logError(): void;
    export function logWarning(): void;
  }

  export namespace system {
    export function getLanguage(): Promise<string>;
    export function isAudioEnabled(): boolean;
    export function onAudioEnabledChange(callback: (isAudioEnabled: boolean) => void): () => void;
    export function onPause(callback: () => void): () => void;
    export function onResume(callback: () => void): () => void;
  }
}
