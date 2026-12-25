import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  buildCaveScene3D,
  CaveScene3D,
  RockTextureSet,
} from './caveMesh3D';
import {
  applyBatRimShader,
  applyEntityRimShader,
  applySonarShader,
  BatRimUniforms,
  caveToWorldX,
  caveToWorldY,
  createSonarRingMaterial,
  MAX_SONAR_PULSES,
  SonarUniformController,
  WORLD_SCALE,
} from './sonarShader';
import { getBatSkin, getWingTrail } from './cosmetics';
import { getAbyssCorridorAtX } from './caveGen';
import {
  AbyssHazard,
  AncientRelic,
  BossBat,
  BossWave,
  CaveData,
  Crystal,
  CrystalBurst,
  EchoNote,
  GhostBat,
  Moth,
  Owl,
  Particle,
  PhantomDecoy,
  PlayMode,
  PuzzleDoor,
  SaveData,
  ScreenMode,
  SonarPulse,
  SwarmBat,
} from './types';

const MAX_BOSS_WAVES = 4;
const MAX_SWARM_BATS = 10;
const MAX_ABYSS_HAZARDS = 12;
const MAX_SWARM_MOTHS = 14;
const MAX_SWARM_CRYSTALS = 8;

export interface Assets3D {
  batModel: THREE.Group;
  bossBatModel: THREE.Group;
  mothModel: THREE.Group;
  owlModel: THREE.Group;
  rockTextures: RockTextureSet;
}

export interface RenderContextState {
  screen: ScreenMode;
  mode: PlayMode;
  cave: CaveData;
  batX: number;
  batY: number;
  batVx: number;
  batVy: number;
  batAngle: number;
  batAlive: boolean;
  cameraX: number;
  cameraY: number;
  shakeX: number;
  shakeY: number;
  time: number;
  pulses: SonarPulse[];
  bossWaves: BossWave[];
  crystalBursts: CrystalBurst[];
  particles: Particle[];
  ghostBats: GhostBat[];
  phantomDecoys: PhantomDecoy[];
  swarmBats: SwarmBat[];
  abyssHazards: AbyssHazard[];
  isHumming: boolean;
  humStrength: number;
  sonarScrambleTimer: number;
  sonarTrailReact: number;
  sonarTrailReactColor: number;
  pulsesLeft: number;
  pulsesUsed: number;
  mothsCollected: number;
  elapsedSec: number;
  isCharging: boolean;
  chargeRatio: number;
  pointerActive: boolean;
  pointerWorldX: number;
  pointerWorldY: number;
  failReason: string;
  save: SaveData;
  muted: boolean;
  lastRunRank: number;
  lastRunIsBest: boolean;
}

interface MothRig {
  moth: Moth;
  root: THREE.Group;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
  glowMaterials: THREE.MeshStandardMaterial[];
  haloMesh: THREE.Mesh;
}

interface OwlRig {
  owl: Owl;
  root: THREE.Group;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
  eyeMaterials: THREE.MeshStandardMaterial[];
  bodyMaterials: THREE.MeshStandardMaterial[];
  targetRing: THREE.Mesh;
}

interface BossBatRig {
  boss: BossBat;
  root: THREE.Group;
  model: THREE.Group;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
  eyeMaterials: THREE.MeshStandardMaterial[];
  crestMaterials: THREE.MeshStandardMaterial[];
  bodyMaterials: THREE.MeshStandardMaterial[];
  telegraphRing: THREE.Mesh;
}

interface CrystalRig {
  crystal: Crystal;
  root: THREE.Group;
  cluster: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  haloMesh: THREE.Mesh;
}

interface RelicRig {
  relic: AncientRelic;
  root: THREE.Group;
  coreGroup: THREE.Group;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  goldMaterials: THREE.MeshStandardMaterial[];
  cyanMaterials: THREE.MeshStandardMaterial[];
  haloMesh: THREE.Mesh;
}

interface PuzzleDoorRuneRig {
  barMesh: THREE.Mesh;
  barMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface PuzzleDoorRig {
  door: PuzzleDoor;
  root: THREE.Group;
  leftSlab: THREE.Mesh;
  rightSlab: THREE.Mesh;
  slabBaseOffset: number;
  totalW: number;
  runeGroup: THREE.Group;
  runes: PuzzleDoorRuneRig[];
  phaseOrbs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>;
  frameMat: THREE.MeshStandardMaterial;
  haloMesh: THREE.Mesh;
}

interface GhostBatRig {
  root: THREE.Group;
  model: THREE.Group;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
  materials: THREE.MeshStandardMaterial[];
  haloMesh: THREE.Mesh;
}

interface PhantomDecoyRig {
  root: THREE.Group;
  model: THREE.Group;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
  materials: THREE.MeshStandardMaterial[];
  haloMesh: THREE.Mesh;
  echoRingMesh: THREE.Mesh;
  echoRingMat: THREE.MeshBasicMaterial;
}

interface SwarmBatRig {
  root: THREE.Group;
  model: THREE.Group;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
  materials: THREE.MeshStandardMaterial[];
  haloMesh: THREE.Mesh;
  shimmerRingMesh: THREE.Mesh;
  shimmerRingMat: THREE.MeshBasicMaterial;
}

interface AbyssHazardRig {
  root: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  coreMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
}

export async function loadAssets3D(): Promise<Assets3D> {
  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();

  const [batGltf, bossBatGltf, mothGltf, owlGltf, colorMap, normalMap, roughnessMap] = await Promise.all([
    gltfLoader.loadAsync('assets/models/bat.glb'),
    gltfLoader.loadAsync('assets/models/boss_bat.glb'),
    gltfLoader.loadAsync('assets/models/moth.glb'),
    gltfLoader.loadAsync('assets/models/owl.glb'),
    texLoader.loadAsync('assets/textures/cave_rock.webp'),
    texLoader.loadAsync('assets/textures/cave_rock_normal.webp'),
    texLoader.loadAsync('assets/textures/cave_rock_roughness.webp'),
  ]);

  colorMap.colorSpace = THREE.SRGBColorSpace;
  normalMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  return {
    batModel: batGltf.scene,
    bossBatModel: bossBatGltf.scene,
    mothModel: mothGltf.scene,
    owlModel: owlGltf.scene,
    rockTextures: { colorMap, normalMap, roughnessMap },
  };
}

function getTargetDpr(): number {
  const isCoarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const maxDpr = isCoarse ? 2 : 3;
  return Math.min(maxDpr, window.devicePixelRatio || 1);
}

/**
 * Builds a sleek 6-sided jewel-cut hexagonal crystal prism with tapered pyramidal tips
 * so crystals have crisp, refined facets without jagged low-poly edges.
 */
function createFacetedCrystalGeometry(radius: number, height: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.001, -height * 0.5),
    new THREE.Vector2(radius * 0.86, -height * 0.24),
    new THREE.Vector2(radius, 0.0),
    new THREE.Vector2(radius * 0.88, height * 0.24),
    new THREE.Vector2(0.001, height * 0.5),
  ];
  const geo = new THREE.LatheGeometry(pts, 6);
  geo.computeVertexNormals();
  return geo;
}

function polishModelShading(group: THREE.Object3D, maxAniso: number): void {
  const aniso = Math.max(1, Math.min(16, maxAniso));
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.flatShading = false;
          for (const tex of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap]) {
            if (tex) {
              tex.anisotropy = aniso;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
              tex.magFilter = THREE.LinearFilter;
              tex.needsUpdate = true;
            }
          }
          m.needsUpdate = true;
        }
      }
    }
  });
}

function createCavernEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x02060c);

  const panelGeo = new THREE.PlaneGeometry(8, 2.4);
  const narrowGeo = new THREE.PlaneGeometry(6, 1.1);

  const topPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4efcf0).multiplyScalar(2.6), side: THREE.DoubleSide })
  );
  topPanel.position.set(0, 6.2, 2.2);
  topPanel.rotation.x = Math.PI * 0.5;
  envScene.add(topPanel);

  const topRimStrip = new THREE.Mesh(
    narrowGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc8fffb).multiplyScalar(2.8), side: THREE.DoubleSide })
  );
  topRimStrip.position.set(0, 5.4, 5.0);
  topRimStrip.rotation.x = Math.PI * 0.36;
  envScene.add(topRimStrip);

  const sidePanelL = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x1f92b2).multiplyScalar(1.65), side: THREE.DoubleSide })
  );
  sidePanelL.position.set(-7, 1, 1);
  sidePanelL.rotation.y = Math.PI * 0.5;
  envScene.add(sidePanelL);

  const sidePanelR = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8a3cd0).multiplyScalar(1.4), side: THREE.DoubleSide })
  );
  sidePanelR.position.set(7, -1, 1);
  sidePanelR.rotation.y = -Math.PI * 0.5;
  envScene.add(sidePanelR);

  const frontFill = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7afcff).multiplyScalar(1.35), side: THREE.DoubleSide })
  );
  frontFill.position.set(0, 2, 8);
  frontFill.rotation.y = Math.PI;
  envScene.add(frontFill);

  const envRT = pmrem.fromScene(envScene, 0.032);
  panelGeo.dispose();
  narrowGeo.dispose();
  (topPanel.material as THREE.Material).dispose();
  (topRimStrip.material as THREE.Material).dispose();
  (sidePanelL.material as THREE.Material).dispose();
  (sidePanelR.material as THREE.Material).dispose();
  (frontFill.material as THREE.Material).dispose();
  pmrem.dispose();
  return envRT;
}

export class SonarRenderer3D {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private envMapRT: THREE.WebGLRenderTarget;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private assets: Assets3D;
  private sonarUniforms: SonarUniformController;

  // Dynamic scene content
  private currentCaveKey = '';
  private caveScene: CaveScene3D | null = null;
  private entitiesGroup = new THREE.Group();

  // Bat 3D rig
  private batRoot = new THREE.Group();
  private batModelGroup: THREE.Group;
  private batWingL: THREE.Object3D | null = null;
  private batWingR: THREE.Object3D | null = null;
  private batBodyMaterials: THREE.MeshStandardMaterial[] = [];
  private batRimUniforms: BatRimUniforms;
  private batLight: THREE.PointLight;
  private chargeRingMesh: THREE.Mesh;
  private chargeRingMat: THREE.MeshBasicMaterial;
  private humRingMesh: THREE.Mesh;
  private humRingMat: THREE.MeshBasicMaterial;
  private tetherLine: THREE.Line;
  private tetherMat: THREE.LineBasicMaterial;
  private tetherTargetMesh: THREE.Mesh;

  // Spectral ghost bat companion rigs (2 translucent guides) & Phantom Decoy rigs
  private ghostBatRigs: GhostBatRig[] = [];
  private phantomDecoyRigs: PhantomDecoyRig[] = [];
  private swarmBatRigs: SwarmBatRig[] = [];
  private abyssHazardRigs: AbyssHazardRig[] = [];
  private swarmMothPool: Omit<MothRig, 'moth'>[] = [];
  private swarmCrystalPool: Omit<CrystalRig, 'crystal'>[] = [];
  private tmpSkinColor = new THREE.Color();
  private tmpTrailColor = new THREE.Color();

  // Dynamic wave bounce light & pooled crystal burst light (constant light count for zero recompiles)
  private pulseLight: THREE.PointLight;
  private crystalBurstLight: THREE.PointLight;

  // Moth, Owl, Boss Bat, Crystal & Hidden Ancient Relic rigs
  private mothRigs: MothRig[] = [];
  private owlRigs: OwlRig[] = [];
  private bossBatRigs: BossBatRig[] = [];
  private crystalRigs: CrystalRig[] = [];
  private relicRigs: RelicRig[] = [];
  private puzzleDoorRigs: PuzzleDoorRig[] = [];

  // Volumetric 3D sonar ring pool + hostile crimson/amber Boss Shockwave ring pool
  private sonarRingMeshes: THREE.Mesh[] = [];
  private sonarRingMats: THREE.ShaderMaterial[] = [];
  private bossWaveMeshes: THREE.Mesh[] = [];
  private bossWaveMats: THREE.ShaderMaterial[] = [];

  // 3D Particle burst pool
  private readonly maxParticles = 512;
  private orbTex: THREE.CanvasTexture;
  private particlePositions: Float32Array;
  private particleColors: Float32Array;
  private particleGeo: THREE.BufferGeometry;
  private particlePoints: THREE.Points;

  // GPU-friendly 3D Glowing Particle Trails with richer dissolution & reactive sonar glow
  private readonly maxTrailParticles = 1400;
  private trailPositions: Float32Array;
  private trailVelocities: Float32Array;
  private trailColors: Float32Array;
  private trailSizes: Float32Array;
  private trailLives: Float32Array;
  private trailMaxLives: Float32Array;
  private trailAlphas: Float32Array;
  private trailLifeNorms: Float32Array;
  private trailPhases: Float32Array;
  private trailKinds: Float32Array; // 0 = ribbon/core, 1 = swirling ember/spark, 2 = soft mist/pollen
  private trailSwirls: Float32Array;
  private trailCursor = 0;
  private trailGeo: THREE.BufferGeometry;
  private trailPoints: THREE.Points;
  private trailMat!: THREE.ShaderMaterial;
  private lastTrailTime = 0;
  private batTrailAccum = 0;
  private mothTrailAccum = 0;

  // Raycaster for accurate 3D drag-to-steer projection onto z=0 plane
  private raycaster = new THREE.Raycaster();
  private playPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private ndcVec = new THREE.Vector2();
  private hitVec = new THREE.Vector3();

  // Viewport metrics
  public width = 1280;
  public height = 720;
  public dpr = 1;
  private contextLost = false;
  private batBankRoll = 0;

  constructor(canvas: HTMLCanvasElement, assets: Assets3D) {
    this.canvas = canvas;
    this.assets = assets;
    this.sonarUniforms = new SonarUniformController();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.setClearColor(0x020408, 1);

    const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    polishModelShading(assets.batModel, maxAniso);
    polishModelShading(assets.bossBatModel, maxAniso);
    polishModelShading(assets.mothModel, maxAniso);
    polishModelShading(assets.owlModel, maxAniso);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020408);
    this.scene.fog = new THREE.FogExp2(0x02050a, 0.0112);

    // Bake lightweight procedural dark-cavern PBR environment map for crisp crystal/wet-rock reflections
    this.envMapRT = createCavernEnvMap(this.renderer);
    this.scene.environment = this.envMapRT.texture;

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.5, 200);
    this.camera.position.set(12, -26, 36);

    // Ultra-crisp High-DPI (up to 3x where supported) multisampled HalfFloat post-processing pipeline
    const initDpr = getTargetDpr();
    const msaaSamples = this.renderer.capabilities.isWebGL2
      ? Math.min(4, this.renderer.capabilities.maxSamples || 4)
      : 0;
    const msaaTarget = new THREE.WebGLRenderTarget(
      Math.max(320, Math.floor(window.innerWidth * initDpr)),
      Math.max(320, Math.floor(window.innerHeight * initDpr)),
      {
        type: THREE.HalfFloatType,
        samples: msaaSamples,
      }
    );
    this.composer = new EffectComposer(this.renderer, msaaTarget);
    const renderPass = new RenderPass(this.scene, this.camera);
    // Tighter, higher-threshold bloom so crystals, moths, bat, and sonar rings stay razor-sharp without washing out
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.50,
      0.30,
      0.86
    );
    const outputPass = new OutputPass();
    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    // Lighting: balanced Hemisphere + Directional for high-definition 3D PBR rock relief when sonar illuminates it
    const hemi = new THREE.HemisphereLight(0x3a7f98, 0x09131c, 1.25);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xa8fff7, 2.05);
    dirLight.position.set(18, 28, 34);
    this.scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x286485, 1.12);
    rimLight.position.set(-22, -14, 16);
    this.scene.add(rimLight);

    this.pulseLight = new THREE.PointLight(0x00f5d4, 0, 46, 1.6);
    this.scene.add(this.pulseLight);

    this.crystalBurstLight = new THREE.PointLight(0x38fff0, 0, 26, 1.5);
    this.scene.add(this.crystalBurstLight);

    this.scene.add(this.entitiesGroup);

    // Setup 3D Bat rig with crisp dual-tone bioluminescent Fresnel silhouette rim-glow
    this.batRimUniforms = {
      uTime: this.sonarUniforms.uniforms.uTime,
      uRimColor: { value: new THREE.Color(0x00f5d4) },
      uRimIntensity: { value: 0.78 },
    };
    this.batModelGroup = assets.batModel.clone(true);
    this.batModelGroup.scale.setScalar(1.06);
    this.batModelGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.material instanceof THREE.MeshStandardMaterial) {
          const cloned = mesh.material.clone();
          cloned.envMapIntensity = 1.45;
          applyBatRimShader(cloned, this.batRimUniforms);
          mesh.material = cloned;
          this.batBodyMaterials.push(cloned);
        }
      }
    });
    this.batWingL = this.batModelGroup.getObjectByName('WingL_Pivot') ?? null;
    this.batWingR = this.batModelGroup.getObjectByName('WingR_Pivot') ?? null;
    this.batRoot.add(this.batModelGroup);

    this.batLight = new THREE.PointLight(0x00f5d4, 5.2, 13.5, 1.95);
    this.batLight.position.set(0, 0, 2.3);
    this.batRoot.add(this.batLight);

    // Charge ring around bat (high-segment smooth ring)
    this.chargeRingMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.chargeRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.02, 64),
      this.chargeRingMat
    );
    this.chargeRingMesh.visible = false;
    this.batRoot.add(this.chargeRingMesh);

    // Soft resonant echolocation hum ring around bat
    this.humRingMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.humRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.24, 64),
      this.humRingMat
    );
    this.humRingMesh.visible = false;
    this.batRoot.add(this.humRingMesh);
    this.scene.add(this.batRoot);

    // Subtle 3D steering tether
    const tetherGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0.2),
      new THREE.Vector3(1, 0, 0.2),
    ]);
    this.tetherMat = new THREE.LineBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
    });
    this.tetherLine = new THREE.Line(tetherGeo, this.tetherMat);
    this.tetherLine.visible = false;
    this.scene.add(this.tetherLine);

    this.tetherTargetMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.34, 36),
      new THREE.MeshBasicMaterial({
        color: 0x00f5d4,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    this.tetherTargetMesh.visible = false;
    this.scene.add(this.tetherTargetMesh);

    // Volumetric 3D sonar ring meshes (one per active pulse slot)
    const ringPlaneGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < MAX_SONAR_PULSES; i++) {
      const mat = createSonarRingMaterial(this.sonarUniforms.uniforms, i);
      const mesh = new THREE.Mesh(ringPlaneGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.sonarRingMeshes.push(mesh);
      this.sonarRingMats.push(mat);
    }

    // Hostile High-Contrast Neon/Sonar Boss Echolocation Shockwave Ring Pool
    for (let i = 0; i < MAX_BOSS_WAVES; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uOrigin: { value: new THREE.Vector3() },
          uRadius: { value: 1.0 },
          uAlpha: { value: 0.0 },
          uPulseIntensity: { value: 1.0 },
          uProgress: { value: 0.0 },
          uTime: this.sonarUniforms.uniforms.uTime,
        },
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uOrigin;
          uniform float uRadius;
          uniform float uAlpha;
          uniform float uPulseIntensity;
          uniform float uProgress;
          uniform float uTime;
          varying vec3 vWorldPos;
          void main() {
            if (uAlpha <= 0.004) discard;
            vec2 rel = vWorldPos.xy - uOrigin.xy;
            float dist = length(rel);
            float fw = max(fwidth(dist), 0.012);
            float ang = atan(rel.y, rel.x);

            // Minimal micro-wobble on the primary rim so the visual edge matches the exact hitbox radius
            float microWobble = sin(ang * 18.0 - uTime * 11.0) * 0.032 + sin(ang * 9.0 + uTime * 6.0) * 0.018;
            float rimDist = abs(dist - (uRadius + microWobble));

            // Razor-sharp fwidth anti-aliased hitbox rim + neon crimson/amber core band
            float razorW = max(0.072, fw * 1.15);
            float razorRim = exp(-(rimDist * rimDist) / (razorW * razorW));
            float hotBand = exp(-(rimDist * rimDist) / max(0.032, fw * fw * 4.5));
            float outerGlow = exp(-(rimDist * rimDist) / 0.26) * 0.42;

            // Segmented sonar echo ticks along the leading rim for crisp dark-cave readability
            float sonarTicks = 0.78 + 0.22 * smoothstep(0.15, 0.75, sin(ang * 24.0 - uTime * 10.0));

            // Inner trailing sonar echo outlines (double harmonic echo rings behind the shockfront)
            float echo1Dist = abs(dist - max(0.0, uRadius - 0.78));
            float echo1 = exp(-(echo1Dist * echo1Dist) / max(0.022, fw * fw * 3.0)) * 0.56 * step(1.0, uRadius);
            float echo2Dist = abs(dist - max(0.0, uRadius - 1.55));
            float echo2 = exp(-(echo2Dist * echo2Dist) / max(0.048, fw * fw * 5.0)) * 0.30 * step(1.8, uRadius);

            // Subtle outer precursor sonar outline so player reads incoming edge in pitch darkness
            float leadDist = abs(dist - (uRadius + 0.34));
            float leadOutline = exp(-(leadDist * leadDist) / max(0.009, fw * fw * 1.8)) * 0.40 * (1.0 - uProgress * 0.65);

            float rhythm = (0.9 + 0.20 * sin(uTime * 16.0 - dist * 1.4)) * uPulseIntensity;
            float intensity = (razorRim * 1.85 + hotBand * 1.10 * sonarTicks + outerGlow + echo1 + echo2 + leadOutline) * uAlpha * rhythm;
            if (intensity < 0.01) discard;

            vec3 neonCrimson = vec3(1.0, 0.12, 0.32);
            vec3 neonAmber = vec3(1.0, 0.68, 0.14);
            vec3 sonarCyan = vec3(0.18, 0.98, 0.94);
            vec3 col = mix(neonCrimson, neonAmber, 0.38 + 0.38 * sin(ang * 8.0 - uTime * 7.5));
            // Tint the razor-sharp hitbox core toward incandescent white-gold and outer echo outline toward electric cyan-amber
            col = mix(col, vec3(1.0, 0.97, 0.92), clamp(razorRim * 0.72, 0.0, 0.84));
            col += sonarCyan * (leadOutline * 0.52 + echo2 * 0.26);

            gl_FragColor = vec4(col * (1.42 + razorRim * 0.95), clamp(intensity, 0.0, 0.96));
          }
        `,
      });
      const mesh = new THREE.Mesh(ringPlaneGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.scene.add(mesh);
      this.bossWaveMeshes.push(mesh);
      this.bossWaveMats.push(mat);
    }

    // High-resolution soft radial orb sprite texture for crisp 3D particles & halos
    const orbCanvas = document.createElement('canvas');
    orbCanvas.width = 128;
    orbCanvas.height = 128;
    const octx = orbCanvas.getContext('2d');
    if (octx) {
      const g = octx.createRadialGradient(64, 64, 3, 64, 64, 62);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.28, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.32)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      octx.fillStyle = g;
      octx.fillRect(0, 0, 128, 128);
    }
    this.orbTex = new THREE.CanvasTexture(orbCanvas);
    this.orbTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.orbTex.magFilter = THREE.LinearFilter;
    this.orbTex.generateMipmaps = true;

    // 2 Translucent Spectral Ghost Bat Companions (materialized when humming)
    const ghostHaloGeo = new THREE.PlaneGeometry(2.6, 2.6);
    for (let i = 0; i < 2; i++) {
      const root = new THREE.Group();
      const model = assets.batModel.clone(true);
      model.scale.setScalar(i === 0 ? 0.78 : 0.66);

      const materials: THREE.MeshStandardMaterial[] = [];
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const ghostMat = new THREE.MeshStandardMaterial({
            color: i === 0 ? 0xa5f3fc : 0xd8b4fe,
            emissive: i === 0 ? 0x67e8f9 : 0xc084fc,
            emissiveIntensity: 1.9,
            roughness: 0.2,
            metalness: 0.1,
            transparent: true,
            opacity: 0.0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          mesh.material = ghostMat;
          materials.push(ghostMat);
        }
      });

      const haloMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0x7afcff : 0xc084fc,
        map: this.orbTex,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(ghostHaloGeo, haloMat);
      haloMesh.position.z = -0.15;

      root.add(model, haloMesh);
      root.visible = false;
      this.scene.add(root);

      this.ghostBatRigs.push({
        root,
        model,
        wingL: model.getObjectByName('WingL_Pivot') ?? null,
        wingR: model.getObjectByName('WingR_Pivot') ?? null,
        materials,
        haloMesh,
      });
    }

    // 2 Pooled Phantom Bat Decoy Rigs (glowing spectral violet-cyan illusion bats with orbiting echo rings)
    const decoyHaloGeo = new THREE.PlaneGeometry(3.4, 3.4);
    const decoyRingGeo = new THREE.RingGeometry(0.85, 1.02, 56);
    for (let i = 0; i < 2; i++) {
      const root = new THREE.Group();
      const model = assets.batModel.clone(true);
      model.scale.setScalar(1.04);

      const materials: THREE.MeshStandardMaterial[] = [];
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const decoyMat = new THREE.MeshStandardMaterial({
            color: 0xc4b5fd,
            emissive: 0xa78bfa,
            emissiveIntensity: 2.3,
            roughness: 0.16,
            metalness: 0.15,
            transparent: true,
            opacity: 0.0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          mesh.material = decoyMat;
          materials.push(decoyMat);
        }
      });

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xa78bfa,
        map: this.orbTex,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(decoyHaloGeo, haloMat);
      haloMesh.position.z = -0.16;

      const echoRingMat = new THREE.MeshBasicMaterial({
        color: 0x38fff0,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const echoRingMesh = new THREE.Mesh(decoyRingGeo, echoRingMat);
      echoRingMesh.position.z = -0.08;

      root.add(model, haloMesh, echoRingMesh);
      root.visible = false;
      this.scene.add(root);

      this.phantomDecoyRigs.push({
        root,
        model,
        wingL: model.getObjectByName('WingL_Pivot') ?? null,
        wingR: model.getObjectByName('WingR_Pivot') ?? null,
        materials,
        haloMesh,
        echoRingMesh,
        echoRingMat,
      });
    }

    // Pooled Spectral Swarm Bat Flock Rigs (for Blind Swarm endless abyss mode)
    const swarmHaloGeo = new THREE.PlaneGeometry(2.5, 2.5);
    const swarmRingGeo = new THREE.RingGeometry(0.65, 0.78, 48);
    const swarmColors: [number, number][] = [
      [0x7afcff, 0x00f5d4],
      [0xd8b4fe, 0xa78bfa],
      [0x99ffdf, 0x38f9d7],
    ];
    for (let i = 0; i < MAX_SWARM_BATS; i++) {
      const root = new THREE.Group();
      const model = assets.batModel.clone(true);
      const [baseHex, emHex] = swarmColors[i % swarmColors.length];
      const materials: THREE.MeshStandardMaterial[] = [];
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const m = new THREE.MeshStandardMaterial({
            color: baseHex,
            emissive: emHex,
            emissiveIntensity: 1.55,
            roughness: 0.22,
            metalness: 0.12,
            transparent: true,
            opacity: 0.56,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          mesh.material = m;
          materials.push(m);
        }
      });

      const haloMat = new THREE.MeshBasicMaterial({
        color: emHex,
        map: this.orbTex,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(swarmHaloGeo, haloMat);
      haloMesh.position.z = -0.14;

      const shimmerRingMat = new THREE.MeshBasicMaterial({
        color: baseHex,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const shimmerRingMesh = new THREE.Mesh(swarmRingGeo, shimmerRingMat);
      shimmerRingMesh.position.z = -0.06;

      root.add(model, haloMesh, shimmerRingMesh);
      root.visible = false;
      this.scene.add(root);

      this.swarmBatRigs.push({
        root,
        model,
        wingL: model.getObjectByName('WingL_Pivot') ?? null,
        wingR: model.getObjectByName('WingR_Pivot') ?? null,
        materials,
        haloMesh,
        shimmerRingMesh,
        shimmerRingMat,
      });
    }

    // Pooled Drifting Abyssal Void Hazard Rigs (swirling dark-crimson/indigo void rifts)
    const hazOuterGeo = new THREE.TorusGeometry(1.0, 0.08, 16, 48);
    const hazInnerGeo = new THREE.TorusGeometry(0.62, 0.06, 14, 36);
    const hazCoreGeo = new THREE.CircleGeometry(0.55, 36);
    for (let i = 0; i < MAX_ABYSS_HAZARDS; i++) {
      const root = new THREE.Group();
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff2e63,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0x3b0d3e,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const outerRing = new THREE.Mesh(hazOuterGeo, ringMat);
      const innerRing = new THREE.Mesh(hazInnerGeo, ringMat);
      const coreMesh = new THREE.Mesh(hazCoreGeo, coreMat);
      coreMesh.position.z = -0.05;
      root.add(outerRing, innerRing, coreMesh);
      root.visible = false;
      this.scene.add(root);
      this.abyssHazardRigs.push({ root, outerRing, innerRing, coreMesh, ringMat, coreMat });
    }

    // Pooled Endless Swarm Moths & Sonar Crystals (zero runtime allocations during endless flight)
    const poolMothHaloGeo = new THREE.PlaneGeometry(3.0, 3.0);
    for (let i = 0; i < MAX_SWARM_MOTHS; i++) {
      const root = new THREE.Group();
      const model = assets.mothModel.clone(true);
      model.scale.setScalar(0.92);
      model.rotation.x = Math.PI * 0.38;
      const glowMaterials: THREE.MeshStandardMaterial[] = [];
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.material instanceof THREE.MeshStandardMaterial) {
            const cloned = mesh.material.clone();
            cloned.roughness = 0.22;
            cloned.metalness = 0.34;
            cloned.envMapIntensity = 1.65;
            applyEntityRimShader(cloned, 0xffd166, 0.55);
            mesh.material = cloned;
            glowMaterials.push(cloned);
          }
        }
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffc857,
        map: this.orbTex,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(poolMothHaloGeo, haloMat);
      haloMesh.position.z = -0.18;
      root.add(model, haloMesh);
      root.visible = false;
      this.scene.add(root);
      this.swarmMothPool.push({
        root,
        wingL: model.getObjectByName('WingL_Pivot') ?? null,
        wingR: model.getObjectByName('WingR_Pivot') ?? null,
        glowMaterials,
        haloMesh,
      });
    }

    const poolCryGeo = createFacetedCrystalGeometry(0.36, 1.72);
    const poolCryHaloGeo = new THREE.PlaneGeometry(3.4, 3.4);
    for (let i = 0; i < MAX_SWARM_CRYSTALS; i++) {
      const root = new THREE.Group();
      const cluster = new THREE.Group();
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0x24fff0,
        emissive: 0x00f5d4,
        emissiveIntensity: 1.65,
        roughness: 0.07,
        metalness: 0.26,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(poolCryGeo, mat);
      cluster.add(mesh);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x00f5d4,
        map: this.orbTex,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(poolCryHaloGeo, haloMat);
      haloMesh.position.z = -0.18;
      root.add(cluster, haloMesh);
      root.visible = false;
      this.scene.add(root);
      this.swarmCrystalPool.push({
        root,
        cluster,
        materials: [mat],
        haloMesh,
      });
    }

    // 3D Particle burst pool
    this.particlePositions = new Float32Array(this.maxParticles * 3);
    this.particleColors = new Float32Array(this.maxParticles * 3);
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.particlePositions, 3)
    );
    this.particleGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.particleColors, 3)
    );
    const particleMat = new THREE.PointsMaterial({
      size: 0.78,
      map: this.orbTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, particleMat);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);

    // GPU-friendly 3D Glowing Particle Trails with richer dissolution & reactive sonar glow
    this.trailPositions = new Float32Array(this.maxTrailParticles * 3);
    this.trailVelocities = new Float32Array(this.maxTrailParticles * 3);
    this.trailColors = new Float32Array(this.maxTrailParticles * 3);
    this.trailSizes = new Float32Array(this.maxTrailParticles);
    this.trailLives = new Float32Array(this.maxTrailParticles);
    this.trailMaxLives = new Float32Array(this.maxTrailParticles);
    this.trailAlphas = new Float32Array(this.maxTrailParticles);
    this.trailLifeNorms = new Float32Array(this.maxTrailParticles);
    this.trailPhases = new Float32Array(this.maxTrailParticles);
    this.trailKinds = new Float32Array(this.maxTrailParticles);
    this.trailSwirls = new Float32Array(this.maxTrailParticles);

    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(this.trailColors, 3));
    this.trailGeo.setAttribute('aSize', new THREE.BufferAttribute(this.trailSizes, 1));
    this.trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.trailAlphas, 1));
    this.trailGeo.setAttribute('aLifeNorm', new THREE.BufferAttribute(this.trailLifeNorms, 1));
    this.trailGeo.setAttribute('aPhase', new THREE.BufferAttribute(this.trailPhases, 1));
    this.trailGeo.setAttribute('aKind', new THREE.BufferAttribute(this.trailKinds, 1));

    this.trailMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      uniforms: {
        uPixelRatio: { value: getTargetDpr() },
        uTime: this.sonarUniforms.uniforms.uTime,
        uSonarReact: { value: 0.0 },
        uSonarReactColor: { value: new THREE.Color(0x00f5d4) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aLifeNorm;
        attribute float aPhase;
        attribute float aKind;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vLifeNorm;
        varying float vPhase;
        varying float vKind;
        uniform float uPixelRatio;
        uniform float uTime;
        uniform float uSonarReact;
        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vLifeNorm = aLifeNorm;
          vPhase = aPhase;
          vKind = aKind;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          // Mist/wisps softly expand as they dissolve; sparks/embers shrink into pinpoint motes
          float lifeScale = aKind > 1.5
            ? mix(1.55, 0.85, aLifeNorm)
            : (aKind > 0.5 ? mix(0.32, 1.12, aLifeNorm) : mix(0.55, 1.05, aLifeNorm));
          float sonarPulse = 1.0 + uSonarReact * (0.36 + 0.18 * sin(uTime * 16.0 + aPhase));
          gl_PointSize = aSize * lifeScale * sonarPulse * uPixelRatio * (285.0 / max(1.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vLifeNorm;
        varying float vPhase;
        varying float vKind;
        uniform float uTime;
        uniform float uSonarReact;
        uniform vec3 uSonarReactColor;
        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c) * 2.0;
          if (d > 1.0) discard;
          float ang = atan(c.y, c.x);

          // Organic particle dissolution pattern as vLifeNorm approaches 0
          float dissolveNoise = 0.5 + 0.5 * sin(ang * 3.0 + vPhase * 4.0 + uTime * 5.0)
                                    * cos(d * 6.0 - vPhase * 2.5);
          float edgeDissolve = smoothstep(0.0, 0.42, vLifeNorm + dissolveNoise * 0.28 - d * 0.25);

          float core = exp(-d * d * (vKind > 1.5 ? 2.8 : 5.8));
          float halo = pow(1.0 - d, vKind > 1.5 ? 1.55 : 2.15) * (vKind > 1.5 ? 0.92 : 0.76);
          float sparkFlicker = vKind > 0.5 && vKind < 1.5
            ? (0.72 + 0.36 * sin(uTime * 19.0 + vPhase * 7.0))
            : 1.0;

          float intensity = (core * 1.18 + halo) * vAlpha * edgeDissolve * sparkFlicker;
          if (intensity < 0.006) discard;

          // Reactive sonar glow: shift/flare toward active sonar wave color on pulse or hum
          float reactMix = clamp(uSonarReact * (0.55 + 0.45 * vLifeNorm), 0.0, 0.85);
          vec3 reactiveBase = mix(vColor, uSonarReactColor, reactMix * 0.62);
          vec3 col = mix(reactiveBase, vec3(1.0), clamp(core * 0.52 + uSonarReact * 0.28, 0.0, 0.92));
          float glowBoost = 1.95 + uSonarReact * 1.25;
          gl_FragColor = vec4(col * glowBoost, clamp(intensity * (1.0 + uSonarReact * 0.35), 0.0, 0.98));
        }
      `,
    });
    this.trailPoints = new THREE.Points(this.trailGeo, this.trailMat);
    this.trailPoints.frustumCulled = false;
    this.trailPoints.renderOrder = 6;
    this.scene.add(this.trailPoints);

    // Handle WebGL context loss gracefully
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.resize();
    });

    this.resize();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect.width || window.innerWidth));
    this.height = Math.max(320, Math.floor(rect.height || window.innerHeight));
    this.dpr = getTargetDpr();

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(this.width, this.height);
    this.bloomPass.setSize(this.width, this.height);
    const trailMat = this.trailPoints.material as THREE.ShaderMaterial;
    if (trailMat.uniforms?.uPixelRatio) {
      trailMat.uniforms.uPixelRatio.value = this.dpr;
    }
    if (this.caveScene?.dustMat.uniforms?.uPixelRatio) {
      this.caveScene.dustMat.uniforms.uPixelRatio.value = this.dpr;
    }
    if (this.caveScene?.mistMat.uniforms?.uPixelRatio) {
      this.caveScene.mistMat.uniforms.uPixelRatio.value = this.dpr;
    }
  }

  /**
   * Projects screen CSS coordinates onto the z=0 3D gameplay plane and returns cave (x, y) coords.
   */
  public screenToCaveCoords(cssX: number, cssY: number): { x: number; y: number } {
    this.ndcVec.set(
      (cssX / this.width) * 2 - 1,
      -(cssY / this.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    if (this.raycaster.ray.intersectPlane(this.playPlane, this.hitVec)) {
      return {
        x: this.hitVec.x / WORLD_SCALE,
        y: -this.hitVec.y / WORLD_SCALE,
      };
    }
    return { x: 0, y: 0 };
  }

  private clearTrailParticles(): void {
    this.trailLives.fill(0);
    this.trailAlphas.fill(0);
    this.trailLifeNorms.fill(0);
    this.trailGeo.attributes.aAlpha.needsUpdate = true;
    this.trailGeo.attributes.aLifeNorm.needsUpdate = true;
  }

  private emitTrailParticle(
    wx: number,
    wy: number,
    wz: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    size: number,
    life: number,
    kind = 0,
    swirl = 1.6
  ): void {
    const idx = this.trailCursor;
    this.trailCursor = (this.trailCursor + 1) % this.maxTrailParticles;
    const i3 = idx * 3;
    this.trailPositions[i3] = wx;
    this.trailPositions[i3 + 1] = wy;
    this.trailPositions[i3 + 2] = wz;
    this.trailVelocities[i3] = vx;
    this.trailVelocities[i3 + 1] = vy;
    this.trailVelocities[i3 + 2] = vz;
    this.trailColors[i3] = r;
    this.trailColors[i3 + 1] = g;
    this.trailColors[i3 + 2] = b;
    this.trailSizes[idx] = size;
    this.trailLives[idx] = life;
    this.trailMaxLives[idx] = life;
    this.trailAlphas[idx] = 1.0;
    this.trailLifeNorms[idx] = 1.0;
    this.trailPhases[idx] = Math.random() * Math.PI * 2;
    this.trailKinds[idx] = kind;
    this.trailSwirls[idx] = swirl;
  }

  private rebuildCaveIfNeeded(cave: CaveData): void {
    const key = cave.caveKey ?? String(cave.seed);
    if (this.currentCaveKey === key && this.caveScene) return;
    this.currentCaveKey = key;

    // Clean up previous cave
    if (this.caveScene) {
      this.scene.remove(this.caveScene.root);
      this.caveScene.dispose();
      this.caveScene = null;
    }

    // Clear previous moth, owl, boss & crystal rigs
    while (this.entitiesGroup.children.length > 0) {
      this.entitiesGroup.remove(this.entitiesGroup.children[0]);
    }
    this.mothRigs = [];
    this.owlRigs = [];
    this.bossBatRigs = [];
    this.crystalRigs = [];
    this.relicRigs = [];
    this.puzzleDoorRigs = [];
    this.clearTrailParticles();

    // Build sculpted 3D cavern with max anisotropic filtering
    const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    this.caveScene = buildCaveScene3D(
      cave,
      this.assets.rockTextures,
      this.sonarUniforms.uniforms,
      maxAniso
    );
    if (this.caveScene.dustMat.uniforms?.uPixelRatio) {
      this.caveScene.dustMat.uniforms.uPixelRatio.value = this.dpr;
    }
    if (this.caveScene.mistMat.uniforms?.uPixelRatio) {
      this.caveScene.mistMat.uniforms.uPixelRatio.value = this.dpr;
    }
    this.scene.add(this.caveScene.root);

    // Spawn 3D Moths with iridescent golden wing sheen & crisp Fresnel silhouette rim
    const haloGeo = new THREE.PlaneGeometry(3.0, 3.0);
    for (const m of cave.moths) {
      const root = new THREE.Group();
      const model = this.assets.mothModel.clone(true);
      model.scale.setScalar(0.92);
      model.rotation.x = Math.PI * 0.38;

      const glowMaterials: THREE.MeshStandardMaterial[] = [];
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.material instanceof THREE.MeshStandardMaterial) {
            const cloned = mesh.material.clone();
            cloned.roughness = 0.22;
            cloned.metalness = 0.34;
            cloned.envMapIntensity = 1.65;
            applyEntityRimShader(cloned, 0xffd166, 0.55);
            mesh.material = cloned;
            glowMaterials.push(cloned);
          }
        }
      });

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffc857,
        map: this.orbTex,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.position.z = -0.18;

      root.add(model, haloMesh);
      root.position.set(caveToWorldX(m.x), caveToWorldY(m.y), 0);
      this.entitiesGroup.add(root);

      this.mothRigs.push({
        moth: m,
        root,
        wingL: model.getObjectByName('WingL_Pivot') ?? null,
        wingR: model.getObjectByName('WingR_Pivot') ?? null,
        glowMaterials,
        haloMesh,
      });
    }

    // Spawn 3D Owls with smooth Fresnel plumage rim definition
    const targetRingGeo = new THREE.RingGeometry(0.65, 0.8, 48);
    for (const owl of cave.owls) {
      const root = new THREE.Group();
      const model = this.assets.owlModel.clone(true);
      model.scale.setScalar(1.05);

      const eyeMaterials: THREE.MeshStandardMaterial[] = [];
      const bodyMaterials: THREE.MeshStandardMaterial[] = [];
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.material instanceof THREE.MeshStandardMaterial) {
            const cloned = mesh.material.clone();
            cloned.envMapIntensity = 1.35;
            mesh.material = cloned;
            if (mesh.name === 'EyeL' || mesh.name === 'EyeR') {
              eyeMaterials.push(cloned);
            } else {
              applyEntityRimShader(cloned, 0x7afcff, 0.42);
              bodyMaterials.push(cloned);
            }
          }
        }
      });

      root.add(model);
      root.position.set(caveToWorldX(owl.x), caveToWorldY(owl.y), 0.15);
      this.entitiesGroup.add(root);

      const targetRingMat = new THREE.MeshBasicMaterial({
        color: 0xff2e55,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const targetRing = new THREE.Mesh(targetRingGeo, targetRingMat);
      targetRing.visible = false;
      this.entitiesGroup.add(targetRing);

      this.owlRigs.push({
        owl,
        root,
        wingL: model.getObjectByName('WingL_Pivot') ?? null,
        wingR: model.getObjectByName('WingR_Pivot') ?? null,
        eyeMaterials,
        bodyMaterials,
        targetRing,
      });
    }

    // Spawn Collectible 3D Glowing Faceted Crystals (jewel-cut hexagonal clearcoat cyan & magenta clusters)
    const mainCrystalGeo = createFacetedCrystalGeometry(0.36, 1.76);
    const sideShardGeo = createFacetedCrystalGeometry(0.21, 1.08);
    const crystalHaloGeo = new THREE.PlaneGeometry(3.5, 3.5);

    for (const c of cave.crystals) {
      const root = new THREE.Group();
      const cluster = new THREE.Group();
      const isCyan = c.colorVariant === 'cyan';

      const baseHex = isCyan ? 0x24fff0 : 0xf466ff;
      const emissiveHex = isCyan ? 0x00f5d4 : 0xd926ff;
      const accentHex = isCyan ? 0x8afcff : 0xff92f0;

      const mainMat = new THREE.MeshPhysicalMaterial({
        color: baseHex,
        emissive: emissiveHex,
        emissiveIntensity: 1.65,
        roughness: 0.06,
        metalness: 0.26,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        reflectivity: 1.0,
        envMapIntensity: 1.95,
        flatShading: true,
      });
      const sideMat = new THREE.MeshPhysicalMaterial({
        color: accentHex,
        emissive: isCyan ? 0x4efcf0 : 0xff44cc,
        emissiveIntensity: 1.4,
        roughness: 0.08,
        metalness: 0.24,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        reflectivity: 1.0,
        envMapIntensity: 1.85,
        flatShading: true,
      });

      const mainMesh = new THREE.Mesh(mainCrystalGeo, mainMat);
      cluster.add(mainMesh);

      const shardL = new THREE.Mesh(sideShardGeo, sideMat);
      shardL.position.set(-0.34, -0.18, 0.08);
      shardL.rotation.set(0.15, 0.3, 0.48);
      cluster.add(shardL);

      const shardR = new THREE.Mesh(sideShardGeo, sideMat);
      shardR.position.set(0.32, -0.22, -0.1);
      shardR.rotation.set(-0.18, -0.25, -0.52);
      cluster.add(shardR);

      const shardBack = new THREE.Mesh(sideShardGeo, sideMat);
      shardBack.scale.setScalar(0.8);
      shardBack.position.set(0.04, -0.24, 0.24);
      shardBack.rotation.set(0.45, 0.2, -0.14);
      cluster.add(shardBack);

      const haloMat = new THREE.MeshBasicMaterial({
        color: emissiveHex,
        map: this.orbTex,
        transparent: true,
        opacity: 0.46,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(crystalHaloGeo, haloMat);
      haloMesh.position.z = -0.18;

      root.add(cluster, haloMesh);
      root.position.set(caveToWorldX(c.x), caveToWorldY(c.y), 0.2);
      this.entitiesGroup.add(root);

      this.crystalRigs.push({
        crystal: c,
        root,
        cluster,
        materials: [mainMat, sideMat],
        haloMesh,
      });
    }

    // Spawn Giant Ancient Echoing Boss Bats (revealed by sonar shader just like cave geometry!)
    const telegraphRingGeo = new THREE.RingGeometry(1.75, 2.05, 64);
    for (const boss of cave.bossBats) {
      const root = new THREE.Group();
      const model = this.assets.bossBatModel.clone(true);
      model.scale.setScalar(1.32);

      const eyeMaterials: THREE.MeshStandardMaterial[] = [];
      const crestMaterials: THREE.MeshStandardMaterial[] = [];
      const bodyMaterials: THREE.MeshStandardMaterial[] = [];

      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.material instanceof THREE.MeshStandardMaterial) {
            const cloned = mesh.material.clone();
            cloned.envMapIntensity = 1.35;
            const n = mesh.name;
            if (n.includes('Eye')) {
              eyeMaterials.push(cloned);
            } else if (n.includes('Crest') || n.includes('Chest_Core') || n.includes('WingClaw')) {
              crestMaterials.push(cloned);
            } else {
              // Apply the exact same 3D sonar wave reveal shader used on cavern walls/stalactites
              applySonarShader(cloned, this.sonarUniforms.uniforms, {
                emissiveBoost: 1.15,
                contourStrength: 0.48,
                ambientFloor: 0.04,
                rimStrength: 0.95,
                strataStrength: 0.0,
                specularStrength: 0.85,
              });
              bodyMaterials.push(cloned);
            }
            mesh.material = cloned;
          }
        }
      });

      const telegraphRingMat = new THREE.MeshBasicMaterial({
        color: 0xff3848,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const telegraphRing = new THREE.Mesh(telegraphRingGeo, telegraphRingMat);
      telegraphRing.visible = false;
      telegraphRing.position.z = 0.2;

      root.add(model, telegraphRing);
      root.position.set(caveToWorldX(boss.x), caveToWorldY(boss.y), 0.35);
      this.entitiesGroup.add(root);

      this.bossBatRigs.push({
        boss,
        root,
        model,
        wingL: model.getObjectByName('WingL_Pivot') ?? null,
        wingR: model.getObjectByName('WingR_Pivot') ?? null,
        eyeMaterials,
        crestMaterials,
        bodyMaterials,
        telegraphRing,
      });
    }

    // Spawn Hidden Ancient Relics tucked in deep cavern side alcoves (hidden until pinged!)
    const relicCoreGeo = createFacetedCrystalGeometry(0.54, 1.62);
    const relicRingAGeo = new THREE.TorusGeometry(0.95, 0.065, 18, 56);
    const relicRingBGeo = new THREE.TorusGeometry(1.18, 0.048, 16, 56);
    const relicHaloGeo = new THREE.PlaneGeometry(4.4, 4.4);

    for (const relic of cave.relics) {
      const root = new THREE.Group();
      const coreGroup = new THREE.Group();

      const goldMat = new THREE.MeshPhysicalMaterial({
        color: 0xffd166,
        emissive: 0xffaa00,
        emissiveIntensity: 1.65,
        roughness: 0.12,
        metalness: 0.78,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 2.0,
        flatShading: true,
      });
      const cyanMat = new THREE.MeshPhysicalMaterial({
        color: 0x38fff0,
        emissive: 0x00f5d4,
        emissiveIntensity: 1.8,
        roughness: 0.09,
        metalness: 0.45,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.9,
      });

      const coreMesh = new THREE.Mesh(relicCoreGeo, goldMat);
      coreGroup.add(coreMesh);

      const ringA = new THREE.Mesh(relicRingAGeo, cyanMat);
      ringA.rotation.x = Math.PI * 0.35;
      const ringB = new THREE.Mesh(relicRingBGeo, goldMat);
      ringB.rotation.y = Math.PI * 0.4;
      coreGroup.add(ringA, ringB);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        map: this.orbTex,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(relicHaloGeo, haloMat);
      haloMesh.position.z = -0.22;

      root.add(coreGroup, haloMesh);
      root.position.set(caveToWorldX(relic.x), caveToWorldY(relic.y), 0.25);
      root.visible = false; // Strictly hidden in pitch darkness until revealed by echolocation!
      this.entitiesGroup.add(root);

      this.relicRigs.push({
        relic,
        root,
        coreGroup,
        ringA,
        ringB,
        goldMaterials: [goldMat],
        cyanMaterials: [cyanMat],
        haloMesh,
      });
    }

    // Spawn 3D Ancient Echo Puzzle Doors (carved sliding stone gates + 5 dynamic pitch rune slots + phase orbs)
    const runeRingGeo = new THREE.RingGeometry(0.22, 0.32, 36);
    const doorHaloGeo = new THREE.PlaneGeometry(7.2, 3.8);
    const phaseOrbGeo = new THREE.SphereGeometry(0.16, 18, 14);
    const unitBarGeo = new THREE.BoxGeometry(0.22, 1.0, 0.22);

    for (const door of cave.puzzleDoors) {
      const root = new THREE.Group();
      const totalW = door.width * WORLD_SCALE; // ~5.9 world units
      const slabW = totalW * 0.5;
      const slabH = door.thickness * WORLD_SCALE * 1.15; // ~1.15 world units
      const slabD = 2.6;

      const slabMat = new THREE.MeshStandardMaterial({
        color: 0x3b4858,
        map: this.assets.rockTextures.colorMap,
        normalMap: this.assets.rockTextures.normalMap,
        roughnessMap: this.assets.rockTextures.roughnessMap,
        roughness: 0.72,
        metalness: 0.22,
        envMapIntensity: 1.1,
      });
      applySonarShader(slabMat, this.sonarUniforms.uniforms, {
        emissiveBoost: 1.25,
        contourStrength: 0.55,
        ambientFloor: 0.06,
        rimStrength: 1.05,
        strataStrength: 0.75,
        specularStrength: 1.0,
      });

      const slabGeo = new THREE.BoxGeometry(slabW, slabH, slabD);
      const slabBaseOffset = slabW * 0.5;
      const leftSlab = new THREE.Mesh(slabGeo, slabMat);
      leftSlab.position.set(-slabBaseOffset, 0, 0);
      const rightSlab = new THREE.Mesh(slabGeo, slabMat);
      rightSlab.position.set(slabBaseOffset, 0, 0);
      root.add(leftSlab, rightSlab);

      // Flanking ancient carved stone archway pillars with glowing cyan-gold rune inlay
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x7afcff,
        emissive: 0x00f5d4,
        emissiveIntensity: 0.85,
        roughness: 0.28,
        metalness: 0.55,
      });
      const pillarGeo = new THREE.BoxGeometry(0.42, slabH * 1.35, 3.0);
      const pillarL = new THREE.Mesh(pillarGeo, frameMat);
      pillarL.position.set(-totalW * 0.5 - 0.22, 0, 0.08);
      const pillarR = new THREE.Mesh(pillarGeo, frameMat);
      pillarR.position.set(totalW * 0.5 + 0.22, 0, 0.08);
      root.add(pillarL, pillarR);

      // Glowing vertical pitch rune bars + pitch rings mounted across the door face (pre-allocated 5 slots for multi-step phrases)
      const runeGroup = new THREE.Group();
      runeGroup.position.set(0, 0, 1.48);
      const runes: PuzzleDoorRuneRig[] = [];
      const maxSlots = Math.max(5, ...door.phrases.map((ph) => ph.length));

      for (let k = 0; k < maxSlots; k++) {
        const barMat = new THREE.MeshStandardMaterial({
          color: 0x00f5d4,
          emissive: 0x00f5d4,
          emissiveIntensity: 1.4,
          roughness: 0.16,
          metalness: 0.35,
          transparent: true,
          opacity: 0.92,
        });
        const barMesh = new THREE.Mesh(unitBarGeo, barMat);

        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x00f5d4,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const ringMesh = new THREE.Mesh(runeRingGeo, ringMat);

        runeGroup.add(barMesh, ringMesh);
        runes.push({ barMesh, barMat, ringMesh, ringMat });
      }

      // Phase indicator orbs mounted along the upper/corridor arch edge
      const phaseOrbs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
      const phaseCount = door.phrases.length;
      const orbY = door.side === 'top' ? -slabH * 0.78 : slabH * 0.78;
      for (let p = 0; p < phaseCount; p++) {
        const ox = (p - (phaseCount - 1) * 0.5) * 0.65;
        const mat = new THREE.MeshBasicMaterial({
          color: 0x7afcff,
          transparent: true,
          opacity: 0.5,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(phaseOrbGeo, mat);
        mesh.position.set(ox, orbY, 0.16);
        runeGroup.add(mesh);
        phaseOrbs.push({ mesh, mat });
      }

      root.add(runeGroup);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x00f5d4,
        map: this.orbTex,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(doorHaloGeo, haloMat);
      haloMesh.position.set(0, 0, 1.1);
      root.add(haloMesh);

      root.position.set(caveToWorldX(door.x), caveToWorldY(door.y), 0.12);
      this.entitiesGroup.add(root);

      this.puzzleDoorRigs.push({
        door,
        root,
        leftSlab,
        rightSlab,
        slabBaseOffset,
        totalW,
        runeGroup,
        runes,
        phaseOrbs,
        frameMat,
        haloMesh,
      });
    }
  }

  public render(s: RenderContextState): void {
    if (this.contextLost) return;

    this.rebuildCaveIfNeeded(s.cave);

    // 1. Update 3D Sonar Uniforms, Crystal Light Bursts, Exit Glow & Polar Sound-Shadow Map
    this.sonarUniforms.update(
      s.pulses,
      s.batX,
      s.batY,
      s.time,
      s.crystalBursts,
      s.cave.exit.x,
      s.cave.exit.y,
      !s.cave.isSwarmAbyss
    );

    // 2. Camera framing (responsive 3D perspective with subtle cinematic parallax tilt)
    const isPortrait = this.height > this.width;
    const baseZ = isPortrait ? 44.0 : 34.5;
    const targetCamX = caveToWorldX(s.batX + s.batVx * 0.24) + (s.screen === 'playing' ? 4.2 : 0);
    const targetCamY = caveToWorldY(s.batY + s.batVy * 0.18);
    const minCamX = 12;
    const maxCamX = s.cave.isSwarmAbyss ? 1e9 : Math.max(minCamX, s.cave.width * WORLD_SCALE - 12);
    const clampedCamX = Math.max(minCamX, Math.min(maxCamX, targetCamX));
    const clampedCamY = Math.max(-s.cave.height * WORLD_SCALE + 11, Math.min(-11, targetCamY));

    const shakeWX = s.shakeX * WORLD_SCALE * 1.4;
    const shakeWY = -s.shakeY * WORLD_SCALE * 1.4;

    if (this.camera.position.distanceToSquared(new THREE.Vector3(clampedCamX, clampedCamY, baseZ)) > 600) {
      this.camera.position.set(clampedCamX, clampedCamY, baseZ);
    } else {
      this.camera.position.x += (clampedCamX - this.camera.position.x) * 0.16;
      this.camera.position.y += (clampedCamY - this.camera.position.y) * 0.16;
      this.camera.position.z += (baseZ - this.camera.position.z) * 0.12;
    }

    const lookX = this.camera.position.x + s.batVx * WORLD_SCALE * 0.08 + shakeWX;
    const lookY = this.camera.position.y - s.batVy * WORLD_SCALE * 0.08 + shakeWY;
    this.camera.position.x += shakeWX * 0.35;
    this.camera.position.y += shakeWY * 0.35;
    this.camera.lookAt(lookX, lookY, -1.2);

    // 3. Animate 3D Bat, Spectral Ghost Bat Companions, Phantom Bat Decoys & Blind Swarm Flock
    this.updateBatRig(s);
    this.updateGhostBatRigs(s);
    this.updatePhantomDecoyRigs(s);
    this.updateSwarmBatRigs(s);
    this.updateAbyssHazardRigs(s);

    // 4. Animate Moving 3D Obstacles, Exit Portal, Abyss Ribbons & Dust Motes
    this.updateCaveAnimations(s);

    // 5. Animate 3D Moths, Owls, Ancient Boss Bats, Glowing Crystals, Relics & Echo Puzzle Doors
    this.updateMothRigs(s);
    this.updateOwlRigs(s);
    this.updateBossBatRigs(s);
    this.updateCrystalRigs(s);
    this.updateRelicRigs(s);
    this.updatePuzzleDoorRigs(s);
    this.updateSwarmCollectiblePools(s);

    // 6. Update 3D Volumetric Sonar Rings, Hostile Boss Shockwaves, Wave Light & Crystal Burst Light
    this.updateSonarRings(s);
    this.updateBossWaves(s);
    this.updateCrystalBurstLight(s);

    // 7. Update 3D Particle Burst Pool & Enhanced Dissolving Sonar-Reactive Trails
    this.updateParticles3D(s);
    this.updateTrailParticles(s);

    // 8. Render with Boosted UnrealBloom + ACESFilmic Post-Processing
    this.composer.render();
  }

  private updateBatRig(s: RenderContextState): void {
    this.batRoot.visible = s.batAlive;
    if (!s.batAlive) {
      this.tetherLine.visible = false;
      this.tetherTargetMesh.visible = false;
      return;
    }

    const bx = caveToWorldX(s.batX);
    const by = caveToWorldY(s.batY);
    const speed = Math.hypot(s.batVx, s.batVy);
    const bobZ = Math.sin(s.time * 4.5) * 0.18;
    this.batRoot.position.set(bx, by, 0.35 + bobZ);

    const worldAngle = -s.batAngle;
    const targetBank = Math.max(-0.68, Math.min(0.68, -s.batVy * 0.0026));
    this.batBankRoll += (targetBank - this.batBankRoll) * 0.32;

    this.batModelGroup.rotation.set(0.62 + this.batBankRoll * 0.5, -0.18, worldAngle);

    const flapFreq = 11.5 + Math.min(11, speed * 0.045);
    const flapAmp = 0.58 + Math.min(0.28, speed * 0.0012);
    const flapAngle = Math.sin(s.time * flapFreq) * flapAmp;
    if (this.batWingL) this.batWingL.rotation.x = flapAngle;
    if (this.batWingR) this.batWingR.rotation.x = -flapAngle;

    // Apply equipped custom bat skin colors, PBR sheen & emissive accents
    const skin = getBatSkin(s.save.selectedSkinId);
    if (skin.isPrismatic) {
      const hue = (s.time * 0.22) % 1;
      this.tmpSkinColor.setHSL(hue, 0.95, 0.62);
    } else {
      this.tmpSkinColor.setHex(skin.rimHex);
    }

    for (const mat of this.batBodyMaterials) {
      mat.color.setHex(skin.bodyHex);
      mat.roughness = skin.roughness;
      mat.metalness = skin.metalness;
      if (skin.isPrismatic) {
        mat.emissive.copy(this.tmpSkinColor);
        mat.emissiveIntensity = skin.emissiveIntensity;
      } else {
        mat.emissive.setHex(skin.emissiveHex);
        mat.emissiveIntensity = skin.emissiveIntensity;
      }
    }

    // Match steering tether tint to active bat skin accent
    this.tetherMat.color.copy(this.tmpSkinColor);
    (this.tetherTargetMesh.material as THREE.MeshBasicMaterial).color.copy(this.tmpSkinColor);

    if (s.isCharging && s.chargeRatio > 0.02) {
      const loudness = 0.35 + s.chargeRatio * 0.65;
      const wakesOwl = loudness >= 0.62;
      const ringScale = 1.4 + s.chargeRatio * 3.4;
      this.chargeRingMesh.visible = true;
      this.chargeRingMesh.scale.setScalar(ringScale);
      if (wakesOwl) {
        this.chargeRingMat.color.setHex(0xff3b5c);
        this.batLight.color.setHex(0xff3b5c);
        this.batRimUniforms.uRimColor.value.setHex(0xff3b5c);
      } else {
        this.chargeRingMat.color.copy(this.tmpSkinColor);
        this.batLight.color.copy(this.tmpSkinColor);
        this.batRimUniforms.uRimColor.value.copy(this.tmpSkinColor);
      }
      this.chargeRingMat.opacity = 0.5 + s.chargeRatio * 0.45;
      this.batLight.intensity = 6.5 + s.chargeRatio * 8.0;
      this.batRimUniforms.uRimIntensity.value = 1.0 + s.chargeRatio * 1.5;
    } else {
      this.chargeRingMesh.visible = false;
      this.batLight.color.copy(this.tmpSkinColor);
      this.batLight.intensity = 5.8 + s.humStrength * 1.6;
      this.batRimUniforms.uRimColor.value.copy(this.tmpSkinColor);
      this.batRimUniforms.uRimIntensity.value = 0.92 + s.humStrength * 0.45;
    }

    // Soft resonant hum ring around player bat while humming
    if (s.humStrength > 0.02 && s.screen === 'playing') {
      const wave = (s.time * 1.35) % 1;
      this.humRingMesh.visible = true;
      this.humRingMesh.scale.setScalar(0.95 + wave * 2.15);
      this.humRingMat.opacity = (1 - wave) * 0.55 * s.humStrength;
      this.humRingMat.color.setHex(0xb892ff);
    } else {
      this.humRingMesh.visible = false;
    }

    if (s.screen === 'playing' && s.pointerActive) {
      const tx = caveToWorldX(s.pointerWorldX);
      const ty = caveToWorldY(s.pointerWorldY);
      const dist = Math.hypot(tx - bx, ty - by);
      if (dist > 1.0) {
        const attr = this.tetherLine.geometry.attributes.position as THREE.BufferAttribute;
        attr.setXYZ(0, bx, by, 0.25);
        attr.setXYZ(1, tx, ty, 0.25);
        attr.needsUpdate = true;
        this.tetherLine.visible = true;
        this.tetherTargetMesh.visible = true;
        this.tetherTargetMesh.position.set(tx, ty, 0.25);
      } else {
        this.tetherLine.visible = false;
        this.tetherTargetMesh.visible = false;
      }
    } else {
      this.tetherLine.visible = false;
      this.tetherTargetMesh.visible = false;
    }
  }

  private updateGhostBatRigs(s: RenderContextState): void {
    for (let i = 0; i < this.ghostBatRigs.length; i++) {
      const rig = this.ghostBatRigs[i];
      const gb = s.ghostBats[i];
      if (!gb || gb.alpha <= 0.015 || s.screen !== 'playing') {
        rig.root.visible = false;
        continue;
      }

      rig.root.visible = true;
      const wx = caveToWorldX(gb.x);
      const wy = caveToWorldY(gb.y);
      const wz = 0.65 + Math.sin(s.time * 3.6 + gb.phase) * 0.35;
      rig.root.position.set(wx, wy, wz);

      const worldAngle = -gb.angle;
      const bank = Math.max(-0.45, Math.min(0.45, -gb.vy * 0.0022));
      rig.model.rotation.set(0.55 + bank * 0.4, -0.15, worldAngle);

      // Soft ethereal wing-flap animation
      const flapAngle = Math.sin(s.time * 13.5 + gb.phase * 2.1) * 0.64;
      if (rig.wingL) rig.wingL.rotation.x = flapAngle;
      if (rig.wingR) rig.wingR.rotation.x = -flapAngle;

      const shimmer = 0.88 + 0.12 * Math.sin(s.time * 5.2 + gb.phase);
      const matOpacity = gb.alpha * 0.52 * shimmer;
      for (const mat of rig.materials) {
        mat.opacity = matOpacity;
        mat.emissiveIntensity = (0.72 + gb.alpha * 0.48) * shimmer;
      }
      const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
      haloMat.opacity = gb.alpha * 0.18 * shimmer;
      rig.haloMesh.scale.setScalar(0.85 + 0.14 * Math.sin(s.time * 4.4 + gb.phase));
    }
  }

  private updatePhantomDecoyRigs(s: RenderContextState): void {
    for (let i = 0; i < this.phantomDecoyRigs.length; i++) {
      const rig = this.phantomDecoyRigs[i];
      const decoy = s.phantomDecoys[i];
      if (!decoy || decoy.alpha <= 0.015 || s.screen !== 'playing') {
        rig.root.visible = false;
        continue;
      }

      rig.root.visible = true;
      const wx = caveToWorldX(decoy.x);
      const wy = caveToWorldY(decoy.y);
      const wz = 0.55 + Math.sin(s.time * 4.2 + decoy.phase) * 0.34;
      rig.root.position.set(wx, wy, wz);

      const worldAngle = -decoy.angle;
      const bank = Math.max(-0.48, Math.min(0.48, -decoy.vy * 0.0024));
      rig.model.rotation.set(0.58 + bank * 0.45, -0.16, worldAngle);

      // Lively ghostly wing-flap animation
      const flapAngle = Math.sin(s.time * 15.5 + decoy.phase * 2.0) * 0.72;
      if (rig.wingL) rig.wingL.rotation.x = flapAngle;
      if (rig.wingR) rig.wingR.rotation.x = -flapAngle;

      // Holographic spectral flicker & pulsing violet-cyan glow
      const flicker = 0.84 + 0.16 * Math.sin(s.time * 17.0 + decoy.phase * 3.0);
      const matOpacity = decoy.alpha * 0.68 * flicker;
      for (const mat of rig.materials) {
        mat.opacity = matOpacity;
        mat.emissiveIntensity = (1.05 + decoy.alpha * 0.82) * flicker;
      }

      const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
      haloMat.opacity = decoy.alpha * 0.26 * flicker;
      rig.haloMesh.scale.setScalar(0.95 + 0.2 * Math.sin(s.time * 5.6 + decoy.phase));

      // Orbiting rhythmic sonar ring around the decoy
      const ringWave = (s.time * 1.45 + decoy.phase * 0.25) % 1;
      rig.echoRingMesh.scale.setScalar(0.85 + ringWave * 2.65);
      rig.echoRingMat.opacity = (1 - ringWave) * 0.75 * decoy.alpha;
    }
  }

  private updateSwarmBatRigs(s: RenderContextState): void {
    const active = s.screen === 'playing' && s.mode === 'swarm';
    for (let i = 0; i < this.swarmBatRigs.length; i++) {
      const rig = this.swarmBatRigs[i];
      const sb = active ? s.swarmBats[i] : undefined;
      if (!sb) {
        rig.root.visible = false;
        continue;
      }

      rig.root.visible = true;
      const wx = caveToWorldX(sb.x);
      const wy = caveToWorldY(sb.y);
      const wz = sb.z + Math.sin(s.time * 3.8 + sb.phase) * 0.32;
      rig.root.position.set(wx, wy, wz);

      const worldAngle = -sb.angle;
      const bank = Math.max(-0.55, Math.min(0.55, -sb.vy * 0.0024));
      rig.model.scale.setScalar(sb.scale);
      rig.model.rotation.set(0.56 + bank * 0.42, -0.15, worldAngle);

      const flapAngle = Math.sin(s.time * 14.5 + sb.phase * 2.4) * 0.68;
      if (rig.wingL) rig.wingL.rotation.x = flapAngle;
      if (rig.wingR) rig.wingR.rotation.x = -flapAngle;

      // Subtle translucent shimmer that brightens slightly on chirp or hazard warning
      const dist = Math.hypot(sb.x - s.batX, sb.y - s.batY);
      const proxBoost = Math.max(0.28, Math.min(1.0, 1.15 - dist / 680));
      const shimmer = 0.82 + 0.18 * Math.sin(s.time * 5.6 + sb.phase);
      const flare = sb.shimmerPulse * 0.55 + sb.warnFlash * 0.8;

      for (const mat of rig.materials) {
        mat.opacity = Math.min(0.88, (0.36 + proxBoost * 0.24 + flare * 0.25) * shimmer);
        mat.emissiveIntensity = (0.9 + proxBoost * 0.65 + flare * 1.4) * shimmer;
      }

      const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
      haloMat.opacity = Math.min(0.42, (0.12 + proxBoost * 0.14 + flare * 0.16) * shimmer);
      rig.haloMesh.scale.setScalar(0.85 + flare * 0.45 + 0.12 * Math.sin(s.time * 4.5 + sb.phase));

      // Soft expanding mini-sonar shimmer ring when the spectral bat chirps
      if (sb.shimmerPulse > 0.02) {
        const wave = 1 - sb.shimmerPulse;
        rig.shimmerRingMesh.visible = true;
        rig.shimmerRingMesh.scale.setScalar(0.85 + wave * 3.1);
        rig.shimmerRingMat.opacity = sb.shimmerPulse * 0.52 * proxBoost;
        rig.shimmerRingMat.color.setHex(sb.warnFlash > 0.2 ? 0xff9f43 : 0x7afcff);
      } else {
        rig.shimmerRingMesh.visible = false;
      }
    }
  }

  private updateAbyssHazardRigs(s: RenderContextState): void {
    const active = s.screen === 'playing' && s.mode === 'swarm';
    for (let i = 0; i < this.abyssHazardRigs.length; i++) {
      const rig = this.abyssHazardRigs[i];
      const hz = active ? s.abyssHazards[i] : undefined;
      if (!hz) {
        rig.root.visible = false;
        continue;
      }

      const sonarVis = this.getPointSonarReveal(hz.x, hz.y, s);
      const echoVis = hz.echoTimer > 0 ? Math.min(1, hz.echoTimer / 1.5) : 0;
      const batDist = Math.hypot(hz.x - s.batX, hz.y - s.batY);
      // Faint ominous pulse only when sonar-pinged or dangerously close so darkness stays tense
      const nearVis = batDist < 195 ? Math.pow(1 - batDist / 195, 1.5) * 0.68 : 0.0;
      const vis = Math.max(sonarVis, echoVis, nearVis);

      rig.root.visible = vis > 0.025;
      if (!rig.root.visible) continue;

      const wx = caveToWorldX(hz.x);
      const wy = caveToWorldY(hz.y);
      const rWorld = hz.radius * WORLD_SCALE;
      rig.root.position.set(wx, wy, 0.12);
      rig.root.scale.setScalar(rWorld);

      rig.outerRing.rotation.z = s.time * (hz.kind === 'vortex' ? 1.8 : -1.2) + hz.phase;
      rig.innerRing.rotation.z = -s.time * 2.6 - hz.phase;
      rig.innerRing.rotation.x = Math.sin(s.time * 1.9 + hz.phase) * 0.45;

      const pulse = 0.85 + 0.18 * Math.sin(s.time * 5.2 + hz.phase);
      rig.ringMat.color.setHex(hz.kind === 'vortex' ? 0xff2e63 : 0xb833ff);
      rig.ringMat.opacity = Math.min(0.92, vis * 0.82 * pulse);
      rig.coreMat.opacity = Math.min(0.75, vis * 0.52);
    }
  }

  private updateSwarmCollectiblePools(s: RenderContextState): void {
    const isSwarm = s.mode === 'swarm' && s.cave.isSwarmAbyss;

    // Pooled dynamic moths in Blind Swarm endless mode
    let mIdx = 0;
    if (isSwarm) {
      for (const m of s.cave.moths) {
        if (m.collected || mIdx >= this.swarmMothPool.length) continue;
        const rig = this.swarmMothPool[mIdx++];
        const sonarVis = this.getPointSonarReveal(m.x, m.y, s);
        const echoVis = m.echoTimer > 0 ? Math.min(1, m.echoTimer / 1.2) : 0;
        const batDist = Math.hypot(m.x - s.batX, m.y - s.batY);
        const glint = batDist < 310 ? (1 - batDist / 310) * 0.58 : 0.12;
        const vis = Math.max(sonarVis, echoVis, glint);

        rig.root.visible = vis > 0.03;
        if (!rig.root.visible) continue;

        const wx = caveToWorldX(m.x);
        const wy = caveToWorldY(m.y);
        const wz = 0.25 + Math.sin(s.time * 3.1 + m.phase) * 0.42;
        rig.root.position.set(wx, wy, wz);
        rig.root.rotation.z = Math.sin(s.time * 2.2 + m.phase) * 0.28;

        const flutter = Math.sin(s.time * 22 + m.phase * 3) * 0.72;
        if (rig.wingL) rig.wingL.rotation.x = flutter;
        if (rig.wingR) rig.wingR.rotation.x = -flutter;

        for (const mat of rig.glowMaterials) {
          mat.emissiveIntensity = 0.6 + vis * 2.2;
        }
        const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
        haloMat.opacity = vis * 0.45;
        rig.haloMesh.scale.setScalar(0.92 + 0.24 * Math.sin(s.time * 6 + m.phase));
      }
    }
    for (let i = mIdx; i < this.swarmMothPool.length; i++) {
      this.swarmMothPool[i].root.visible = false;
    }

    // Pooled dynamic sonar crystals in Blind Swarm endless mode
    let cIdx = 0;
    if (isSwarm) {
      for (const c of s.cave.crystals) {
        if (c.collected || cIdx >= this.swarmCrystalPool.length) continue;
        const rig = this.swarmCrystalPool[cIdx++];
        const sonarVis = this.getPointSonarReveal(c.x, c.y, s);
        const echoVis = c.echoTimer > 0 ? Math.min(1, c.echoTimer / 1.5) : 0;
        const batDist = Math.hypot(c.x - s.batX, c.y - s.batY);
        const glint = batDist < 360 ? (1 - batDist / 360) * 0.52 : 0.12;
        const vis = Math.max(sonarVis, echoVis, glint);

        rig.root.visible = true;
        const wx = caveToWorldX(c.x);
        const wy = caveToWorldY(c.y);
        const bobY = Math.sin(s.time * 2.4 + c.phase) * 0.22;
        const bobZ = 0.25 + Math.cos(s.time * 1.9 + c.phase) * 0.14;
        rig.root.position.set(wx, wy + bobY, bobZ);
        rig.cluster.rotation.y = s.time * 1.2 + c.phase;
        rig.cluster.rotation.x = Math.sin(s.time * 1.5 + c.phase) * 0.22;

        const shimmer = 0.86 + 0.2 * Math.sin(s.time * 4.2 + c.phase);
        const isCyan = c.colorVariant === 'cyan';
        for (const mat of rig.materials) {
          mat.color.setHex(isCyan ? 0x24fff0 : 0xf466ff);
          mat.emissive.setHex(isCyan ? 0x00f5d4 : 0xd926ff);
          mat.emissiveIntensity = (0.55 + vis * 2.4) * shimmer;
        }
        const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
        haloMat.color.setHex(isCyan ? 0x00f5d4 : 0xd926ff);
        haloMat.opacity = (0.16 + vis * 0.42) * shimmer;
        rig.haloMesh.scale.setScalar(0.9 + 0.22 * Math.sin(s.time * 3.8 + c.phase));
      }
    }
    for (let i = cIdx; i < this.swarmCrystalPool.length; i++) {
      this.swarmCrystalPool[i].root.visible = false;
    }
  }

  private updateCaveAnimations(s: RenderContextState): void {
    if (!this.caveScene) return;

    if (s.cave.isSwarmAbyss) {
      // Update dynamic sonar-reactive top/bottom abyss boundary ribbons around the player
      if (this.caveScene.abyssTopRibbon && this.caveScene.abyssBottomRibbon) {
        const updateRibbon = (mesh: THREE.Mesh, isTop: boolean) => {
          const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
          const cols = 65; // ribbonSegs + 1
          const minX = s.batX - 950;
          const spanX = 2400;
          const bandThick = 9.5;
          for (let c = 0; c < cols; c++) {
            const frac = c / (cols - 1);
            const cx = minX + frac * spanX;
            const b = getAbyssCorridorAtX(cx, s.cave.seed);
            const wx = caveToWorldX(cx);
            const edgeY = caveToWorldY(isTop ? b.topY : b.bottomY);
            const outerY = isTop ? edgeY + bandThick : edgeY - bandThick;
            pos.setXYZ(c, wx, isTop ? outerY : edgeY, -0.4);
            pos.setXYZ(cols + c, wx, isTop ? edgeY : outerY, 0.35);
          }
          pos.needsUpdate = true;
          mesh.geometry.computeVertexNormals();
        };
        updateRibbon(this.caveScene.abyssTopRibbon, true);
        updateRibbon(this.caveScene.abyssBottomRibbon, false);
      }

      // Wrap abyss dust motes & volumetric mist wisps seamlessly around camera X/Y
      const dustAttr = this.caveScene.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
      const base = this.caveScene.dustBasePositions;
      const camX = this.camera.position.x;
      const camY = this.camera.position.y;
      for (let i = 0; i < dustAttr.count; i++) {
        const i3 = i * 3;
        const relX = ((((base[i3] - camX) % 90) + 135) % 90) - 45;
        const relY = ((((base[i3 + 1] - camY) % 64) + 96) % 64) - 32;
        dustAttr.setXYZ(
          i,
          camX + relX + Math.sin(s.time * 0.45 + i * 1.3) * 0.5,
          camY + relY + Math.cos(s.time * 0.38 + i * 0.9) * 0.45,
          base[i3 + 2] + Math.sin(s.time * 0.52 + i * 0.7) * 0.35
        );
      }
      dustAttr.needsUpdate = true;

      const mistAttr = this.caveScene.mistPoints.geometry.attributes.position as THREE.BufferAttribute;
      const mistBase = this.caveScene.mistBasePositions;
      for (let i = 0; i < mistAttr.count; i++) {
        const i3 = i * 3;
        const relX = ((((mistBase[i3] - camX) % 90) + 135) % 90) - 45;
        const relY = ((((mistBase[i3 + 1] - camY) % 64) + 96) % 64) - 32;
        mistAttr.setXYZ(
          i,
          camX + relX + Math.sin(s.time * 0.18 + i * 1.7) * 1.1,
          camY + relY + Math.cos(s.time * 0.15 + i * 1.1) * 0.85,
          mistBase[i3 + 2] + Math.sin(s.time * 0.22 + i * 0.8) * 0.45
        );
      }
      mistAttr.needsUpdate = true;
      return;
    }

    for (const rig of this.caveScene.movingRigs) {
      const wx = caveToWorldX(rig.obs.x);
      const wy = caveToWorldY(rig.obs.y);
      rig.bodyGroup.position.set(wx, wy, 0);
      rig.bodyGroup.rotateOnAxis(rig.spinAxis, 0.012);

      if (rig.tetherMesh) {
        const ax = caveToWorldX(rig.obs.ax);
        const ay = caveToWorldY(rig.obs.ay);
        rig.tetherMesh.position.set((ax + wx) * 0.5, (ay + wy) * 0.5, 0);
        rig.tetherMesh.rotation.z = Math.atan2(wy - ay, wx - ax) - Math.PI * 0.5;
      }
    }

    const portal = this.caveScene.exitPortal;
    portal.ringOuter.rotation.z = s.time * 0.9;
    portal.ringOuter.rotation.x = Math.sin(s.time * 1.1) * 0.35;
    portal.ringMid.rotation.z = -s.time * 1.45;
    portal.ringMid.rotation.y = Math.cos(s.time * 1.3) * 0.42;
    portal.ringInner.rotation.z = s.time * 2.1;
    portal.ringInner.rotation.x = -Math.sin(s.time * 1.8) * 0.5;
    const pulse = 0.92 + 0.12 * Math.sin(s.time * 3.8);
    portal.coreDisc.scale.setScalar(pulse);
    portal.light.intensity = 11 + 4.5 * Math.sin(s.time * 3.8);

    const dustAttr = this.caveScene.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
    const base = this.caveScene.dustBasePositions;
    for (let i = 0; i < dustAttr.count; i++) {
      const i3 = i * 3;
      dustAttr.setXYZ(
        i,
        base[i3] + Math.sin(s.time * 0.45 + i * 1.3) * 0.6,
        base[i3 + 1] + Math.cos(s.time * 0.38 + i * 0.9) * 0.55,
        base[i3 + 2] + Math.sin(s.time * 0.52 + i * 0.7) * 0.4
      );
    }
    dustAttr.needsUpdate = true;

    const mistAttr = this.caveScene.mistPoints.geometry.attributes.position as THREE.BufferAttribute;
    const mistBase = this.caveScene.mistBasePositions;
    for (let i = 0; i < mistAttr.count; i++) {
      const i3 = i * 3;
      mistAttr.setXYZ(
        i,
        mistBase[i3] + Math.sin(s.time * 0.18 + i * 1.7) * 1.25,
        mistBase[i3 + 1] + Math.cos(s.time * 0.15 + i * 1.1) * 0.95,
        mistBase[i3 + 2] + Math.sin(s.time * 0.22 + i * 0.8) * 0.45
      );
    }
    mistAttr.needsUpdate = true;
  }

  private getPointSonarReveal(x: number, y: number, s: RenderContextState): number {
    let reveal = 0;
    const batD = Math.hypot(x - s.batX, y - s.batY);
    if (batD < 110) {
      reveal = Math.max(reveal, (1 - batD / 110) * 0.55);
    }
    for (const p of s.pulses) {
      const life = Math.max(0, 1 - p.age / p.fadeDuration);
      if (life <= 0) continue;
      const d = Math.hypot(x - p.x, y - p.y);
      if (d <= p.radius + 24) {
        reveal = Math.max(reveal, Math.pow(life, 1.25));
      }
    }
    for (const b of s.crystalBursts) {
      const t = Math.max(0, 1 - b.age / b.duration);
      if (t <= 0) continue;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < b.radius) {
        reveal = Math.max(reveal, (1 - d / b.radius) * t);
      }
    }
    return reveal;
  }

  private updateMothRigs(s: RenderContextState): void {
    for (const rig of this.mothRigs) {
      const m = rig.moth;
      if (m.collected) {
        rig.root.visible = false;
        continue;
      }

      const sonarVis = this.getPointSonarReveal(m.x, m.y, s);
      const echoVis = m.echoTimer > 0 ? Math.min(1, m.echoTimer / 1.2) : 0;
      const vis = Math.max(sonarVis, echoVis);

      rig.root.visible = vis > 0.03;
      if (!rig.root.visible) continue;

      const wx = caveToWorldX(m.x);
      const wy = caveToWorldY(m.y);
      const wz = 0.25 + Math.sin(s.time * 3.1 + m.phase) * 0.45;
      rig.root.position.set(wx, wy, wz);
      rig.root.rotation.z = Math.sin(s.time * 2.2 + m.phase) * 0.28;

      const flutter = Math.sin(s.time * 22 + m.phase * 3) * 0.72;
      if (rig.wingL) rig.wingL.rotation.x = flutter;
      if (rig.wingR) rig.wingR.rotation.x = -flutter;

      for (const mat of rig.glowMaterials) {
        mat.emissiveIntensity = 0.55 + vis * 2.25;
      }
      const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
      haloMat.opacity = vis * 0.44;
      rig.haloMesh.scale.setScalar(0.92 + 0.24 * Math.sin(s.time * 6 + m.phase));
    }
  }

  private updateCrystalRigs(s: RenderContextState): void {
    for (const rig of this.crystalRigs) {
      const c = rig.crystal;
      if (c.collected) {
        rig.root.visible = false;
        continue;
      }

      const sonarVis = this.getPointSonarReveal(c.x, c.y, s);
      const echoVis = c.echoTimer > 0 ? Math.min(1, c.echoTimer / 1.5) : 0;
      // Crystals emit a tantalising faint bioluminescent shimmer when the bat explores nearby
      const batDist = Math.hypot(c.x - s.batX, c.y - s.batY);
      const faintGlint = batDist < 340 ? (1 - batDist / 340) * 0.42 : 0.08;
      const vis = Math.max(sonarVis, echoVis, faintGlint);

      rig.root.visible = true;

      const wx = caveToWorldX(c.x);
      const wy = caveToWorldY(c.y);
      const bobY = Math.sin(s.time * 2.4 + c.phase) * 0.22;
      const bobZ = 0.25 + Math.cos(s.time * 1.9 + c.phase) * 0.14;
      rig.root.position.set(wx, wy + bobY, bobZ);

      rig.cluster.rotation.y = s.time * 1.15 + c.phase;
      rig.cluster.rotation.x = Math.sin(s.time * 1.5 + c.phase) * 0.22;

      const shimmer = 0.86 + 0.2 * Math.sin(s.time * 4.2 + c.phase);
      for (const mat of rig.materials) {
        mat.emissiveIntensity = (0.48 + vis * 2.45) * shimmer;
      }
      const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
      haloMat.opacity = (0.14 + vis * 0.42) * shimmer;
      rig.haloMesh.scale.setScalar(0.9 + 0.22 * Math.sin(s.time * 3.8 + c.phase));
    }
  }

  private updateRelicRigs(s: RenderContextState): void {
    for (const rig of this.relicRigs) {
      const r = rig.relic;
      if (r.collected) {
        rig.root.visible = false;
        continue;
      }

      // Strictly hidden in pitch darkness until revealed by echolocation pulse, humming (echoTimer), or direct touch
      let pulseVis = 0;
      for (const p of s.pulses) {
        const life = Math.max(0, 1 - p.age / p.fadeDuration);
        if (life <= 0) continue;
        const d = Math.hypot(r.x - p.x, r.y - p.y);
        if (d <= p.radius + 24 && r.discovered) {
          pulseVis = Math.max(pulseVis, Math.pow(life, 1.25));
        }
      }
      for (const b of s.crystalBursts) {
        const t = Math.max(0, 1 - b.age / b.duration);
        if (t <= 0) continue;
        const d = Math.hypot(r.x - b.x, r.y - b.y);
        if (d < b.radius) {
          pulseVis = Math.max(pulseVis, (1 - d / b.radius) * t);
        }
      }
      const echoVis = r.echoTimer > 0 ? Math.min(1, r.echoTimer / 1.6) : 0;
      const batDist = Math.hypot(r.x - s.batX, r.y - s.batY);
      const touchVis = batDist < 42 ? (1 - batDist / 42) * 0.75 : 0;
      const vis = Math.max(pulseVis, echoVis, touchVis);

      rig.root.visible = vis > 0.03;
      if (!rig.root.visible) continue;

      const wx = caveToWorldX(r.x);
      const wy = caveToWorldY(r.y);
      const bobY = Math.sin(s.time * 2.2 + r.phase) * 0.24;
      const bobZ = 0.3 + Math.cos(s.time * 1.7 + r.phase) * 0.16;
      rig.root.position.set(wx, wy + bobY, bobZ);

      rig.coreGroup.rotation.y = s.time * 1.35 + r.phase;
      rig.ringA.rotation.z = s.time * 1.8 + r.phase;
      rig.ringA.rotation.x = Math.PI * 0.35 + Math.sin(s.time * 1.4 + r.phase) * 0.25;
      rig.ringB.rotation.z = -s.time * 1.45 - r.phase;
      rig.ringB.rotation.y = Math.PI * 0.4 + Math.cos(s.time * 1.2 + r.phase) * 0.3;

      const pulse = 0.85 + 0.22 * Math.sin(s.time * 4.8 + r.phase);
      for (const gm of rig.goldMaterials) {
        gm.emissiveIntensity = (0.75 + vis * 2.8) * pulse;
      }
      for (const cm of rig.cyanMaterials) {
        cm.emissiveIntensity = (0.85 + vis * 3.1) * pulse;
      }
      const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
      haloMat.opacity = vis * 0.56 * pulse;
      rig.haloMesh.scale.setScalar(0.92 + 0.24 * Math.sin(s.time * 4.2 + r.phase));
    }
  }

  private updatePuzzleDoorRigs(s: RenderContextState): void {
    const noteHex = [0x38bdf8, 0x00f5d4, 0xffd166, 0xe879f9];
    const noteHeights = [0.52, 0.84, 1.18, 1.52];
    const noteYOff = [-0.26, -0.08, 0.1, 0.28];

    for (const rig of this.puzzleDoorRigs) {
      const door = rig.door;
      const open = door.openProgress;
      const slide = open * (rig.slabBaseOffset * 1.92);
      rig.leftSlab.position.x = -rig.slabBaseOffset - slide;
      rig.rightSlab.position.x = rig.slabBaseOffset + slide;

      // Subtle vibration while grinding open
      const grindJitter = door.state === 'unlocking' ? (Math.random() - 0.5) * 0.09 : 0;
      rig.leftSlab.position.y = grindJitter;
      rig.rightSlab.position.y = -grindJitter;

      const sonarVis = this.getPointSonarReveal(door.x, door.y, s);
      const batDist = Math.hypot(door.x - s.batX, door.y - s.batY);
      const nearGlint = batDist < 320 ? (1 - batDist / 320) * 0.55 : 0.12;
      const revealVis = door.revealed
        ? Math.max(0.62, Math.min(1, door.revealTimer / 1.5))
        : Math.max(sonarVis, door.echoTimer > 0 ? Math.min(1, door.echoTimer / 1.5) : 0, nearGlint);

      const isError = door.errorFlashTimer > 0;
      const isPhaseFlash = door.phaseFlashTimer > 0;
      const isUnlocked = door.state === 'unlocked';

      // Archway frame pillars glow softly when sealed, golden flash on phase clear, cyan-gold once unlocked
      rig.frameMat.color.setHex(
        isError ? 0xff476c : isPhaseFlash || isUnlocked ? 0xffd166 : 0x7afcff
      );
      rig.frameMat.emissive.setHex(
        isError ? 0xff2e55 : isPhaseFlash ? 0xffd166 : isUnlocked ? 0x00f5d4 : 0x00c2b8
      );
      rig.frameMat.emissiveIntensity = isError
        ? 3.2
        : isPhaseFlash
          ? 3.6
          : isUnlocked
            ? 1.5 + 0.35 * Math.sin(s.time * 3.5)
            : 0.45 + revealVis * 1.6;

      // Rune bars fade out smoothly as the stone gate slides open
      const runeFade = Math.max(0, 1 - open * 1.5);
      rig.runeGroup.visible = runeFade > 0.02 && (revealVis > 0.08 || door.revealed);

      if (rig.runeGroup.visible) {
        const seqLen = door.sequence.length;
        const spacing = rig.totalW / (seqLen + 0.85);

        for (let k = 0; k < rig.runes.length; k++) {
          const r = rig.runes[k];
          if (k >= seqLen) {
            r.barMesh.visible = false;
            r.ringMesh.visible = false;
            continue;
          }
          r.barMesh.visible = true;
          r.ringMesh.visible = true;

          const note = door.sequence[k];
          const rx = (k - (seqLen - 1) * 0.5) * spacing;
          const barH = noteHeights[note] ?? 0.96;
          const yOff = (noteYOff[note] ?? 0) * 0.35;
          r.barMesh.position.set(rx, yOff, 0);
          r.barMesh.scale.set(1, barH, 1);
          r.ringMesh.position.set(rx, yOff, 0.14);

          const baseHex = noteHex[note] ?? 0x00f5d4;
          const isMatched = k < door.inputProgress || door.state !== 'locked';
          const isChiming = door.chimeActiveIndex === k;
          const isJustMatched = door.matchFlashTimer > 0 && door.lastMatchedIndex === k;

          const activeHex = isError ? 0xff3b5c : isPhaseFlash ? 0xffd166 : baseHex;
          r.barMat.color.setHex(activeHex);
          r.barMat.emissive.setHex(activeHex);
          r.ringMat.color.setHex(activeHex);

          const pulse = 0.85 + 0.18 * Math.sin(s.time * 5.0 + k * 1.1);
          const emissiveInt = isError
            ? 4.6
            : isChiming || isJustMatched || isPhaseFlash
              ? 5.2
              : isMatched
                ? 3.4 * pulse
                : (0.65 + revealVis * 1.45) * pulse;
          r.barMat.emissiveIntensity = emissiveInt;
          r.barMat.opacity = (isMatched || isChiming || isError ? 0.98 : 0.42 + revealVis * 0.5) * runeFade;

          const ringScale = isChiming || isJustMatched
            ? 1.55 + 0.25 * Math.sin(s.time * 18)
            : isMatched
              ? 1.22 + 0.1 * Math.sin(s.time * 6 + k)
              : 0.95;
          r.ringMesh.scale.setScalar(ringScale);
          r.ringMat.opacity =
            (isError ? 0.92 : isChiming || isJustMatched ? 0.96 : isMatched ? 0.78 : 0.22 + revealVis * 0.35) *
            runeFade;
        }

        // Update multi-step phase indicator orbs
        for (let p = 0; p < rig.phaseOrbs.length; p++) {
          const orb = rig.phaseOrbs[p];
          const done = p < door.phaseIndex || door.state !== 'locked';
          const current = p === door.phaseIndex && door.state === 'locked';
          orb.mat.color.setHex(done ? 0xffd166 : current ? 0x00f5d4 : 0x3b5868);
          orb.mat.opacity = (done ? 0.95 : current ? 0.78 + 0.2 * Math.sin(s.time * 6) : 0.32) * runeFade;
          orb.mesh.scale.setScalar(done ? 1.2 : current ? 1.05 : 0.75);
        }
      }

      const haloMat = rig.haloMesh.material as THREE.MeshBasicMaterial;
      haloMat.color.setHex(isError ? 0xff3b5c : isPhaseFlash || isUnlocked ? 0xffd166 : 0x00f5d4);
      haloMat.opacity = (isError ? 0.52 : isPhaseFlash ? 0.58 : revealVis * 0.34) * (1 - open * 0.7);
    }
  }

  private updateOwlRigs(s: RenderContextState): void {
    for (const rig of this.owlRigs) {
      const owl = rig.owl;
      const wx = caveToWorldX(owl.x);
      const wy = caveToWorldY(owl.y);
      const sonarVis = this.getPointSonarReveal(owl.x, owl.y, s);
      const isHunting = owl.state !== 'sleeping';

      rig.root.position.set(wx, wy, isHunting ? 0.45 : 0.1);

      if (isHunting) {
        rig.root.visible = true;
        const bank = Math.max(-0.4, Math.min(0.4, -owl.vx * 0.002));
        rig.root.rotation.set(0.15, bank * 0.5, bank);

        const beat = Math.sin(s.time * 13 + owl.id) * 0.75;
        if (rig.wingL) rig.wingL.rotation.z = 0.35 + beat;
        if (rig.wingR) rig.wingR.rotation.z = -0.35 - beat;

        for (const em of rig.eyeMaterials) {
          em.emissiveIntensity = 5.5 + Math.sin(s.time * 12) * 1.2;
          em.opacity = 1;
        }
        for (const bm of rig.bodyMaterials) {
          bm.emissive.setHex(0x3a0814);
          bm.emissiveIntensity = 0.22 + sonarVis * 0.85;
        }

        const tPulse = (s.time * 1.8) % 1;
        rig.targetRing.visible = true;
        rig.targetRing.position.set(
          caveToWorldX(owl.targetX),
          caveToWorldY(owl.targetY),
          0.1
        );
        rig.targetRing.scale.setScalar(0.5 + tPulse * 2.2);
        (rig.targetRing.material as THREE.MeshBasicMaterial).opacity =
          0.55 * (1 - tPulse);
      } else {
        const glint = owl.echoTimer > 0 ? Math.min(1, owl.echoTimer * 0.75) : 0;
        const vis = Math.max(sonarVis, glint * 0.45);
        rig.root.visible = vis > 0.03;
        rig.targetRing.visible = false;

        if (rig.root.visible) {
          const breathe = 1 + 0.04 * Math.sin(s.time * 2.4 + owl.id);
          rig.root.scale.set(breathe, breathe, breathe);
          rig.root.rotation.set(0, 0, 0);

          if (rig.wingL) rig.wingL.rotation.z = -0.72;
          if (rig.wingR) rig.wingR.rotation.z = 0.72;

          for (const em of rig.eyeMaterials) {
            em.emissiveIntensity = glint * 1.4;
          }
          for (const bm of rig.bodyMaterials) {
            bm.emissive.setHex(0x004a42);
            bm.emissiveIntensity = sonarVis * 0.65;
          }
        }
      }
    }
  }

  private updateBossBatRigs(s: RenderContextState): void {
    for (const rig of this.bossBatRigs) {
      const boss = rig.boss;
      const wx = caveToWorldX(boss.x);
      const wy = caveToWorldY(boss.y);
      const sonarVis = this.getPointSonarReveal(boss.x, boss.y, s);
      const glint = boss.echoTimer > 0 ? Math.min(1, boss.echoTimer / 1.4) : 0;
      const batDist = Math.hypot(boss.x - s.batX, boss.y - s.batY);
      const isDormant = boss.state === 'dormant';
      const isTelegraph = boss.state === 'telegraph';
      const isStunned = boss.state === 'stunned';
      const isPacified = boss.state === 'pacified';

      // Keep mesh visible whenever sonar reveals it, or when active/telegraphing/stunned/pacified near player
      const revealVis = Math.max(sonarVis, glint * 0.8);
      rig.root.visible = revealVis > 0.02 || !isDormant || batDist < 420;
      if (!rig.root.visible) continue;

      const hoverZ = 0.55 + Math.sin(s.time * 2.2 + boss.phase) * 0.32;
      rig.root.position.set(wx, wy, hoverZ);

      const worldAngle = -boss.angle;
      const bank = Math.max(-0.42, Math.min(0.42, -boss.vy * 0.0028));
      const stunWobble = isStunned ? Math.sin(s.time * 18) * 0.24 : 0;
      rig.model.rotation.set(0.48 + bank * 0.4 + stunWobble, -0.15 + stunWobble * 0.5, worldAngle);

      // Slow, imposing heavy ancient wing beats (folds calmly when pacified)
      let flapAngle = 0;
      if (isPacified) {
        flapAngle = Math.sin(s.time * 2.6 + boss.phase) * 0.24;
      } else if (isStunned) {
        flapAngle = -0.35 + Math.sin(s.time * 14) * 0.16;
      } else if (isTelegraph) {
        // Draws wings wide back before unleashing shockwave
        flapAngle = 0.72 + Math.sin(s.time * 20) * 0.12;
      } else {
        flapAngle = Math.sin(s.time * 5.2 + boss.phase) * 0.68;
      }
      if (rig.wingL) rig.wingL.rotation.x = flapAngle;
      if (rig.wingR) rig.wingR.rotation.x = -flapAngle;

      // Glowing Eyes & Crystal Crest react to state (crimson/amber threat, bright flare on telegraph, serene cyan-gold when pacified)
      const pulse = 0.82 + 0.28 * Math.sin(s.time * (isTelegraph ? 22 : 5.5) + boss.phase);
      const eyeHex = isPacified ? 0x38f9d7 : isStunned ? 0xffe066 : 0xff7b1c;
      const crestHex = isPacified ? 0x00f5d4 : isStunned ? 0xffd166 : isTelegraph ? 0xff2244 : 0xe63946;
      const eyeInt = isDormant
        ? Math.max(0.4, revealVis * 2.4)
        : isTelegraph
          ? 7.5 * pulse
          : isStunned
            ? 3.8 * pulse
            : isPacified
              ? 3.2 * pulse
              : (2.6 + revealVis * 2.2) * pulse;
      const crestInt = isDormant
        ? Math.max(0.25, revealVis * 2.0)
        : isTelegraph
          ? 6.4 * pulse
          : isStunned
            ? 3.4 * pulse
            : isPacified
              ? 2.8 * pulse
              : (1.5 + revealVis * 2.0) * pulse;

      for (const em of rig.eyeMaterials) {
        em.emissive.setHex(eyeHex);
        em.emissiveIntensity = eyeInt;
      }
      for (const cm of rig.crestMaterials) {
        cm.emissive.setHex(crestHex);
        cm.emissiveIntensity = crestInt;
      }

      // Telegraph charging ring (signals the player's fair sonar counter-stun window!)
      const tMat = rig.telegraphRing.material as THREE.MeshBasicMaterial;
      if (isTelegraph) {
        const prog = Math.max(0, Math.min(1, boss.telegraphTimer / 1.15));
        rig.telegraphRing.visible = true;
        rig.telegraphRing.scale.setScalar(0.58 + prog * 1.55);
        // Flash high-contrast crimson-gold during the counter-stun window
        tMat.color.setHex(Math.sin(s.time * 24) > 0 ? 0xff3b5c : 0xffd166);
        tMat.opacity = 0.42 + (1 - prog) * 0.54;
      } else if (boss.vulnerableGraceTimer > 0 && boss.state === 'active') {
        const gProg = Math.max(0, Math.min(1, boss.vulnerableGraceTimer / 0.35));
        rig.telegraphRing.visible = true;
        rig.telegraphRing.scale.setScalar(1.05 + (1 - gProg) * 0.45);
        tMat.color.setHex(0xffd166);
        tMat.opacity = gProg * 0.65;
      } else if (isStunned) {
        rig.telegraphRing.visible = true;
        rig.telegraphRing.scale.setScalar(1.15 + Math.sin(s.time * 10) * 0.14);
        tMat.color.setHex(0xffd166);
        tMat.opacity = 0.48;
      } else if (isPacified) {
        rig.telegraphRing.visible = true;
        rig.telegraphRing.scale.setScalar(1.3 + Math.sin(s.time * 3) * 0.08);
        tMat.color.setHex(0x00f5d4);
        tMat.opacity = 0.28;
      } else {
        rig.telegraphRing.visible = false;
      }
    }
  }

  private updateBossWaves(s: RenderContextState): void {
    const active = s.bossWaves.slice(-MAX_BOSS_WAVES);
    for (let i = 0; i < MAX_BOSS_WAVES; i++) {
      const mesh = this.bossWaveMeshes[i];
      const mat = this.bossWaveMats[i];
      if (i >= active.length) {
        mesh.visible = false;
        continue;
      }
      const w = active[i];
      const life = Math.max(0, 1 - w.age / w.duration);
      if (life <= 0.005) {
        mesh.visible = false;
        continue;
      }
      const progress = Math.max(0, Math.min(1, w.radius / Math.max(1, w.maxRadius)));
      const ox = caveToWorldX(w.x);
      const oy = caveToWorldY(w.y);
      const radW = w.radius * WORLD_SCALE;
      mesh.visible = true;
      mesh.position.set(ox, oy, 0.54);
      const size = (radW + 3.6) * 2;
      mesh.scale.set(size, size, 1);
      mat.uniforms.uOrigin.value.set(ox, oy, 0);
      mat.uniforms.uRadius.value = radW;
      // Hold crisp full visibility through the active hitbox travel, then cleanly dissolve near maxRadius
      const endFade = progress > 0.88 ? Math.max(0, 1 - (progress - 0.88) / 0.12) : 1.0;
      mat.uniforms.uAlpha.value = Math.min(1, Math.pow(life, 0.55) * endFade * 1.05);
      mat.uniforms.uPulseIntensity.value = 1.08 + 0.35 * Math.exp(-w.age * 4.5);
      mat.uniforms.uProgress.value = progress;
    }
  }

  private updateSonarRings(s: RenderContextState): void {
    const active = s.pulses.slice(-MAX_SONAR_PULSES);
    let brightestIntensity = 0;

    for (let i = 0; i < MAX_SONAR_PULSES; i++) {
      const mesh = this.sonarRingMeshes[i];
      const mat = this.sonarRingMats[i];

      if (i >= active.length) {
        mesh.visible = false;
        continue;
      }

      const p = active[i];
      const lifeRatio = Math.max(0, 1 - p.age / p.fadeDuration);
      if (lifeRatio <= 0.005) {
        mesh.visible = false;
        continue;
      }

      const ox = caveToWorldX(p.x);
      const oy = caveToWorldY(p.y);
      const radiusW = p.radius * WORLD_SCALE;
      const alpha = Math.pow(lifeRatio, 1.15) * (p.isPreview ? 0.94 : 1.0);

      mesh.visible = true;
      mesh.position.set(ox, oy, 0.45);
      const planeSize = (radiusW + 3.8) * 2;
      mesh.scale.set(planeSize, planeSize, 1);

      mat.uniforms.uOrigin.value.set(ox, oy, 0);
      mat.uniforms.uRadius.value = radiusW;
      mat.uniforms.uAlpha.value = alpha;
      if (p.isBeam && p.beamAngle !== undefined) {
        const worldAng = -p.beamAngle;
        const halfAng = p.beamHalfAngle ?? 0.4;
        mat.uniforms.uBeamDir.value.set(Math.cos(worldAng), Math.sin(worldAng), Math.cos(halfAng), 1.0);
      } else {
        mat.uniforms.uBeamDir.value.set(1, 0, -1, 0.0);
      }

      const isLoud = p.isLoud && !p.isPreview;
      const ringHex = p.customColorHex ?? (p.isBeam ? 0x38fff0 : isLoud ? 0xff3b5c : 0x00f5d4);
      mat.uniforms.uColor.value.setHex(ringHex);

      if (alpha > brightestIntensity) {
        brightestIntensity = alpha;
        this.pulseLight.position.set(ox, oy, 4.0);
        this.pulseLight.color.setHex(ringHex);
        this.pulseLight.intensity = alpha * (p.isPreview ? 30 : p.isBeam ? 32 : p.isWaveBurst ? 34 : p.isSongNote ? 18 : 24);
      }
    }

    if (brightestIntensity <= 0.005) {
      this.pulseLight.intensity = 0;
    }
  }

  private updateCrystalBurstLight(s: RenderContextState): void {
    if (s.crystalBursts.length === 0) {
      this.crystalBurstLight.intensity = 0;
      return;
    }
    const latest = s.crystalBursts[s.crystalBursts.length - 1];
    const t = Math.max(0, Math.min(1, latest.age / latest.duration));
    const fade = Math.pow(1 - t, 1.4);
    this.crystalBurstLight.position.set(
      caveToWorldX(latest.x),
      caveToWorldY(latest.y),
      2.4
    );
    this.crystalBurstLight.color.setHex(latest.colorHex);
    this.crystalBurstLight.intensity = fade * 28;
  }

  private updateParticles3D(s: RenderContextState): void {
    const count = Math.min(this.maxParticles, s.particles.length);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const pt = s.particles[i];
      const a = Math.max(0, pt.life / pt.maxLife);
      const i3 = i * 3;
      this.particlePositions[i3] = caveToWorldX(pt.x);
      this.particlePositions[i3 + 1] = caveToWorldY(pt.y);
      this.particlePositions[i3 + 2] = 0.5 + (1 - a) * 1.1;

      tmpColor.set(pt.color).multiplyScalar(a * 1.9);
      this.particleColors[i3] = tmpColor.r;
      this.particleColors[i3 + 1] = tmpColor.g;
      this.particleColors[i3 + 2] = tmpColor.b;
    }

    this.particleGeo.setDrawRange(0, count);
    this.particleGeo.attributes.position.needsUpdate = true;
    this.particleGeo.attributes.color.needsUpdate = true;
  }

  private updateTrailParticles(s: RenderContextState): void {
    const dt = Math.max(0, Math.min(0.05, s.time - this.lastTrailTime));
    this.lastTrailTime = s.time;

    // Reactive sonar glow uniform: flares brightly on sonar pulse emit, pulses gently while humming or charging
    const humPulse = s.humStrength > 0.05 ? s.humStrength * (0.42 + 0.22 * Math.sin(s.time * 7.5)) : 0;
    const chargePulse = s.isCharging ? s.chargeRatio * 0.52 : 0;
    const reactiveStrength = Math.min(1.0, Math.max(s.sonarTrailReact, humPulse, chargePulse));
    this.trailMat.uniforms.uSonarReact.value = reactiveStrength;
    if (s.sonarTrailReact > 0.08) {
      this.trailMat.uniforms.uSonarReactColor.value.setHex(s.sonarTrailReactColor);
    } else if (s.isCharging && 0.35 + s.chargeRatio * 0.65 >= 0.62) {
      this.trailMat.uniforms.uSonarReactColor.value.setHex(0xff3b5c);
    } else if (s.humStrength > 0.05) {
      this.trailMat.uniforms.uSonarReactColor.value.setHex(0xc084fc);
    } else {
      this.trailMat.uniforms.uSonarReactColor.value.setHex(0x00f5d4);
    }

    // 1. Emit sleek dual wingtip ribbons + dissolving sparks/wisps + glowing body wake behind the bat
    if (s.batAlive && s.screen !== 'editor') {
      const trail = getWingTrail(s.save.selectedTrailId);
      const speed = Math.hypot(s.batVx, s.batVy);
      const reactBonus = s.sonarTrailReact * 36 + s.humStrength * 14;
      const emitRate = (s.screen === 'playing' ? 46 + Math.min(90, speed * 0.34) : 30) + reactBonus;
      this.batTrailAccum += dt * emitRate;

      const bx = caveToWorldX(s.batX);
      const by = caveToWorldY(s.batY);
      const bz = this.batRoot.position.z;
      const isLoudCharge = s.isCharging && 0.35 + s.chargeRatio * 0.65 >= 0.62;
      const dirX = speed > 10 ? -s.batVx / speed : -Math.cos(s.batAngle);
      const dirY = speed > 10 ? s.batVy / speed : Math.sin(s.batAngle);
      const perpX = -dirY;
      const perpY = dirX;

      const flapFreq = 11.5 + Math.min(11, speed * 0.045);
      const wingFlapZ = Math.sin(s.time * flapFreq) * 0.44;
      const wingSpan = 0.94;

      let tipR = trail.tipRgb[0];
      let tipG = trail.tipRgb[1];
      let tipB = trail.tipRgb[2];
      let coreR = trail.coreRgb[0];
      let coreG = trail.coreRgb[1];
      let coreB = trail.coreRgb[2];

      const isEmber = trail.motionStyle === 'ember';
      const isPollen = trail.motionStyle === 'pollen';
      const isMist = trail.motionStyle === 'mist';
      const isFlare = trail.motionStyle === 'flare';
      const isResonance = trail.motionStyle === 'resonance';

      const baseKind = isEmber || isFlare ? 1 : isMist || isPollen ? 2 : 0;
      const baseSwirl = isMist ? 2.4 : isPollen ? 2.8 : isResonance ? 3.2 : isFlare ? 2.9 : 1.7;

      let subIdx = 0;
      while (this.batTrailAccum >= 1) {
        this.batTrailAccum -= 1;
        subIdx += 1;

        if (trail.isPrismatic) {
          const hueA = (s.time * 0.36 + subIdx * 0.04) % 1;
          this.tmpTrailColor.setHSL(hueA, 0.96, 0.62);
          tipR = this.tmpTrailColor.r;
          tipG = this.tmpTrailColor.g;
          tipB = this.tmpTrailColor.b;

          this.tmpTrailColor.setHSL((hueA + 0.28) % 1, 0.96, 0.66);
          coreR = this.tmpTrailColor.r;
          coreG = this.tmpTrailColor.g;
          coreB = this.tmpTrailColor.b;
        } else if (isResonance) {
          const shift = 0.5 + 0.5 * Math.sin(s.time * 4.2 + subIdx * 0.3);
          tipR = 1.0 - shift * 0.62;
          tipG = 0.2 + shift * 0.72;
          tipB = 0.36 + shift * 0.56;
        }

        // Left & right wingtip glowing ribbon trails
        for (const side of [-1, 1]) {
          const spread = isPollen ? 0.26 : isMist ? 0.22 : isFlare ? 0.16 : 0.09;
          const wx = bx + dirX * 0.22 + perpX * (side * wingSpan) + (Math.random() - 0.5) * spread;
          const wy = by + dirY * 0.22 + perpY * (side * wingSpan) + (Math.random() - 0.5) * spread;
          const wz = bz + wingFlapZ * side + (Math.random() - 0.5) * 0.15;

          let vx = dirX * (0.68 + Math.random() * 0.65) + perpX * side * (isMist || isResonance ? 0.44 : 0.18);
          let vy = dirY * (0.68 + Math.random() * 0.65) + perpY * side * (isMist || isResonance ? 0.44 : 0.18);
          let vz = (Math.random() - 0.5) * 0.24;

          if (isEmber || isFlare) {
            vy += 0.58 + Math.random() * 0.72;
            vx += (Math.random() - 0.5) * 0.52;
          } else if (isPollen) {
            vx += (Math.random() - 0.5) * 0.6;
            vy += (Math.random() - 0.5) * 0.6 + 0.2;
          } else if (isMist || isResonance) {
            vz += (Math.random() - 0.5) * 0.4;
          }

          if (isLoudCharge) {
            this.emitTrailParticle(
              wx, wy, wz, vx, vy, vz,
              1.0, 0.22, 0.48,
              0.4 + Math.random() * 0.2,
              0.56 + Math.random() * 0.28,
              1,
              2.6
            );
          } else {
            const flicker = isEmber || isFlare ? 0.8 + Math.random() * 0.35 : 1.0;
            this.emitTrailParticle(
              wx, wy, wz, vx, vy, vz,
              Math.min(1, tipR * flicker),
              Math.min(1, tipG * (isEmber || isFlare ? 0.82 + Math.random() * 0.45 : 1)),
              tipB,
              (0.38 + Math.random() * 0.2) * trail.sizeScale,
              (0.62 + Math.random() * 0.34) * trail.lifeScale,
              baseKind,
              baseSwirl
            );
          }

          // Secondary fine dissolving sparks/wisps peeling off the wingtips
          if (Math.random() < (0.42 + reactiveStrength * 0.45)) {
            const sparkAngle = Math.random() * Math.PI * 2;
            const sparkSpd = 0.55 + Math.random() * 1.1 + reactiveStrength * 0.85;
            this.emitTrailParticle(
              wx,
              wy,
              wz,
              vx * 0.5 + Math.cos(sparkAngle) * sparkSpd,
              vy * 0.5 + Math.sin(sparkAngle) * sparkSpd + (isEmber || isFlare ? 0.35 : 0.1),
              (Math.random() - 0.5) * 0.45,
              Math.min(1, coreR * 1.05),
              Math.min(1, coreG * 1.05),
              Math.min(1, coreB * 1.05),
              (0.2 + Math.random() * 0.16) * trail.sizeScale,
              (0.75 + Math.random() * 0.55) * trail.lifeScale,
              Math.random() < 0.65 ? 1 : 2,
              baseSwirl * 1.45
            );
          }
        }

        // Sleek central body wake
        const cx = bx + dirX * 0.42 + (Math.random() - 0.5) * 0.2;
        const cy = by + dirY * 0.42 + (Math.random() - 0.5) * 0.2;
        const cz = bz + (Math.random() - 0.5) * 0.16;
        const cvx = dirX * (0.95 + Math.random() * 0.85) + (Math.random() - 0.5) * 0.26;
        let cvy = dirY * (0.95 + Math.random() * 0.85) + (Math.random() - 0.5) * 0.26;
        if (isEmber || isFlare) cvy += 0.38;
        if (isLoudCharge) {
          this.emitTrailParticle(
            cx, cy, cz, cvx, cvy, 0,
            1.0, 0.34, 0.55,
            0.46 + Math.random() * 0.22,
            0.58 + Math.random() * 0.26,
            0,
            2.1
          );
        } else {
          this.emitTrailParticle(
            cx, cy, cz, cvx, cvy, 0,
            coreR, coreG, coreB,
            (0.42 + Math.random() * 0.22) * trail.sizeScale,
            (0.64 + Math.random() * 0.3) * trail.lifeScale,
            isMist ? 2 : 0,
            baseSwirl * 0.85
          );
        }
      }
    }

    // 1b. Emit wispy ethereal spectral mist trails behind active ghost bat companions
    if (s.screen === 'playing' && s.ghostBats.length > 0) {
      for (let gi = 0; gi < s.ghostBats.length; gi++) {
        const gb = s.ghostBats[gi];
        if (gb.alpha <= 0.04) continue;
        if (Math.random() > Math.min(0.85, gb.alpha * 0.9)) continue;
        const gx = caveToWorldX(gb.x);
        const gy = caveToWorldY(gb.y);
        const gz = 0.65 + Math.sin(s.time * 3.6 + gb.phase) * 0.35;
        const isLead = gi === 0;
        const r = isLead ? 0.46 : 0.78;
        const g = isLead ? 0.96 : 0.56;
        const b = 1.0;
        this.emitTrailParticle(
          gx + (Math.random() - 0.5) * 0.35,
          gy + (Math.random() - 0.5) * 0.35,
          gz + (Math.random() - 0.5) * 0.22,
          -gb.vx * WORLD_SCALE * 0.28 + (Math.random() - 0.5) * 0.3,
          gb.vy * WORLD_SCALE * 0.28 + 0.18 + Math.random() * 0.25,
          (Math.random() - 0.5) * 0.22,
          r, g, b,
          (0.28 + Math.random() * 0.22) * gb.alpha,
          0.55 + Math.random() * 0.38,
          2,
          2.2
        );
      }
    }

    // 1c. Emit glowing spectral violet-cyan wisps around active Phantom Bat Decoys
    if (s.screen === 'playing' && s.phantomDecoys.length > 0) {
      for (const decoy of s.phantomDecoys) {
        if (decoy.alpha <= 0.04) continue;
        if (Math.random() > Math.min(0.92, decoy.alpha * 0.95)) continue;
        const dx = caveToWorldX(decoy.x);
        const dy = caveToWorldY(decoy.y);
        const dz = 0.55 + Math.sin(s.time * 4.2 + decoy.phase) * 0.34;
        const isCyan = Math.random() < 0.38;
        this.emitTrailParticle(
          dx + (Math.random() - 0.5) * 0.55,
          dy + (Math.random() - 0.5) * 0.55,
          dz + (Math.random() - 0.5) * 0.25,
          -decoy.vx * WORLD_SCALE * 0.25 + (Math.random() - 0.5) * 0.45,
          decoy.vy * WORLD_SCALE * 0.25 + 0.22 + Math.random() * 0.35,
          (Math.random() - 0.5) * 0.28,
          isCyan ? 0.22 : 0.72,
          isCyan ? 0.98 : 0.52,
          isCyan ? 0.94 : 1.0,
          (0.32 + Math.random() * 0.24) * decoy.alpha,
          0.62 + Math.random() * 0.42,
          2,
          2.6
        );
      }
    }

    // 2. Emit soft golden/amber/bioluminescent dust trails behind fluttering moths & glowing crystals
    this.mothTrailAccum += dt * 26;
    if (this.mothTrailAccum >= 1) {
      const steps = Math.min(3, Math.floor(this.mothTrailAccum));
      this.mothTrailAccum -= steps;
      for (let k = 0; k < steps; k++) {
        for (const rig of this.mothRigs) {
          const m = rig.moth;
          if (m.collected) continue;
          const batDist = Math.hypot(m.x - s.batX, m.y - s.batY);
          const isVisible = rig.root.visible;
          const closeShimmer = !isVisible && batDist < 175 && Math.random() < 0.22;
          if (!isVisible && !closeShimmer) continue;
          if (isVisible && Math.random() > 0.76) continue;

          const p = rig.root.position;
          const mvx = -Math.sin(s.time * 1.9 + m.phase) * 0.65;
          const mvy = -Math.cos(s.time * 2.6 + m.phase) * 0.65;
          const amberMix = Math.random();
          const r = 1.0;
          const g = 0.72 + amberMix * 0.22;
          const b = 0.22 + amberMix * 0.32;
          const sz = isVisible ? 0.32 + Math.random() * 0.24 : 0.2 + Math.random() * 0.12;
          const life = isVisible ? 0.85 + Math.random() * 0.55 : 0.45 + Math.random() * 0.25;

          this.emitTrailParticle(
            p.x + (Math.random() - 0.5) * 0.45,
            p.y + (Math.random() - 0.5) * 0.45,
            p.z + (Math.random() - 0.5) * 0.25,
            -mvx * 0.6 + (Math.random() - 0.5) * 0.35,
            -mvy * 0.6 + 0.22 + Math.random() * 0.35,
            (Math.random() - 0.5) * 0.28,
            r, g, b, sz, life, 2, 2.0
          );
        }

        for (const rig of this.crystalRigs) {
          if (!rig.root.visible || rig.crystal.collected) continue;
          if (Math.random() > 0.32) continue;
          const p = rig.root.position;
          const isCyan = rig.crystal.colorVariant === 'cyan';
          this.emitTrailParticle(
            p.x + (Math.random() - 0.5) * 0.7,
            p.y + (Math.random() - 0.5) * 0.7,
            p.z + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 0.35,
            0.35 + Math.random() * 0.5,
            (Math.random() - 0.5) * 0.25,
            isCyan ? 0.16 : 0.96,
            isCyan ? 0.98 : 0.38,
            isCyan ? 0.92 : 1.0,
            0.28 + Math.random() * 0.18,
            0.82 + Math.random() * 0.45,
            1,
            1.8
          );
        }

        for (const rig of this.relicRigs) {
          if (!rig.root.visible || rig.relic.collected) continue;
          if (Math.random() > 0.52) continue;
          const p = rig.root.position;
          const isGold = Math.random() < 0.62;
          this.emitTrailParticle(
            p.x + (Math.random() - 0.5) * 0.85,
            p.y + (Math.random() - 0.5) * 0.85,
            p.z + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 0.35,
            0.42 + Math.random() * 0.55,
            (Math.random() - 0.5) * 0.25,
            isGold ? 1.0 : 0.18,
            isGold ? 0.84 : 0.98,
            isGold ? 0.35 : 0.92,
            0.32 + Math.random() * 0.2,
            0.9 + Math.random() * 0.5,
            1,
            2.2
          );
        }
      }
    }

    // 3. Advance, swirl, and softly dissolve all trail particles in-place
    const drag = Math.exp(-2.35 * dt);
    for (let i = 0; i < this.maxTrailParticles; i++) {
      const life = this.trailLives[i];
      if (life <= 0) {
        this.trailAlphas[i] = 0;
        this.trailLifeNorms[i] = 0;
        continue;
      }
      const nextLife = life - dt;
      this.trailLives[i] = nextLife;
      if (nextLife <= 0) {
        this.trailAlphas[i] = 0;
        this.trailLifeNorms[i] = 0;
        continue;
      }
      const i3 = i * 3;
      const norm = nextLife / Math.max(0.01, this.trailMaxLives[i]);
      const ageFrac = 1 - norm;
      const phase = this.trailPhases[i];
      const swirl = this.trailSwirls[i];
      const kind = this.trailKinds[i];

      // Organic curl/swirl vortex drift increases gently as particles dissolve
      const curlAmp = (kind > 0.5 ? 0.92 : 0.48) * (0.25 + ageFrac * 0.85) * dt;
      const angle = s.time * swirl + phase + ageFrac * 3.8;
      this.trailVelocities[i3] += Math.cos(angle) * curlAmp;
      this.trailVelocities[i3 + 1] += Math.sin(angle) * curlAmp + (kind === 1 ? 0.22 * dt : 0);
      this.trailVelocities[i3 + 2] += Math.sin(angle * 0.7 + phase) * curlAmp * 0.45;

      this.trailPositions[i3] += this.trailVelocities[i3] * dt;
      this.trailPositions[i3 + 1] += this.trailVelocities[i3 + 1] * dt;
      this.trailPositions[i3 + 2] += this.trailVelocities[i3 + 2] * dt;
      this.trailVelocities[i3] *= drag;
      this.trailVelocities[i3 + 1] *= drag;
      this.trailVelocities[i3 + 2] *= drag;

      this.trailLifeNorms[i] = norm;
      // Smooth ease-out fade curve for silky dissolution
      this.trailAlphas[i] = Math.pow(norm, 1.55);
    }

    this.trailGeo.attributes.position.needsUpdate = true;
    this.trailGeo.attributes.color.needsUpdate = true;
    this.trailGeo.attributes.aSize.needsUpdate = true;
    this.trailGeo.attributes.aAlpha.needsUpdate = true;
    this.trailGeo.attributes.aLifeNorm.needsUpdate = true;
    this.trailGeo.attributes.aPhase.needsUpdate = true;
    this.trailGeo.attributes.aKind.needsUpdate = true;
  }

  public dispose(): void {
    if (this.caveScene) {
      this.caveScene.dispose();
    }
    this.envMapRT.dispose();
    this.trailGeo.dispose();
    (this.trailPoints.material as THREE.Material).dispose();
    this.sonarUniforms.dispose();
    this.renderer.dispose();
  }
}
