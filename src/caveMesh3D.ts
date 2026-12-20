import * as THREE from 'three';
import { CaveData, MovingObstacle } from './types';
import {
  applySonarShader,
  caveToWorldX,
  caveToWorldY,
  createExitVortexMaterial,
  createSonarDustMaterial,
  createSonarMistMaterial,
  SonarSharedUniforms,
  WORLD_SCALE,
} from './sonarShader';

export interface RockTextureSet {
  colorMap: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export interface MovingObstacleRig {
  obs: MovingObstacle;
  bodyGroup: THREE.Group;
  tetherMesh?: THREE.Mesh;
  spinAxis: THREE.Vector3;
}

export interface ExitPortalRig {
  group: THREE.Group;
  ringOuter: THREE.Mesh;
  ringMid: THREE.Mesh;
  ringInner: THREE.Mesh;
  coreDisc: THREE.Mesh;
  vortexMat: THREE.ShaderMaterial;
  light: THREE.PointLight;
}

export interface CaveScene3D {
  root: THREE.Group;
  movingRigs: MovingObstacleRig[];
  exitPortal: ExitPortalRig;
  dustPoints: THREE.Points;
  dustMat: THREE.ShaderMaterial;
  dustBasePositions: Float32Array;
  mistPoints: THREE.Points;
  mistMat: THREE.ShaderMaterial;
  mistBasePositions: Float32Array;
  abyssTopRibbon?: THREE.Mesh;
  abyssBottomRibbon?: THREE.Mesh;
  dispose: () => void;
}

function createDeterministicRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildCaveScene3D(
  cave: CaveData,
  textures: RockTextureSet,
  sonarUniforms: SonarSharedUniforms,
  maxAnisotropy = 16
): CaveScene3D {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const rng = createDeterministicRng(cave.seed ^ 0x9e3779b9);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Endless pitch-black 3D abyss for Blind Swarm mode (zero stalactites, sonar-reactive void boundary curtains)
  if (cave.isSwarmAbyss) {
    const abyssWallMat = trackMat(
      applySonarShader(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(0x1b1530),
          roughness: 0.7,
          metalness: 0.25,
          side: THREE.DoubleSide,
        }),
        sonarUniforms,
        {
          emissiveBoost: 1.35,
          contourStrength: 0.72,
          ambientFloor: 0.0,
          rimStrength: 1.45,
          strataStrength: 0.9,
          specularStrength: 0.9,
        }
      )
    );

    const ribbonSegs = 64;
    const topRibbonGeo = trackGeo(new THREE.PlaneGeometry(1, 1, ribbonSegs, 1));
    const botRibbonGeo = trackGeo(new THREE.PlaneGeometry(1, 1, ribbonSegs, 1));
    const abyssTopRibbon = new THREE.Mesh(topRibbonGeo, abyssWallMat);
    const abyssBottomRibbon = new THREE.Mesh(botRibbonGeo, abyssWallMat);
    abyssTopRibbon.frustumCulled = false;
    abyssBottomRibbon.frustumCulled = false;
    root.add(abyssTopRibbon, abyssBottomRibbon);

    // Hidden exit portal stub (keeps scene light count constant)
    const exitGroup = new THREE.Group();
    exitGroup.visible = false;
    const dummyGeo = trackGeo(new THREE.RingGeometry(0.1, 0.2, 8));
    const dummyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    const vortexMat = trackMat(createExitVortexMaterial(sonarUniforms.uTime));
    const ringOuter = new THREE.Mesh(dummyGeo, dummyMat);
    const ringMid = new THREE.Mesh(dummyGeo, dummyMat);
    const ringInner = new THREE.Mesh(dummyGeo, dummyMat);
    const coreDisc = new THREE.Mesh(dummyGeo, vortexMat);
    const exitLight = new THREE.PointLight(0x5bffb0, 0, 1, 1.8);
    exitGroup.add(ringOuter, ringMid, ringInner, coreDisc);
    root.add(exitGroup);
    root.add(exitLight);

    // Subtle sonar-reactive abyssal dust motes in a local window that wraps around the camera
    const dustCount = 260;
    const dustPositions = new Float32Array(dustCount * 3);
    const dustBasePositions = new Float32Array(dustCount * 3);
    const dustSizes = new Float32Array(dustCount);
    const dustPhases = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      const dx = (rng() - 0.5) * 90;
      const dy = (rng() - 0.5) * 64;
      const dz = -6.0 + rng() * 11.0;
      dustPositions[i * 3] = dx;
      dustPositions[i * 3 + 1] = dy;
      dustPositions[i * 3 + 2] = dz;
      dustBasePositions[i * 3] = dx;
      dustBasePositions[i * 3 + 1] = dy;
      dustBasePositions[i * 3 + 2] = dz;
      dustSizes[i] = 0.18 + rng() * 0.3;
      dustPhases[i] = rng() * Math.PI * 2;
    }
    const dustGeo = trackGeo(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizes, 1));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhases, 1));

    const dustMat = trackMat(createSonarDustMaterial(sonarUniforms));
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    dustPoints.frustumCulled = false;
    dustPoints.renderOrder = 4;
    root.add(dustPoints);

    // Subtle volumetric abyssal mist wisps wrapping around the camera
    const abyssMistCount = 32;
    const abyssMistPositions = new Float32Array(abyssMistCount * 3);
    const abyssMistBase = new Float32Array(abyssMistCount * 3);
    const abyssMistSizes = new Float32Array(abyssMistCount);
    const abyssMistPhases = new Float32Array(abyssMistCount);
    for (let i = 0; i < abyssMistCount; i++) {
      const mx = (rng() - 0.5) * 90;
      const my = (rng() - 0.5) * 64;
      const mz = -5.5 + rng() * 8.0;
      abyssMistPositions[i * 3] = mx;
      abyssMistPositions[i * 3 + 1] = my;
      abyssMistPositions[i * 3 + 2] = mz;
      abyssMistBase[i * 3] = mx;
      abyssMistBase[i * 3 + 1] = my;
      abyssMistBase[i * 3 + 2] = mz;
      abyssMistSizes[i] = 6.5 + rng() * 7.5;
      abyssMistPhases[i] = rng() * Math.PI * 2;
    }
    const abyssMistGeo = trackGeo(new THREE.BufferGeometry());
    abyssMistGeo.setAttribute('position', new THREE.BufferAttribute(abyssMistPositions, 3));
    abyssMistGeo.setAttribute('aSize', new THREE.BufferAttribute(abyssMistSizes, 1));
    abyssMistGeo.setAttribute('aPhase', new THREE.BufferAttribute(abyssMistPhases, 1));
    const abyssMistMat = trackMat(createSonarMistMaterial(sonarUniforms));
    const abyssMistPoints = new THREE.Points(abyssMistGeo, abyssMistMat);
    abyssMistPoints.frustumCulled = false;
    abyssMistPoints.renderOrder = 3;
    root.add(abyssMistPoints);

    return {
      root,
      movingRigs: [],
      exitPortal: {
        group: exitGroup,
        ringOuter,
        ringMid,
        ringInner,
        coreDisc,
        vortexMat,
        light: exitLight,
      },
      dustPoints,
      dustMat,
      dustBasePositions,
      mistPoints: abyssMistPoints,
      mistMat: abyssMistMat,
      mistBasePositions: abyssMistBase,
      abyssTopRibbon,
      abyssBottomRibbon,
      dispose: () => {
        for (const d of disposables) d.dispose();
      },
    };
  }

  // Configure rock textures with trilinear mipmapping & maximum anisotropic filtering for razor-sharp oblique rock relief
  const aniso = Math.max(1, Math.min(16, maxAnisotropy));
  const configureTex = (tex: THREE.Texture, rx: number, ry: number, isColor: boolean): THREE.Texture => {
    const cloned = tex.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.repeat.set(rx, ry);
    cloned.anisotropy = aniso;
    cloned.generateMipmaps = true;
    cloned.minFilter = THREE.LinearMipmapLinearFilter;
    cloned.magFilter = THREE.LinearFilter;
    cloned.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    cloned.needsUpdate = true;
    disposables.push(cloned);
    return cloned;
  };

  // 1. Primary PBR Rock Material (Extruded walls, ceiling, floor with wet-stone micro-detail)
  const wallColor = configureTex(textures.colorMap, 0.28, 0.28, true);
  const wallNormal = configureTex(textures.normalMap, 0.28, 0.28, false);
  const wallRough = configureTex(textures.roughnessMap, 0.28, 0.28, false);

  const wallMat = trackMat(
    applySonarShader(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x2a4454),
        map: wallColor,
        normalMap: wallNormal,
        normalScale: new THREE.Vector2(3.1, 3.1),
        roughnessMap: wallRough,
        roughness: 0.56,
        metalness: 0.26,
        envMapIntensity: 1.05,
      }),
      sonarUniforms,
      {
        emissiveBoost: 1.24,
        contourStrength: 0.44,
        ambientFloor: 0.004,
        rimStrength: 1.38,
        strataStrength: 1.28,
        specularStrength: 1.35,
      }
    )
  );

  // 2. Back Cavern Wall (high-resolution sculpted 3D displaced limestone backdrop)
  const caveW = cave.width * WORLD_SCALE;
  const caveH = cave.height * WORLD_SCALE;
  const backColor = configureTex(textures.colorMap, Math.max(6, caveW / 6.2), Math.max(5, caveH / 6.2), true);
  const backNormal = configureTex(textures.normalMap, Math.max(6, caveW / 6.2), Math.max(5, caveH / 6.2), false);
  const backRough = configureTex(textures.roughnessMap, Math.max(6, caveW / 6.2), Math.max(5, caveH / 6.2), false);

  const backWallMat = trackMat(
    applySonarShader(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x203442),
        map: backColor,
        normalMap: backNormal,
        normalScale: new THREE.Vector2(2.85, 2.85),
        roughnessMap: backRough,
        roughness: 0.66,
        metalness: 0.18,
        envMapIntensity: 0.82,
      }),
      sonarUniforms,
      {
        emissiveBoost: 0.94,
        contourStrength: 0.52,
        ambientFloor: 0.003,
        rimStrength: 0.78,
        strataStrength: 1.15,
        specularStrength: 1.05,
      }
    )
  );

  const backSegsX = Math.min(200, Math.max(72, Math.floor(caveW * 1.45)));
  const backSegsY = 56;
  const backGeo = trackGeo(new THREE.PlaneGeometry(caveW + 24, caveH + 20, backSegsX, backSegsY));
  const bPos = backGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const px = bPos.getX(i);
    const py = bPos.getY(i);
    const ridge1 = Math.sin(px * 0.22 + py * 0.14) * 1.45;
    const ridge2 = Math.cos(px * 0.53 - py * 0.41) * 0.72;
    const ridge3 = Math.sin(px * 1.18 + py * 0.94) * 0.34;
    const strataStep = Math.sin(py * 2.1 + Math.sin(px * 0.38) * 1.5) * 0.22;
    bPos.setZ(i, ridge1 + ridge2 + ridge3 + strataStep);
  }
  backGeo.computeVertexNormals();
  const backMesh = new THREE.Mesh(backGeo, backWallMat);
  backMesh.position.set(caveW * 0.5, -caveH * 0.5, -6.6);
  root.add(backMesh);

  // 3. Sculpted 3D Top Ceiling & Bottom Floor Overhangs (extruded along cave polylines)
  const buildExtrudedWall = (points: { x: number; y: number }[], outerEdgeY: number): THREE.Mesh => {
    const shape = new THREE.Shape();
    const firstX = caveToWorldX(points[0].x) - 10;
    const outerY = caveToWorldY(outerEdgeY);
    shape.moveTo(firstX, outerY);
    shape.lineTo(firstX, caveToWorldY(points[0].y));
    for (let i = 0; i < points.length; i++) {
      shape.lineTo(caveToWorldX(points[i].x), caveToWorldY(points[i].y));
    }
    const last = points[points.length - 1];
    shape.lineTo(caveToWorldX(last.x) + 10, caveToWorldY(last.y));
    shape.lineTo(caveToWorldX(last.x) + 10, outerY);
    shape.closePath();

    const geo = trackGeo(
      new THREE.ExtrudeGeometry(shape, {
        depth: 10.6,
        bevelEnabled: true,
        bevelThickness: 0.48,
        bevelSize: 0.24,
        bevelSegments: 5,
        curveSegments: 2,
      })
    );
    geo.translate(0, 0, -7.2);
    // Organic 3D limestone rock-ledge displacement on non-collision Z faces (z = 0 stays exact!)
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const depthWeight = Math.min(1, Math.abs(vz) / 2.8);
      const jitter =
        (Math.sin(vx * 1.25 + vz * 1.75) * 0.22 +
          Math.cos(vx * 2.7 - vz * 2.1) * 0.1) *
        depthWeight;
      pos.setY(i, vy + jitter);
    }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, wallMat);
  };

  root.add(buildExtrudedWall(cave.topWall, -440));
  root.add(buildExtrudedWall(cave.bottomWall, cave.height + 440));

  // Left & right cavern end-cap walls
  const endCapGeo = trackGeo(new THREE.BoxGeometry(5.0, caveH + 26, 12.0, 2, 16, 4));
  const leftCap = new THREE.Mesh(endCapGeo, wallMat);
  leftCap.position.set(-2.5, -caveH * 0.5, -2.0);
  root.add(leftCap);

  const rightCap = new THREE.Mesh(endCapGeo, wallMat);
  rightCap.position.set(caveW + 2.5, -caveH * 0.5, -2.0);
  root.add(rightCap);

  // 4. Sculpted 3D Stalactites, Stalagmites & Pillars (matching exact collision polygons!)
  const stalactiteMat = trackMat(
    applySonarShader(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x36566a),
        map: wallColor,
        normalMap: wallNormal,
        normalScale: new THREE.Vector2(3.2, 3.2),
        roughnessMap: wallRough,
        roughness: 0.48,
        metalness: 0.28,
        envMapIntensity: 1.25,
      }),
      sonarUniforms,
      {
        emissiveBoost: 1.42,
        contourStrength: 0.48,
        ambientFloor: 0.006,
        rimStrength: 1.62,
        strataStrength: 1.45,
        specularStrength: 1.55,
      }
    )
  );

  for (const st of cave.stalactites) {
    if (st.vertices.length < 3) continue;
    const shape = new THREE.Shape();
    const cx = caveToWorldX(st.x);
    const cy = caveToWorldY(st.y);

    st.vertices.forEach((v, idx) => {
      const lx = caveToWorldX(v.x) - cx;
      const ly = caveToWorldY(v.y) - cy;
      if (idx === 0) shape.moveTo(lx, ly);
      else shape.lineTo(lx, ly);
    });
    shape.closePath();

    const geo = trackGeo(
      new THREE.ExtrudeGeometry(shape, {
        depth: 8.4,
        bevelEnabled: true,
        bevelThickness: 0.52,
        bevelSize: 0.2,
        bevelSegments: 5,
      })
    );
    geo.translate(0, 0, -5.8);

    // Sculpt faceted rocky taper toward the front (+Z) while preserving exact z = 0 collision cross-section
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      if (vz > 0.55) {
        const t = Math.min(1, (vz - 0.55) / 2.65);
        const taper = 1.0 - t * 0.58;
        const facetNoise = Math.sin(vx * 3.1 + vy * 2.7 + vz * 2.2) * 0.06 * t;
        pos.setX(i, vx * taper + facetNoise);
        pos.setY(i, vy * taper - facetNoise);
      } else if (vz < -1.2) {
        const t = Math.min(1, (-1.2 - vz) / 4.8);
        const flare = 1.0 + t * 0.14;
        pos.setX(i, vx * flare);
        pos.setY(i, vy * flare);
      }
    }
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, stalactiteMat);
    mesh.position.set(cx, cy, 0);
    root.add(mesh);
  }

  // 5. Decorative background 3D rock spires for deep parallax (purely visual at z = -4.5..-6.0)
  const bgSpireGeo = trackGeo(new THREE.ConeGeometry(1.4, 5.4, 14, 5));
  const spirePos = bgSpireGeo.attributes.position;
  for (let i = 0; i < spirePos.count; i++) {
    const sx = spirePos.getX(i);
    const sy = spirePos.getY(i);
    const sz = spirePos.getZ(i);
    const crag = 1.0 + Math.sin(sy * 2.2 + Math.atan2(sz, sx) * 3.0) * 0.12;
    spirePos.setX(i, sx * crag);
    spirePos.setZ(i, sz * crag);
  }
  bgSpireGeo.computeVertexNormals();

  const spireCount = Math.min(48, Math.floor(caveW / 3.4));
  for (let i = 0; i < spireCount; i++) {
    const frac = (i + 0.3 + rng() * 0.4) / spireCount;
    const wx = frac * caveW;
    const isTop = i % 2 === 0;
    const wall = isTop ? cave.topWall : cave.bottomWall;
    const idx = Math.min(wall.length - 1, Math.floor(frac * (wall.length - 1)));
    const wy = isTop
      ? caveToWorldY(wall[idx].y) + 0.5
      : caveToWorldY(wall[idx].y) - 0.5;
    const spire = new THREE.Mesh(bgSpireGeo, backWallMat);
    const sc = 0.72 + rng() * 1.15;
    spire.scale.set(sc * 0.85, sc, sc * 0.85);
    spire.position.set(wx, wy, -4.6 - rng() * 1.4);
    spire.rotation.z = isTop ? Math.PI : 0;
    spire.rotation.y = rng() * Math.PI * 2;
    root.add(spire);
  }

  // 6. Moving 3D Obstacles (Crystalline Boulders & Swinging Pendulums)
  const movingMat = trackMat(
    applySonarShader(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x6e98b0),
        map: wallColor,
        normalMap: wallNormal,
        normalScale: new THREE.Vector2(2.3, 2.3),
        roughness: 0.42,
        metalness: 0.34,
        envMapIntensity: 1.25,
      }),
      sonarUniforms,
      {
        emissiveBoost: 1.42,
        contourStrength: 0.35,
        ambientFloor: 0.02,
        rimStrength: 1.42,
        strataStrength: 1.25,
        specularStrength: 1.42,
      }
    )
  );

  const crystalAccentMat = trackMat(
    applySonarShader(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x52fff4),
        emissive: new THREE.Color(0x008b7d),
        emissiveIntensity: 0.7,
        roughness: 0.14,
        metalness: 0.42,
        envMapIntensity: 1.6,
        flatShading: true,
      }),
      sonarUniforms,
      {
        emissiveBoost: 1.8,
        contourStrength: 0.18,
        ambientFloor: 0.04,
        rimStrength: 1.55,
        strataStrength: 0.3,
        specularStrength: 1.6,
      }
    )
  );

  const tetherMat = trackMat(
    applySonarShader(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x88d4dc),
        roughness: 0.32,
        metalness: 0.72,
        envMapIntensity: 1.3,
      }),
      sonarUniforms,
      {
        emissiveBoost: 1.2,
        contourStrength: 0.1,
        ambientFloor: 0.02,
        rimStrength: 1.0,
        strataStrength: 0.2,
        specularStrength: 1.2,
      }
    )
  );

  const movingRigs: MovingObstacleRig[] = [];
  const shardGeo = trackGeo(new THREE.OctahedronGeometry(0.45, 0));

  for (const obs of cave.movingObstacles) {
    const rW = obs.radius * WORLD_SCALE;
    const bodyGroup = new THREE.Group();

    // Higher-definition faceted 3D boulder/pendulum core
    const rockGeo = trackGeo(new THREE.IcosahedronGeometry(rW, 2));
    const rPos = rockGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const vx = rPos.getX(i);
      const vy = rPos.getY(i);
      const vz = rPos.getZ(i);
      const hash =
        Math.sin(vx * 7.3 + vy * 11.1 + vz * 5.7 + obs.id) * 0.13 +
        Math.cos(vx * 14.5 - vy * 8.3 + vz * 12.1) * 0.045;
      const scale = 1.0 + hash;
      rPos.setXYZ(i, vx * scale, vy * scale, vz * scale);
    }
    rockGeo.computeVertexNormals();
    const rockMesh = new THREE.Mesh(rockGeo, movingMat);
    bodyGroup.add(rockMesh);

    // Embedded crystal spikes for dramatic 3D silhouette & specular glint
    for (let k = 0; k < 6; k++) {
      const phi = (k / 6) * Math.PI * 2 + obs.id;
      const theta = 0.65 + (k % 2) * 1.15;
      const shard = new THREE.Mesh(shardGeo, crystalAccentMat);
      shard.scale.set(rW * 0.38, rW * 0.92, rW * 0.38);
      const dir = new THREE.Vector3(
        Math.sin(theta) * Math.cos(phi),
        Math.cos(theta),
        Math.sin(theta) * Math.sin(phi)
      );
      shard.position.copy(dir).multiplyScalar(rW * 0.84);
      shard.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      bodyGroup.add(shard);
    }

    bodyGroup.position.set(caveToWorldX(obs.x), caveToWorldY(obs.y), 0);
    root.add(bodyGroup);

    let tetherMesh: THREE.Mesh | undefined;
    if (obs.kind === 'pendulum') {
      const armW = obs.armLength * WORLD_SCALE;
      const rodGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.075, armW, 16));
      tetherMesh = new THREE.Mesh(rodGeo, tetherMat);
      root.add(tetherMesh);

      // Anchor socket
      const anchorGeo = trackGeo(new THREE.SphereGeometry(0.28, 20, 16));
      const anchor = new THREE.Mesh(anchorGeo, crystalAccentMat);
      anchor.position.set(caveToWorldX(obs.ax), caveToWorldY(obs.ay), 0);
      root.add(anchor);
    } else {
      // Subtle 3D guide track rail for drifting boulders
      const ax = caveToWorldX(obs.ax);
      const ay = caveToWorldY(obs.ay);
      const bx = caveToWorldX(obs.bx);
      const by = caveToWorldY(obs.by);
      const len = Math.hypot(bx - ax, by - ay);
      if (len > 0.1) {
        const railGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, len, 12));
        const rail = new THREE.Mesh(railGeo, tetherMat);
        rail.position.set((ax + bx) * 0.5, (ay + by) * 0.5, -0.6);
        rail.rotation.z = Math.atan2(by - ay, bx - ax) - Math.PI * 0.5;
        root.add(rail);
      }
    }

    movingRigs.push({
      obs,
      bodyGroup,
      tetherMesh,
      spinAxis: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(),
    });
  }

  // 7. 3D Swirling Bioluminescent Exit Portal (high-segment specular rings + custom volumetric vortex core)
  const exitGroup = new THREE.Group();
  const exitR = cave.exitRadius * WORLD_SCALE;
  exitGroup.position.set(caveToWorldX(cave.exit.x), caveToWorldY(cave.exit.y), 0);

  const portalRingMat1 = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5bffb0,
      emissive: 0x2cff9c,
      emissiveIntensity: 1.75,
      roughness: 0.10,
      metalness: 0.58,
      envMapIntensity: 1.9,
    })
  );
  const portalRingMat2 = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x00f5d4,
      emissive: 0x00f5d4,
      emissiveIntensity: 1.5,
      roughness: 0.12,
      metalness: 0.52,
      envMapIntensity: 1.8,
    })
  );
  const vortexMat = trackMat(createExitVortexMaterial(sonarUniforms.uTime));

  const ringOuter = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(exitR * 1.06, 0.11, 24, 80)), portalRingMat1);
  const ringMid = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(exitR * 0.78, 0.08, 20, 72)), portalRingMat2);
  const ringInner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(exitR * 0.5, 0.06, 18, 64)), portalRingMat1);
  const coreDisc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(exitR * 1.02, 64)), vortexMat);

  exitGroup.add(ringOuter, ringMid, ringInner, coreDisc);

  const exitLight = new THREE.PointLight(0x5bffb0, 12, 24, 1.8);
  exitLight.position.set(0, 0, 1.8);
  exitGroup.add(exitLight);
  root.add(exitGroup);

  // 8. 3D Sonar-Reactive Floating Cave Dust Motes (sparkle in parallax depth as sonar waves sweep past)
  const dustCount = 520;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustBasePositions = new Float32Array(dustCount * 3);
  const dustSizes = new Float32Array(dustCount);
  const dustPhases = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const dx = rng() * caveW;
    const dy = -rng() * caveH;
    const dz = -5.8 + rng() * 11.2;
    dustPositions[i * 3] = dx;
    dustPositions[i * 3 + 1] = dy;
    dustPositions[i * 3 + 2] = dz;
    dustBasePositions[i * 3] = dx;
    dustBasePositions[i * 3 + 1] = dy;
    dustBasePositions[i * 3 + 2] = dz;
    dustSizes[i] = 0.18 + rng() * 0.34;
    dustPhases[i] = rng() * Math.PI * 2;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizes, 1));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhases, 1));

  const dustMat = trackMat(createSonarDustMaterial(sonarUniforms));
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.renderOrder = 4;
  root.add(dustPoints);

  // 9. Subtle Volumetric-Style Cavern Mist Wisps (soft parallax depth haze reacting to sonar & proximity light)
  const mistCount = Math.min(72, Math.max(36, Math.floor(caveW * 0.55)));
  const mistPositions = new Float32Array(mistCount * 3);
  const mistBasePositions = new Float32Array(mistCount * 3);
  const mistSizes = new Float32Array(mistCount);
  const mistPhases = new Float32Array(mistCount);
  for (let i = 0; i < mistCount; i++) {
    const mx = rng() * caveW;
    const my = -rng() * caveH;
    const mz = -5.2 + rng() * 7.6;
    mistPositions[i * 3] = mx;
    mistPositions[i * 3 + 1] = my;
    mistPositions[i * 3 + 2] = mz;
    mistBasePositions[i * 3] = mx;
    mistBasePositions[i * 3 + 1] = my;
    mistBasePositions[i * 3 + 2] = mz;
    mistSizes[i] = 6.2 + rng() * 7.8;
    mistPhases[i] = rng() * Math.PI * 2;
  }
  const mistGeo = trackGeo(new THREE.BufferGeometry());
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3));
  mistGeo.setAttribute('aSize', new THREE.BufferAttribute(mistSizes, 1));
  mistGeo.setAttribute('aPhase', new THREE.BufferAttribute(mistPhases, 1));

  const mistMat = trackMat(createSonarMistMaterial(sonarUniforms));
  const mistPoints = new THREE.Points(mistGeo, mistMat);
  mistPoints.renderOrder = 3;
  root.add(mistPoints);

  return {
    root,
    movingRigs,
    exitPortal: {
      group: exitGroup,
      ringOuter,
      ringMid,
      ringInner,
      coreDisc,
      vortexMat,
      light: exitLight,
    },
    dustPoints,
    dustMat,
    dustBasePositions,
    mistPoints,
    mistMat,
    mistBasePositions,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
