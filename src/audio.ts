import { caveToWorldX, caveToWorldY } from './sonarShader';
import {
  AcousticEnvironmentProfile,
  EchoNote,
  EchoSurfaceType,
  PuzzleScaleId,
} from './types';

export interface PuzzleScaleConfig {
  label: string;
  notes: [number, number, number, number];
  phaseChord: number[];
  resolutionChord: number[];
}

export const PUZZLE_SCALES: Record<PuzzleScaleId, PuzzleScaleConfig> = {
  pentatonic_d: {
    label: 'D PENTATONIC',
    notes: [293.66, 349.23, 440.0, 587.33], // D4, F4, A4, D5
    phaseChord: [440.0, 587.33, 698.46, 880.0],
    resolutionChord: [293.66, 349.23, 440.0, 587.33, 698.46, 880.0, 1174.66, 1396.91],
  },
  harmonic_lydian: {
    label: 'CELESTIAL LYDIAN',
    notes: [261.63, 329.63, 392.0, 493.88], // C4, E4, G4, B4
    phaseChord: [392.0, 493.88, 659.25, 783.99],
    resolutionChord: [261.63, 329.63, 392.0, 493.88, 587.33, 783.99, 987.77, 1046.5],
  },
  aeolian_e: {
    label: 'E AEOLIAN',
    notes: [329.63, 392.0, 493.88, 659.25], // E4, G4, B4, E5
    phaseChord: [493.88, 587.33, 659.25, 987.77],
    resolutionChord: [329.63, 392.0, 493.88, 659.25, 783.99, 987.77, 1318.51, 1567.98],
  },
  hirajoshi: {
    label: 'CAVERN HIRAJOSHI',
    notes: [293.66, 329.63, 349.23, 440.0], // D4, E4, F4, A4
    phaseChord: [349.23, 440.0, 523.25, 659.25],
    resolutionChord: [293.66, 349.23, 440.0, 523.25, 659.25, 880.0, 1046.5, 1174.66],
  },
  dorian_g: {
    label: 'MYSTIC DORIAN',
    notes: [392.0, 440.0, 523.25, 587.33], // G4, A4, C5, D5
    phaseChord: [440.0, 523.25, 587.33, 783.99],
    resolutionChord: [392.0, 440.0, 523.25, 587.33, 698.46, 783.99, 1046.5, 1174.66],
  },
  mixolydian_a: {
    label: 'SOLAR MIXOLYDIAN',
    notes: [440.0, 493.88, 554.37, 659.25], // A4, B4, C#5, E5
    phaseChord: [554.37, 659.25, 783.99, 880.0],
    resolutionChord: [440.0, 554.37, 659.25, 783.99, 880.0, 1108.73, 1318.51, 1760.0],
  },
  phrygian_f: {
    label: 'ANCIENT PHRYGIAN',
    notes: [349.23, 369.99, 466.16, 523.25], // F4, Gb4, Bb4, C5
    phaseChord: [349.23, 466.16, 523.25, 698.46],
    resolutionChord: [349.23, 440.0, 523.25, 698.46, 880.0, 1046.5, 1396.91, 1567.98],
  },
  lydian_b: {
    label: 'DREAMSCAPE LYDIAN',
    notes: [246.94, 311.13, 369.99, 466.16], // B3, D#4, F#4, A#4
    phaseChord: [369.99, 466.16, 622.25, 739.99],
    resolutionChord: [246.94, 311.13, 369.99, 466.16, 554.37, 739.99, 987.77, 1244.51],
  },
  kumoi_c: {
    label: 'SUNLESS KUMOI',
    notes: [261.63, 293.66, 311.13, 392.0], // C4, D4, Eb4, G4
    phaseChord: [311.13, 392.0, 523.25, 587.33],
    resolutionChord: [261.63, 311.13, 392.0, 466.16, 523.25, 622.25, 783.99, 1046.5],
  },
  whole_tone_ab: {
    label: 'ABYSSAL WHOLE-TONE',
    notes: [415.3, 466.16, 523.25, 659.25], // Ab4, Bb4, C5, E5
    phaseChord: [415.3, 523.25, 659.25, 830.61],
    resolutionChord: [415.3, 523.25, 622.25, 830.61, 1046.5, 1244.51, 1661.22, 2093.0],
  },
};

const MAX_ECHO_VOICES = 10;
const SURFACE_MIN_INTERVAL: Record<EchoSurfaceType, number> = {
  wall: 0.065,
  stalactite: 0.055,
  moving: 0.07,
  crystal: 0.045,
  owl: 0.09,
  moth: 0.05,
  boss: 0.08,
  relic: 0.05,
  door: 0.08,
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private echoBus: GainNode | null = null;
  private echoCompressor: DynamicsCompressorNode | null = null;
  private reverbSend: GainNode | null = null;
  private reverbPreDelay: DelayNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbTightGain: GainNode | null = null;
  private reverbCathedralNode: ConvolverNode | null = null;
  private reverbCathedralGain: GainNode | null = null;
  private reverbDamp: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private wingNoiseBuffer: AudioBuffer | null = null;

  // Polyphony & rate-limiting state for wavefront echoes
  private activeEchoVoices = 0;
  private echoTriggerCount = 0;
  private acousticReflectionCount = 0;
  private acousticEnclosure = 0.35;
  private acousticOpenness = 0.25;
  private acousticAvgWallDist = 220;
  private acousticCorridorWidth = 360;
  private acousticReverbTailSec = 2.25;
  private acousticPreDelaySec = 0.028;
  private lastDepthFactor = 0;
  private owlWakeCount = 0;
  private owlWingBeatCount = 0;
  private bossRoarCount = 0;
  private lastAnyEchoTime = -1;
  private lastEchoBySurface: Record<EchoSurfaceType, number> = {
    wall: -1,
    stalactite: -1,
    moving: -1,
    crystal: -1,
    owl: -1,
    moth: -1,
    boss: -1,
    relic: -1,
    door: -1,
  };

  // Persistent spatialized wall-proximity cue nodes
  private wallHumOsc: OscillatorNode | null = null;
  private wallHumFilter: BiquadFilterNode | null = null;
  private wallHumGain: GainNode | null = null;
  private wallHumPanner: PannerNode | null = null;
  private lastWallClickTime = 0;

  // Continuous procedural ambient cave wind (LFO-modulated 3-layer filtered noise)
  private windBodyFilter: BiquadFilterNode | null = null;
  private windWhistleFilter: BiquadFilterNode | null = null;
  private windSubFilter: BiquadFilterNode | null = null;
  private windDryGain: GainNode | null = null;
  private windWetGain: GainNode | null = null;
  private windWhistleGain: GainNode | null = null;
  private windSubGain: GainNode | null = null;
  private caveDripCount = 0;
  private currentWindPitchHz = 390;

  // Continuous soft resonant echolocation hum (for summoning spectral ghost bats)
  private humOscMain: OscillatorNode | null = null;
  private humOscFifth: OscillatorNode | null = null;
  private humOscOctave: OscillatorNode | null = null;
  private humFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;

  private ambienceEl: HTMLAudioElement | null = null;
  private ambienceStarted = false;
  private unlocked = false;
  private userMuted = false;
  private systemAudioEnabled = true;
  private systemPaused = false;
  private lastFlapTime = 0;
  private lastChargeTick = 0;
  private listenerX = 0;
  private listenerY = 0;

  constructor(muted = false, systemAudioEnabled = true) {
    this.userMuted = muted;
    this.systemAudioEnabled = systemAudioEnabled;
  }

  private get muted(): boolean {
    return this.userMuted || !this.systemAudioEnabled || this.systemPaused;
  }

  public getEchoTriggerCount(): number {
    return this.echoTriggerCount;
  }

  public getAcousticReflectionCount(): number {
    return this.acousticReflectionCount;
  }

  public getAcousticEnclosure(): number {
    return Math.round(this.acousticEnclosure * 1000) / 1000;
  }

  public getAcousticOpenness(): number {
    return Math.round(this.acousticOpenness * 1000) / 1000;
  }

  public getAcousticAvgWallDist(): number {
    return Math.round(this.acousticAvgWallDist);
  }

  public getAcousticCorridorWidth(): number {
    return Math.round(this.acousticCorridorWidth);
  }

  public getAcousticReverbTailSec(): number {
    return Math.round(this.acousticReverbTailSec * 100) / 100;
  }

  public getOwlWakeCount(): number {
    return this.owlWakeCount;
  }

  public getOwlWingBeatCount(): number {
    return this.owlWingBeatCount;
  }

  public getBossRoarCount(): number {
    return this.bossRoarCount;
  }

  public getCaveDripCount(): number {
    return this.caveDripCount;
  }

  public getWindPitchHz(): number {
    return Math.round(this.currentWindPitchHz);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isUserMuted(): boolean {
    return this.userMuted;
  }

  public setMuted(muted: boolean): void {
    this.userMuted = Boolean(muted);
    this.syncAudioOutput();
  }

  public setSystemAudioEnabled(enabled: boolean): void {
    this.systemAudioEnabled = Boolean(enabled);
    this.syncAudioOutput();
  }

  public setSystemPaused(paused: boolean): void {
    this.systemPaused = Boolean(paused);
    this.syncAudioOutput();
  }

  private ensureAmbienceStarted(): void {
    if (this.ambienceStarted || !this.unlocked || this.muted) return;
    this.ambienceStarted = true;
    try {
      const el = new Audio('assets/audio/cave_ambience.mp3');
      el.loop = true;
      el.volume = 0.14;
      el.muted = this.muted;
      try {
        (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
      } catch {
        // Ignore if browser does not expose preservesPitch
      }
      this.ambienceEl = el;
      el.play().catch(() => {
        this.ambienceStarted = false;
      });
    } catch {
      this.ambienceStarted = false;
    }
  }

  private syncAudioOutput(): void {
    const effectiveMuted = this.muted;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (effectiveMuted) {
        if (this.masterGain) {
          if (this.systemPaused) {
            this.masterGain.gain.setValueAtTime(0, now);
          } else {
            this.masterGain.gain.setTargetAtTime(0, now, 0.02);
          }
        }
        if (this.humGain) {
          this.humGain.gain.setTargetAtTime(0.0001, now, 0.02);
        }
        if (this.wallHumGain) {
          this.wallHumGain.gain.setTargetAtTime(0.0001, now, 0.02);
        }
        if (this.systemPaused && this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      } else {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }
        if (this.masterGain) {
          this.masterGain.gain.setTargetAtTime(1, now, 0.03);
        }
      }
    }

    if (!effectiveMuted) {
      this.ensureAmbienceStarted();
    }

    if (this.ambienceEl) {
      this.ambienceEl.muted = effectiveMuted;
      if (effectiveMuted) {
        if (this.systemPaused && !this.ambienceEl.paused) {
          this.ambienceEl.pause();
        }
      } else if (this.ambienceStarted && this.ambienceEl.paused) {
        this.ambienceEl.play().catch(() => {});
      }
    }
  }

  public unlock(): void {
    this.unlocked = true;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.initAudioGraph();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && !this.systemPaused) {
      this.ctx.resume().catch(() => {});
    }
    this.ensureAmbienceStarted();
    this.syncAudioOutput();
  }

  private initAudioGraph(): void {
    if (!this.ctx) return;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(this.ctx.destination);

    this.dryBus = this.ctx.createGain();
    this.dryBus.gain.value = 1.0;
    this.dryBus.connect(this.masterGain);

    // Dynamics-compressed echo bus prevents clipping when multiple wall/obstacle echoes overlap
    this.echoCompressor = this.ctx.createDynamicsCompressor();
    this.echoCompressor.threshold.value = -16;
    this.echoCompressor.knee.value = 18;
    this.echoCompressor.ratio.value = 4.5;
    this.echoCompressor.attack.value = 0.004;
    this.echoCompressor.release.value = 0.14;

    this.echoBus = this.ctx.createGain();
    this.echoBus.gain.value = 0.92;
    this.echoBus.connect(this.echoCompressor);
    this.echoCompressor.connect(this.dryBus);

    // Shared 0.35s white noise buffer for crisp transient rock/feather/metallic clicks
    const noiseLen = Math.floor(this.ctx.sampleRate * 0.35);
    const nBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const nData = nBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      nData[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = nBuf;

    // Pre-shaped 0.24s feathered wing-beat whoosh buffer (fast downstroke push + airy tail)
    const wingLen = Math.floor(this.ctx.sampleRate * 0.24);
    const wBuf = this.ctx.createBuffer(1, wingLen, this.ctx.sampleRate);
    const wData = wBuf.getChannelData(0);
    for (let i = 0; i < wingLen; i++) {
      const u = i / wingLen;
      const env = Math.pow(Math.sin(u * Math.PI), 0.72) * (1 - u * 0.35);
      wData[i] = (Math.random() * 2 - 1) * env;
    }
    this.wingNoiseBuffer = wBuf;

    // Procedural Dual-Chamber Cave Convolution Reverb (pre-delay + tight tunnel IR + deep cathedral/abyss IR)
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.56;

    this.reverbPreDelay = this.ctx.createDelay(0.15);
    this.reverbPreDelay.delayTime.value = 0.028;

    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.buildCaveImpulseResponse(this.ctx, 1.25, 2.8);
    this.reverbTightGain = this.ctx.createGain();
    this.reverbTightGain.gain.value = 0.5;

    this.reverbCathedralNode = this.ctx.createConvolver();
    this.reverbCathedralNode.buffer = this.buildCaveImpulseResponse(this.ctx, 3.45, 2.05);
    this.reverbCathedralGain = this.ctx.createGain();
    this.reverbCathedralGain.gain.value = 0.55;

    this.reverbDamp = this.ctx.createBiquadFilter();
    this.reverbDamp.type = 'lowpass';
    this.reverbDamp.frequency.value = 2600;

    this.reverbSend.connect(this.reverbPreDelay);
    this.reverbPreDelay.connect(this.reverbNode);
    this.reverbNode.connect(this.reverbTightGain);
    this.reverbTightGain.connect(this.reverbDamp);

    this.reverbPreDelay.connect(this.reverbCathedralNode);
    this.reverbCathedralNode.connect(this.reverbCathedralGain);
    this.reverbCathedralGain.connect(this.reverbDamp);

    this.reverbDamp.connect(this.masterGain);

    // Initialize subtle spatialized wall-proximity hum (always running silently at gain 0)
    try {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 92;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 165;
      filter.Q.value = 2.4;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;

      const panner = this.createPanner(0, 0, 0, 1.5, 16, 1.4);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(this.dryBus);
      osc.start();

      this.wallHumOsc = osc;
      this.wallHumFilter = filter;
      this.wallHumGain = gain;
      this.wallHumPanner = panner;
    } catch {
      // Non-fatal if browser audio graph rejects continuous node
    }

    // Continuous procedural ambient cave wind (pink/brown filtered noise with slow LFO breath)
    try {
      const windLen = Math.floor(this.ctx.sampleRate * 4.0);
      const windBuf = this.ctx.createBuffer(2, windLen, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = windBuf.getChannelData(ch);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < windLen; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          d[i] = (b0 + b1 + b2 + white * 0.015) * 1.65;
        }
        // Smooth loop crossfade at ends to prevent clicks
        const fadeN = Math.min(2048, Math.floor(windLen * 0.05));
        for (let i = 0; i < fadeN; i++) {
          const t = i / fadeN;
          d[i] = d[i] * t + d[windLen - fadeN + i] * (1 - t);
        }
      }

      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = windBuf;
      windSrc.loop = true;

      const bodyFilter = this.ctx.createBiquadFilter();
      bodyFilter.type = 'bandpass';
      bodyFilter.frequency.value = 390;
      bodyFilter.Q.value = 1.6;

      const bodyLfo = this.ctx.createOscillator();
      bodyLfo.type = 'sine';
      bodyLfo.frequency.value = 0.11;
      const bodyLfoGain = this.ctx.createGain();
      bodyLfoGain.gain.value = 68;
      bodyLfo.connect(bodyLfoGain);
      bodyLfoGain.connect(bodyFilter.frequency);

      const windDryGain = this.ctx.createGain();
      windDryGain.gain.value = 0.085;
      const windWetGain = this.ctx.createGain();
      windWetGain.gain.value = 0.42;

      windSrc.connect(bodyFilter);
      bodyFilter.connect(windDryGain);
      windDryGain.connect(this.dryBus);
      windDryGain.connect(windWetGain);
      windWetGain.connect(this.reverbSend);

      // Higher airy cavern draft whistle layer
      const whistleFilter = this.ctx.createBiquadFilter();
      whistleFilter.type = 'bandpass';
      whistleFilter.frequency.value = 780;
      whistleFilter.Q.value = 4.4;

      const whistleLfo = this.ctx.createOscillator();
      whistleLfo.type = 'sine';
      whistleLfo.frequency.value = 0.16;
      const whistleLfoGain = this.ctx.createGain();
      whistleLfoGain.gain.value = 105;
      whistleLfo.connect(whistleLfoGain);
      whistleLfoGain.connect(whistleFilter.frequency);

      const whistleGain = this.ctx.createGain();
      whistleGain.gain.value = 0.024;

      windSrc.connect(whistleFilter);
      whistleFilter.connect(whistleGain);
      whistleGain.connect(this.reverbSend);

      // Deep sub-cavern pressure rumble layer (swells and drops in pitch in deeper chambers)
      const subFilter = this.ctx.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.value = 145;
      subFilter.Q.value = 2.2;

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.025;

      windSrc.connect(subFilter);
      subFilter.connect(subGain);
      subGain.connect(this.dryBus);
      subGain.connect(this.reverbSend);

      windSrc.start();
      bodyLfo.start();
      whistleLfo.start();

      this.windBodyFilter = bodyFilter;
      this.windWhistleFilter = whistleFilter;
      this.windSubFilter = subFilter;
      this.windDryGain = windDryGain;
      this.windWetGain = windWetGain;
      this.windWhistleGain = whistleGain;
      this.windSubGain = subGain;
    } catch {
      // Non-fatal
    }

    // Continuous soft resonant echolocation hum voice (spectral ghost bat summoning)
    try {
      const mainOsc = this.ctx.createOscillator();
      mainOsc.type = 'sine';
      mainOsc.frequency.value = 220;

      const fifthOsc = this.ctx.createOscillator();
      fifthOsc.type = 'triangle';
      fifthOsc.frequency.value = 330;

      const octaveOsc = this.ctx.createOscillator();
      octaveOsc.type = 'sine';
      octaveOsc.frequency.value = 440;

      const fifthGain = this.ctx.createGain();
      fifthGain.gain.value = 0.28;
      const octaveGain = this.ctx.createGain();
      octaveGain.gain.value = 0.18;

      const vibrato = this.ctx.createOscillator();
      vibrato.type = 'sine';
      vibrato.frequency.value = 4.2;
      const vibratoGain = this.ctx.createGain();
      vibratoGain.gain.value = 3.2;
      vibrato.connect(vibratoGain);
      vibratoGain.connect(mainOsc.frequency);
      vibratoGain.connect(octaveOsc.frequency);

      const humFilter = this.ctx.createBiquadFilter();
      humFilter.type = 'bandpass';
      humFilter.frequency.value = 360;
      humFilter.Q.value = 1.65;

      const humGain = this.ctx.createGain();
      humGain.gain.value = 0.0001;

      const humWet = this.ctx.createGain();
      humWet.gain.value = 0.85;

      mainOsc.connect(humFilter);
      fifthOsc.connect(fifthGain);
      fifthGain.connect(humFilter);
      octaveOsc.connect(octaveGain);
      octaveGain.connect(humFilter);

      humFilter.connect(humGain);
      humGain.connect(this.dryBus);
      humGain.connect(humWet);
      humWet.connect(this.reverbSend);

      mainOsc.start();
      fifthOsc.start();
      octaveOsc.start();
      vibrato.start();

      this.humOscMain = mainOsc;
      this.humOscFifth = fifthOsc;
      this.humOscOctave = octaveOsc;
      this.humFilter = humFilter;
      this.humGain = humGain;
    } catch {
      // Non-fatal
    }
  }

  /**
   * Generates a realistic stereo limestone cavern impulse response with discrete early
   * rock reflections and a warm, exponentially decaying diffuse reverb tail.
   */
  private buildCaveImpulseResponse(
    ctx: AudioContext,
    durationSec: number,
    decay: number
  ): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const buffer = ctx.createBuffer(2, length, rate);

    const earlyTaps = [
      { ms: 19, gainL: 0.52, gainR: 0.34 },
      { ms: 37, gainL: 0.28, gainR: 0.48 },
      { ms: 64, gainL: 0.40, gainR: 0.24 },
      { ms: 98, gainL: 0.22, gainR: 0.36 },
      { ms: 142, gainL: 0.28, gainR: 0.21 },
    ];

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        // Progressive low-pass damping simulates air absorption in deep wet caves
        const alpha = 0.28 * (1 - t * 0.65);
        lp += alpha * (white - lp);
        data[i] = lp * env * 0.48;
      }

      for (const tap of earlyTaps) {
        const idx = Math.floor((tap.ms / 1000) * rate);
        if (idx < length) {
          const g = ch === 0 ? tap.gainL : tap.gainR;
          data[idx] += g * 0.55;
          if (idx + 2 < length) data[idx + 2] += g * 0.22;
        }
      }
    }
    return buffer;
  }

  private setNodePosition(
    node: PannerNode | AudioListener,
    x: number,
    y: number,
    z: number
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if ('positionX' in node && node.positionX) {
      node.positionX.setValueAtTime(x, now);
      node.positionY.setValueAtTime(y, now);
      node.positionZ.setValueAtTime(z, now);
    } else if ('setPosition' in node && typeof node.setPosition === 'function') {
      node.setPosition(x, y, z);
    }
  }

  private createPanner(
    wx: number,
    wy: number,
    wz: number,
    refDistance = 4.5,
    maxDistance = 48,
    rolloffFactor = 1.15
  ): PannerNode {
    const panner = this.ctx!.createPanner();
    try {
      panner.panningModel = 'HRTF';
    } catch {
      panner.panningModel = 'equalpower';
    }
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = rolloffFactor;
    this.setNodePosition(panner, wx, wy, wz);
    return panner;
  }

  private routeSpatial(
    source: AudioNode,
    caveX?: number,
    caveY?: number,
    worldZ = 0,
    reverbAmount = 0.55,
    refDistance = 5.0,
    maxDistance = 55
  ): void {
    if (!this.ctx || !this.dryBus || !this.reverbSend) return;
    const wx = caveX !== undefined ? caveToWorldX(caveX) : this.listenerX;
    const wy = caveY !== undefined ? caveToWorldY(caveY) : this.listenerY;

    const panner = this.createPanner(wx, wy, worldZ, refDistance, maxDistance, 1.1);
    source.connect(panner);
    panner.connect(this.dryBus);

    if (reverbAmount > 0.01) {
      const wet = this.ctx.createGain();
      wet.gain.value = reverbAmount;
      panner.connect(wet);
      wet.connect(this.reverbSend);
    }
  }

  /**
   * Synchronises the Web Audio 3D listener to the bat's world position & camera orientation.
   */
  public updateListener(batX: number, batY: number): void {
    if (!this.ctx) return;
    const wx = caveToWorldX(batX);
    const wy = caveToWorldY(batY);
    this.listenerX = wx;
    this.listenerY = wy;

    const listener = this.ctx.listener;
    // Place listener slightly in front of gameplay plane (+Z) for crisp 3D stereo left/right cues
    this.setNodePosition(listener, wx, wy, 2.6);

    const now = this.ctx.currentTime;
    if ('forwardX' in listener && listener.forwardX) {
      listener.forwardX.setValueAtTime(0, now);
      listener.forwardY.setValueAtTime(0, now);
      listener.forwardZ.setValueAtTime(-1, now);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    } else if ('setOrientation' in listener && typeof listener.setOrientation === 'function') {
      listener.setOrientation(0, 0, -1, 0, 1, 0);
    }
  }

  /**
   * Drives a subtle spatialized acoustic reflection cue from the nearest cave wall
   * so players can sense close obstacles in pitch darkness.
   */
  public updateWallProximity(
    wallX: number | null,
    wallY: number | null,
    dist: number,
    batSpeed: number,
    isPlaying: boolean
  ): void {
    if (!this.ctx || !this.wallHumGain || !this.wallHumPanner || !this.wallHumFilter || !this.wallHumOsc) {
      return;
    }
    const now = this.ctx.currentTime;
    const maxDist = 128;

    if (!isPlaying || this.muted || wallX === null || wallY === null || dist >= maxDist) {
      this.wallHumGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }

    const proximity = Math.max(0, 1 - dist / maxDist);
    const wx = caveToWorldX(wallX);
    const wy = caveToWorldY(wallY);
    this.setNodePosition(this.wallHumPanner, wx, wy, 0);

    // Subtle breathy cave-wall resonance that rises gently as bat nears rock
    const targetGain = 0.002 + proximity * proximity * (0.042 + Math.min(0.02, batSpeed * 0.00008));
    this.wallHumGain.gain.setTargetAtTime(targetGain, now, 0.05);
    this.wallHumOsc.frequency.setTargetAtTime(78 + proximity * 95, now, 0.06);
    this.wallHumFilter.frequency.setTargetAtTime(140 + proximity * 260, now, 0.06);

    // Soft reflected acoustic micro-ping when very close to a wall
    if (dist < 78 && now - this.lastWallClickTime > 0.42 - proximity * 0.16) {
      this.lastWallClickTime = now;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620 + proximity * 420, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.025 * proximity, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(g);
      this.routeSpatial(g, wallX, wallY, 0, 0.45, 2.5, 22);
      osc.start(now);
      osc.stop(now + 0.06);
    }
  }

  public playSonar(
    loudness: number,
    isPreview = false,
    x?: number,
    y?: number,
    env?: AcousticEnvironmentProfile
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0.25, Math.min(1, loudness));
    const wetScale = env?.reverbWetScale ?? 1.0;

    // Primary organic bat chirp sweep routed into cave reverb
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = isPreview ? 1320 : 1950 - clamped * 680;
    const endFreq = isPreview ? 520 : 980 - clamped * 320;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.14 + clamped * 0.12);

    const vol = isPreview ? 0.17 : 0.12 + clamped * 0.17;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36 + clamped * 0.28);

    osc.connect(gain);
    this.routeSpatial(gain, x, y, 0.2, (0.65 + clamped * 0.35) * wetScale, 6, 65);
    osc.start(now);
    osc.stop(now + 0.72);

    // Subtle harmonic overtone
    const echoOsc = this.ctx.createOscillator();
    const echoGain = this.ctx.createGain();
    const delay = 0.13 + clamped * 0.07;
    echoOsc.type = 'triangle';
    echoOsc.frequency.setValueAtTime(baseFreq * 0.75, now + delay);
    echoOsc.frequency.exponentialRampToValueAtTime(endFreq * 0.65, now + delay + 0.26);

    echoGain.gain.setValueAtTime(0.0001, now + delay);
    echoGain.gain.linearRampToValueAtTime(vol * 0.28, now + delay + 0.02);
    echoGain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.42);

    echoOsc.connect(echoGain);
    this.routeSpatial(echoGain, x, y, -0.5, 0.85 * wetScale, 6, 65);
    echoOsc.start(now + delay);
    echoOsc.stop(now + delay + 0.48);

    // Low resonant sub-thump for loud charged pulses
    if (clamped >= 0.68 && !isPreview) {
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(56, now + 0.28);
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(0.16 * clamped, now + 0.015);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      sub.connect(subGain);
      this.routeSpatial(subGain, x, y, 0, 0.5 * wetScale, 8, 70);
      sub.start(now);
      sub.stop(now + 0.36);
    }

    // Geometry-derived multi-tap 1st & 2nd order early reflections off nearby cavern walls & stalactites
    if (env && env.taps.length > 0) {
      this.scheduleGeometricReflections(
        env,
        baseFreq * 0.72,
        endFreq * 0.62,
        vol * (isPreview ? 0.34 : 0.48),
        0.22 + clamped * 0.14,
        'sine',
        now,
        isPreview ? 3 : 5
      );
    }
  }

  public playChargeTick(charge: number): void {
    if (this.muted || !this.ctx || !this.dryBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastChargeTick < 0.09) return;
    this.lastChargeTick = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420 + charge * 780, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.035 + charge * 0.03, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  private routeEchoSpatial(
    source: AudioNode,
    caveX: number,
    caveY: number,
    worldZ: number,
    reverbAmount: number,
    refDistance = 4.5,
    maxDistance = 58
  ): void {
    if (!this.ctx || !this.echoBus || !this.reverbSend) return;
    const wx = caveToWorldX(caveX);
    const wy = caveToWorldY(caveY);

    const panner = this.createPanner(wx, wy, worldZ, refDistance, maxDistance, 1.12);
    source.connect(panner);
    panner.connect(this.echoBus);

    if (reverbAmount > 0.01) {
      const wet = this.ctx.createGain();
      wet.gain.value = reverbAmount;
      panner.connect(wet);
      wet.connect(this.reverbSend);
    }
  }

  private trackEchoVoice(node: AudioScheduledSourceNode): void {
    this.activeEchoVoices += 1;
    node.onended = () => {
      this.activeEchoVoices = Math.max(0, this.activeEchoVoices - 1);
    };
  }

  /**
   * Schedules physically-inspired 1st- and 2nd-order early acoustic reflections bounced off actual
   * cavern geometry. Each tap routes through a 3D HRTF PannerNode at its wall-normal mirrored
   * virtual image origin, shaped by wall-normal specular incidence, elevation damping,
   * surface coloration (wall vs stalactite vs stone door), arrival delay, gain, and low-pass damping.
   */
  private scheduleGeometricReflections(
    env: AcousticEnvironmentProfile | undefined,
    startHz: number,
    endHz: number,
    baseGain: number,
    dur: number,
    oscType: OscillatorType,
    startTime: number,
    maxTaps = 5
  ): void {
    if (!env || !env.taps.length) return;
    const taps = env.taps.slice(0, maxTaps);
    this.acousticReflectionCount += taps.length;
    if (this.muted || !this.ctx || !this.echoBus || !this.reverbSend) return;

    for (let i = 0; i < taps.length; i++) {
      const tap = taps[i];
      const isSecondOrder = tap.order === 2;
      const t = startTime + tap.delaySec;
      const tapDur = isSecondOrder ? dur * 1.28 : dur;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      // Subtle downward pitch darkening on later / 2nd-order cavern wall bounces; bright ring on stalactite/door
      const surfacePitch = tap.surface === 'stalactite' ? 1.04 : tap.surface === 'door' ? 1.025 : 1.0;
      const inc = tap.incidenceCos ?? 0.75;
      const pitchDecay = (1 - i * 0.042 - (isSecondOrder ? 0.08 : 0)) * surfacePitch;
      osc.type = isSecondOrder ? 'sine' : oscType;
      osc.frequency.setValueAtTime(Math.max(40, startHz * pitchDecay), t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(36, endHz * pitchDecay), t + tapDur);

      lp.type = 'lowpass';
      // Wall-normal specular incidence + elevation air-filtering + alcove resonance Q
      const elevScale = 1 - Math.abs(tap.elevationPan ?? 0) * 0.12;
      const incBright = 0.82 + inc * 0.28;
      const cutoff = Math.max(260, tap.dampingHz * elevScale * incBright * (isSecondOrder ? 0.78 : 1.0));
      lp.frequency.setValueAtTime(cutoff, t);
      const surfaceQ = tap.surface === 'stalactite' ? 2.6 : tap.surface === 'door' ? 3.1 : 1.5;
      lp.Q.setValueAtTime(surfaceQ + env.enclosure * 1.4 + (env.inAlcove ? 0.85 : 0), t);

      const peak = Math.max(
        0.002,
        baseGain * tap.gain * (0.76 + inc * 0.34) * (isSecondOrder ? 0.78 : 1.0)
      );
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + (isSecondOrder ? 0.015 : 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, t + tapDur);

      osc.connect(lp);
      lp.connect(g);

      // Route reflection from its physical 3D mirrored virtual image source (behind the reflecting wall)
      const imgX = Number.isFinite(tap.virtualX) ? tap.virtualX : tap.x;
      const imgY = Number.isFinite(tap.virtualY) ? tap.virtualY : tap.y;
      const imgZ = Number.isFinite(tap.virtualZ) ? tap.virtualZ : -0.8 - i * 0.35;
      this.routeEchoSpatial(
        g,
        imgX,
        imgY,
        imgZ,
        (isSecondOrder ? 0.88 : 0.68) * env.reverbWetScale,
        5.5,
        74
      );

      osc.start(t);
      osc.stop(t + tapDur + 0.04);
    }
  }

  /**
   * Ghostly spectral shimmer & harmonic projection whoosh when launching a Phantom Bat Decoy.
   */
  public playPhantomDecoyCast(x: number, y: number, env?: AcousticEnvironmentProfile): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const wetScale = env?.reverbWetScale ?? 1.0;

    // Ethereal dual-oscillator spectral projection sweep (violet-cyan phantom resonance)
    const freqs = [587.33, 880.0, 1318.51]; // D5 -> A5 -> E6 ghostly open fifth shimmer
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.042;
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoG = this.ctx.createGain();
      const g = this.ctx.createGain();

      osc.type = idx === 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.92, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.08, t + 0.22);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, t + 0.44);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(11 + idx * 3, t);
      lfoG.gain.setValueAtTime(14, t);
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.095 - idx * 0.015, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);

      osc.connect(g);
      this.routeSpatial(g, x, y, 0.35, 0.92 * wetScale, 6.5, 72);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + 0.52);
      lfo.stop(t + 0.52);
    });

    this.scheduleGeometricReflections(env, 1080, 720, 0.085, 0.3, 'sine', now + 0.03, 4);
  }

  /**
   * Distinct ghostly echolocation chirp emitted rhythmically by an active Phantom Bat Decoy
   * to lure aggressive owls and ancient boss bats toward the illusion's position.
   */
  public playPhantomDecoyChirp(x: number, y: number, env?: AcousticEnvironmentProfile): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const wetScale = env?.reverbWetScale ?? 1.0;

    // Warbling ghostly bat chirp (hollow bandpass-filtered twin voices)
    const main = this.ctx.createOscillator();
    const ghost = this.ctx.createOscillator();
    const ghostG = this.ctx.createGain();
    const vib = this.ctx.createOscillator();
    const vibG = this.ctx.createGain();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    main.type = 'sine';
    main.frequency.setValueAtTime(1640, now);
    main.frequency.exponentialRampToValueAtTime(920, now + 0.16);
    main.frequency.exponentialRampToValueAtTime(1180, now + 0.28);

    ghost.type = 'triangle';
    ghost.frequency.setValueAtTime(2460, now);
    ghost.frequency.exponentialRampToValueAtTime(1380, now + 0.24);
    ghostG.gain.value = 0.28;

    vib.type = 'sine';
    vib.frequency.setValueAtTime(16, now);
    vibG.gain.setValueAtTime(32, now);
    vib.connect(vibG);
    vibG.connect(main.frequency);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1420, now);
    bp.Q.setValueAtTime(2.6, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.125, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    main.connect(bp);
    ghost.connect(ghostG);
    ghostG.connect(bp);
    bp.connect(g);
    this.routeSpatial(g, x, y, 0.35, 0.94 * wetScale, 6.0, 68);

    main.start(now);
    ghost.start(now);
    vib.start(now);
    main.stop(now + 0.38);
    ghost.stop(now + 0.36);
    vib.stop(now + 0.38);

    this.scheduleGeometricReflections(env, 1280, 820, 0.072, 0.24, 'sine', now + 0.02, 4);
  }

  /**
   * Focused, long-range Directional Echolocation Beam acoustic lance sweep with geometric wall bounce.
   */
  public playDirectionalBeam(x: number, y: number, env?: AcousticEnvironmentProfile): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. Focused cyan-gold acoustic lance sweep
    const lance = this.ctx.createOscillator();
    const harm = this.ctx.createOscillator();
    const harmG = this.ctx.createGain();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    lance.type = 'sine';
    lance.frequency.setValueAtTime(2480, now);
    lance.frequency.exponentialRampToValueAtTime(1240, now + 0.14);
    lance.frequency.exponentialRampToValueAtTime(880, now + 0.42);

    harm.type = 'triangle';
    harm.frequency.setValueAtTime(1240, now);
    harm.frequency.exponentialRampToValueAtTime(620, now + 0.42);
    harmG.gain.value = 0.36;

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1750, now);
    bp.frequency.exponentialRampToValueAtTime(980, now + 0.4);
    bp.Q.value = 2.8;

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.2, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    lance.connect(bp);
    harm.connect(harmG);
    harmG.connect(bp);
    bp.connect(g);
    this.routeSpatial(g, x, y, 0.25, 0.75 * (env?.reverbWetScale ?? 1), 6, 70);

    lance.start(now);
    harm.start(now);
    lance.stop(now + 0.5);
    harm.stop(now + 0.5);

    this.scheduleGeometricReflections(env, 1280, 640, 0.095, 0.22, 'sine', now, 3);
  }

  /**
   * Rapid multi-ring Sonar Wave Burst harmonic surge with lush geometric cavern echoes.
   */
  public playSonarWaveBurst(x: number, y: number, env?: AcousticEnvironmentProfile): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const ringFreqs = [
      [1180, 520],
      [1560, 680],
      [2040, 880],
    ];
    ringFreqs.forEach(([startF, endF], idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.12;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(endF, t + 0.34);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16 - idx * 0.02, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(g);
      this.routeSpatial(g, x, y, 0.3, 0.88 * (env?.reverbWetScale ?? 1), 7, 78);
      osc.start(t);
      osc.stop(t + 0.45);
    });

    // Warm resonant sub-swell underneath the 3-ring burst
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(185, now);
    sub.frequency.exponentialRampToValueAtTime(64, now + 0.48);
    subG.gain.setValueAtTime(0.0001, now);
    subG.gain.linearRampToValueAtTime(0.15, now + 0.02);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    sub.connect(subG);
    this.routeSpatial(subG, x, y, 0.1, 0.65, 8, 76);
    sub.start(now);
    sub.stop(now + 0.55);

    this.scheduleGeometricReflections(env, 920, 440, 0.11, 0.28, 'triangle', now + 0.04, 5);
  }

  /**
   * Synthesizes distinct positional 3D echo/bounce audio cues timed to when an
   * expanding sonar wavefront washes over cavern walls, stalactites, moving obstacles,
   * crystals, owls, or moths, with rate-limiting and polyphony capping.
   */
  public playSurfaceEcho(
    surface: EchoSurfaceType,
    x: number,
    y: number,
    dist: number,
    intensity = 0.75,
    env?: AcousticEnvironmentProfile
  ): boolean {
    this.echoTriggerCount += 1;
    if (this.muted || !this.ctx || !this.echoBus) return false;
    const now = this.ctx.currentTime;

    // Priority-aware polyphony cap: gameplay-critical cues (crystal/owl/moth/relic) get headroom
    const isHighPriority =
      surface === 'crystal' || surface === 'owl' || surface === 'moth' || surface === 'relic';
    const voiceCap = isHighPriority ? MAX_ECHO_VOICES : MAX_ECHO_VOICES - 2;
    if (this.activeEchoVoices >= voiceCap) return false;

    // Rate-limit per surface type and enforce a brief global stagger to prevent mud/clipping
    const minSurfaceGap = SURFACE_MIN_INTERVAL[surface];
    if (now - this.lastEchoBySurface[surface] < minSurfaceGap) return false;
    if (!isHighPriority && now - this.lastAnyEchoTime < 0.014) return false;

    this.lastEchoBySurface[surface] = now;
    this.lastAnyEchoTime = now;

    const clampedInt = Math.max(0.18, Math.min(1.0, intensity));
    const distNorm = Math.max(0, Math.min(1, dist / 740));
    const distGain = 1 - distNorm * 0.48;
    const level = clampedInt * distGain;
    // Slight deterministic pitch variation per world position so nearby hits sound organic
    const pitchJitter = 0.94 + (((Math.abs(Math.sin(x * 0.031 + y * 0.023)) * 1000) % 1) * 0.12);

    if (surface === 'wall') {
      // Resonant cave-wall slapback: warm limestone body + rock face transient + geometry-driven bounces
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      const enc = env?.enclosure ?? this.acousticEnclosure;
      const startHz = (212 - distNorm * 48 + enc * 42) * pitchJitter;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startHz, now);
      osc.frequency.exponentialRampToValueAtTime((72 + enc * 18) * pitchJitter, now + 0.15);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime((env?.dampingHz ?? 560) * 0.42 - distNorm * 120, now);
      lp.Q.value = 1.9 + enc * 1.4;

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.105 * level, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);

      osc.connect(lp);
      lp.connect(g);
      this.routeEchoSpatial(g, x, y, -0.25, (0.78 + distNorm * 0.2) * (env?.reverbWetScale ?? 1), 4.8, 56);
      this.trackEchoVoice(osc);
      osc.start(now);
      osc.stop(now + 0.18);

      // Crisp limestone face reflection transient
      if (this.noiseBuffer) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        const nFilt = this.ctx.createBiquadFilter();
        nFilt.type = 'bandpass';
        nFilt.frequency.setValueAtTime((380 + enc * 160) * pitchJitter, now);
        nFilt.Q.value = 2.0;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.052 * level, now + 0.004);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
        nSrc.connect(nFilt);
        nFilt.connect(nGain);
        this.routeEchoSpatial(nGain, x, y, -0.25, 0.62 * (env?.reverbWetScale ?? 1), 4.8, 52);
        nSrc.start(now);
        nSrc.stop(now + 0.052);
      }

      if (env && env.taps.length > 0) {
        this.scheduleGeometricReflections(env, startHz * 0.8, 58, 0.068 * level, 0.17, 'sine', now, 3);
      } else {
        // Fallback staggered cavern slapback bounces
        const bounce1Delay = 0.062 + distNorm * 0.036;
        const bounce2Delay = bounce1Delay + 0.078 + distNorm * 0.03;
        const bounceSpecs = [
          { delay: bounce1Delay, hz: startHz * 0.78, gain: 0.044 * level, z: -0.9, xShift: 0 },
          {
            delay: bounce2Delay,
            hz: startHz * 0.58,
            gain: 0.025 * level,
            z: -1.7,
            xShift: x > this.listenerX / 0.05 ? -95 : 95,
          },
        ];
        for (const b of bounceSpecs) {
          const bOsc = this.ctx.createOscillator();
          const bLp = this.ctx.createBiquadFilter();
          const bGain = this.ctx.createGain();
          bOsc.type = 'sine';
          bOsc.frequency.setValueAtTime(b.hz, now + b.delay);
          bOsc.frequency.exponentialRampToValueAtTime(54, now + b.delay + 0.14);
          bLp.type = 'lowpass';
          bLp.frequency.setValueAtTime(420, now + b.delay);
          bGain.gain.setValueAtTime(0.0001, now + b.delay);
          bGain.gain.linearRampToValueAtTime(b.gain, now + b.delay + 0.007);
          bGain.gain.exponentialRampToValueAtTime(0.0001, now + b.delay + 0.16);
          bOsc.connect(bLp);
          bLp.connect(bGain);
          this.routeEchoSpatial(bGain, x + b.xShift, y, b.z, 0.92, 5.2, 58);
          bOsc.start(now + b.delay);
          bOsc.stop(now + b.delay + 0.17);
        }
      }
      return true;
    }

    if (surface === 'stalactite') {
      // Distinct dull hollow stalactite thud + pointed mineral ping + short bounce tap
      const thud = this.ctx.createOscillator();
      const thudLp = this.ctx.createBiquadFilter();
      const thudGain = this.ctx.createGain();
      thud.type = 'triangle';
      const thudHz = 295 * pitchJitter;
      thud.frequency.setValueAtTime(thudHz, now);
      thud.frequency.exponentialRampToValueAtTime(128 * pitchJitter, now + 0.085);
      thudLp.type = 'lowpass';
      thudLp.frequency.setValueAtTime(620, now);
      thudLp.Q.value = 2.4;
      thudGain.gain.setValueAtTime(0.0001, now);
      thudGain.gain.linearRampToValueAtTime(0.072 * level, now + 0.004);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      thud.connect(thudLp);
      thudLp.connect(thudGain);
      this.routeEchoSpatial(thudGain, x, y, 0.15, 0.72, 4.4, 52);
      this.trackEchoVoice(thud);
      thud.start(now);
      thud.stop(now + 0.105);

      // Pointed mineral ping overtone
      const ping = this.ctx.createOscillator();
      const pingBp = this.ctx.createBiquadFilter();
      const pingGain = this.ctx.createGain();
      const pingHz = 860 * pitchJitter;
      ping.type = 'sine';
      ping.frequency.setValueAtTime(pingHz, now);
      ping.frequency.exponentialRampToValueAtTime(pingHz * 0.82, now + 0.08);
      pingBp.type = 'bandpass';
      pingBp.frequency.setValueAtTime(980 - distNorm * 240, now);
      pingBp.Q.value = 3.2;
      pingGain.gain.setValueAtTime(0.0001, now);
      pingGain.gain.linearRampToValueAtTime(0.058 * level, now + 0.003);
      pingGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      ping.connect(pingBp);
      pingBp.connect(pingGain);
      this.routeEchoSpatial(pingGain, x, y, 0.2, 0.82, 4.4, 54);
      ping.start(now);
      ping.stop(now + 0.105);

      // Crisp mineral click transient
      if (this.noiseBuffer) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        const nFilt = this.ctx.createBiquadFilter();
        nFilt.type = 'bandpass';
        nFilt.frequency.setValueAtTime(1620 * pitchJitter, now);
        nFilt.Q.value = 4.5;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.048 * level, now + 0.002);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
        nSrc.connect(nFilt);
        nFilt.connect(nGain);
        this.routeEchoSpatial(nGain, x, y, 0.15, 0.65, 4.4, 50);
        nSrc.start(now);
        nSrc.stop(now + 0.034);
      }

      // Hollow stalactite bounce tap
      const bounceDelay = 0.052 + distNorm * 0.024;
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'sine';
      bOsc.frequency.setValueAtTime(pingHz * 0.86, now + bounceDelay);
      bOsc.frequency.exponentialRampToValueAtTime(pingHz * 0.72, now + bounceDelay + 0.08);
      bGain.gain.setValueAtTime(0.0001, now + bounceDelay);
      bGain.gain.linearRampToValueAtTime(0.03 * level, now + bounceDelay + 0.004);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + bounceDelay + 0.09);
      bOsc.connect(bGain);
      this.routeEchoSpatial(bGain, x, y, -0.5, 0.88, 4.8, 56);
      bOsc.start(now + bounceDelay);
      bOsc.stop(now + bounceDelay + 0.1);
      return true;
    }

    if (surface === 'moving') {
      // Heavy hollow basalt/metallic clack for drifting boulders & swinging pendulums
      const body = this.ctx.createOscillator();
      const ring = this.ctx.createOscillator();
      const ring2 = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const ringGain = this.ctx.createGain();

      body.type = 'triangle';
      body.frequency.setValueAtTime(148 * pitchJitter, now);
      body.frequency.exponentialRampToValueAtTime(64 * pitchJitter, now + 0.13);

      ring.type = 'sine';
      ring.frequency.setValueAtTime(475 * pitchJitter, now);
      ring.frequency.exponentialRampToValueAtTime(415 * pitchJitter, now + 0.15);

      ring2.type = 'sine';
      ring2.frequency.setValueAtTime(725 * pitchJitter, now);
      ring2.frequency.exponentialRampToValueAtTime(650 * pitchJitter, now + 0.14);
      ringGain.gain.value = 0.48;

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.094 * level, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);

      body.connect(g);
      ring.connect(ringGain);
      ring2.connect(ringGain);
      ringGain.connect(g);
      this.routeEchoSpatial(g, x, y, 0.25, 0.82, 4.8, 58);
      this.trackEchoVoice(body);
      body.start(now);
      ring.start(now);
      ring2.start(now);
      body.stop(now + 0.18);
      ring.stop(now + 0.18);
      ring2.stop(now + 0.16);

      // Resonant boulder/pendulum bounce
      const bounceDelay = 0.068;
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'triangle';
      bOsc.frequency.setValueAtTime(690 * pitchJitter, now + bounceDelay);
      bOsc.frequency.exponentialRampToValueAtTime(500 * pitchJitter, now + bounceDelay + 0.1);
      bGain.gain.setValueAtTime(0.0001, now + bounceDelay);
      bGain.gain.linearRampToValueAtTime(0.036 * level, now + bounceDelay + 0.005);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + bounceDelay + 0.12);
      bOsc.connect(bGain);
      this.routeEchoSpatial(bGain, x, y, -0.4, 0.9, 5.0, 58);
      bOsc.start(now + bounceDelay);
      bOsc.stop(now + bounceDelay + 0.13);
      return true;
    }

    if (surface === 'crystal') {
      // Sparkling crystalline shimmer echo: glassy harmonic triad + chorus detune + double shimmer bounce
      const freqs = [1760, 2637, 2644, 3520];
      freqs.forEach((baseF, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const t = now + (idx === 2 ? 0.022 : idx * 0.02);
        osc.type = idx === 3 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(baseF * (0.985 + (pitchJitter - 0.94) * 0.3), t);
        const amp = (idx === 0 ? 0.062 : idx === 1 ? 0.044 : idx === 2 ? 0.032 : 0.026) * level;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(amp, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
        osc.connect(g);
        this.routeEchoSpatial(g, x, y, 0.25, 0.96, 5.0, 58);
        if (idx === 0) this.trackEchoVoice(osc);
        osc.start(t);
        osc.stop(t + 0.4);
      });

      // Double cascading crystalline sparkle bounces
      const shimmerBounces = [
        { delay: 0.088, freq: 3136, gain: 0.028 * level, dur: 0.25 },
        { delay: 0.172, freq: 4186, gain: 0.018 * level, dur: 0.22 },
      ];
      for (const sb of shimmerBounces) {
        const bT = now + sb.delay;
        const bOsc = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(sb.freq, bT);
        bGain.gain.setValueAtTime(0.0001, bT);
        bGain.gain.linearRampToValueAtTime(sb.gain, bT + 0.007);
        bGain.gain.exponentialRampToValueAtTime(0.0001, bT + sb.dur);
        bOsc.connect(bGain);
        this.routeEchoSpatial(bGain, x, y, -0.35, 0.96, 5.5, 60);
        bOsc.start(bT);
        bOsc.stop(bT + sb.dur + 0.02);
      }
      return true;
    }

    if (surface === 'owl') {
      // Subtle feathered rustle + soft muffled low-chirp organic echo
      const chirp = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      chirp.type = 'sine';
      chirp.frequency.setValueAtTime(425 * pitchJitter, now);
      chirp.frequency.exponentialRampToValueAtTime(285 * pitchJitter, now + 0.13);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(760, now);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.068 * level, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      chirp.connect(lp);
      lp.connect(g);
      this.routeEchoSpatial(g, x, y, 0.35, 0.74, 5.0, 56);
      this.trackEchoVoice(chirp);
      chirp.start(now);
      chirp.stop(now + 0.18);

      // Soft feathered rustle puff
      if (this.noiseBuffer) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        const nFilt = this.ctx.createBiquadFilter();
        nFilt.type = 'bandpass';
        nFilt.frequency.setValueAtTime(320, now);
        nFilt.Q.value = 1.5;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.055 * level, now + 0.02);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        nSrc.connect(nFilt);
        nFilt.connect(nGain);
        this.routeEchoSpatial(nGain, x, y, 0.35, 0.52, 4.5, 48);
        nSrc.start(now);
        nSrc.stop(now + 0.12);
      }
      return true;
    }

    if (surface === 'boss') {
      // Deep ancient bone/crystal harmonic resonance when player sonar washes over a Boss Bat
      const low = this.ctx.createOscillator();
      const chime = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      low.type = 'triangle';
      low.frequency.setValueAtTime(164 * pitchJitter, now);
      low.frequency.exponentialRampToValueAtTime(92 * pitchJitter, now + 0.24);
      chime.type = 'sine';
      chime.frequency.setValueAtTime(660 * pitchJitter, now);
      chime.frequency.exponentialRampToValueAtTime(495 * pitchJitter, now + 0.22);

      const cGain = this.ctx.createGain();
      cGain.gain.value = 0.38;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11 * level, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

      low.connect(g);
      chime.connect(cGain);
      cGain.connect(g);
      this.routeEchoSpatial(g, x, y, 0.3, 0.92, 6.0, 68);
      this.trackEchoVoice(low);
      low.start(now);
      chime.start(now);
      low.stop(now + 0.28);
      chime.stop(now + 0.26);
      return true;
    }

    if (surface === 'relic') {
      // Mystical ancient bronze-and-crystal resonance chime when sonar uncovers a hidden relic
      const bellFreqs = [587.33, 880.0, 1174.66, 1760.0]; // D5 A5 D6 A6 open fifth ancient chord
      bellFreqs.forEach((f, idx) => {
        if (!this.ctx) return;
        const t = now + idx * 0.028;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f * (0.99 + (pitchJitter - 0.94) * 0.16), t);
        const amp = (idx === 0 ? 0.075 : idx === 1 ? 0.055 : idx === 2 ? 0.042 : 0.028) * level;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(amp, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
        osc.connect(g);
        this.routeEchoSpatial(g, x, y, 0.3, 0.98, 5.5, 64);
        if (idx === 0) this.trackEchoVoice(osc);
        osc.start(t);
        osc.stop(t + 0.55);
      });
      return true;
    }

    // 'moth': Delicate fluttering high chime
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1568 * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(2093 * pitchJitter, now + 0.15);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.065 * level, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(gain);
    this.routeEchoSpatial(gain, x, y, 0.2, 0.76, 5.0, 54);
    this.trackEchoVoice(osc);
    osc.start(now);
    osc.stop(now + 0.26);
    return true;
  }

  public playRelicCollect(x: number, y: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Deep resonant ancient temple bell fundamental
    const gong = this.ctx.createOscillator();
    const gongG = this.ctx.createGain();
    gong.type = 'triangle';
    gong.frequency.setValueAtTime(196.0, now); // G3 warm bronze resonance
    gong.frequency.exponentialRampToValueAtTime(194.5, now + 0.95);
    gongG.gain.setValueAtTime(0.0001, now);
    gongG.gain.linearRampToValueAtTime(0.16, now + 0.018);
    gongG.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
    gong.connect(gongG);
    this.routeSpatial(gongG, x, y, 0.2, 0.96, 7, 68);
    gong.start(now);
    gong.stop(now + 1.02);

    // Regal ascending golden-cyan ancient artifact chime arpeggio
    const notes = [587.33, 880.0, 1174.66, 1479.98, 1760.0, 2349.32]; // D5 A5 D6 F#6 A6 D7
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.052;
      const osc = this.ctx.createOscillator();
      const shimmer = this.ctx.createOscillator();
      const shG = this.ctx.createGain();
      const g = this.ctx.createGain();

      osc.type = 'sine';
      shimmer.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      shimmer.frequency.setValueAtTime(freq * 1.5, t);
      shG.gain.value = 0.24;

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.115, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);

      osc.connect(g);
      shimmer.connect(shG);
      shG.connect(g);
      this.routeSpatial(g, x, y, 0.35, 0.96, 6.5, 65);
      osc.start(t);
      shimmer.start(t);
      osc.stop(t + 0.66);
      shimmer.stop(t + 0.66);
    });
  }

  public playCrystalEcho(x: number, y: number, dist = 160, intensity = 0.85): void {
    this.playSurfaceEcho('crystal', x, y, dist, intensity);
  }

  public playCrystalCollect(x: number, y: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Crisp crystalline bell arpeggio with glassy harmonic sparkle + cave reverb
    const chord = [1046.5, 1318.51, 1567.98, 2093.0, 2637.02]; // C6 E6 G6 C7 E7
    chord.forEach((freq, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.042;
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      overtone.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      overtone.frequency.setValueAtTime(freq * 2.005, t);

      const overGain = this.ctx.createGain();
      overGain.gain.value = 0.22;

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);

      osc.connect(gain);
      overtone.connect(overGain);
      overGain.connect(gain);
      this.routeSpatial(gain, x, y, 0.3, 0.95, 6, 55);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.52);
      overtone.stop(t + 0.52);
    });
  }

  public playMothEcho(x = 0, y = 0, dist = 160, intensity = 0.8): void {
    this.playSurfaceEcho('moth', x, y, dist, intensity);
  }

  public playMothCollect(x?: number, y?: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [880, 1174.66, 1567.98]; // A5, D6, G6
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.055;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(gain);
      this.routeSpatial(gain, x, y, 0.2, 0.65, 6, 55);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playWingFlap(): void {
    if (this.muted || !this.ctx || !this.dryBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFlapTime < 0.24) return;
    this.lastFlapTime = now;

    const bufferSize = Math.floor(this.ctx.sampleRate * 0.08);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.Q.setValueAtTime(1.8, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.048, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);
    noise.start(now);
  }

  /**
   * Eerie 3D positional owl warning screech + immediate takeoff wing burst when woken
   * by a loud sonar pulse, positioned at the owl's 3D world coordinates.
   */
  public playOwlWake(x?: number, y?: number): void {
    this.owlWakeCount += 1;
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. Primary piercing owl shriek with rapid FM warble/tremolo
    const shriek = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const shriekFilter = this.ctx.createBiquadFilter();
    const shriekGain = this.ctx.createGain();

    shriek.type = 'sawtooth';
    shriek.frequency.setValueAtTime(1680, now);
    shriek.frequency.exponentialRampToValueAtTime(2380, now + 0.065);
    shriek.frequency.exponentialRampToValueAtTime(1220, now + 0.44);
    shriek.frequency.exponentialRampToValueAtTime(760, now + 0.62);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(31, now);
    lfoGain.gain.setValueAtTime(115, now);
    lfo.connect(lfoGain);
    lfoGain.connect(shriek.frequency);

    shriekFilter.type = 'bandpass';
    shriekFilter.frequency.setValueAtTime(1950, now);
    shriekFilter.frequency.exponentialRampToValueAtTime(980, now + 0.58);
    shriekFilter.Q.setValueAtTime(3.4, now);

    shriekGain.gain.setValueAtTime(0.0001, now);
    shriekGain.gain.linearRampToValueAtTime(0.24, now + 0.028);
    shriekGain.gain.setValueAtTime(0.21, now + 0.14);
    shriekGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.64);

    shriek.connect(shriekFilter);
    shriekFilter.connect(shriekGain);
    this.routeSpatial(shriekGain, x, y, 0.45, 0.94, 5.5, 68);

    shriek.start(now);
    lfo.start(now);
    shriek.stop(now + 0.66);
    lfo.stop(now + 0.66);

    // 2. Eerie lower vocal formant harmonic for menace & body
    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(840, now);
    body.frequency.exponentialRampToValueAtTime(390, now + 0.52);
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.14, now + 0.04);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
    body.connect(bodyGain);
    this.routeSpatial(bodyGain, x, y, 0.4, 0.88, 5.5, 66);
    body.start(now);
    body.stop(now + 0.58);

    // 3. Raspy beak-hiss noise layer on shriek attack
    if (this.noiseBuffer) {
      const hiss = this.ctx.createBufferSource();
      hiss.buffer = this.noiseBuffer;
      const hissFilt = this.ctx.createBiquadFilter();
      hissFilt.type = 'bandpass';
      hissFilt.frequency.setValueAtTime(2450, now);
      hissFilt.frequency.exponentialRampToValueAtTime(1350, now + 0.28);
      hissFilt.Q.value = 2.6;
      const hissGain = this.ctx.createGain();
      hissGain.gain.setValueAtTime(0.0001, now);
      hissGain.gain.linearRampToValueAtTime(0.13, now + 0.02);
      hissGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      hiss.connect(hissFilt);
      hissFilt.connect(hissGain);
      this.routeSpatial(hissGain, x, y, 0.45, 0.85, 5.0, 62);
      hiss.start(now);
      hiss.stop(now + 0.32);
    }

    // 4. Immediate takeoff wing-beat burst so the player hears the owl launch into flight
    if (x !== undefined && y !== undefined) {
      this.scheduleOwlWingBeatAt(x, y, 0.72, 1.15, now + 0.14);
      this.scheduleOwlWingBeatAt(x, y, 0.64, 1.0, now + 0.33);
    }
  }

  private scheduleOwlWingBeatAt(
    x: number,
    y: number,
    closeness: number,
    speedRatio: number,
    startTime: number
  ): void {
    if (!this.ctx || !this.wingNoiseBuffer) return;
    const clampedClose = Math.max(0.08, Math.min(1, closeness));
    const dur = 0.22;

    // Layer 1: Low-pass filtered feathered noise burst / whoosh
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.wingNoiseBuffer;
    noise.playbackRate.setValueAtTime(0.88 + speedRatio * 0.22, startTime);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340 + clampedClose * 420, startTime);
    lp.frequency.exponentialRampToValueAtTime(125 + clampedClose * 65, startTime + dur);
    lp.Q.setValueAtTime(1.65, startTime);

    const gain = this.ctx.createGain();
    const vol = (0.085 + clampedClose * 0.16) * Math.min(1.25, Math.max(0.65, speedRatio));
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.036);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    noise.connect(lp);
    lp.connect(gain);
    this.routeSpatial(gain, x, y, 0.45, 0.52, 4.2, 46);
    noise.start(startTime);
    noise.stop(startTime + dur + 0.02);

    // Layer 2: Soft low-frequency air-displacement thump on heavy downstroke
    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(98 + clampedClose * 26, startTime);
    thump.frequency.exponentialRampToValueAtTime(42, startTime + 0.15);
    thumpGain.gain.setValueAtTime(0.0001, startTime);
    thumpGain.gain.linearRampToValueAtTime(0.04 + clampedClose * 0.085, startTime + 0.025);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.16);
    thump.connect(thumpGain);
    this.routeSpatial(thumpGain, x, y, 0.45, 0.38, 4.2, 42);
    thump.start(startTime);
    thump.stop(startTime + 0.17);
  }

  /**
   * Rhythmic 3D positional wing-beat whoosh (low-pass filtered noise burst + air thump)
   * that pans and attenuates with distance/direction as a hunting owl approaches or circles.
   */
  public playOwlWingBeat(x: number, y: number, closeness: number, speedRatio = 1.0): void {
    this.owlWingBeatCount += 1;
    if (this.muted || !this.ctx) return;
    this.scheduleOwlWingBeatAt(x, y, closeness, speedRatio, this.ctx.currentTime);
  }

  /**
   * Spatialized eerie low cavern owl hoot echoing through the dark.
   */
  public playOwlHoot(x: number, y: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(325, now);
    osc.frequency.exponentialRampToValueAtTime(245, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(218, now + 0.36);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    osc.connect(gain);
    this.routeSpatial(gain, x, y, 0.45, 0.92, 6, 58);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  public playWallHit(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.24);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    this.routeSpatial(gain, undefined, undefined, 0, 0.6, 5, 40);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playExitFanfare(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5]; // C5 E5 G5 C6 E6
    chord.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.075;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      osc.connect(gain);
      this.routeSpatial(gain, undefined, undefined, 0, 0.85, 8, 60);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  /**
   * Modulates ambient cave wind pitch/resonance and master cavern reverb depth
   * based on how deep the bat is in the caverns (0 = shallow entrance, 1 = deep abyss).
   */
  public updateCaveDepth(depthFactor: number, isPlaying: boolean): void {
    const d = Math.max(0, Math.min(1, depthFactor));
    this.lastDepthFactor = d;
    const targetBodyHz = 390 - d * 255; // 390 Hz near entrance -> 135 Hz deep abyss
    this.currentWindPitchHz = targetBodyHz;

    if (this.ambienceEl && !this.ambienceEl.paused) {
      const targetRate = Math.max(0.8, Math.min(1.02, 1.0 - d * 0.16));
      if (Math.abs(this.ambienceEl.playbackRate - targetRate) > 0.01) {
        this.ambienceEl.playbackRate = targetRate;
      }
    }

    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.windBodyFilter) {
      // Shift wind resonance noticeably deeper and more cavernous as the bat flies deeper
      const targetBodyQ = 1.45 + d * 2.55;
      this.windBodyFilter.frequency.setTargetAtTime(targetBodyHz, now, 0.22);
      this.windBodyFilter.Q.setTargetAtTime(targetBodyQ, now, 0.22);
    }
    if (this.windWhistleFilter) {
      const targetWhistleHz = 780 - d * 470; // 780 Hz -> 310 Hz
      this.windWhistleFilter.frequency.setTargetAtTime(targetWhistleHz, now, 0.22);
    }
    if (this.windSubFilter) {
      const targetSubHz = 145 - d * 83; // 145 Hz -> 62 Hz deep cavern pressure
      this.windSubFilter.frequency.setTargetAtTime(targetSubHz, now, 0.24);
    }
    if (this.windDryGain && this.windWetGain && this.windWhistleGain) {
      const dryTarget = isPlaying ? 0.085 + d * 0.065 : 0.052;
      const wetTarget = 0.36 + d * 0.62;
      const whistleTarget = isPlaying ? 0.024 + d * 0.028 : 0.014;
      this.windDryGain.gain.setTargetAtTime(dryTarget, now, 0.24);
      this.windWetGain.gain.setTargetAtTime(wetTarget, now, 0.24);
      this.windWhistleGain.gain.setTargetAtTime(whistleTarget, now, 0.24);
    }
    if (this.windSubGain) {
      const subTarget = isPlaying ? 0.024 + d * 0.072 : 0.016;
      this.windSubGain.gain.setTargetAtTime(subTarget, now, 0.25);
    }
    this.applyReverbAcousticMix(now);
  }

  /**
   * Dynamically adjusts cavern reverb wet send, pre-delay, tight-vs-cathedral reverb tail crossfade,
   * and low-pass damping based on the actual raycasted cavern geometry around the player.
   */
  public updateAcousticSpace(
    enclosure: number,
    avgWallDist: number,
    openness = 0.25,
    corridorWidth = 360,
    reverbTailSec = 2.25,
    preDelaySec = 0.028
  ): void {
    this.acousticEnclosure = Math.max(0, Math.min(1, enclosure));
    this.acousticOpenness = Math.max(0, Math.min(1, openness));
    this.acousticAvgWallDist = Math.max(40, Math.min(660, avgWallDist));
    this.acousticCorridorWidth = Math.max(90, Math.min(1200, corridorWidth));
    this.acousticReverbTailSec = Math.max(1.0, Math.min(4.0, reverbTailSec));
    this.acousticPreDelaySec = Math.max(0.01, Math.min(0.08, preDelaySec));
    if (!this.ctx) return;
    this.applyReverbAcousticMix(this.ctx.currentTime);
  }

  private applyReverbAcousticMix(now: number): void {
    const d = this.lastDepthFactor;
    const enc = this.acousticEnclosure;
    const open = this.acousticOpenness;
    // Open chambers & side-tunnel openings get lush spacious reverb; narrow tunnels get tighter slapbacks
    const openBonus = (1 - enc) * 0.28 + open * 0.22;
    if (this.reverbSend) {
      const targetSend = Math.max(0.28, Math.min(1.24, 0.36 + d * 0.4 + openBonus));
      this.reverbSend.gain.setTargetAtTime(targetSend, now, 0.2);
    }
    if (this.reverbPreDelay) {
      this.reverbPreDelay.delayTime.setTargetAtTime(this.acousticPreDelaySec, now, 0.18);
    }
    // Crossfade between tight limestone tunnel IR and deep expansive cathedral/abyss IR
    const cathedralWeight = Math.max(0.12, Math.min(0.95, (1 - enc) * 0.72 + open * 0.25 + d * 0.18));
    const tightWeight = Math.max(0.1, 1.05 - cathedralWeight * 0.75);
    if (this.reverbTightGain) {
      this.reverbTightGain.gain.setTargetAtTime(tightWeight, now, 0.22);
    }
    if (this.reverbCathedralGain) {
      this.reverbCathedralGain.gain.setTargetAtTime(cathedralWeight, now, 0.22);
    }
    if (this.reverbDamp) {
      // Tight limestone tunnels sound brighter/more resonant; wide deep chambers absorb highs
      const targetHz = Math.max(1150, Math.min(4400, 2850 - d * 1300 + enc * 720 + open * 240));
      this.reverbDamp.frequency.setTargetAtTime(targetHz, now, 0.2);
    }
  }

  /**
   * Drives the soft, steady resonant echolocation hum used to summon spectral ghost bats.
   */
  public updateHum(isHumming: boolean, humStrength: number, depthFactor: number): void {
    if (!this.ctx || !this.humGain || !this.humOscMain || !this.humOscFifth || !this.humOscOctave || !this.humFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const d = Math.max(0, Math.min(1, depthFactor));
    const s = Math.max(0, Math.min(1, humStrength));

    if (!isHumming || this.muted) {
      this.humGain.gain.setTargetAtTime(0.0001, now, 0.14);
      return;
    }

    // Subtle pitch deepening in deeper caverns (A3 220Hz -> G3 196Hz)
    const rootHz = 220 - d * 24;
    this.humOscMain.frequency.setTargetAtTime(rootHz, now, 0.12);
    this.humOscFifth.frequency.setTargetAtTime(rootHz * 1.5, now, 0.12);
    this.humOscOctave.frequency.setTargetAtTime(rootHz * 2.0, now, 0.12);
    this.humFilter.frequency.setTargetAtTime(340 + s * 220 - d * 70, now, 0.12);

    const targetGain = 0.042 + s * 0.046;
    this.humGain.gain.setTargetAtTime(targetGain, now, 0.11);
  }

  /**
   * Soft ethereal chime when spectral ghost bat companions materialize.
   */
  public playGhostSummon(x?: number, y?: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [659.25, 987.77, 1318.51]; // E5, B5, E6
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t + 0.35);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.048, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(gain);
      this.routeSpatial(gain, x, y, 0.4, 0.92, 6, 55);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  /**
   * Crisp harmonic UI chime for equipping skins/trails.
   */
  public playUiConfirm(): void {
    if (this.muted || !this.ctx || !this.dryBus) return;
    const now = this.ctx.currentTime;
    const freqs = [784, 1174.66];
    freqs.forEach((freq, i) => {
      if (!this.ctx || !this.dryBus) return;
      const t = now + i * 0.05;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.dryBus);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  /**
   * Spatialized echoing cavern water drip whose pitch, resonance, and echo spacing
   * deepen noticeably as the bat flies deeper into the caverns.
   */
  public playCaveDrip(x?: number, y?: number, depthFactor = 0): void {
    this.caveDripCount += 1;
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const d = Math.max(0, Math.min(1, depthFactor));

    // Pitch shifts noticeably downward in deeper caverns (shallow: ~1380-1780Hz, deep: ~520-780Hz)
    const minHz = 1380 - d * 860;
    const spanHz = 400 - d * 140;
    const baseFreq = minHz + Math.random() * spanHz;
    const reverbWet = 0.84 + d * 0.26;

    const triggerDrop = (startTime: number, freq: number, vol: number, xOff: number, zOff: number, isPrimary: boolean) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const bp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      // Authentic upward resonant bubble-plop chirp
      const sweepDur = 0.062 + d * 0.028;
      const totalDur = 0.11 + d * 0.065;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.frequency.exponentialRampToValueAtTime(freq * (1.68 - d * 0.18), startTime + sweepDur);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq * 1.28, startTime);
      bp.Q.value = 1.9 + d * 2.1;

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(vol, startTime + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + totalDur);

      osc.connect(bp);
      bp.connect(gain);
      this.routeSpatial(
        gain,
        x !== undefined ? x + xOff : undefined,
        y,
        zOff,
        reverbWet,
        6.5,
        54
      );
      osc.start(startTime);
      osc.stop(startTime + totalDur + 0.03);

      // Subtle micro-splash transient on primary droplet impact
      if (isPrimary && this.noiseBuffer) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        const nFilt = this.ctx.createBiquadFilter();
        nFilt.type = 'bandpass';
        nFilt.frequency.setValueAtTime(freq * 1.9, startTime);
        nFilt.Q.value = 3.2;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, startTime);
        nGain.gain.linearRampToValueAtTime(vol * 0.24, startTime + 0.003);
        nGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.026);
        nSrc.connect(nFilt);
        nFilt.connect(nGain);
        this.routeSpatial(nGain, x, y, zOff, reverbWet * 0.7, 6.5, 48);
        nSrc.start(startTime);
        nSrc.stop(startTime + 0.03);
      }
    };

    // Primary water droplet
    triggerDrop(now, baseFreq, 0.095 + d * 0.035, 0, -0.8, true);

    // Cavernous echoing reflections (more spaced and prominent in deeper caverns)
    const echo1Delay = 0.11 + d * 0.11;
    const echo2Delay = echo1Delay + 0.13 + d * 0.12;
    triggerDrop(now + echo1Delay, baseFreq * 0.94, 0.048 + d * 0.022, 80, -1.6, false);
    triggerDrop(now + echo2Delay, baseFreq * 0.87, 0.026 + d * 0.016, -90, -2.4, false);
    if (d > 0.22) {
      const echo3Delay = echo2Delay + 0.15 + d * 0.12;
      triggerDrop(now + echo3Delay, baseFreq * 0.81, 0.014 + d * 0.012, 55, -3.2, false);
    }
  }

  /**
   * 3D positional ancient boss bat screech (deep echoing harmonic roar + sub-cavern boom + geometric wall reflections).
   */
  public playBossScreech(
    x: number,
    y: number,
    isTelegraph = false,
    env?: AcousticEnvironmentProfile
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    const main = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    main.type = 'sawtooth';
    if (isTelegraph) {
      // Rising ominous inhale screech before releasing crimson shockwave
      main.frequency.setValueAtTime(240, now);
      main.frequency.exponentialRampToValueAtTime(760, now + 0.55);
      main.frequency.exponentialRampToValueAtTime(520, now + 0.72);
    } else {
      // Awakening ancient cavern roar
      main.frequency.setValueAtTime(620, now);
      main.frequency.exponentialRampToValueAtTime(195, now + 0.78);
    }

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(isTelegraph ? 24 : 18, now);
    lfoGain.gain.setValueAtTime(isTelegraph ? 52 : 38, now);
    lfo.connect(lfoGain);
    lfoGain.connect(main.frequency);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isTelegraph ? 880 : 540, now);
    bp.Q.setValueAtTime(2.6, now);

    const dur = isTelegraph ? 0.72 : 0.85;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(isTelegraph ? 0.19 : 0.23, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    main.connect(bp);
    bp.connect(g);
    this.routeSpatial(g, x, y, 0.5, 0.96 * (env?.reverbWetScale ?? 1), 8.0, 88);
    main.start(now);
    lfo.start(now);
    main.stop(now + dur + 0.04);
    lfo.stop(now + dur + 0.04);

    // Sub-cavern resonance boom
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isTelegraph ? 95 : 125, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.65);
    subG.gain.setValueAtTime(0.0001, now);
    subG.gain.linearRampToValueAtTime(0.18, now + 0.04);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    sub.connect(subG);
    this.routeSpatial(subG, x, y, 0.2, 0.72 * (env?.reverbWetScale ?? 1), 9.0, 90);
    sub.start(now);
    sub.stop(now + 0.72);

    if (env && env.taps.length > 0) {
      this.scheduleGeometricReflections(
        env,
        isTelegraph ? 460 : 380,
        isTelegraph ? 260 : 120,
        0.13,
        0.52,
        'triangle',
        now + 0.06,
        4
      );
    }
  }

  /**
   * Massive booming echolocation roar + deep sub-cavern resonance + geometry-driven multi-bounce
   * cave reverberation when an ancient boss bat unleashes its rhythmic shockwave ring.
   * Spatialized in 3D + stereo panned so players can sense the boss's direction in pitch darkness.
   */
  public playBossWaveEmit(x: number, y: number, env?: AcousticEnvironmentProfile): void {
    this.bossRoarCount += 1;
    if (this.muted || !this.ctx || !this.dryBus || !this.reverbSend) return;
    const now = this.ctx.currentTime;

    // Compute directional stereo pan (-0.88..0.88) & distance attenuation from player listener
    const wx = caveToWorldX(x);
    const wy = caveToWorldY(y);
    const relX = wx - this.listenerX;
    const relY = wy - this.listenerY;
    const worldDist = Math.hypot(relX, relY);
    const stereoPan = Math.max(-0.88, Math.min(0.88, relX / 15.0));
    const distAtten = Math.max(0.28, Math.min(1.0, 1.0 / (1.0 + Math.max(0, worldDist - 6.0) * 0.055)));

    // Dedicated stereo panner bus for the deep low-end + multi-tap cave reverberations
    const createDirBus = (panVal: number, gainVal: number, wetVal: number): GainNode => {
      const g = this.ctx!.createGain();
      g.gain.value = gainVal * distAtten;
      if (typeof this.ctx!.createStereoPanner === 'function') {
        const sp = this.ctx!.createStereoPanner();
        sp.pan.setValueAtTime(Math.max(-1, Math.min(1, panVal)), now);
        g.connect(sp);
        sp.connect(this.dryBus!);
        if (wetVal > 0.01) {
          const w = this.ctx!.createGain();
          w.gain.value = wetVal;
          sp.connect(w);
          w.connect(this.reverbSend!);
        }
      } else {
        g.connect(this.dryBus!);
        if (wetVal > 0.01) {
          const w = this.ctx!.createGain();
          w.gain.value = wetVal;
          g.connect(w);
          w.connect(this.reverbSend!);
        }
      }
      return g;
    };

    // 1. Massive Sub-Cavern Boom (chest-rattling 116Hz -> 34Hz shockwave drop)
    const subOsc = this.ctx.createOscillator();
    const subHarm = this.ctx.createOscillator();
    const subLp = this.ctx.createBiquadFilter();
    const subEnv = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(116, now);
    subOsc.frequency.exponentialRampToValueAtTime(46, now + 0.34);
    subOsc.frequency.exponentialRampToValueAtTime(34, now + 1.05);

    subHarm.type = 'triangle';
    subHarm.frequency.setValueAtTime(174, now);
    subHarm.frequency.exponentialRampToValueAtTime(68, now + 0.42);
    subHarm.frequency.exponentialRampToValueAtTime(48, now + 0.95);

    const subHarmG = this.ctx.createGain();
    subHarmG.gain.value = 0.45;

    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(240, now);
    subLp.frequency.exponentialRampToValueAtTime(95, now + 0.95);
    subLp.Q.setValueAtTime(2.6, now);

    subEnv.gain.setValueAtTime(0.0001, now);
    subEnv.gain.linearRampToValueAtTime(0.36, now + 0.024);
    subEnv.gain.setValueAtTime(0.31, now + 0.14);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, now + 1.12);

    subOsc.connect(subLp);
    subHarm.connect(subHarmG);
    subHarmG.connect(subLp);
    subLp.connect(subEnv);
    subEnv.connect(createDirBus(stereoPan * 0.78, 1.0, 0.72 * (env?.reverbWetScale ?? 1)));

    subOsc.start(now);
    subHarm.start(now);
    subOsc.stop(now + 1.15);
    subHarm.stop(now + 1.0);

    // 2. FM-Growling Ancient Echolocation Roar (dual detuned oscillators + roaring FM LFO)
    const roarA = this.ctx.createOscillator();
    const roarB = this.ctx.createOscillator();
    const growlLfo = this.ctx.createOscillator();
    const growlDepth = this.ctx.createGain();
    const roarFilt = this.ctx.createBiquadFilter();
    const roarGain = this.ctx.createGain();

    roarA.type = 'sawtooth';
    roarA.frequency.setValueAtTime(355, now);
    roarA.frequency.exponentialRampToValueAtTime(148, now + 0.38);
    roarA.frequency.exponentialRampToValueAtTime(84, now + 0.88);

    roarB.type = 'sawtooth';
    roarB.frequency.setValueAtTime(532, now);
    roarB.frequency.exponentialRampToValueAtTime(218, now + 0.36);
    roarB.frequency.exponentialRampToValueAtTime(118, now + 0.84);

    growlLfo.type = 'sine';
    growlLfo.frequency.setValueAtTime(34, now);
    growlLfo.frequency.exponentialRampToValueAtTime(19, now + 0.85);
    growlDepth.gain.setValueAtTime(62, now);
    growlDepth.gain.exponentialRampToValueAtTime(18, now + 0.85);
    growlLfo.connect(growlDepth);
    growlDepth.connect(roarA.frequency);
    growlDepth.connect(roarB.frequency);

    roarFilt.type = 'lowpass';
    roarFilt.frequency.setValueAtTime(1750, now);
    roarFilt.frequency.exponentialRampToValueAtTime(310, now + 0.85);
    roarFilt.Q.setValueAtTime(3.6, now);

    roarGain.gain.setValueAtTime(0.0001, now);
    roarGain.gain.linearRampToValueAtTime(0.26, now + 0.022);
    roarGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);

    roarA.connect(roarFilt);
    roarB.connect(roarFilt);
    roarFilt.connect(roarGain);
    this.routeSpatial(roarGain, x, y, 0.45, 0.98 * (env?.reverbWetScale ?? 1), 9.0, 96);

    roarA.start(now);
    roarB.start(now);
    growlLfo.start(now);
    roarA.stop(now + 0.95);
    roarB.stop(now + 0.9);
    growlLfo.stop(now + 0.95);

    // 3. Piercing Ancient Bat Sonar Cry Overtone (gives clear echolocation character)
    const cry = this.ctx.createOscillator();
    const cryBp = this.ctx.createBiquadFilter();
    const cryGain = this.ctx.createGain();
    cry.type = 'triangle';
    cry.frequency.setValueAtTime(1720, now);
    cry.frequency.exponentialRampToValueAtTime(590, now + 0.46);
    cryBp.type = 'bandpass';
    cryBp.frequency.setValueAtTime(1450, now);
    cryBp.frequency.exponentialRampToValueAtTime(680, now + 0.46);
    cryBp.Q.setValueAtTime(3.2, now);
    cryGain.gain.setValueAtTime(0.0001, now);
    cryGain.gain.linearRampToValueAtTime(0.14, now + 0.015);
    cryGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    cry.connect(cryBp);
    cryBp.connect(cryGain);
    this.routeSpatial(cryGain, x, y, 0.55, 0.96 * (env?.reverbWetScale ?? 1), 8.5, 92);
    cry.start(now);
    cry.stop(now + 0.54);

    // 4. Thunderous Cavern Air-Blast Shock Front
    if (this.noiseBuffer) {
      const blast = this.ctx.createBufferSource();
      blast.buffer = this.noiseBuffer;
      blast.playbackRate.setValueAtTime(0.55, now);
      const blastFilt = this.ctx.createBiquadFilter();
      blastFilt.type = 'bandpass';
      blastFilt.frequency.setValueAtTime(620, now);
      blastFilt.frequency.exponentialRampToValueAtTime(160, now + 0.48);
      blastFilt.Q.setValueAtTime(1.4, now);
      const blastGain = this.ctx.createGain();
      blastGain.gain.setValueAtTime(0.0001, now);
      blastGain.gain.linearRampToValueAtTime(0.18, now + 0.018);
      blastGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.54);
      blast.connect(blastFilt);
      blastFilt.connect(blastGain);
      this.routeSpatial(blastGain, x, y, 0.3, 0.92 * (env?.reverbWetScale ?? 1), 8.5, 92);
      blast.start(now);
      blast.stop(now + 0.58);
    }

    // 5. Geometry-Driven Multi-Bounce Cave Reverberation (1st-order wall impacts + 2nd-order cathedral bounces)
    if (env && env.taps.length > 0) {
      this.acousticReflectionCount += env.taps.length;
      env.taps.forEach((tap, idx) => {
        if (!this.ctx) return;
        const isSecond = tap.order === 2;
        const t = now + 0.06 + tap.delaySec * (isSecond ? 1.55 : 1.25 + idx * 0.14);
        const dur = (isSecond ? 0.72 : 0.52) + (1 - env.enclosure) * 0.28;
        const tOsc = this.ctx.createOscillator();
        const tLp = this.ctx.createBiquadFilter();
        const tGain = this.ctx.createGain();
        tOsc.type = isSecond ? 'sine' : 'triangle';
        const startHz = Math.max(96, (isSecond ? 210 : 275) - idx * 24);
        const endHz = Math.max(40, (isSecond ? 68 : 88) - idx * 9);
        tOsc.frequency.setValueAtTime(startHz, t);
        tOsc.frequency.exponentialRampToValueAtTime(endHz, t + dur);
        tLp.type = 'lowpass';
        tLp.frequency.setValueAtTime(Math.max(220, tap.dampingHz * (isSecond ? 0.34 : 0.44)), t);
        tLp.Q.setValueAtTime(2.0 + env.enclosure * 1.3 + (tap.surface === 'stalactite' ? 0.8 : 0), t);
        tGain.gain.setValueAtTime(0.0001, t);
        tGain.gain.linearRampToValueAtTime((isSecond ? 0.19 : 0.25) * tap.gain, t + 0.032);
        tGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        tOsc.connect(tLp);
        tLp.connect(tGain);
        tGain.connect(createDirBus(tap.pan, 1.0, (isSecond ? 1.05 : 0.92) * env.reverbWetScale));
        tOsc.start(t);
        tOsc.stop(t + dur + 0.04);

        // Close 1st-order rock wall bounce adds a brief filtered stone-rattle reflection
        if (!isSecond && idx < 2 && this.noiseBuffer) {
          const rSrc = this.ctx.createBufferSource();
          rSrc.buffer = this.noiseBuffer;
          rSrc.playbackRate.setValueAtTime(0.45, t);
          const rFilt = this.ctx.createBiquadFilter();
          rFilt.type = 'lowpass';
          rFilt.frequency.setValueAtTime(Math.max(300, tap.dampingHz * 0.32), t);
          const rGain = this.ctx.createGain();
          rGain.gain.setValueAtTime(0.0001, t);
          rGain.gain.linearRampToValueAtTime(0.095 * tap.gain, t + 0.02);
          rGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
          rSrc.connect(rFilt);
          rFilt.connect(rGain);
          rGain.connect(createDirBus(tap.pan, 1.0, 0.78 * env.reverbWetScale));
          rSrc.start(t);
          rSrc.stop(t + 0.28);
        }
      });
    } else {
      const reverbTaps = [
        { delay: 0.145, startHz: 265, endHz: 82, lpHz: 820, gain: 0.145, pan: stereoPan * 0.92, dur: 0.55 },
        { delay: 0.31, startHz: 210, endHz: 68, lpHz: 560, gain: 0.105, pan: -stereoPan * 0.45, dur: 0.62 },
        { delay: 0.505, startHz: 168, endHz: 54, lpHz: 390, gain: 0.072, pan: stereoPan * 0.65, dur: 0.68 },
        { delay: 0.74, startHz: 132, endHz: 46, lpHz: 270, gain: 0.046, pan: -stereoPan * 0.3, dur: 0.76 },
      ];
      for (const tap of reverbTaps) {
        const t = now + tap.delay;
        const tOsc = this.ctx.createOscillator();
        const tLp = this.ctx.createBiquadFilter();
        const tGain = this.ctx.createGain();
        tOsc.type = 'triangle';
        tOsc.frequency.setValueAtTime(tap.startHz, t);
        tOsc.frequency.exponentialRampToValueAtTime(tap.endHz, t + tap.dur);
        tLp.type = 'lowpass';
        tLp.frequency.setValueAtTime(tap.lpHz, t);
        tLp.Q.setValueAtTime(2.2, t);
        tGain.gain.setValueAtTime(0.0001, t);
        tGain.gain.linearRampToValueAtTime(tap.gain, t + 0.032);
        tGain.gain.exponentialRampToValueAtTime(0.0001, t + tap.dur);
        tOsc.connect(tLp);
        tLp.connect(tGain);
        tGain.connect(createDirBus(tap.pan, 1.0, 0.96));
        tOsc.start(t);
        tOsc.stop(t + tap.dur + 0.04);
      }
    }
  }

  /**
   * Deep echoing 3D positional wing beats of a giant ancient boss bat.
   */
  public playBossWingBeat(x: number, y: number, closeness: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const c = Math.max(0.1, Math.min(1, closeness));

    // Heavy sub-bass wing downstroke thump
    const thump = this.ctx.createOscillator();
    const thumpG = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(76 + c * 18, now);
    thump.frequency.exponentialRampToValueAtTime(32, now + 0.28);
    thumpG.gain.setValueAtTime(0.0001, now);
    thumpG.gain.linearRampToValueAtTime(0.09 + c * 0.14, now + 0.035);
    thumpG.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    thump.connect(thumpG);
    this.routeSpatial(thumpG, x, y, 0.3, 0.78, 7.0, 82);
    thump.start(now);
    thump.stop(now + 0.34);

    // Deep leathery air-displacement whoosh
    if (this.wingNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.wingNoiseBuffer;
      noise.playbackRate.setValueAtTime(0.54, now);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(220 + c * 240, now);
      lp.frequency.exponentialRampToValueAtTime(78, now + 0.38);
      lp.Q.setValueAtTime(1.8, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.11 + c * 0.15, now + 0.06);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
      noise.connect(lp);
      lp.connect(ng);
      this.routeSpatial(ng, x, y, 0.3, 0.85, 7.0, 82);
      noise.start(now);
      noise.stop(now + 0.42);
    }
  }

  /**
   * Resonant harmonic counter-chime when player stuns or pacifies a Boss Bat.
   */
  public playBossStun(x: number, y: number, pacified: boolean): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = pacified ? [523.25, 659.25, 783.99, 1046.5, 1567.98] : [659.25, 987.77, 1318.51];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = pacified ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(pacified ? 0.13 : 0.11, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (pacified ? 0.65 : 0.35));
      osc.connect(g);
      this.routeSpatial(g, x, y, 0.3, 0.94, 7.0, 80);
      osc.start(t);
      osc.stop(t + (pacified ? 0.68 : 0.38));
    });
  }

  /**
   * Metallic sonar scramble / knockback disruption when player is hit by a boss shockwave.
   */
  public playSonarDisrupt(): void {
    if (this.muted || !this.ctx || !this.dryBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modG = this.ctx.createGain();
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(74, now + 0.34);

    mod.type = 'square';
    mod.frequency.setValueAtTime(46, now);
    modG.gain.setValueAtTime(140, now);
    mod.connect(modG);
    modG.connect(osc.frequency);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.2, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    mod.start(now);
    osc.stop(now + 0.38);
    mod.stop(now + 0.38);
  }

  /**
   * Subtle celebratory harmonic fanfare when unlocking a new Achievement Badge or milestone reward.
   */
  public playBadgeUnlock(): void {
    if (this.muted || !this.ctx || !this.dryBus) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 880, 1174.66, 1760]; // D5 A5 D6 A6
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.dryBus) return;
      const t = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(g);
      g.connect(this.dryBus);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  /**
   * Plays a resonant harmonic echolocation note (0 = LOW, 1 = MID, 2 = HIGH, 3 = APEX)
   * tuned to the Ancient Echo Door's musical scale, routed through 3D spatial reverb
   * and optional geometry-derived alcove wall reflections.
   */
  public playEchoNote(
    note: EchoNote,
    x: number,
    y: number,
    isDoorChime = false,
    delaySec = 0,
    scaleId: PuzzleScaleId = 'pentatonic_d',
    env?: AcousticEnvironmentProfile
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + Math.max(0, delaySec);
    const scale = PUZZLE_SCALES[scaleId] ?? PUZZLE_SCALES.pentatonic_d;
    const freq = scale.notes[note] ?? scale.notes[1];

    // Pure crystalline fundamental + octave shimmer + subtle fifth harmonic for musical warmth
    const osc = this.ctx.createOscillator();
    const over = this.ctx.createOscillator();
    const fifth = this.ctx.createOscillator();
    const overG = this.ctx.createGain();
    const fifthG = this.ctx.createGain();
    const g = this.ctx.createGain();

    osc.type = isDoorChime ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now);
    // Gentle organic bat-call inflection when sung by the player
    if (!isDoorChime) {
      osc.frequency.exponentialRampToValueAtTime(freq * 1.015, now + 0.04);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.16);
    }

    over.type = 'sine';
    over.frequency.setValueAtTime(freq * 2.0, now);
    overG.gain.setValueAtTime(isDoorChime ? 0.26 : 0.34, now);

    fifth.type = 'sine';
    fifth.frequency.setValueAtTime(freq * 1.5, now);
    fifthG.gain.setValueAtTime(isDoorChime ? 0.12 : 0.15, now);

    const peak = isDoorChime ? 0.125 : 0.17;
    const dur = isDoorChime ? 0.54 : 0.64;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.016);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(g);
    over.connect(overG);
    overG.connect(g);
    fifth.connect(fifthG);
    fifthG.connect(g);
    this.routeSpatial(g, x, y, 0.35, 0.94 * (env?.reverbWetScale ?? 1), 7.5, 72);

    osc.start(now);
    over.start(now);
    fifth.start(now);
    osc.stop(now + dur + 0.04);
    over.stop(now + dur + 0.04);
    fifth.stop(now + dur + 0.04);

    if (env && env.taps.length > 0) {
      this.scheduleGeometricReflections(env, freq, freq * 0.995, peak * 0.42, 0.36, 'sine', now, 2);
    }
  }

  /**
   * Plays an Ancient Echo Puzzle Door's target melody as rhythmically phrased echoing stone chimes
   * in the door's musical scale with geometric 3D alcove wall reflections on every note.
   * Returns exact note onset times and total sequence duration for visual rune synchronization.
   */
  public playPuzzleDoorSequence(
    sequence: EchoNote[],
    x: number,
    y: number,
    scaleId: PuzzleScaleId = 'pentatonic_d',
    env?: AcousticEnvironmentProfile,
    rhythms?: number[],
    tempoSec = 0.30
  ): { noteTimes: number[]; totalDuration: number } {
    const noteTimes: number[] = [];
    let cursor = 0;
    for (let idx = 0; idx < sequence.length; idx++) {
      noteTimes.push(cursor);
      const mult = rhythms && Number.isFinite(rhythms[idx]) ? Math.max(0.55, rhythms[idx]) : 1.0;
      cursor += tempoSec * mult;
    }
    const totalDuration = Math.max(0.2, cursor + 0.14);

    if (this.muted || !this.ctx) {
      return { noteTimes, totalDuration };
    }

    sequence.forEach((note, idx) => {
      const isLast = idx === sequence.length - 1;
      const noteEnv = env
        ? {
            ...env,
            taps: env.taps.slice(0, isLast ? 5 : 2),
          }
        : undefined;
      this.playEchoNote(note, x, y, true, noteTimes[idx], scaleId, noteEnv);
    });

    return { noteTimes, totalDuration };
  }

  /**
   * Subtle crystalline harmonic confirmation bloom when the player sings a matching note
   * in an Ancient Echo Puzzle Door phrase, rising in brilliance as completion approaches.
   */
  public playPuzzleNoteMatch(
    note: EchoNote,
    progressRatio: number,
    x: number,
    y: number,
    scaleId: PuzzleScaleId = 'pentatonic_d',
    env?: AcousticEnvironmentProfile
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + 0.045;
    const scale = PUZZLE_SCALES[scaleId] ?? PUZZLE_SCALES.pentatonic_d;
    const baseFreq = scale.notes[note] ?? scale.notes[1];
    const ratio = Math.max(0, Math.min(1, progressRatio));
    const intervals = ratio > 0.65 ? [1.5, 2.0, 3.0] : [1.5, 2.0];
    const wetScale = env?.reverbWetScale ?? 1.0;

    intervals.forEach((mult, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.028;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * mult, t);
      const peak = (0.045 + ratio * 0.032) * (idx === 2 ? 0.65 : 1.0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
      osc.connect(g);
      this.routeSpatial(g, x, y, 0.35, 0.92 * wetScale, 7.5, 76);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  /**
   * Uplifting harmonic interval chime when the player completes a phrase of a multi-step Echo Door.
   * Pitch lifts gently on later phrases to build musical anticipation.
   */
  public playPuzzlePhaseComplete(
    x: number,
    y: number,
    scaleId: PuzzleScaleId = 'pentatonic_d',
    env?: AcousticEnvironmentProfile,
    phaseCompleted = 1
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const scale = PUZZLE_SCALES[scaleId] ?? PUZZLE_SCALES.pentatonic_d;
    const lift = phaseCompleted >= 2 ? 1.12246 : 1.0; // Whole-step musical lift on phrase 2+
    scale.phaseChord.forEach((baseFreq, idx) => {
      if (!this.ctx) return;
      const freq = baseFreq * lift;
      const t = now + idx * 0.058;
      const osc = this.ctx.createOscillator();
      const over = this.ctx.createOscillator();
      const overG = this.ctx.createGain();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      over.type = 'sine';
      over.frequency.setValueAtTime(freq * 2.0, t);
      overG.gain.value = 0.22;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.115, t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.64);
      osc.connect(g);
      over.connect(overG);
      overG.connect(g);
      this.routeSpatial(g, x, y, 0.35, 0.96 * (env?.reverbWetScale ?? 1), 8.0, 82);
      osc.start(t);
      over.start(t);
      osc.stop(t + 0.68);
      over.stop(t + 0.68);
    });
    if (env && env.taps.length > 0) {
      const topFreq = (scale.phaseChord[scale.phaseChord.length - 1] ?? 659.25) * lift;
      this.scheduleGeometricReflections(env, topFreq, topFreq * 0.992, 0.072, 0.42, 'sine', now + 0.14, 4);
    }
  }

  /**
   * Dramatic stone-grinding rumble + warm tonic-fifth pad + cascading scale-matched harmonic
   * resolution chimes + celestial shimmer + multi-tap alcove reflections when a Puzzle Door unlocks.
   */
  public playPuzzleDoorUnlock(
    x: number,
    y: number,
    scaleId: PuzzleScaleId = 'pentatonic_d',
    env?: AcousticEnvironmentProfile
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const scale = PUZZLE_SCALES[scaleId] ?? PUZZLE_SCALES.pentatonic_d;
    const wetScale = env?.reverbWetScale ?? 1.0;

    // 1. Heavy ancient stone-grinding slide rumble
    if (this.noiseBuffer) {
      const grind = this.ctx.createBufferSource();
      grind.buffer = this.noiseBuffer;
      grind.loop = true;
      grind.playbackRate.setValueAtTime(0.32, now);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(140, now);
      bp.frequency.linearRampToValueAtTime(210, now + 0.55);
      bp.frequency.exponentialRampToValueAtTime(95, now + 1.15);
      bp.Q.setValueAtTime(2.4, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.12);
      g.gain.setValueAtTime(0.15, now + 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
      grind.connect(bp);
      bp.connect(g);
      this.routeSpatial(g, x, y, 0.1, 0.85 * wetScale, 8.0, 80);
      grind.start(now);
      grind.stop(now + 1.24);
    }

    // 2. Deep stone latch sub-thud
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(78, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.65);
    subG.gain.setValueAtTime(0.0001, now);
    subG.gain.linearRampToValueAtTime(0.22, now + 0.03);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    sub.connect(subG);
    this.routeSpatial(subG, x, y, 0.1, 0.72 * wetScale, 8.0, 80);
    sub.start(now);
    sub.stop(now + 0.76);

    // 3. Warm tonic + fifth harmonic bloom pad underneath the arpeggio
    const rootHz = scale.resolutionChord[0] ?? 293.66;
    const padFreqs = [rootHz * 0.5, rootHz, rootHz * 1.5];
    padFreqs.forEach((pf, pIdx) => {
      if (!this.ctx) return;
      const pOsc = this.ctx.createOscillator();
      const pLp = this.ctx.createBiquadFilter();
      const pG = this.ctx.createGain();
      pOsc.type = pIdx === 0 ? 'sine' : 'triangle';
      pOsc.frequency.setValueAtTime(pf, now + 0.04);
      pLp.type = 'lowpass';
      pLp.frequency.setValueAtTime(1400, now + 0.04);
      pG.gain.setValueAtTime(0.0001, now + 0.04);
      pG.gain.linearRampToValueAtTime(pIdx === 0 ? 0.085 : 0.06, now + 0.22);
      pG.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
      pOsc.connect(pLp);
      pLp.connect(pG);
      this.routeSpatial(pG, x, y, 0.25, 0.98 * wetScale, 8.5, 88);
      pOsc.start(now + 0.04);
      pOsc.stop(now + 1.6);
    });

    // 4. Scale-matched cascading bell-overtone resolution chime bloom
    scale.resolutionChord.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + 0.06 + idx * 0.058;
      const osc = this.ctx.createOscillator();
      const over = this.ctx.createOscillator();
      const third = this.ctx.createOscillator();
      const overG = this.ctx.createGain();
      const thirdG = this.ctx.createGain();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      over.type = 'sine';
      over.frequency.setValueAtTime(freq * 2.0, t);
      overG.gain.value = 0.22;
      third.type = 'sine';
      third.frequency.setValueAtTime(freq * 3.0, t);
      thirdG.gain.value = 0.08;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.115, t + 0.022);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.18);
      osc.connect(g);
      over.connect(overG);
      overG.connect(g);
      third.connect(thirdG);
      thirdG.connect(g);
      this.routeSpatial(g, x, y, 0.4, 0.98 * wetScale, 8.0, 88);
      osc.start(t);
      over.start(t);
      third.start(t);
      osc.stop(t + 1.24);
      over.stop(t + 1.24);
      third.stop(t + 1.24);
    });

    // 5. Final high celestial resolution crown chime
    const crownT = now + 0.06 + scale.resolutionChord.length * 0.058 + 0.04;
    const crownHz = (scale.resolutionChord[scale.resolutionChord.length - 1] ?? 1174.66) * 1.5;
    const crownOsc = this.ctx.createOscillator();
    const crownG = this.ctx.createGain();
    crownOsc.type = 'sine';
    crownOsc.frequency.setValueAtTime(crownHz, crownT);
    crownG.gain.setValueAtTime(0.0001, crownT);
    crownG.gain.linearRampToValueAtTime(0.075, crownT + 0.02);
    crownG.gain.exponentialRampToValueAtTime(0.0001, crownT + 1.1);
    crownOsc.connect(crownG);
    this.routeSpatial(crownG, x, y, 0.55, 1.0 * wetScale, 8.5, 90);
    crownOsc.start(crownT);
    crownOsc.stop(crownT + 1.15);

    if (env && env.taps.length > 0) {
      const midFreq = scale.resolutionChord[2] ?? 440.0;
      const hiFreq = scale.resolutionChord[scale.resolutionChord.length - 1] ?? 1174.66;
      this.scheduleGeometricReflections(env, midFreq, midFreq * 0.995, 0.088, 0.58, 'sine', now + 0.16, 5);
      this.scheduleGeometricReflections(env, hiFreq, hiFreq * 0.992, 0.055, 0.48, 'sine', crownT, 4);
    }
  }

  /**
   * Brief dissonant stone-lock buzz when a sung note does not match the Puzzle Door sequence.
   */
  public playPuzzleDoorError(x: number, y: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [185.0, 174.61]; // tense minor second stone rattle
    freqs.forEach((f) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.84, now + 0.28);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      osc.connect(lp);
      lp.connect(g);
      this.routeSpatial(g, x, y, 0.2, 0.72, 7.0, 68);
      osc.start(now);
      osc.stop(now + 0.34);
    });
  }

  /**
   * Soft hollow carved-stone knock when the bat bounces gently off a sealed Puzzle Door.
   */
  public playPuzzleDoorBump(x: number, y: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g);
    this.routeSpatial(g, x, y, 0.15, 0.7, 6.0, 56);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /**
   * Subtle, ethereal 3D positional chirp from a guiding spectral bat in Blind Swarm mode.
   * Uses HRTF spatialization so players can follow the flock's curving safe corridor by ear.
   */
  public playSwarmBatChirp(
    x: number,
    y: number,
    pitchScale = 1.0,
    urgency = 0
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const baseHz = (1340 + urgency * 320) * Math.max(0.78, Math.min(1.32, pitchScale));

    const osc = this.ctx.createOscillator();
    const harm = this.ctx.createOscillator();
    const harmG = this.ctx.createGain();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz * 1.18, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.78, now + 0.085);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.96, now + 0.16);

    harm.type = 'triangle';
    harm.frequency.setValueAtTime(baseHz * 1.5, now);
    harm.frequency.exponentialRampToValueAtTime(baseHz * 1.25, now + 0.15);
    harmG.gain.value = 0.22;

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(baseHz * 1.1, now);
    bp.Q.value = 2.4;

    const peak = 0.052 + urgency * 0.036;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);

    osc.connect(bp);
    harm.connect(harmG);
    harmG.connect(bp);
    bp.connect(g);
    this.routeSpatial(g, x, y, 0.35, 0.84, 5.5, 62);

    osc.start(now);
    harm.start(now);
    osc.stop(now + 0.21);
    harm.stop(now + 0.2);
  }

  /**
   * Whisper-soft 3D positional wing-flutter rustle from nearby spectral bats in Blind Swarm mode.
   */
  public playSwarmWingFlutter(x: number, y: number, closeness: number): void {
    if (this.muted || !this.ctx || !this.wingNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const c = Math.max(0.1, Math.min(1, closeness));
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.wingNoiseBuffer;
    noise.playbackRate.setValueAtTime(1.45 + Math.random() * 0.35, now);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520 + c * 380, now);
    bp.Q.value = 2.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.024 + c * 0.032, now + 0.022);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    noise.connect(bp);
    bp.connect(g);
    this.routeSpatial(g, x, y, 0.2, 0.56, 4.5, 44);
    noise.start(now);
    noise.stop(now + 0.15);
  }

  /**
   * Uplifting abyssal harmonic bell chord when reaching a Blind Swarm 100m checkpoint.
   */
  public playSwarmCheckpoint(checkpointNum: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const shift = Math.pow(1.059463, (checkpointNum % 5) * 2); // Subtle ascending key lift
    const notes = [392.0, 493.88, 587.33, 783.99, 1174.66];
    notes.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f * shift, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
      osc.connect(g);
      this.routeSpatial(g, undefined, undefined, 0.3, 0.94, 8, 70);
      osc.start(t);
      osc.stop(t + 0.76);
    });
  }
}

