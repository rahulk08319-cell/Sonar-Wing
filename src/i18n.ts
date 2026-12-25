/**
 * Lightweight in-memory locale helper driven exclusively by ytgame.system.getLanguage().
 * Never reads navigator.language and never persists language into cloud save.
 */

export interface LocalizedStrings {
  play: string;
  playCavePrefix: string;
  titleSubtitle: string;
  controlsMain: string;
  controlsWarn: string;
  hudHint: string;
  dailyCave: string;
  blindSwarm: string;
  loadout: string;
  badges: string;
  caveEditor: string;
  leaderboard: string;
  retry: string;
  nextCave: string;
  runAgain: string;
  menu: string;
  editCave: string;
  board: string;
  pausedTitle: string;
  pausedSub: string;
  resume: string;
  reviveAd: string;
  doubleScoreAd: string;
  adLoading: string;
  adUnavailable: string;
  reviveApplied: string;
  doubleScoreApplied: string;
  sonarLost: string;
  bestScoreLabel: string;
}

const EN_STRINGS: LocalizedStrings = {
  play: 'PLAY',
  playCavePrefix: 'PLAY CAVE',
  titleSubtitle: 'NAVIGATE THE PITCH-BLACK CAVERNS BY SOUND',
  controlsMain: 'DRAG / WASD: STEER • SPACE: PING • Q/E: ABILITY • H: HUM',
  controlsWarn: 'LOUD PULSES REACH FARTHER — BUT WAKE SLEEPING OWLS',
  hudHint: 'DRAG OR WASD: FLY • SPACE: PING • Q/E: ABILITY • H/SHIFT: HUM',
  dailyCave: 'DAILY CAVE',
  blindSwarm: 'BLIND SWARM',
  loadout: 'LOADOUT',
  badges: 'BADGES',
  caveEditor: 'CAVE EDITOR',
  leaderboard: 'LEADERBOARD',
  retry: 'RETRY',
  nextCave: 'NEXT CAVE',
  runAgain: 'RUN AGAIN',
  menu: 'MENU',
  editCave: 'EDIT CAVE',
  board: 'BOARD',
  pausedTitle: 'PAUSED',
  pausedSub: 'CAVERN FLIGHT SUSPENDED',
  resume: 'RESUME',
  reviveAd: 'REVIVE (+4 PULSES)',
  doubleScoreAd: '2X SCORE BONUS',
  adLoading: 'LOADING AD...',
  adUnavailable: 'AD UNAVAILABLE RIGHT NOW',
  reviveApplied: 'SECOND WIND • +4 SONAR PULSES!',
  doubleScoreApplied: '2X SCORE BONUS APPLIED!',
  sonarLost: 'SONAR LOST',
  bestScoreLabel: 'BEST SCORE',
};

const LOCALE_OVERRIDES: Record<string, Partial<LocalizedStrings>> = {
  es: {
    play: 'JUGAR',
    playCavePrefix: 'JUGAR CUEVA',
    titleSubtitle: 'NAVEGA POR CAVERNAS OSCURAS USANDO EL SONIDO',
    controlsMain: 'ARRASTRAR / WASD: VOLAR • ESPACIO: PULSO • Q/E: HABILIDAD • H: ZUMBIDO',
    controlsWarn: 'LOS PULSOS FUERTES LLEGAN MÁS LEJOS — PERO DESPIERTAN A LOS BÚHOS',
    hudHint: 'ARRASTRA O WASD: VOLAR • ESPACIO: PULSO • Q/E: HABILIDAD • H/SHIFT: ZUMBIDO',
    dailyCave: 'CUEVA DIARIA',
    blindSwarm: 'ENJAMBRE CIEGO',
    loadout: 'EQUIPO',
    badges: 'MEDALLAS',
    caveEditor: 'EDITOR',
    leaderboard: 'CLASIFICACIÓN',
    retry: 'REINTENTAR',
    nextCave: 'SIGUIENTE',
    runAgain: 'OTRA VEZ',
    menu: 'MENÚ',
    editCave: 'EDITAR',
    board: 'TABLA',
    pausedTitle: 'EN PAUSA',
    pausedSub: 'VUELO SUSPENDIDO',
    resume: 'REANUDAR',
    reviveAd: 'REVIVIR (+4 PULSOS)',
    doubleScoreAd: 'PUNTOS X2',
    adLoading: 'CARGANDO ANUNCIO...',
    adUnavailable: 'ANUNCIO NO DISPONIBLE',
    reviveApplied: '¡SEGUNDA OPORTUNIDAD • +4 PULSOS!',
    doubleScoreApplied: '¡PUNTOS DUPLICADOS X2!',
    sonarLost: 'SONAR PERDIDO',
    bestScoreLabel: 'MEJOR PUNTUACIÓN',
  },
  pt: {
    play: 'JOGAR',
    playCavePrefix: 'JOGAR CAVERNA',
    titleSubtitle: 'NAVEGUE PELAS CAVERNAS ESCURAS PELO SOM',
    controlsMain: 'ARRASTAR / WASD: VOAR • ESPAÇO: PULSO • Q/E: HABILIDADE • H: ZUMBIDO',
    controlsWarn: 'PULSOS ALTOS VÃO MAIS LONGE — MAS ACORDAM CORUJAS',
    hudHint: 'ARRASTE OU WASD: VOAR • ESPAÇO: PULSO • Q/E: HABILIDADE • H/SHIFT: ZUMBIDO',
    dailyCave: 'CAVERNA DIÁRIA',
    blindSwarm: 'ENXAME CEGO',
    loadout: 'EQUIPAMENTO',
    badges: 'DISTINTIVOS',
    caveEditor: 'EDITOR',
    leaderboard: 'PLACAR',
    retry: 'TENTAR DE NOVO',
    nextCave: 'PRÓXIMA',
    runAgain: 'JOGAR DE NOVO',
    menu: 'MENU',
    editCave: 'EDITAR',
    board: 'PLACAR',
    pausedTitle: 'PAUSADO',
    pausedSub: 'VOO SUSPENSO',
    resume: 'CONTINUAR',
    reviveAd: 'REVIVER (+4 PULSOS)',
    doubleScoreAd: 'BÔNUS 2X PONTOS',
    adLoading: 'CARREGANDO ANÚNCIO...',
    adUnavailable: 'ANÚNCIO INDISPONÍVEL',
    reviveApplied: 'SEGUNDA CHANCE • +4 PULSOS!',
    doubleScoreApplied: 'PONTUAÇÃO 2X APLICADA!',
    sonarLost: 'SONAR PERDIDO',
    bestScoreLabel: 'MELHOR PONTUAÇÃO',
  },
  fr: {
    play: 'JOUER',
    playCavePrefix: 'JOUER GROTTE',
    titleSubtitle: 'NAVIGUEZ DANS LES CAVERNES OBSCURES AU SON',
    controlsMain: 'GLISSER / WASD: VOLER • ESPACE: SONAR • Q/E: POUVOIR • H: BOURDON',
    controlsWarn: 'LES ONDES FORTES PORTENT LOIN — MAIS RÉVEILLENT LES HIBOUX',
    hudHint: 'GLISSER OU WASD: VOLER • ESPACE: SONAR • Q/E: POUVOIR • H/SHIFT: BOURDON',
    dailyCave: 'GROTTE DU JOUR',
    blindSwarm: 'ESSAIM AVEUGLE',
    loadout: 'ÉQUIPEMENT',
    badges: 'BADGES',
    caveEditor: 'ÉDITEUR',
    leaderboard: 'CLASSEMENT',
    retry: 'RÉESSAYER',
    nextCave: 'SUIVANTE',
    runAgain: 'REJOUER',
    menu: 'MENU',
    editCave: 'MODIFIER',
    board: 'CLASSEMENT',
    pausedTitle: 'PAUSE',
    pausedSub: 'VOL INTERROMPU',
    resume: 'REPRENDRE',
    reviveAd: 'REVIVRE (+4 PULSES)',
    doubleScoreAd: 'SCORE X2',
    adLoading: 'CHARGEMENT PUB...',
    adUnavailable: 'PUBLICITÉ INDISPONIBLE',
    reviveApplied: 'SECONDE CHANCE • +4 PULSES !',
    doubleScoreApplied: 'SCORE DOUBLÉ X2 !',
    sonarLost: 'SONAR PERDU',
    bestScoreLabel: 'MEILLEUR SCORE',
  },
  de: {
    play: 'SPIELEN',
    playCavePrefix: 'HÖHLE SPIELEN',
    titleSubtitle: 'FLIEGE DURCH STOCKDUNKLE HÖHLEN PER ECHO',
    controlsMain: 'ZIEHEN / WASD: FLUG • LEERTASTE: ECHO • Q/E: KRAFT • H: SUMMEN',
    controlsWarn: 'LAUTE IMPULSE REICHEN WEITER — DOCH WECKEN SCHLAFENDE EULEN',
    hudHint: 'ZIEHEN / WASD: FLUG • LEERTASTE: ECHO • Q/E: KRAFT • H/SHIFT: SUMMEN',
    dailyCave: 'TAGESHÖHLE',
    blindSwarm: 'BLINDER SCHWARM',
    loadout: 'AUSRÜSTUNG',
    badges: 'ABZEICHEN',
    caveEditor: 'EDITOR',
    leaderboard: 'RANGLISTE',
    retry: 'NOCHMAL',
    nextCave: 'WEITER',
    runAgain: 'NOCHMAL',
    menu: 'MENÜ',
    editCave: 'BEARBEITEN',
    board: 'RANGLISTE',
    pausedTitle: 'PAUSE',
    pausedSub: 'FLUG PAUSIERT',
    resume: 'FORTSETZEN',
    reviveAd: 'WEITER (+4 PULSE)',
    doubleScoreAd: '2X PUNKTE',
    adLoading: 'WERBUNG LÄDT...',
    adUnavailable: 'WERBUNG NICHT VERFÜGBAR',
    reviveApplied: 'ZWEITE CHANCE • +4 PULSE!',
    doubleScoreApplied: '2X PUNKTEBONUS!',
    sonarLost: 'SONAR VERLOREN',
    bestScoreLabel: 'HIGHSCORE',
  },
  ja: {
    play: 'プレイ',
    playCavePrefix: '洞窟プレイ',
    titleSubtitle: '音を頼りに漆黒の洞窟を飛び抜けろ',
    controlsMain: 'ドラッグ / WASD: 移動 • SPACE: ソナー • Q/E: スキル • H: ハミング',
    controlsWarn: '強いソナーは遠くまで届く — だが眠るフクロウを起こす',
    hudHint: 'ドラッグ / WASD: 飛行 • SPACE: ソナー • Q/E: スキル • H/SHIFT: ハミング',
    dailyCave: 'デイリー洞窟',
    blindSwarm: 'ブラインド・スウォーム',
    loadout: '装備',
    badges: 'バッジ',
    caveEditor: 'エディター',
    leaderboard: 'ランキング',
    retry: 'リトライ',
    nextCave: '次の洞窟',
    runAgain: 'もう一度',
    menu: 'メニュー',
    editCave: '編集',
    board: 'ランキング',
    pausedTitle: '一時停止',
    pausedSub: '飛行を中断しました',
    resume: '再開',
    reviveAd: '復活 (+4 パルス)',
    doubleScoreAd: 'スコア2倍',
    adLoading: '広告を読み込み中...',
    adUnavailable: '広告を利用できません',
    reviveApplied: '復活！ +4 ソナーパルス',
    doubleScoreApplied: 'スコア2倍ボーナス適用！',
    sonarLost: 'ソナー喪失',
    bestScoreLabel: 'ベストスコア',
  },
  ko: {
    play: '플레이',
    playCavePrefix: '동굴 플레이',
    titleSubtitle: '소리에 의존해 칠흑 같은 동굴을 비행하세요',
    controlsMain: '드래그 / WASD: 비행 • SPACE: 음파 • Q/E: 능력 • H: 허밍',
    controlsWarn: '강한 음파는 더 멀리 닿지만 — 잠든 부엉이를 깨웁니다',
    hudHint: '드래그 / WASD: 비행 • SPACE: 음파 • Q/E: 능력 • H/SHIFT: 허밍',
    dailyCave: '일일 동굴',
    blindSwarm: '블라인드 스웜',
    loadout: '장비',
    badges: '배지',
    caveEditor: '에디터',
    leaderboard: '순위표',
    retry: '다시 시도',
    nextCave: '다음 동굴',
    runAgain: '다시 플레이',
    menu: '메뉴',
    editCave: '편집',
    board: '순위표',
    pausedTitle: '일시정지',
    pausedSub: '비행 일시 중지됨',
    resume: '계속하기',
    reviveAd: '부활 (+4 펄스)',
    doubleScoreAd: '점수 2배 보너스',
    adLoading: '광고 불러오는 중...',
    adUnavailable: '광고를 사용할 수 없습니다',
    reviveApplied: '부활! +4 음파 펄스',
    doubleScoreApplied: '점수 2배 보너스 적용!',
    sonarLost: '음파 손실',
    bestScoreLabel: '최고 점수',
  },
};

let activeLocaleTag = 'en';
let activeStrings: LocalizedStrings = EN_STRINGS;

export function setActiveLocale(bcp47Tag: string): void {
  const clean = typeof bcp47Tag === 'string' && bcp47Tag.trim().length > 0 ? bcp47Tag.trim() : 'en';
  activeLocaleTag = clean;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = clean;
  }
  const base = clean.toLowerCase().split(/[-_]/)[0];
  const override = LOCALE_OVERRIDES[base];
  activeStrings = override ? { ...EN_STRINGS, ...override } : EN_STRINGS;
}

export function getActiveLocale(): string {
  return activeLocaleTag;
}

export function getUiStrings(): LocalizedStrings {
  return activeStrings;
}

export function formatLocaleInt(value: number): string {
  const clean = Math.floor(Number.isFinite(value) ? value : 0);
  try {
    return new Intl.NumberFormat(activeLocaleTag).format(clean);
  } catch {
    return String(clean);
  }
}
