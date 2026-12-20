import * as THREE from 'three';
import { CrystalBurst, SonarPulse } from './types';

export const WORLD_SCALE = 0.05;
export const MAX_SONAR_PULSES = 6;
export const MAX_CRYSTAL_BURSTS = 4;
export const SHADOW_TEX_WIDTH = 1024;
export const MAX_SHADOW_WORLD_DIST = 72.0; // 1440px in cave coordinates

export function caveToWorldX(x: number): number {
  return x * WORLD_SCALE;
}

export function caveToWorldY(y: number): number {
  return -y * WORLD_SCALE;
}

export interface SonarSharedUniforms {
  uPulseOriginRadius: { value: THREE.Vector4[] };
  uPulseParams: { value: THREE.Vector4[] };
  uPulseColor: { value: THREE.Vector3[] };
  uPulseBeamDir: { value: THREE.Vector4[] }; // (cos(worldAng), sin(worldAng), cos(halfAng), isBeam)
  uCrystalBurstPosRadius: { value: THREE.Vector4[] };
  uCrystalBurstColorAlpha: { value: THREE.Vector4[] };
  uShadowMap: { value: THREE.DataTexture };
  uBatPos: { value: THREE.Vector3 };
  uExitPos: { value: THREE.Vector4 }; // (wx, wy, wz, activeStrength)
  uTime: { value: number };
}

export class SonarUniformController {
  public readonly uniforms: SonarSharedUniforms;
  private readonly shadowData: Uint8Array;
  private readonly shadowTex: THREE.DataTexture;
  private readonly tmpColor = new THREE.Color();

  constructor() {
    this.shadowData = new Uint8Array(SHADOW_TEX_WIDTH * MAX_SONAR_PULSES * 4);
    this.shadowTex = new THREE.DataTexture(
      this.shadowData,
      SHADOW_TEX_WIDTH,
      MAX_SONAR_PULSES,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.shadowTex.minFilter = THREE.NearestFilter;
    this.shadowTex.magFilter = THREE.NearestFilter;
    this.shadowTex.wrapS = THREE.RepeatWrapping;
    this.shadowTex.wrapT = THREE.ClampToEdgeWrapping;
    this.shadowTex.generateMipmaps = false;
    this.shadowTex.needsUpdate = true;

    const origins: THREE.Vector4[] = [];
    const params: THREE.Vector4[] = [];
    const colors: THREE.Vector3[] = [];
    const beamDirs: THREE.Vector4[] = [];
    for (let i = 0; i < MAX_SONAR_PULSES; i++) {
      origins.push(new THREE.Vector4(0, 0, 0, 0));
      params.push(new THREE.Vector4(0, 0, 0, 1));
      colors.push(new THREE.Vector3(0.0, 0.96, 0.83));
      beamDirs.push(new THREE.Vector4(1, 0, -1, 0));
    }

    const burstPosRad: THREE.Vector4[] = [];
    const burstColAlpha: THREE.Vector4[] = [];
    for (let i = 0; i < MAX_CRYSTAL_BURSTS; i++) {
      burstPosRad.push(new THREE.Vector4(0, 0, 0, 1));
      burstColAlpha.push(new THREE.Vector4(0, 0, 0, 0));
    }

    this.uniforms = {
      uPulseOriginRadius: { value: origins },
      uPulseParams: { value: params },
      uPulseColor: { value: colors },
      uPulseBeamDir: { value: beamDirs },
      uCrystalBurstPosRadius: { value: burstPosRad },
      uCrystalBurstColorAlpha: { value: burstColAlpha },
      uShadowMap: { value: this.shadowTex },
      uBatPos: { value: new THREE.Vector3(0, 0, 0) },
      uExitPos: { value: new THREE.Vector4(0, 0, 0, 0) },
      uTime: { value: 0 },
    };
  }

  public update(
    pulses: SonarPulse[],
    batX: number,
    batY: number,
    time: number,
    crystalBursts: CrystalBurst[] = [],
    exitX?: number,
    exitY?: number,
    exitActive = false
  ): void {
    this.uniforms.uBatPos.value.set(caveToWorldX(batX), caveToWorldY(batY), 0);
    if (exitActive && exitX !== undefined && exitY !== undefined) {
      this.uniforms.uExitPos.value.set(caveToWorldX(exitX), caveToWorldY(exitY), 0.2, 1.0);
    } else {
      this.uniforms.uExitPos.value.set(0, 0, 0, 0.0);
    }
    this.uniforms.uTime.value = time;

    // Update localized crystal tunnel light bursts
    const activeBursts = crystalBursts.slice(-MAX_CRYSTAL_BURSTS);
    for (let i = 0; i < MAX_CRYSTAL_BURSTS; i++) {
      const pr = this.uniforms.uCrystalBurstPosRadius.value[i];
      const ca = this.uniforms.uCrystalBurstColorAlpha.value[i];
      if (i >= activeBursts.length) {
        pr.set(0, 0, 0, 1);
        ca.set(0, 0, 0, 0);
        continue;
      }
      const b = activeBursts[i];
      const t = Math.max(0, Math.min(1, b.age / b.duration));
      // Quick warm bloom expansion, then slow luminous linger illuminating the side tunnel
      const expand = 0.25 + 0.75 * Math.min(1, t * 4.5);
      const fade = Math.pow(Math.max(0, 1 - t), 1.45);
      const radW = b.radius * WORLD_SCALE * expand;
      pr.set(caveToWorldX(b.x), caveToWorldY(b.y), 0.2, Math.max(0.5, radW));
      this.tmpColor.setHex(b.colorHex);
      ca.set(this.tmpColor.r, this.tmpColor.g, this.tmpColor.b, fade);
    }

    // Pick up to MAX_SONAR_PULSES most recent active pulses
    const active = pulses.slice(-MAX_SONAR_PULSES);

    for (let i = 0; i < MAX_SONAR_PULSES; i++) {
      const originVec = this.uniforms.uPulseOriginRadius.value[i];
      const paramVec = this.uniforms.uPulseParams.value[i];
      const colorVec = this.uniforms.uPulseColor.value[i];
      const beamVec = this.uniforms.uPulseBeamDir.value[i];

      if (i >= active.length) {
        originVec.set(0, 0, 0, 0);
        paramVec.set(0, 0, 0, 1);
        beamVec.set(1, 0, -1, 0);
        continue;
      }

      const p = active[i];
      const lifeRatio = Math.max(0, 1 - p.age / p.fadeDuration);
      const fadeAlpha = Math.pow(lifeRatio, 1.26);

      const ox = caveToWorldX(p.x);
      const oy = caveToWorldY(p.y);
      const radiusW = p.radius * WORLD_SCALE;
      const maxRadiusW = p.maxRadius * WORLD_SCALE;

      originVec.set(ox, oy, 0, radiusW);
      paramVec.set(fadeAlpha, p.loudness, p.isPreview ? 1.0 : 0.0, maxRadiusW);

      if (p.isBeam && p.beamAngle !== undefined) {
        // World Y is inverted (-y), so world-space angle is -beamAngle
        const worldAng = -p.beamAngle;
        const halfAng = p.beamHalfAngle ?? 0.4;
        beamVec.set(Math.cos(worldAng), Math.sin(worldAng), Math.cos(halfAng), 1.0);
      } else {
        beamVec.set(1, 0, -1, 0.0);
      }

      if (p.customColorHex !== undefined) {
        this.tmpColor.setHex(p.customColorHex);
        colorVec.set(this.tmpColor.r, this.tmpColor.g, this.tmpColor.b);
      } else if (p.isBeam) {
        // Luminous cyan-gold beam tint
        colorVec.set(0.24, 0.98, 0.92);
      } else if (p.isLoud && !p.isPreview) {
        // Fiery neon crimson-magenta for loud owl-waking pulses
        colorVec.set(1.0, 0.22, 0.46);
      } else if (p.isPreview) {
        // Luminous ice-cyan for dramatic cave preview pulse
        colorVec.set(0.16, 1.0, 0.92);
      } else {
        // Classic bright neon sonar cyan
        colorVec.set(0.0, 0.98, 0.85);
      }

      // Pack 360-degree polar occlusion distances from visibilityPoly into row i of shadowData.
      // Note: visibilityPoly rays are cast in cave space (dx=cos(a), dy=sin(a)).
      // In Three.js world space, wy = -y, so world angle theta = atan2(wy - oy, wx - ox) = -caveAngle!
      const poly = p.visibilityPoly;
      const n = poly.length;
      const rowOffset = i * SHADOW_TEX_WIDTH * 4;

      if (n >= 3) {
        for (let col = 0; col < SHADOW_TEX_WIDTH; col++) {
          const worldAngle = ((col + 0.5) / SHADOW_TEX_WIDTH) * Math.PI * 2 - Math.PI;
          let caveAngle = -worldAngle;
          while (caveAngle < 0) caveAngle += Math.PI * 2;
          while (caveAngle >= Math.PI * 2) caveAngle -= Math.PI * 2;

          const fIdx = (caveAngle / (Math.PI * 2)) * n;
          const idx0 = Math.floor(fIdx) % n;
          const idx1 = (idx0 + 1) % n;
          const frac = fIdx - Math.floor(fIdx);

          const v0 = poly[idx0];
          const v1 = poly[idx1];
          const d0 = Math.hypot(v0.x - p.x, v0.y - p.y) * WORLD_SCALE;
          const d1 = Math.hypot(v1.x - p.x, v1.y - p.y) * WORLD_SCALE;
          const distW = d0 + (d1 - d0) * frac;

          const norm = Math.max(0, Math.min(0.9999, distW / MAX_SHADOW_WORLD_DIST));
          const val16 = Math.floor(norm * 65535);
          const hi = (val16 >> 8) & 0xff;
          const lo = val16 & 0xff;

          const off = rowOffset + col * 4;
          this.shadowData[off] = hi;
          this.shadowData[off + 1] = lo;
          this.shadowData[off + 2] = 0;
          this.shadowData[off + 3] = 255;
        }
      } else {
        for (let col = 0; col < SHADOW_TEX_WIDTH; col++) {
          const off = rowOffset + col * 4;
          this.shadowData[off] = 255;
          this.shadowData[off + 1] = 255;
          this.shadowData[off + 2] = 0;
          this.shadowData[off + 3] = 255;
        }
      }
    }

    this.shadowTex.needsUpdate = true;
  }

  public dispose(): void {
    this.shadowTex.dispose();
  }
}

export interface SonarMaterialOptions {
  emissiveBoost?: number;
  contourStrength?: number;
  ambientFloor?: number;
  rimStrength?: number;
  strataStrength?: number;
  specularStrength?: number;
}

/**
 * Patches a Three.js MeshStandardMaterial with our custom 3D spherical echolocation
 * shader + polar sound-shadow occlusion map + procedural 3D rock-strata normal
 * perturbation, crevice AO, wet-stone specular highlights & localized crystal light bursts.
 */
export function applySonarShader(
  material: THREE.MeshStandardMaterial,
  shared: SonarSharedUniforms,
  options: SonarMaterialOptions = {}
): THREE.MeshStandardMaterial {
  const emissiveBoost = options.emissiveBoost ?? 1.0;
  const contourStrength = options.contourStrength ?? 0.35;
  const ambientFloor = options.ambientFloor ?? 0.025;
  const rimStrength = options.rimStrength ?? 0.72;
  const strataStrength = options.strataStrength ?? 1.0;
  const specularStrength = options.specularStrength ?? 1.0;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPulseOriginRadius = shared.uPulseOriginRadius;
    shader.uniforms.uPulseParams = shared.uPulseParams;
    shader.uniforms.uPulseColor = shared.uPulseColor;
    shader.uniforms.uPulseBeamDir = shared.uPulseBeamDir;
    shader.uniforms.uCrystalBurstPosRadius = shared.uCrystalBurstPosRadius;
    shader.uniforms.uCrystalBurstColorAlpha = shared.uCrystalBurstColorAlpha;
    shader.uniforms.uShadowMap = shared.uShadowMap;
    shader.uniforms.uBatPos = shared.uBatPos;
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uEmissiveBoost = { value: emissiveBoost };
    shader.uniforms.uContourStrength = { value: contourStrength };
    shader.uniforms.uAmbientFloor = { value: ambientFloor };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uStrataStrength = { value: strataStrength };
    shader.uniforms.uSpecularStrength = { value: specularStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSonarWorldPos;
        varying vec3 vSonarWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 sonarWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          sonarWp = instanceMatrix * sonarWp;
        #endif
        sonarWp = modelMatrix * sonarWp;
        vSonarWorldPos = sonarWp.xyz;
        vSonarWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        #define MAX_SONAR_PULSES ${MAX_SONAR_PULSES}
        #define MAX_CRYSTAL_BURSTS ${MAX_CRYSTAL_BURSTS}
        #define MAX_SHADOW_WORLD_DIST ${MAX_SHADOW_WORLD_DIST.toFixed(1)}
        uniform vec4 uPulseOriginRadius[MAX_SONAR_PULSES];
        uniform vec4 uPulseParams[MAX_SONAR_PULSES];
        uniform vec3 uPulseColor[MAX_SONAR_PULSES];
        uniform vec4 uPulseBeamDir[MAX_SONAR_PULSES];
        uniform vec4 uCrystalBurstPosRadius[MAX_CRYSTAL_BURSTS];
        uniform vec4 uCrystalBurstColorAlpha[MAX_CRYSTAL_BURSTS];
        uniform sampler2D uShadowMap;
        uniform vec3 uBatPos;
        uniform float uTime;
        uniform float uEmissiveBoost;
        uniform float uContourStrength;
        uniform float uAmbientFloor;
        uniform float uRimStrength;
        uniform float uStrataStrength;
        uniform float uSpecularStrength;
        varying vec3 vSonarWorldPos;
        varying vec3 vSonarWorldNormal;

        float sampleShadowDist(int idx, vec2 relXY) {
          float ang = atan(relXY.y, relXY.x); // [-PI, PI]
          float u = (ang + 3.14159265) / 6.2831853;
          float v = (float(idx) + 0.5) / float(MAX_SONAR_PULSES);
          vec4 s0 = texture2D(uShadowMap, vec2(u, v));
          float norm = (s0.r * 255.0 * 256.0 + s0.g * 255.0) / 65535.0;
          return norm * MAX_SHADOW_WORLD_DIST;
        }

        // Smooth 3D value noise for seamless high-definition rock-strata relief (zero UV stretching)
        float rockHash3(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        float rockNoise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float n000 = rockHash3(i);
          float n100 = rockHash3(i + vec3(1.0, 0.0, 0.0));
          float n010 = rockHash3(i + vec3(0.0, 1.0, 0.0));
          float n110 = rockHash3(i + vec3(1.0, 1.0, 0.0));
          float n001 = rockHash3(i + vec3(0.0, 0.0, 1.0));
          float n101 = rockHash3(i + vec3(1.0, 0.0, 1.0));
          float n011 = rockHash3(i + vec3(0.0, 1.0, 1.0));
          float n111 = rockHash3(i + vec3(1.0, 1.0, 1.0));
          float nx00 = mix(n000, n100, f.x);
          float nx10 = mix(n010, n110, f.x);
          float nx01 = mix(n001, n101, f.x);
          float nx11 = mix(n011, n111, f.x);
          return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
        }

        // Multi-scale sedimentary limestone strata + ridged mineral fractures + micro-crystalline grain
        float rockStrataField(vec3 p) {
          float warp = rockNoise3(p * 0.62) * 1.45 + rockNoise3(p * 1.9) * 0.32;
          float strataBand = sin(p.y * 3.05 + p.x * 0.44 + p.z * 0.78 + warp * 2.15);
          float ridge1 = 1.0 - abs(rockNoise3(p * 1.72) * 2.0 - 1.0);
          float ridge2 = 1.0 - abs(rockNoise3(p * 4.5 + vec3(3.1, 7.4, 1.9)) * 2.0 - 1.0);
          float microGrain = rockNoise3(p * 11.4 + vec3(5.3, 2.7, 8.1)) - 0.5;
          return strataBand * 0.34 + ridge1 * ridge1 * 0.42 + ridge2 * ridge2 * 0.18 + microGrain * 0.14;
        }

        // Damp cavern water seepage streaks & glossy mineral shelves for wet-rock specular variation
        float rockWetness(vec3 p, float strataH) {
          float dripWarp = rockNoise3(p * 0.85) * 1.8;
          float streaks = 0.5 + 0.5 * sin(p.x * 2.9 + p.z * 1.6 + dripWarp);
          float patchNoise = rockNoise3(p * 1.35 + vec3(9.2, 1.4, 4.7));
          float ledgeMoisture = smoothstep(0.18, 0.72, strataH);
          return clamp(smoothstep(0.36, 0.86, streaks * 0.55 + patchNoise * 0.45) * 0.78 + ledgeMoisture * 0.28, 0.0, 1.0);
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // Compute 3D Echolocation Illumination + Sound-Shadow Mask + Ultra-Crisp Wet-Rock Micro-Relief
        vec3 baseN = normalize(vSonarWorldNormal);
        vec3 sV = normalize(cameraPosition - vSonarWorldPos);

        // High-resolution procedural 3D rock-strata normal perturbation + crevice micro-AO + wetness
        float hCenter = rockStrataField(vSonarWorldPos);
        vec3 sN = baseN;
        float rockAO = 1.0;
        float mineralVein = 0.0;
        float wetness = 0.25;
        if (uStrataStrength > 0.01) {
          float eps = 0.055;
          float hx = rockStrataField(vSonarWorldPos + vec3(eps, 0.0, 0.0));
          float hy = rockStrataField(vSonarWorldPos + vec3(0.0, eps, 0.0));
          float hz = rockStrataField(vSonarWorldPos + vec3(0.0, 0.0, eps));
          vec3 grad = vec3(hx - hCenter, hy - hCenter, hz - hCenter) / eps;
          // Project gradient onto surface tangent plane for crisp physical micro-relief normal bump
          vec3 surfGrad = grad - baseN * dot(grad, baseN);
          sN = normalize(baseN - surfGrad * (0.31 * uStrataStrength));
          // Darken concave crevices, brighten sharp sedimentary ridges
          rockAO = clamp(0.64 + hCenter * 0.50, 0.48, 1.28);
          wetness = rockWetness(vSonarWorldPos, hCenter);
          // Smooth crystalline quartz & calcite micro-veins catching oblique specular light
          float microFacet = rockNoise3(vSonarWorldPos * 10.8);
          float fineSparkle = rockNoise3(vSonarWorldPos * 23.0 + vec3(2.1, 6.4, 1.3));
          mineralVein = smoothstep(0.73, 0.92, microFacet) * smoothstep(0.10, 0.62, hCenter)
                      + smoothstep(0.84, 0.97, fineSparkle) * 0.55;
        }

        float ndotv = clamp(abs(dot(sN, sV)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.45);
        float rimCatch = pow(1.0 - ndotv, 1.85);

        // Subtle short-range proximity & rim-silhouette light around the bat so nearby 3D cavern
        // relief is faintly perceptible between sonar pulses without spoiling the dark reveal loop
        float batDist3D = length(vSonarWorldPos - uBatPos);
        float batAura = (1.0 - smoothstep(0.45, 5.4, batDist3D)) * 0.42;
        float batRimFalloff = 1.0 - smoothstep(0.8, 8.2, batDist3D);
        vec3 toBat = normalize(uBatPos - vSonarWorldPos + vec3(0.0001));
        float batNdotL = clamp(dot(sN, toBat), 0.0, 1.0);
        float batFacing = 0.36 + 0.64 * pow(batNdotL * 0.8 + 0.2, 0.9);
        vec3 batHalf = normalize(toBat + sV);
        float batSpecBroad = pow(max(dot(sN, batHalf), 0.0), mix(24.0, 42.0, wetness)) * (0.28 + wetness * 0.45);
        float batSpecSharp = pow(max(dot(sN, batHalf), 0.0), mix(64.0, 118.0, wetness)) * (0.42 + wetness * 0.72 + mineralVein * 0.85);
        float batSpec = (batSpecBroad + batSpecSharp) * (batAura * 0.85 + batRimFalloff * 0.24) * uSpecularStrength;
        float batRimSilhouette = batRimFalloff * rimCatch * (0.32 + 0.68 * batFacing) * 0.34;

        float totalReveal = max(batAura * batFacing, batRimSilhouette * 0.52);
        vec3 sonarTint = vec3(0.0, 0.94, 0.84) * (batAura * batFacing * 0.40)
                       + vec3(0.14, 0.58, 0.78) * (batRimSilhouette * 0.58);
        vec3 sonarEdgeGlow = vec3(0.48, 0.98, 0.96) * (batSpec * 0.88 + batRimSilhouette * 0.46);

        for (int i = 0; i < MAX_SONAR_PULSES; i++) {
          float fade = uPulseParams[i].x;
          if (fade <= 0.002) continue;

          vec3 origin = uPulseOriginRadius[i].xyz;
          float curR = uPulseOriginRadius[i].w;
          float isPrev = uPulseParams[i].z;
          vec3 pCol = uPulseColor[i];
          vec4 beamInfo = uPulseBeamDir[i];

          vec3 delta3 = vSonarWorldPos - origin;
          float dist3D = length(delta3);
          float dist2D = length(delta3.xy);
          float fwDist = max(fwidth(dist3D), 0.008);

          // Directional Echolocation Beam angular cone mask + gold core accent
          float coneMask = 1.0;
          float beamGoldMix = 0.0;
          if (beamInfo.w > 0.5) {
            vec2 dir2D = delta3.xy / max(0.001, dist2D);
            float cosAng = dot(dir2D, beamInfo.xy);
            float cosHalf = beamInfo.z;
            coneMask = smoothstep(cosHalf - 0.085, cosHalf + 0.045, cosAng);
            if (coneMask <= 0.002 && dist2D > 0.8) continue;
            coneMask = max(coneMask, 1.0 - smoothstep(0.3, 1.1, dist2D));
            // Focused golden-cyan core along the beam centerline
            beamGoldMix = smoothstep(cosHalf, 0.995, cosAng);
            pCol = mix(vec3(0.10, 0.98, 0.92), vec3(1.0, 0.84, 0.36), beamGoldMix * 0.68);
          }

          // Crisp sound-shadow test in XY acoustic plane (1024-texel 16-bit polar map)
          float shadowMax = sampleShadowDist(i, delta3.xy);
          float shadowMask = (1.0 - smoothstep(shadowMax - 0.24, shadowMax + 0.26, dist2D)) * coneMask;

          // Razor-sharp fwidth anti-aliased 3D spherical wavefront + luminous wake + secondary harmonic ripple
          float behindWave = 1.0 - smoothstep(curR - max(0.18, fwDist * 1.4), curR + max(0.12, fwDist * 1.1), dist3D);
          float ringDist = abs(dist3D - curR);
          float ringWidth = max(isPrev > 0.5 ? 0.72 : (beamInfo.w > 0.5 ? 0.56 : 0.38), fwDist * 1.8);
          float waveCrest = exp(-(ringDist * ringDist) / (ringWidth * ringWidth));
          float coreW = max(ringWidth * 0.26, fwDist * 0.95);
          float hotCore = exp(-(ringDist * ringDist) / (coreW * coreW));

          float trailDist = abs(dist3D - max(0.0, curR - 1.65));
          float harmonicRipple = exp(-(trailDist * trailDist) / max(0.20, fwDist * fwDist * 6.0)) * behindWave * 0.42;

          // Ultra-crisp fwidth anti-aliased 3D topographic sonar contour lines inside the wake
          float topoPhase = dist3D * 4.6 - uTime * 3.0;
          float topo = 0.5 + 0.5 * sin(topoPhase);
          float fwTopo = clamp(fwidth(topo) * 0.85, 0.015, 0.18);
          float contour = smoothstep(0.925 - fwTopo, 0.995, topo) * behindWave * uContourStrength * 1.16;

          // Directional facing + wet-limestone dual-lobe specular highlight using perturbed rock normal sN
          vec3 toOrigin = normalize(origin - vSonarWorldPos + vec3(0.0001));
          float ndotl = clamp(dot(sN, toOrigin), 0.0, 1.0);
          float facing = 0.24 + 0.76 * pow(ndotl * 0.76 + 0.24, 0.85);
          vec3 halfDir = normalize(toOrigin + sV);
          float ndoth = max(dot(sN, halfDir), 0.0);
          float specBroad = pow(ndoth, mix(18.0, 34.0, wetness)) * (0.28 + wetness * 0.42);
          float specSharp = pow(ndoth, mix(68.0, 128.0, wetness)) * (0.55 + wetness * 0.88 + mineralVein * 1.15);
          float wetSpec = (specBroad + specSharp) * uSpecularStrength;

          float beamBoost = beamInfo.w > 0.5 ? (1.16 + beamGoldMix * 0.22) : 1.0;
          float wakeStrength = (isPrev > 0.5 ? 0.72 : 0.64) * behindWave * fade * shadowMask * facing * beamBoost;
          float crestStrength = (waveCrest * 1.12 + harmonicRipple) * fade * shadowMask * (isPrev > 0.5 ? 0.90 : 0.96) * beamBoost;

          totalReveal = max(totalReveal, wakeStrength + crestStrength * 0.42);
          sonarTint += pCol * (wakeStrength * 0.34 + contour * fade * shadowMask * 0.46);

          // Crisp neon wavefront core + saturated Fresnel rim + wet-rock specular glint (no white-out wash)
          vec3 crestColor = mix(pCol, vec3(0.94, 1.0, 0.98), hotCore * 0.52);
          vec3 specColor = mix(pCol, vec3(0.92, 0.99, 1.0), 0.62);
          sonarEdgeGlow += crestColor * (crestStrength * (0.80 + fresnel * 1.38))
                         + pCol * (wakeStrength * (fresnel * uRimStrength * 0.94))
                         + specColor * ((wakeStrength * 0.78 + crestStrength * 0.62) * wetSpec);
        }

        // Localized Crystal Light Bursts (warm/neon illumination of hidden side tunnels!)
        for (int j = 0; j < MAX_CRYSTAL_BURSTS; j++) {
          float bAlpha = uCrystalBurstColorAlpha[j].w;
          if (bAlpha <= 0.002) continue;
          vec3 bPos = uCrystalBurstPosRadius[j].xyz;
          float bRad = uCrystalBurstPosRadius[j].w;
          vec3 bCol = uCrystalBurstColorAlpha[j].rgb;

          vec3 bDelta = vSonarWorldPos - bPos;
          float bDist = length(bDelta);
          float falloff = 1.0 - smoothstep(bRad * 0.12, bRad, bDist);
          float bGlow = falloff * falloff * bAlpha;
          vec3 toBurst = normalize(bPos - vSonarWorldPos + vec3(0.0001));
          float bFacing = 0.34 + 0.66 * clamp(dot(sN, toBurst) * 0.5 + 0.5, 0.0, 1.0);
          vec3 bHalf = normalize(toBurst + sV);
          float bSpec = pow(max(dot(sN, bHalf), 0.0), mix(36.0, 84.0, wetness)) * uSpecularStrength * (0.48 + wetness * 0.65 + mineralVein * 0.85);

          totalReveal = max(totalReveal, bGlow * 1.06 * bFacing);
          sonarTint += bCol * (bGlow * 0.72 * bFacing);
          sonarEdgeGlow += bCol * (bGlow * (0.38 + fresnel * 1.12 + bSpec * 0.92));
        }

        // Blend PBR lit rock with pitch-black darkness outside sonar/crystal reveal
        float revealFactor = clamp(uAmbientFloor + totalReveal, 0.0, 1.24);
        vec3 baseLit = gl_FragColor.rgb * revealFactor * rockAO;
        // Subtle cool mineral sheen on wet rock surfaces
        vec3 wetTint = mix(vec3(1.0), vec3(0.86, 0.96, 1.04), wetness * 0.35);
        vec3 finalSonar = baseLit * wetTint
          + sonarTint * (0.15 + gl_FragColor.rgb * 1.20 * rockAO)
          + min(vec3(1.95), sonarEdgeGlow * uEmissiveBoost * 0.72);

        // Subtle depth fog into cavern abyss
        float depthFade = clamp(1.0 - max(0.0, -vSonarWorldPos.z - 4.0) * 0.055, 0.28, 1.0);
        gl_FragColor.rgb = finalSonar * depthFade;

        #include <dithering_fragment>
        `
      );
  };

  material.customProgramCacheKey = () =>
    `sonar_v9_8k_${emissiveBoost}_${contourStrength}_${ambientFloor}_${rimStrength}_${strataStrength}_${specularStrength}`;
  return material;
}

/**
 * Volumetric additive 3D sonar wavefront ring shader that respects the polar sound-shadow map.
 */
export function createSonarRingMaterial(
  shared: SonarSharedUniforms,
  pulseSlotIndex: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uShadowMap: shared.uShadowMap,
      uSlot: { value: pulseSlotIndex },
      uOrigin: { value: new THREE.Vector3() },
      uRadius: { value: 1.0 },
      uAlpha: { value: 0.0 },
      uColor: { value: new THREE.Color(0x00f5d4) },
      uBeamDir: { value: new THREE.Vector4(1, 0, -1, 0) },
      uTime: shared.uTime,
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec2 vLocalXY;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vLocalXY = position.xy;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      #define MAX_SONAR_PULSES ${MAX_SONAR_PULSES}
      #define MAX_SHADOW_WORLD_DIST ${MAX_SHADOW_WORLD_DIST.toFixed(1)}
      uniform sampler2D uShadowMap;
      uniform float uSlot;
      uniform vec3 uOrigin;
      uniform float uRadius;
      uniform float uAlpha;
      uniform vec3 uColor;
      uniform vec4 uBeamDir;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vLocalXY;

      void main() {
        if (uAlpha <= 0.004) discard;
        vec2 rel = vWorldPos.xy - uOrigin.xy;
        float dist = length(rel);
        float fw = max(fwidth(dist), 0.012);
        float ang = atan(rel.y, rel.x);
        float u = (ang + 3.14159265) / 6.2831853;
        float v = (uSlot + 0.5) / float(MAX_SONAR_PULSES);
        vec4 s = texture2D(uShadowMap, vec2(u, v));
        float shadowMax = ((s.r * 255.0 * 256.0 + s.g * 255.0) / 65535.0) * MAX_SHADOW_WORLD_DIST;

        float shadowMask = 1.0 - smoothstep(shadowMax - max(0.22, fw * 1.4), shadowMax + max(0.22, fw * 1.4), dist);

        // Directional Echolocation Beam: focused cyan-gold acoustic lance cone + fwidth anti-aliased leading arc
        if (uBeamDir.w > 0.5) {
          vec2 dir = rel / max(0.001, dist);
          float cosAng = dot(dir, uBeamDir.xy);
          float cosHalf = uBeamDir.z;
          float coneMask = smoothstep(cosHalf - 0.05, cosHalf + 0.04, cosAng);
          if (coneMask <= 0.004) discard;

          float behind = 1.0 - smoothstep(uRadius - max(0.28, fw * 1.6), uRadius + max(0.18, fw * 1.2), dist);
          float edgeDist = abs(dist - uRadius);
          float arcW = max(0.11, fw * 1.35);
          float arcCore = exp(-(edgeDist * edgeDist) / (arcW * arcW));
          float arcEcho = exp(-pow(dist - max(0.0, uRadius - 1.8), 2.0) / max(0.048, fw * fw * 4.0)) * 0.50 * step(2.0, uRadius);

          // Crisp glowing cone boundary rays & longitudinal acoustic scan filaments
          float sideEdge = exp(-pow((cosAng - cosHalf) / 0.028, 2.0)) * behind * 0.85;
          float centerAxis = pow(clamp((cosAng - cosHalf) / max(0.001, 1.0 - cosHalf), 0.0, 1.0), 2.6);
          float scanBands = 0.55 + 0.45 * sin(dist * 3.6 - uTime * 14.0);
          float beamFill = behind * (0.18 + centerAxis * 0.32) * scanBands * (1.0 - smoothstep(0.0, max(1.0, uRadius), dist) * 0.35);

          float intensity = (arcCore * 1.48 + arcEcho + sideEdge + beamFill) * coneMask * uAlpha * shadowMask;
          if (intensity < 0.01) discard;
          vec3 cyanCol = vec3(0.08, 0.98, 0.92);
          vec3 goldCol = vec3(1.0, 0.84, 0.34);
          vec3 col = mix(cyanCol, goldCol, clamp(centerAxis * 0.72 + arcCore * 0.40, 0.0, 1.0));
          col = mix(col, vec3(1.0, 0.99, 0.94), arcCore * 0.46);
          gl_FragColor = vec4(col * (1.32 + arcCore * 0.76), clamp(intensity * 0.90, 0.0, 0.95));
          return;
        }

        // Screen-space anti-aliased razor-sharp leading wavefront + harmonic echo + fine inner filament
        float edgeDist = abs(dist - uRadius);
        float coreW = max(0.082, fw * 1.25);
        float core = exp(-(edgeDist * edgeDist) / (coreW * coreW));
        float halo = exp(-(edgeDist * edgeDist) / 0.145) * 0.22;
        float echoDist = abs(dist - max(0.0, uRadius - 1.25));
        float echoW = max(0.14, fw * 1.6);
        float echoRing = exp(-(echoDist * echoDist) / (echoW * echoW)) * 0.36 * step(1.4, uRadius);
        float innerDist = abs(dist - max(0.0, uRadius - 0.46));
        float innerFil = exp(-(innerDist * innerDist) / (coreW * coreW * 1.6)) * 0.28 * step(0.8, uRadius);

        float intensity = (core * 1.32 + halo + echoRing + innerFil) * uAlpha * shadowMask;
        if (intensity < 0.01) discard;
        vec3 col = mix(uColor, vec3(0.95, 1.0, 0.99), core * 0.48);
        gl_FragColor = vec4(col * (1.28 + core * 0.82), clamp(intensity * 0.88, 0.0, 0.95));
      }
    `,
  });
}

/**
 * Sonar-reactive 3D floating cave dust motes that remain whisper-dark in unlit shadows
 * and sparkle in crisp neon acoustic light as sonar waves, crystal bursts, exit portal & bat proximity sweep past.
 */
export function createSonarDustMaterial(shared: SonarSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPulseOriginRadius: shared.uPulseOriginRadius,
      uPulseParams: shared.uPulseParams,
      uPulseColor: shared.uPulseColor,
      uPulseBeamDir: shared.uPulseBeamDir,
      uCrystalBurstPosRadius: shared.uCrystalBurstPosRadius,
      uCrystalBurstColorAlpha: shared.uCrystalBurstColorAlpha,
      uShadowMap: shared.uShadowMap,
      uBatPos: shared.uBatPos,
      uExitPos: shared.uExitPos,
      uTime: shared.uTime,
      uPixelRatio: { value: Math.min(3, window.devicePixelRatio || 1) },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      uniform float uPixelRatio;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vPhase;
      varying float vDepthFocus;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vPhase = aPhase;
        // Depth-of-field softness cue: motes near z=0 gameplay plane are crisper than extreme foreground/background
        vDepthFocus = clamp(1.0 - abs(wp.z) * 0.09, 0.42, 1.0);
        vec4 mvPosition = viewMatrix * wp;
        float twinkle = 0.82 + 0.24 * sin(uTime * 2.4 + aPhase);
        gl_PointSize = clamp(aSize * twinkle * uPixelRatio * (265.0 / max(1.0, -mvPosition.z)), 1.5, 42.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      #define MAX_SONAR_PULSES ${MAX_SONAR_PULSES}
      #define MAX_CRYSTAL_BURSTS ${MAX_CRYSTAL_BURSTS}
      #define MAX_SHADOW_WORLD_DIST ${MAX_SHADOW_WORLD_DIST.toFixed(1)}
      uniform vec4 uPulseOriginRadius[MAX_SONAR_PULSES];
      uniform vec4 uPulseParams[MAX_SONAR_PULSES];
      uniform vec3 uPulseColor[MAX_SONAR_PULSES];
      uniform vec4 uPulseBeamDir[MAX_SONAR_PULSES];
      uniform vec4 uCrystalBurstPosRadius[MAX_CRYSTAL_BURSTS];
      uniform vec4 uCrystalBurstColorAlpha[MAX_CRYSTAL_BURSTS];
      uniform sampler2D uShadowMap;
      uniform vec3 uBatPos;
      uniform vec4 uExitPos;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vPhase;
      varying float vDepthFocus;

      float sampleShadowDist(int idx, vec2 relXY) {
        float ang = atan(relXY.y, relXY.x);
        float u = (ang + 3.14159265) / 6.2831853;
        float v = (float(idx) + 0.5) / float(MAX_SONAR_PULSES);
        vec4 s0 = texture2D(uShadowMap, vec2(u, v));
        float norm = (s0.r * 255.0 * 256.0 + s0.g * 255.0) / 65535.0;
        return norm * MAX_SHADOW_WORLD_DIST;
      }

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c) * 2.0;
        if (d > 1.0) discard;

        // Subtle atmospheric whisper around the bat, near-invisible in pitch-black shadows
        float batD = length(vWorldPos - uBatPos);
        float batGlow = (1.0 - smoothstep(0.6, 7.6, batD)) * 0.46;
        float alpha = 0.03 + batGlow;
        vec3 col = vec3(0.42, 0.94, 0.98) * (0.035 + batGlow);

        // Soft emerald bioluminescence near the Exit Portal
        if (uExitPos.w > 0.5) {
          float exitD = length(vWorldPos - uExitPos.xyz);
          float exitGlow = (1.0 - smoothstep(1.0, 14.5, exitD)) * 0.62;
          alpha = max(alpha, exitGlow * 0.8);
          col += vec3(0.28, 1.0, 0.68) * exitGlow;
        }

        for (int i = 0; i < MAX_SONAR_PULSES; i++) {
          float fade = uPulseParams[i].x;
          if (fade <= 0.002) continue;

          vec3 origin = uPulseOriginRadius[i].xyz;
          float curR = uPulseOriginRadius[i].w;
          vec3 pCol = uPulseColor[i];
          vec4 beamInfo = uPulseBeamDir[i];

          vec3 delta3 = vWorldPos - origin;
          float dist3D = length(delta3);
          float dist2D = length(delta3.xy);

          float coneMask = 1.0;
          if (beamInfo.w > 0.5) {
            vec2 dir2D = delta3.xy / max(0.001, dist2D);
            float cosAng = dot(dir2D, beamInfo.xy);
            coneMask = smoothstep(beamInfo.z - 0.08, beamInfo.z + 0.04, cosAng);
            if (coneMask <= 0.002) continue;
            pCol = mix(vec3(0.12, 0.98, 0.92), vec3(1.0, 0.85, 0.36), smoothstep(beamInfo.z, 0.99, cosAng) * 0.7);
          }

          float shadowMax = sampleShadowDist(i, delta3.xy);
          float shadowMask = (1.0 - smoothstep(shadowMax - 0.3, shadowMax + 0.3, dist2D)) * coneMask;

          float behind = 1.0 - smoothstep(curR - 0.25, curR + 0.2, dist3D);
          float ringDist = abs(dist3D - curR);
          float crest = exp(-(ringDist * ringDist) / 0.52);

          float lit = (behind * 0.44 + crest * 1.18) * fade * shadowMask;
          alpha = max(alpha, lit * 0.90);
          col += pCol * lit * 1.12;
        }

        for (int j = 0; j < MAX_CRYSTAL_BURSTS; j++) {
          float bAlpha = uCrystalBurstColorAlpha[j].w;
          if (bAlpha <= 0.002) continue;
          vec3 bPos = uCrystalBurstPosRadius[j].xyz;
          float bRad = uCrystalBurstPosRadius[j].w;
          vec3 bCol = uCrystalBurstColorAlpha[j].rgb;
          float bDist = length(vWorldPos - bPos);
          float bFall = (1.0 - smoothstep(bRad * 0.1, bRad, bDist)) * bAlpha;
          alpha = max(alpha, bFall * 0.88);
          col += bCol * bFall * 1.08;
        }

        float shimmer = 0.72 + 0.28 * sin(uTime * 3.8 + vPhase * 2.3);
        float sharpness = mix(2.6, 5.2, vDepthFocus);
        float softOrb = exp(-d * d * sharpness) + pow(1.0 - d, 2.3) * 0.38;
        float finalAlpha = clamp(alpha * softOrb * shimmer * (0.65 + 0.35 * vDepthFocus), 0.0, 0.92);
        if (finalAlpha < 0.008) discard;
        gl_FragColor = vec4(col * (1.05 + softOrb * 0.48), finalAlpha);
      }
    `,
  });
}

/**
 * Subtle volumetric-style 3D cavern mist wisps that remain near-invisible in pitch darkness
 * and softly scatter sonar wavefronts, crystal light bursts, exit glow, and bat proximity light
 * to enhance 3D atmospheric parallax depth.
 */
export function createSonarMistMaterial(shared: SonarSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPulseOriginRadius: shared.uPulseOriginRadius,
      uPulseParams: shared.uPulseParams,
      uPulseColor: shared.uPulseColor,
      uPulseBeamDir: shared.uPulseBeamDir,
      uCrystalBurstPosRadius: shared.uCrystalBurstPosRadius,
      uCrystalBurstColorAlpha: shared.uCrystalBurstColorAlpha,
      uShadowMap: shared.uShadowMap,
      uBatPos: shared.uBatPos,
      uExitPos: shared.uExitPos,
      uTime: shared.uTime,
      uPixelRatio: { value: Math.min(3, window.devicePixelRatio || 1) },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      uniform float uPixelRatio;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vPhase;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vPhase = aPhase;
        vec4 mvPosition = viewMatrix * wp;
        float breathe = 0.92 + 0.12 * sin(uTime * 0.65 + aPhase);
        gl_PointSize = clamp(aSize * breathe * uPixelRatio * (300.0 / max(1.0, -mvPosition.z)), 18.0, 260.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      #define MAX_SONAR_PULSES ${MAX_SONAR_PULSES}
      #define MAX_CRYSTAL_BURSTS ${MAX_CRYSTAL_BURSTS}
      #define MAX_SHADOW_WORLD_DIST ${MAX_SHADOW_WORLD_DIST.toFixed(1)}
      uniform vec4 uPulseOriginRadius[MAX_SONAR_PULSES];
      uniform vec4 uPulseParams[MAX_SONAR_PULSES];
      uniform vec3 uPulseColor[MAX_SONAR_PULSES];
      uniform vec4 uPulseBeamDir[MAX_SONAR_PULSES];
      uniform vec4 uCrystalBurstPosRadius[MAX_CRYSTAL_BURSTS];
      uniform vec4 uCrystalBurstColorAlpha[MAX_CRYSTAL_BURSTS];
      uniform sampler2D uShadowMap;
      uniform vec3 uBatPos;
      uniform vec4 uExitPos;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vPhase;

      float sampleShadowDist(int idx, vec2 relXY) {
        float ang = atan(relXY.y, relXY.x);
        float u = (ang + 3.14159265) / 6.2831853;
        float v = (float(idx) + 0.5) / float(MAX_SONAR_PULSES);
        vec4 s0 = texture2D(uShadowMap, vec2(u, v));
        float norm = (s0.r * 255.0 * 256.0 + s0.g * 255.0) / 65535.0;
        return norm * MAX_SHADOW_WORLD_DIST;
      }

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c) * 2.0;
        if (d > 1.0) discard;

        // Soft organic swirling volumetric wisp silhouette
        float ang = atan(c.y, c.x);
        float swirl = 0.5 + 0.5 * sin(ang * 2.0 + vPhase + uTime * 0.35 + d * 2.6)
                                * cos(ang * 3.0 - vPhase * 1.4 - uTime * 0.22);
        float radial = pow(1.0 - d, 2.35) * (0.68 + 0.32 * swirl);

        // Near-invisible ambient cavern depth, wakes softly around bat proximity & active lights
        float batD = length(vWorldPos - uBatPos);
        float batScatter = (1.0 - smoothstep(1.2, 9.2, batD)) * 0.095;
        vec3 col = vec3(0.08, 0.36, 0.48) * (0.012 + batScatter);
        float scatter = 0.008 + batScatter;

        if (uExitPos.w > 0.5) {
          float exitD = length(vWorldPos - uExitPos.xyz);
          float exitScatter = (1.0 - smoothstep(1.5, 16.0, exitD)) * 0.14;
          scatter = max(scatter, exitScatter);
          col += vec3(0.18, 0.88, 0.58) * exitScatter;
        }

        for (int i = 0; i < MAX_SONAR_PULSES; i++) {
          float fade = uPulseParams[i].x;
          if (fade <= 0.002) continue;

          vec3 origin = uPulseOriginRadius[i].xyz;
          float curR = uPulseOriginRadius[i].w;
          vec3 pCol = uPulseColor[i];
          vec4 beamInfo = uPulseBeamDir[i];

          vec3 delta3 = vWorldPos - origin;
          float dist3D = length(delta3);
          float dist2D = length(delta3.xy);

          float coneMask = 1.0;
          if (beamInfo.w > 0.5) {
            vec2 dir2D = delta3.xy / max(0.001, dist2D);
            float cosAng = dot(dir2D, beamInfo.xy);
            coneMask = smoothstep(beamInfo.z - 0.12, beamInfo.z + 0.04, cosAng);
            if (coneMask <= 0.002) continue;
            pCol = mix(vec3(0.10, 0.92, 0.88), vec3(1.0, 0.82, 0.36), smoothstep(beamInfo.z, 0.99, cosAng) * 0.65);
          }

          float shadowMax = sampleShadowDist(i, delta3.xy);
          float shadowMask = (1.0 - smoothstep(shadowMax - 0.5, shadowMax + 0.5, dist2D)) * coneMask;

          float behind = 1.0 - smoothstep(curR - 0.6, curR + 0.4, dist3D);
          float ringDist = abs(dist3D - curR);
          float crest = exp(-(ringDist * ringDist) / 2.2);

          float lit = (behind * 0.075 + crest * 0.13) * fade * shadowMask;
          scatter = max(scatter, lit);
          col += pCol * lit * 0.92;
        }

        for (int j = 0; j < MAX_CRYSTAL_BURSTS; j++) {
          float bAlpha = uCrystalBurstColorAlpha[j].w;
          if (bAlpha <= 0.002) continue;
          vec3 bPos = uCrystalBurstPosRadius[j].xyz;
          float bRad = uCrystalBurstPosRadius[j].w;
          vec3 bCol = uCrystalBurstColorAlpha[j].rgb;
          float bDist = length(vWorldPos - bPos);
          float bFall = (1.0 - smoothstep(bRad * 0.15, bRad * 1.15, bDist)) * bAlpha * 0.14;
          scatter = max(scatter, bFall);
          col += bCol * bFall;
        }

        float finalAlpha = clamp(scatter * radial, 0.0, 0.24);
        if (finalAlpha < 0.003) discard;
        gl_FragColor = vec4(col, finalAlpha);
      }
    `,
  });
}

/**
 * Swirling 3D bioluminescent energy vortex shader for the Exit Portal core.
 */
export function createExitVortexMaterial(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);
        float spiral1 = sin(ang * 3.0 - r * 9.5 + uTime * 3.2);
        float spiral2 = sin(ang * 5.0 + r * 12.0 - uTime * 2.4);
        float filaments = pow(max(0.0, 0.5 + 0.35 * spiral1 + 0.25 * spiral2), 2.2);

        float coreGlow = exp(-r * r * 3.2);
        float rimRing = exp(-pow(r - 0.84, 2.0) / 0.014) * 0.82;
        float edgeFade = smoothstep(1.0, 0.72, r);

        vec3 emerald = vec3(0.22, 1.0, 0.68);
        vec3 cyan = vec3(0.0, 0.96, 0.86);
        vec3 whiteCore = vec3(0.88, 1.0, 0.96);

        vec3 col = mix(cyan, emerald, 0.5 + 0.5 * spiral1) * (0.55 + filaments * 1.22);
        col = mix(col, whiteCore, coreGlow * 0.56);
        col += emerald * rimRing;

        float alpha = clamp((coreGlow * 0.76 + filaments * 0.54 + rimRing * 0.68) * edgeFade, 0.0, 0.90);
        gl_FragColor = vec4(col * 1.12, alpha);
      }
    `,
  });
}

export interface BatRimUniforms {
  uTime: { value: number };
  uRimColor: { value: THREE.Color };
  uRimIntensity: { value: number };
}

/**
 * Adds a crisp dual-tone bioluminescent Fresnel silhouette rim-glow to the player's 3D bat
 * so its wings and body read with razor-sharp 3D clarity even in pitch-black cavern darkness.
 */
export function applyBatRimShader(
  material: THREE.MeshStandardMaterial,
  rimUniforms: BatRimUniforms
): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBatRimTime = rimUniforms.uTime;
    shader.uniforms.uBatRimColor = rimUniforms.uRimColor;
    shader.uniforms.uBatRimIntensity = rimUniforms.uRimIntensity;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBatWorldPos;
        varying vec3 vBatWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 batWp = modelMatrix * vec4( transformed, 1.0 );
        vBatWorldPos = batWp.xyz;
        vBatWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uBatRimTime;
        uniform vec3 uBatRimColor;
        uniform float uBatRimIntensity;
        varying vec3 vBatWorldPos;
        varying vec3 vBatWorldNormal;`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 bN = normalize(vBatWorldNormal);
        vec3 bV = normalize(cameraPosition - vBatWorldPos);
        float bNdotV = clamp(abs(dot(bN, bV)), 0.0, 1.0);
        float bFresnel = pow(1.0 - bNdotV, 2.35);
        float bEdgeSharp = pow(1.0 - bNdotV, 4.6) * 0.55;
        float bBreath = 0.90 + 0.10 * sin(uBatRimTime * 4.2);
        vec3 rimCol = mix(uBatRimColor, vec3(0.92, 1.0, 0.99), bEdgeSharp);
        gl_FragColor.rgb += rimCol * ((bFresnel + bEdgeSharp) * uBatRimIntensity * bBreath);
        #include <dithering_fragment>
        `
      );
  };

  material.customProgramCacheKey = () => 'bat_rim_v2_8k';
  return material;
}

/**
 * Adds a smooth Fresnel contour sheen to 3D moths and owls so their silhouettes read crisply
 * with anti-aliased edge highlights against pitch-black cavern depth.
 */
export function applyEntityRimShader(
  material: THREE.MeshStandardMaterial,
  rimColorHex: number,
  rimIntensity = 0.55
): THREE.MeshStandardMaterial {
  const rimCol = new THREE.Color(rimColorHex);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uEntityRimColor = { value: rimCol };
    shader.uniforms.uEntityRimIntensity = { value: rimIntensity };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vEntWorldPos;
        varying vec3 vEntWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 entWp = modelMatrix * vec4( transformed, 1.0 );
        vEntWorldPos = entWp.xyz;
        vEntWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uEntityRimColor;
        uniform float uEntityRimIntensity;
        varying vec3 vEntWorldPos;
        varying vec3 vEntWorldNormal;`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 eN = normalize(vEntWorldNormal);
        vec3 eV = normalize(cameraPosition - vEntWorldPos);
        float eFresnel = pow(1.0 - clamp(abs(dot(eN, eV)), 0.0, 1.0), 2.6);
        gl_FragColor.rgb += uEntityRimColor * (eFresnel * uEntityRimIntensity);
        #include <dithering_fragment>
        `
      );
  };

  material.customProgramCacheKey = () => `entity_rim_v1_${rimColorHex}_${rimIntensity}`;
  return material;
}


