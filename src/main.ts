import { SonarWingGame } from './game';
import { setActiveLocale } from './i18n';
import { loadSaveData } from './platform';
import { loadAssets3D } from './renderer3D';
import { ytPlayables } from './ytPlayables';

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

async function boot(): Promise<void> {
  ytPlayables.installHealthHooks();

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Missing #game-canvas element');
  }

  // Wait for first visual frame paint and notify YouTube before loading heavy assets
  await nextAnimationFrame();
  ytPlayables.notifyFirstFrameReady();

  // Load fonts, 3D models/textures, cloud/local save data, and YouTube locale in parallel
  const [, assets, initialSave, languageTag] = await Promise.all([
    document.fonts ? document.fonts.ready.catch(() => {}) : Promise.resolve(),
    loadAssets3D(),
    loadSaveData().catch(() => {
      ytPlayables.logWarning();
      return undefined;
    }),
    ytPlayables.getLanguage(),
  ]);

  setActiveLocale(languageTag);

  const game = new SonarWingGame(canvas, assets, initialSave);

  // Wait until the live 3D title frame has rendered, hide splash, then mark gameReady
  await nextAnimationFrame();
  const splash = document.getElementById('boot-splash');
  if (splash) {
    splash.classList.add('hidden');
  }
  game.applyLocalization();
  ytPlayables.notifyGameReady();
}

boot().catch((err) => {
  console.error('Sonar Wing 3D boot error:', err);
  ytPlayables.logError();
  const splashSub = document.querySelector('#boot-splash .boot-splash-sub');
  if (splashSub) {
    splashSub.textContent = 'FAILED TO INITIALIZE 3D CAVERN';
  }
});
