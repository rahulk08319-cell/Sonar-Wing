import {
  AncientRelic,
  BossBat,
  CaveData,
  Crystal,
  EchoNote,
  Moth,
  MovingObstacle,
  Owl,
  PuzzleDoor,
  Segment,
  SideTunnel,
  Stalactite,
  Vec2,
} from './types';
import { dateToSeed } from './platform';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildRockPolygon(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rng: () => number
): { vertices: Vec2[]; segments: Segment[] } {
  const vertices: Vec2[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const r = radius * (0.74 + rng() * 0.36);
    vertices.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    });
  }
  const segments: Segment[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
  return { vertices, segments };
}

export function updateMovingObstacles(cave: CaveData, time: number, dt: number): void {
  for (const obs of cave.movingObstacles) {
    const prevX = obs.x;
    const prevY = obs.y;
    if (obs.kind === 'boulder') {
      const t = 0.5 + 0.5 * Math.sin(time * obs.speed + obs.phase);
      obs.x = obs.ax + (obs.bx - obs.ax) * t;
      obs.y = obs.ay + (obs.by - obs.ay) * t;
    } else {
      const ang = obs.baseAngle + Math.sin(time * obs.speed + obs.phase) * obs.swingAngle;
      obs.x = obs.ax + Math.cos(ang) * obs.armLength;
      obs.y = obs.ay + Math.sin(ang) * obs.armLength;
    }
    if (dt > 0.0001) {
      obs.vx = (obs.x - prevX) / dt;
      obs.vy = (obs.y - prevY) / dt;
    }
  }
}

export function generateCave(
  levelIndex: number,
  isDaily: boolean,
  dailyDate: string
): CaveData {
  const effectiveLevel = isDaily ? 3 : Math.max(1, levelIndex);
  const hasBossChamber = effectiveLevel >= 3;
  const seed = isDaily
    ? dateToSeed(`sonar-wing-${dailyDate}`)
    : ((effectiveLevel * 2654435761) ^ 0x51a7f3) >>> 0;
  const rng = mulberry32(seed);

  const width = isDaily
    ? 2450
    : Math.min(3400, 1750 + (effectiveLevel - 1) * 320);
  const height = 1160;
  const stepX = 70;
  const numCols = Math.ceil(width / stepX) + 1;

  // Centerline wave parameters scale with difficulty
  const amp1 = Math.min(240, 115 + effectiveLevel * 24);
  const amp2 = Math.min(130, 45 + effectiveLevel * 16);
  const freq1 = 0.0022 + effectiveLevel * 0.00028 + rng() * 0.0006;
  const freq2 = 0.0052 + effectiveLevel * 0.0005 + rng() * 0.0009;
  const phase1 = rng() * Math.PI * 2;
  const phase2 = rng() * Math.PI * 2;

  const baseHalfWidth = Math.max(158, 225 - effectiveLevel * 10);

  const centerline: Vec2[] = [];
  const mainTopWall: Vec2[] = [];
  const mainBottomWall: Vec2[] = [];

  const getCenterY = (x: number): number => {
    const normX = x / width;
    // Ease in/out near start and exit so chambers are clean
    const env = Math.sin(Math.min(1, Math.max(0, normX)) * Math.PI);
    const yOff =
      (Math.sin(x * freq1 + phase1) * amp1 +
        Math.sin(x * freq2 + phase2) * amp2) *
      (0.35 + 0.65 * env);
    return Math.max(300, Math.min(height - 300, height * 0.5 + yOff));
  };

  const bossChamberX = width * 0.66;
  const bossChamberY = getCenterY(bossChamberX);

  for (let i = 0; i < numCols; i++) {
    const x = Math.min(width, i * stepX);
    const cy = getCenterY(x);
    centerline.push({ x, y: cy });

    const normX = x / width;
    const endChamberBoost =
      normX < 0.1 || normX > 0.9 ? 45 : 0;
    // Carve a wide echoing cathedral chamber around the deep-cavern boss nest
    const bossDistNorm = Math.abs(x - bossChamberX) / 280;
    const bossChamberBoost =
      hasBossChamber && bossDistNorm < 1.0 ? Math.cos(bossDistNorm * Math.PI * 0.5) * 95 : 0;
    const pinch =
      Math.sin(x * 0.0075 + phase2) * (18 + Math.min(22, effectiveLevel * 4));
    const halfH = Math.max(128, baseHalfWidth + endChamberBoost + bossChamberBoost + pinch);

    const jagTop = (rng() - 0.5) * 38;
    const jagBot = (rng() - 0.5) * 38;

    mainTopWall.push({
      x,
      y: Math.max(92, cy - halfH + jagTop),
    });
    mainBottomWall.push({
      x,
      y: Math.min(height - 92, cy + halfH + jagBot),
    });
  }

  let nextId = 1;

  // Carve Hidden Side Tunnels / Alcoves branching off the main cave path
  const sideTunnels: SideTunnel[] = [];
  const numTunnels = isDaily ? 3 : Math.min(5, 2 + Math.floor((effectiveLevel + 1) * 0.6));
  const topCarves = new Map<number, Vec2[]>();
  const bottomCarves = new Map<number, Vec2[]>();
  const usedCols = new Set<number>();

  for (let i = 0; i < numTunnels; i++) {
    const frac = (i + 0.55) / (numTunnels + 0.25);
    const targetX = 360 + frac * (width - 700) + (rng() - 0.5) * 60;
    const colStart = Math.max(4, Math.min(numCols - 6, Math.round(targetX / stepX)));
    if (
      usedCols.has(colStart - 1) ||
      usedCols.has(colStart) ||
      usedCols.has(colStart + 1) ||
      usedCols.has(colStart + 2) ||
      usedCols.has(colStart + 3)
    ) {
      continue;
    }

    const colEnd = colStart + 2; // spans 140px along main wall
    const topSpace = Math.min(mainTopWall[colStart].y, mainTopWall[colEnd].y) - 24;
    const botSpace = height - 24 - Math.max(mainBottomWall[colStart].y, mainBottomWall[colEnd].y);

    let side: 'top' | 'bottom';
    if (topSpace >= 150 && botSpace >= 150) {
      side = i % 2 === 0 ? 'top' : 'bottom';
    } else if (topSpace >= botSpace) {
      side = 'top';
    } else {
      side = 'bottom';
    }

    const availDepth = side === 'top' ? topSpace : botSpace;
    if (availDepth < 115) continue;

    usedCols.add(colStart);
    usedCols.add(colStart + 1);
    usedCols.add(colEnd);

    const wall = side === 'top' ? mainTopWall : mainBottomWall;
    const dir = side === 'top' ? -1 : 1;
    const x0 = wall[colStart].x;
    const x1 = wall[colEnd].x;
    const xMid = (x0 + x1) * 0.5;
    const baseY0 = wall[colStart].y;
    const baseY1 = wall[colEnd].y;
    const baseYMid = (baseY0 + baseY1) * 0.5;

    const depth = Math.min(availDepth - 14, 138 + rng() * 44);
    const neckDepth = Math.min(depth * 0.36, 48);
    // Recessed grotto shape: narrows gently at entrance mouth, then opens into a hidden alcove
    const carvePts: Vec2[] = [
      { x: x0, y: baseY0 },
      { x: x0 + 24, y: baseY0 + dir * neckDepth },
      { x: x0 + 2, y: baseYMid + dir * (depth * 0.86) },
      { x: xMid + (rng() - 0.5) * 18, y: baseYMid + dir * (depth + 12) },
      { x: x1 - 2, y: baseYMid + dir * (depth * 0.86) },
      { x: x1 - 24, y: baseY1 + dir * neckDepth },
      { x: x1, y: baseY1 },
    ];

    if (side === 'top') {
      topCarves.set(colStart, carvePts);
    } else {
      bottomCarves.set(colStart, carvePts);
    }

    sideTunnels.push({
      id: nextId++,
      side,
      mouthX: xMid,
      mouthY: baseYMid,
      innerX: xMid,
      innerY: baseYMid + dir * (depth * 0.66),
      depth,
    });
  }

  // Splice carved side tunnels cleanly into topWall and bottomWall polylines
  const spliceWall = (base: Vec2[], carves: Map<number, Vec2[]>): Vec2[] => {
    const out: Vec2[] = [];
    for (let i = 0; i < base.length; i++) {
      const carved = carves.get(i);
      if (carved) {
        for (const pt of carved) out.push(pt);
        i += 2; // skip colStart+1 and colStart+2 since carved replaces [colStart..colStart+2]
      } else {
        out.push(base[i]);
      }
    }
    return out;
  };

  const topWall = spliceWall(mainTopWall, topCarves);
  const bottomWall = spliceWall(mainBottomWall, bottomCarves);

  // Build wall segments (top polyline, bottom polyline, left cap, right cap)
  const wallSegments: Segment[] = [];
  for (let i = 0; i < topWall.length - 1; i++) {
    wallSegments.push({
      x1: topWall[i].x,
      y1: topWall[i].y,
      x2: topWall[i + 1].x,
      y2: topWall[i + 1].y,
    });
  }
  for (let i = 0; i < bottomWall.length - 1; i++) {
    wallSegments.push({
      x1: bottomWall[i].x,
      y1: bottomWall[i].y,
      x2: bottomWall[i + 1].x,
      y2: bottomWall[i + 1].y,
    });
  }
  // Left & right end caps
  wallSegments.push({
    x1: topWall[0].x,
    y1: topWall[0].y,
    x2: bottomWall[0].x,
    y2: bottomWall[0].y,
  });
  const lastTopIdx = topWall.length - 1;
  const lastBotIdx = bottomWall.length - 1;
  wallSegments.push({
    x1: topWall[lastTopIdx].x,
    y1: topWall[lastTopIdx].y,
    x2: bottomWall[lastBotIdx].x,
    y2: bottomWall[lastBotIdx].y,
  });

  const start: Vec2 = { x: 135, y: getCenterY(135) };
  const exit: Vec2 = { x: width - 135, y: getCenterY(width - 135) };
  const exitRadius = 46;

  // Helper to get main corridor wall bounds at X (uses uncarved main walls so hazards stay on main path)
  const getBoundsAtX = (x: number): { top: number; bottom: number } => {
    const idx = Math.max(0, Math.min(mainTopWall.length - 2, Math.floor(x / stepX)));
    const t = Math.max(0, Math.min(1, (x - mainTopWall[idx].x) / stepX));
    const top = mainTopWall[idx].y + (mainTopWall[idx + 1].y - mainTopWall[idx].y) * t;
    const bottom = mainBottomWall[idx].y + (mainBottomWall[idx + 1].y - mainBottomWall[idx].y) * t;
    return { top, bottom };
  };

  // Stalactites & rock pillars
  const stalactites: Stalactite[] = [];
  const numStalactites = isDaily
    ? 11
    : Math.min(18, 6 + effectiveLevel * 2);

  for (let i = 0; i < numStalactites; i++) {
    const frac = (i + 0.65) / (numStalactites + 0.5);
    const sx = 300 + frac * (width - 580) + (rng() - 0.5) * 70;
    const bounds = getBoundsAtX(sx);
    const span = bounds.bottom - bounds.top;
    if (span < 210) continue;

    // Alternate ceiling/floor stalactites with occasional central rock pillar
    const roll = rng();
    let sy: number;
    let radius: number;
    if (roll < 0.42) {
      radius = 28 + rng() * 20;
      sy = bounds.top + radius * 0.55;
    } else if (roll < 0.84) {
      radius = 28 + rng() * 20;
      sy = bounds.bottom - radius * 0.55;
    } else {
      radius = 24 + rng() * 14;
      sy = (bounds.top + bounds.bottom) * 0.5 + (rng() - 0.5) * (span * 0.22);
    }

    // Ensure clearance from start/exit, boss chamber, side tunnel mouths, and other stalactites
    if (Math.hypot(sx - start.x, sy - start.y) < 220) continue;
    if (Math.hypot(sx - exit.x, sy - exit.y) < 190) continue;
    if (hasBossChamber && Math.hypot(sx - bossChamberX, sy - bossChamberY) < 210) continue;
    const blocksTunnel = sideTunnels.some(
      (tun) => Math.hypot(tun.mouthX - sx, tun.mouthY - sy) < radius + 95
    );
    if (blocksTunnel) continue;
    const tooClose = stalactites.some(
      (st) => Math.hypot(st.x - sx, st.y - sy) < st.radius + radius + 92
    );
    if (tooClose) continue;

    const poly = buildRockPolygon(sx, sy, radius, 7, rng);
    stalactites.push({
      id: nextId++,
      x: sx,
      y: sy,
      radius,
      vertices: poly.vertices,
      segments: poly.segments,
    });
  }

  // Moving obstacles (drifting cave boulders & swinging pendulums)
  const movingObstacles: MovingObstacle[] = [];
  const numMoving = isDaily
    ? 3
    : Math.min(6, effectiveLevel === 1 ? 1 : effectiveLevel);

  for (let i = 0; i < numMoving; i++) {
    const frac = (i + 0.7) / (numMoving + 0.4);
    const mx = 460 + frac * (width - 820) + (rng() - 0.5) * 60;
    if (hasBossChamber && Math.abs(mx - bossChamberX) < 220) continue;
    const bounds = getBoundsAtX(mx);
    const span = bounds.bottom - bounds.top;
    if (span < 250) continue;

    const kind: 'boulder' | 'pendulum' = i % 2 === 0 ? 'boulder' : 'pendulum';
    const radius = 25 + rng() * 9;

    if (kind === 'boulder') {
      const margin = radius + 48;
      const ay = bounds.top + margin;
      const by = bounds.bottom - margin;
      if (by - ay < 70) continue;
      movingObstacles.push({
        id: nextId++,
        kind: 'boulder',
        ax: mx,
        ay,
        bx: mx + (rng() - 0.5) * 45,
        by,
        armLength: 0,
        baseAngle: 0,
        swingAngle: 0,
        speed: 0.85 + rng() * 0.55 + Math.min(0.4, effectiveLevel * 0.06),
        phase: rng() * Math.PI * 2,
        radius,
        x: mx,
        y: (ay + by) * 0.5,
        vx: 0,
        vy: 0,
      });
    } else {
      const fromTop = rng() < 0.5;
      const anchorY = fromTop ? bounds.top + 8 : bounds.bottom - 8;
      const armLength = Math.min(170, span * 0.46);
      const baseAngle = fromTop ? Math.PI * 0.5 : -Math.PI * 0.5;
      movingObstacles.push({
        id: nextId++,
        kind: 'pendulum',
        ax: mx,
        ay: anchorY,
        bx: mx,
        by: anchorY,
        armLength,
        baseAngle,
        swingAngle: 0.65 + rng() * 0.35,
        speed: 1.05 + rng() * 0.45 + Math.min(0.35, effectiveLevel * 0.05),
        phase: rng() * Math.PI * 2,
        radius,
        x: mx,
        y: anchorY + Math.sin(baseAngle) * armLength,
        vx: 0,
        vy: 0,
      });
    }
  }

  // Sleeping Owls (wake on loud pulses and hunt toward loudest pulse position!)
  const owls: Owl[] = [];
  const numOwls = isDaily
    ? 2
    : Math.min(4, effectiveLevel === 1 ? 1 : Math.floor((effectiveLevel + 1) / 2) + 1);

  for (let i = 0; i < numOwls; i++) {
    const frac = (i + 0.65) / (numOwls + 0.35);
    const ox = 560 + frac * (width - 960) + (rng() - 0.5) * 90;
    if (hasBossChamber && Math.abs(ox - bossChamberX) < 210) continue;
    const bounds = getBoundsAtX(ox);
    const perchTop = i % 2 === 0;
    const oy = perchTop ? bounds.top + 56 : bounds.bottom - 56;

    // Avoid overlapping stalactites
    const blocked = stalactites.some(
      (st) => Math.hypot(st.x - ox, st.y - oy) < st.radius + 48
    );
    const finalY = blocked ? (bounds.top + bounds.bottom) * 0.5 : oy;

    owls.push({
      id: nextId++,
      homeX: ox,
      homeY: finalY,
      x: ox,
      y: finalY,
      vx: 0,
      vy: 0,
      angle: Math.PI,
      radius: 22,
      state: 'sleeping',
      wakeThreshold: 0.62, // Quick pulses (~0.35) are safe; loud charged pulses (>=0.62) wake owls!
      targetX: ox,
      targetY: finalY,
      loudestHeard: 0,
      alertTimer: 0,
      echoTimer: 0,
    });
  }

  // Glowing Moths
  const moths: Moth[] = [];
  const numMoths = isDaily ? 4 : Math.min(7, 3 + effectiveLevel);
  for (let i = 0; i < numMoths; i++) {
    const frac = (i + 0.55) / (numMoths + 0.35);
    let mx = 340 + frac * (width - 620) + (rng() - 0.5) * 80;
    if (hasBossChamber && Math.abs(mx - bossChamberX) < 165) {
      mx = mx < bossChamberX ? bossChamberX - 185 : bossChamberX + 185;
    }
    const bounds = getBoundsAtX(mx);
    const span = bounds.bottom - bounds.top;
    // Place moths slightly off-center (rewarding exploration & echo-sounding)
    const offsetSign = i % 2 === 0 ? -1 : 1;
    let my = (bounds.top + bounds.bottom) * 0.5 + offsetSign * span * (0.16 + rng() * 0.14);

    // Push out of stalactites if overlapping
    for (const st of stalactites) {
      const d = Math.hypot(mx - st.x, my - st.y);
      if (d < st.radius + 42) {
        const ang = Math.atan2(my - st.y, mx - st.x) || 0;
        mx = st.x + Math.cos(ang) * (st.radius + 46);
        my = st.y + Math.sin(ang) * (st.radius + 46);
      }
    }
    const clampedBounds = getBoundsAtX(mx);
    my = Math.max(clampedBounds.top + 48, Math.min(clampedBounds.bottom - 48, my));

    moths.push({
      id: nextId++,
      baseX: mx,
      baseY: my,
      x: mx,
      y: my,
      phase: rng() * Math.PI * 2,
      collected: false,
      echoTimer: 0,
    });
  }

  // Giant Ancient Echoing Boss Bat guarding a deep-cavern moth nest (Cave 3+ & Daily Cave)
  const bossBats: BossBat[] = [];
  if (hasBossChamber) {
    const bossId = nextId++;
    const bossBounds = getBoundsAtX(bossChamberX);
    const bossY = (bossBounds.top + bossBounds.bottom) * 0.5;
    const waveInterval = Math.max(2.35, 3.25 - (effectiveLevel - 3) * 0.18);

    bossBats.push({
      id: bossId,
      homeX: bossChamberX,
      homeY: bossY,
      x: bossChamberX,
      y: bossY,
      vx: 0,
      vy: 0,
      angle: Math.PI,
      radius: 44,
      state: 'dormant',
      phase: rng() * Math.PI * 2,
      waveCooldown: 1.4,
      waveInterval,
      telegraphTimer: 0,
      vulnerableGraceTimer: 0,
      stunTimer: 0,
      stunCount: 0,
      maxStunsToPacify: 2,
      echoTimer: 0,
      wingBeatTimer: 0.4,
      nestCleared: false,
    });

    // Cluster of 3 glowing nest moths guarded closely by the ancient boss bat
    const nestOffsets: Vec2[] = [
      { x: -72, y: -88 },
      { x: 64, y: -74 },
      { x: 18, y: 94 },
    ];
    for (const off of nestOffsets) {
      const nmx = bossChamberX + off.x;
      const nb = getBoundsAtX(nmx);
      const nmy = Math.max(nb.top + 54, Math.min(nb.bottom - 54, bossY + off.y));
      moths.push({
        id: nextId++,
        baseX: nmx,
        baseY: nmy,
        x: nmx,
        y: nmy,
        phase: rng() * Math.PI * 2,
        collected: false,
        echoTimer: 0,
        isBossNest: true,
        bossId,
      });
    }
  }

  // Hidden Ancient Relics tucked into deep cavern side alcoves (Cave 3+ & Daily Cave)
  const relics: AncientRelic[] = [];
  const relicTunnelIds = new Set<number>();
  if (effectiveLevel >= 3 && sideTunnels.length > 0) {
    const relicNames = [
      'ECHO IDOL',
      'SONIC CHALICE',
      'ABYSSAL SEAL',
      'SUNLESS CROWN',
      'RESONANT ANKH',
    ];
    // Sort tunnels deepest-first (highest X) and pick 1 (Cave 3-4 / Daily) or 2 (Cave 5+ when >=3 tunnels exist so puzzle doors always get a slot)
    const deepTunnels = [...sideTunnels].sort((a, b) => b.mouthX - a.mouthX);
    const desiredRelics = effectiveLevel >= 5 && deepTunnels.length >= 3 ? 2 : 1;

    for (let rIdx = 0; rIdx < Math.min(desiredRelics, deepTunnels.length); rIdx++) {
      const tun = deepTunnels[rIdx];
      relicTunnelIds.add(tun.id);
      const dir = tun.side === 'top' ? -1 : 1;
      // Tuck slightly deeper into the recessed alcove pocket so echolocation is needed to reveal it
      const relicY = tun.mouthY + dir * (tun.depth * 0.72);
      relics.push({
        id: nextId++,
        x: tun.innerX,
        y: relicY,
        phase: rng() * Math.PI * 2,
        collected: false,
        discovered: false,
        echoTimer: 0,
        relicName: relicNames[(effectiveLevel + rIdx + Math.floor(rng() * relicNames.length)) % relicNames.length],
        bonusScore: 500,
        pulsesRestored: 3,
      });
    }
  }

  // Ancient Echo Puzzle Doors guarding sealed alcoves with rare moth stashes (Cave 3+ & Daily Cave)
  const puzzleDoors: PuzzleDoor[] = [];
  const puzzleTunnelIds = new Set<number>();
  const crystals: Crystal[] = [];

  if (effectiveLevel >= 3 && sideTunnels.length > 0) {
    // Pick non-relic tunnels, preferring ones well clear of the boss chamber center
    const availableTunnels = sideTunnels
      .filter((t) => !relicTunnelIds.has(t.id))
      .sort((a, b) => {
        const aClear = Math.abs(a.mouthX - bossChamberX) > 170 ? 1 : 0;
        const bClear = Math.abs(b.mouthX - bossChamberX) > 170 ? 1 : 0;
        if (aClear !== bClear) return bClear - aClear;
        return b.mouthX - a.mouthX;
      });

    const desiredDoors = effectiveLevel >= 5 && availableTunnels.length >= 2 ? 2 : 1;
    const scaleConfigs: Array<{ id: import('./types').PuzzleScaleId; label: string }> = [
      { id: 'pentatonic_d', label: 'D PENTATONIC' },
      { id: 'harmonic_lydian', label: 'CELESTIAL LYDIAN' },
      { id: 'aeolian_e', label: 'E AEOLIAN' },
      { id: 'hirajoshi', label: 'CAVERN HIRAJOSHI' },
      { id: 'dorian_g', label: 'MYSTIC DORIAN' },
      { id: 'mixolydian_a', label: 'SOLAR MIXOLYDIAN' },
      { id: 'phrygian_f', label: 'ANCIENT PHRYGIAN' },
      { id: 'lydian_b', label: 'DREAMSCAPE LYDIAN' },
      { id: 'kumoi_c', label: 'SUNLESS KUMOI' },
      { id: 'whole_tone_ab', label: 'ABYSSAL WHOLE-TONE' },
    ];

    // Curated musical motif suites with distinct intervals & expressive rhythmic phrasing (beat multipliers)
    interface MelodicSuite {
      label: string;
      tempoSec: number;
      // 2-step call & response (4-note call -> 4-to-5 note harmonic answer)
      twoStep: [EchoNote[], EchoNote[]];
      twoStepRhythms: [number[], number[]];
      // 3-step grand cadence for deeper caverns & Daily Cave (3-note call -> 4-note answer -> 5-note climax)
      threeStep: [EchoNote[], EchoNote[], EchoNote[]];
      threeStepRhythms: [number[], number[], number[]];
    }

    const melodicSuites: MelodicSuite[] = [
      {
        label: 'ASCENDING ARPEGGIO',
        tempoSec: 0.30,
        twoStep: [
          [0, 1, 2, 3],
          [0, 2, 1, 2, 3],
        ],
        twoStepRhythms: [
          [0.9, 0.9, 0.9, 1.3],
          [0.85, 0.85, 0.75, 0.95, 1.4],
        ],
        threeStep: [
          [0, 1, 2],
          [0, 1, 2, 3],
          [1, 2, 3, 2, 3],
        ],
        threeStepRhythms: [
          [1.0, 0.9, 1.3],
          [0.85, 0.85, 0.85, 1.4],
          [0.8, 0.8, 1.15, 0.8, 1.45],
        ],
      },
      {
        label: 'DESCENDING CASCADE',
        tempoSec: 0.29,
        twoStep: [
          [3, 2, 1, 0],
          [3, 1, 2, 0, 3],
        ],
        twoStepRhythms: [
          [1.1, 0.85, 0.85, 1.3],
          [0.85, 0.85, 1.15, 0.85, 1.4],
        ],
        threeStep: [
          [3, 2, 1],
          [3, 2, 1, 0],
          [2, 1, 0, 2, 3],
        ],
        threeStepRhythms: [
          [1.0, 0.9, 1.25],
          [0.85, 0.85, 0.85, 1.35],
          [0.8, 0.8, 1.15, 0.85, 1.45],
        ],
      },
      {
        label: 'HARMONIC CALL & RESPONSE',
        tempoSec: 0.31,
        twoStep: [
          [0, 2, 1, 2],
          [1, 3, 2, 3, 1],
        ],
        twoStepRhythms: [
          [0.8, 1.25, 0.8, 1.25],
          [0.8, 1.2, 0.75, 0.85, 1.4],
        ],
        threeStep: [
          [0, 2, 1],
          [1, 3, 2, 3],
          [0, 2, 3, 1, 3],
        ],
        threeStepRhythms: [
          [0.85, 1.2, 1.2],
          [0.8, 1.2, 0.8, 1.3],
          [0.75, 0.85, 1.2, 0.8, 1.45],
        ],
      },
      {
        label: 'MIRROR ECHO',
        tempoSec: 0.30,
        twoStep: [
          [0, 2, 3, 1],
          [1, 3, 2, 0, 2],
        ],
        twoStepRhythms: [
          [0.9, 0.9, 1.2, 1.1],
          [0.85, 1.15, 0.85, 0.85, 1.35],
        ],
        threeStep: [
          [0, 3, 1],
          [1, 3, 0, 2],
          [0, 2, 3, 2, 0],
        ],
        threeStepRhythms: [
          [0.9, 1.25, 1.15],
          [0.85, 0.85, 1.15, 1.25],
          [0.8, 0.8, 1.2, 0.8, 1.4],
        ],
      },
      {
        label: 'CRYSTAL CADENCE',
        tempoSec: 0.28,
        twoStep: [
          [0, 1, 3, 2],
          [2, 3, 1, 2, 3],
        ],
        twoStepRhythms: [
          [0.8, 0.8, 1.3, 1.1],
          [0.75, 1.15, 0.8, 0.85, 1.45],
        ],
        threeStep: [
          [0, 1, 3],
          [1, 2, 0, 3],
          [0, 2, 1, 3, 2],
        ],
        threeStepRhythms: [
          [0.8, 0.85, 1.35],
          [0.8, 0.8, 1.15, 1.35],
          [0.75, 0.75, 1.15, 0.85, 1.45],
        ],
      },
      {
        label: 'SPIRAL MOTIF',
        tempoSec: 0.30,
        twoStep: [
          [1, 2, 0, 3],
          [2, 0, 1, 3, 2],
        ],
        twoStepRhythms: [
          [0.85, 0.85, 1.15, 1.25],
          [0.85, 0.85, 0.85, 1.15, 1.35],
        ],
        threeStep: [
          [1, 0, 2],
          [2, 1, 3, 0],
          [1, 2, 3, 1, 0],
        ],
        threeStepRhythms: [
          [0.9, 0.9, 1.3],
          [0.85, 0.85, 1.2, 1.2],
          [0.75, 0.8, 1.15, 0.85, 1.4],
        ],
      },
      {
        label: 'APEX FANFARE',
        tempoSec: 0.28,
        twoStep: [
          [0, 3, 2, 3],
          [0, 2, 3, 1, 3],
        ],
        twoStepRhythms: [
          [0.75, 1.25, 0.75, 1.35],
          [0.75, 0.85, 1.2, 0.8, 1.45],
        ],
        threeStep: [
          [0, 3, 2],
          [0, 2, 3, 2],
          [0, 1, 3, 2, 3],
        ],
        threeStepRhythms: [
          [0.8, 1.25, 1.2],
          [0.75, 0.85, 1.2, 1.25],
          [0.75, 0.75, 1.2, 0.8, 1.5],
        ],
      },
      {
        label: 'CAVERN LULLABY',
        tempoSec: 0.34,
        twoStep: [
          [2, 1, 0, 2],
          [2, 3, 1, 0, 2],
        ],
        twoStepRhythms: [
          [1.1, 0.9, 0.9, 1.35],
          [1.0, 0.85, 0.85, 1.0, 1.45],
        ],
        threeStep: [
          [2, 1, 0],
          [2, 3, 1, 2],
          [3, 2, 0, 1, 2],
        ],
        threeStepRhythms: [
          [1.1, 0.95, 1.35],
          [0.95, 1.15, 0.9, 1.3],
          [1.05, 0.85, 0.9, 0.9, 1.45],
        ],
      },
      {
        label: 'SYNCOPATED ARPEGGIO',
        tempoSec: 0.27,
        twoStep: [
          [0, 2, 3, 2],
          [0, 1, 3, 2, 3],
        ],
        twoStepRhythms: [
          [0.7, 1.3, 0.7, 1.35],
          [0.7, 0.7, 1.25, 0.75, 1.45],
        ],
        threeStep: [
          [0, 2, 3],
          [0, 3, 1, 2],
          [0, 2, 1, 3, 3],
        ],
        threeStepRhythms: [
          [0.7, 0.75, 1.4],
          [0.7, 1.25, 0.75, 1.35],
          [0.7, 0.75, 1.2, 0.75, 1.45],
        ],
      },
      {
        label: 'PENDULUM WALTZ',
        tempoSec: 0.32,
        twoStep: [
          [1, 3, 2, 0],
          [1, 2, 3, 1, 2],
        ],
        twoStepRhythms: [
          [1.2, 0.8, 0.8, 1.3],
          [1.15, 0.8, 0.8, 1.15, 1.35],
        ],
        threeStep: [
          [1, 3, 2],
          [0, 2, 1, 3],
          [1, 3, 2, 0, 3],
        ],
        threeStepRhythms: [
          [1.2, 0.8, 1.2],
          [1.15, 0.8, 0.8, 1.35],
          [1.15, 0.8, 0.8, 1.0, 1.4],
        ],
      },
      {
        label: 'CRYSTAL STACCATO',
        tempoSec: 0.26,
        twoStep: [
          [3, 1, 2, 3],
          [2, 0, 3, 1, 2],
        ],
        twoStepRhythms: [
          [0.75, 0.75, 1.15, 1.3],
          [0.75, 0.75, 1.1, 0.75, 1.4],
        ],
        threeStep: [
          [3, 1, 2],
          [2, 0, 3, 1],
          [3, 2, 0, 2, 3],
        ],
        threeStepRhythms: [
          [0.75, 0.75, 1.3],
          [0.75, 0.75, 1.15, 1.3],
          [0.7, 0.75, 1.15, 0.8, 1.45],
        ],
      },
      {
        label: 'ABYSSAL HYMN',
        tempoSec: 0.34,
        twoStep: [
          [0, 1, 0, 3],
          [0, 2, 1, 3, 2],
        ],
        twoStepRhythms: [
          [1.15, 0.9, 1.1, 1.4],
          [1.0, 1.15, 0.85, 1.1, 1.45],
        ],
        threeStep: [
          [0, 2, 0],
          [0, 1, 3, 2],
          [0, 2, 3, 1, 0],
        ],
        threeStepRhythms: [
          [1.15, 1.15, 1.3],
          [1.0, 0.9, 1.2, 1.35],
          [0.95, 0.95, 1.25, 0.9, 1.45],
        ],
      },
      {
        label: 'ECHO CANON',
        tempoSec: 0.29,
        twoStep: [
          [0, 1, 2, 1],
          [1, 2, 3, 2, 3],
        ],
        twoStepRhythms: [
          [0.8, 0.8, 1.15, 1.2],
          [0.8, 0.8, 1.1, 0.8, 1.4],
        ],
        threeStep: [
          [0, 1, 2],
          [1, 2, 3, 1],
          [2, 3, 1, 2, 3],
        ],
        threeStepRhythms: [
          [0.85, 0.85, 1.25],
          [0.8, 0.8, 1.15, 1.25],
          [0.75, 0.8, 1.1, 0.85, 1.45],
        ],
      },
      {
        label: 'TRIPLE CRESCENDO',
        tempoSec: 0.28,
        twoStep: [
          [0, 2, 1, 3],
          [0, 1, 2, 3, 2],
        ],
        twoStepRhythms: [
          [0.85, 0.85, 0.85, 1.35],
          [0.75, 0.75, 0.85, 1.2, 1.45],
        ],
        threeStep: [
          [0, 1, 3],
          [0, 2, 1, 3],
          [0, 1, 2, 3, 3],
        ],
        threeStepRhythms: [
          [0.9, 0.85, 1.3],
          [0.8, 0.8, 0.85, 1.35],
          [0.72, 0.72, 0.82, 1.15, 1.5],
        ],
      },
    ];

    for (let dIdx = 0; dIdx < Math.min(desiredDoors, availableTunnels.length); dIdx++) {
      const tun = availableTunnels[dIdx];
      puzzleTunnelIds.add(tun.id);
      const dir = tun.side === 'top' ? -1 : 1;
      const neckDepth = Math.min(tun.depth * 0.36, 48);
      const doorY = tun.mouthY + dir * (neckDepth * 0.78);
      const doorId = nextId++;

      const scaleCfg =
        scaleConfigs[(effectiveLevel + dIdx + Math.floor(rng() * scaleConfigs.length)) % scaleConfigs.length];

      const suite =
        melodicSuites[(effectiveLevel * 2 + dIdx + Math.floor(rng() * melodicSuites.length)) % melodicSuites.length];

      // Escalating rhythmic musical phrases:
      // Cave 3: 2-step rhythmic call & response (4-note call -> 4 or 5-note answer)
      // Daily Cave: 3-step grand cadence (3-note call -> 4-note answer -> 5-note climax)
      // Cave 4: 2-step full rhythmic suite (4-note -> 5-note)
      // Cave 5+: 3-step grand crescendo (3-note call -> 4-note response -> 5-note climax)
      let phrases: EchoNote[][];
      let phraseRhythms: number[][];
      if (effectiveLevel >= 5 || isDaily) {
        phrases = suite.threeStep.map((ph) => [...ph]);
        phraseRhythms = suite.threeStepRhythms.map((rh) => [...rh]);
      } else if (effectiveLevel >= 4) {
        phrases = suite.twoStep.map((ph) => [...ph]);
        phraseRhythms = suite.twoStepRhythms.map((rh) => [...rh]);
      } else {
        const p1 = [...suite.twoStep[0]];
        const r1 = [...suite.twoStepRhythms[0]];
        const useFull = rng() < 0.55;
        const p2 = useFull ? [...suite.twoStep[1]] : suite.twoStep[1].slice(0, 4);
        const r2 = useFull ? [...suite.twoStepRhythms[1]] : suite.twoStepRhythms[1].slice(0, 4);
        phrases = [p1, p2];
        phraseRhythms = [r1, r2];
      }

      puzzleDoors.push({
        id: doorId,
        tunnelId: tun.id,
        side: tun.side,
        x: tun.mouthX,
        y: doorY,
        width: 118,
        thickness: 20,
        scaleId: scaleCfg.id,
        scaleLabel: scaleCfg.label,
        motifLabel: suite.label,
        phrases,
        phraseRhythms,
        tempoSec: suite.tempoSec,
        phaseIndex: 0,
        sequence: [...phrases[0]],
        inputProgress: 0,
        state: 'locked',
        openProgress: 0,
        revealed: false,
        revealTimer: 0,
        echoTimer: 0,
        chimeActiveIndex: -1,
        chimeTimer: 0,
        pendingChimeDelay: 0,
        phaseFlashTimer: 0,
        errorFlashTimer: 0,
        matchFlashTimer: 0,
        lastMatchedIndex: -1,
      });

      // Spawn a rare moth stash (3-5 high-value glowing moths + 1 sonar energy crystal) tucked behind the sealed door
      const stashCount = effectiveLevel >= 5 ? 4 : 3;
      const stashCenterY = tun.mouthY + dir * (tun.depth * 0.72);
      const offsets: Vec2[] =
        stashCount === 4
          ? [
              { x: -34, y: -dir * 12 },
              { x: 34, y: -dir * 12 },
              { x: -20, y: dir * 18 },
              { x: 20, y: dir * 18 },
            ]
          : [
              { x: -32, y: -dir * 8 },
              { x: 32, y: -dir * 8 },
              { x: 0, y: dir * 18 },
            ];

      for (const off of offsets) {
        const smx = tun.innerX + off.x;
        const smy = stashCenterY + off.y;
        moths.push({
          id: nextId++,
          baseX: smx,
          baseY: smy,
          x: smx,
          y: smy,
          phase: rng() * Math.PI * 2,
          collected: false,
          echoTimer: 0,
          isRareStash: true,
          doorId,
        });
      }

      // Bonus sonar energy crystal nestled at the heart of the rare moth stash
      crystals.push({
        id: nextId++,
        x: tun.innerX,
        y: tun.mouthY + dir * (tun.depth * 0.58),
        phase: rng() * Math.PI * 2,
        collected: false,
        echoTimer: 0,
        pulsesRestored: 3,
        colorVariant: 'magenta',
        isInTunnel: true,
        doorId,
      });
    }
  }

  // Collectible Glowing Crystals (placed inside non-relic, non-puzzle side tunnels + 1 near an early alcove mouth)
  sideTunnels.forEach((tun, idx) => {
    if (relicTunnelIds.has(tun.id) || puzzleTunnelIds.has(tun.id)) return;
    crystals.push({
      id: nextId++,
      x: tun.innerX,
      y: tun.innerY,
      phase: rng() * Math.PI * 2,
      collected: false,
      echoTimer: 0,
      pulsesRestored: 2,
      colorVariant: idx % 2 === 0 ? 'cyan' : 'magenta',
      isInTunnel: true,
    });
  });

  // Also add one inviting crystal tucked near the first side tunnel entrance so players spot the shimmer early
  if (sideTunnels.length > 0) {
    const firstTun = sideTunnels[0];
    const entryDir = firstTun.side === 'top' ? 1 : -1;
    const cx = firstTun.mouthX - 75;
    const b = getBoundsAtX(cx);
    const cy = firstTun.side === 'top' ? b.top + 52 : b.bottom - 52;
    const clearOfStalactite = !stalactites.some(
      (st) => Math.hypot(st.x - cx, st.y - cy) < st.radius + 42
    );
    if (clearOfStalactite && cx > start.x + 170) {
      crystals.push({
        id: nextId++,
        x: cx,
        y: cy + entryDir * 4,
        phase: rng() * Math.PI * 2,
        collected: false,
        echoTimer: 0,
        pulsesRestored: 2,
        colorVariant: 'magenta',
        isInTunnel: false,
      });
    }
  }

  const pulseBudget = isDaily
    ? 12
    : Math.min(18, 10 + Math.floor(effectiveLevel * 1.4));

  const cave: CaveData = {
    seed,
    caveKey: isDaily ? `daily_${dailyDate}_${seed}` : `camp_${effectiveLevel}_${seed}`,
    levelIndex: effectiveLevel,
    isDaily,
    dailyDate,
    width,
    height,
    start,
    exit,
    exitRadius,
    pulseBudget,
    topWall,
    bottomWall,
    wallSegments,
    stalactites,
    movingObstacles,
    moths,
    owls,
    bossBats,
    crystals,
    relics,
    puzzleDoors,
    sideTunnels,
    centerline,
  };

  updateMovingObstacles(cave, 0, 0);
  return cave;
}

function hashBlueprintString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 4242;
}

function buildWallBlockPolygon(
  cx: number,
  cy: number,
  halfSize: number,
  rng: () => number
): { vertices: Vec2[]; segments: Segment[] } {
  const j = halfSize * 0.09;
  const vertices: Vec2[] = [
    { x: cx - halfSize + (rng() - 0.5) * j, y: cy - halfSize + (rng() - 0.5) * j },
    { x: cx + (rng() - 0.5) * j, y: cy - halfSize - rng() * j * 0.6 },
    { x: cx + halfSize + (rng() - 0.5) * j, y: cy - halfSize + (rng() - 0.5) * j },
    { x: cx + halfSize + rng() * j * 0.6, y: cy + (rng() - 0.5) * j },
    { x: cx + halfSize + (rng() - 0.5) * j, y: cy + halfSize + (rng() - 0.5) * j },
    { x: cx + (rng() - 0.5) * j, y: cy + halfSize + rng() * j * 0.6 },
    { x: cx - halfSize + (rng() - 0.5) * j, y: cy + halfSize + (rng() - 0.5) * j },
    { x: cx - halfSize - rng() * j * 0.6, y: cy + (rng() - 0.5) * j },
  ];
  const segments: Segment[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
  return { vertices, segments };
}

export function createStarterBlueprint(cols = 28, rows = 14): import('./types').CustomCaveBlueprint {
  const midRow = Math.floor(rows / 2);
  const walls: { col: number; row: number }[] = [];
  // Create a welcoming twisting corridor with a side alcove
  for (let c = 5; c <= 8; c++) walls.push({ col: c, row: 1 });
  for (let c = 11; c <= 14; c++) walls.push({ col: c, row: rows - 2 });
  for (let c = 18; c <= 21; c++) walls.push({ col: c, row: 2 });
  walls.push({ col: 13, row: 4 }, { col: 13, row: 5 });

  return {
    id: `custom_${Date.now().toString(36)}`,
    name: 'ECHO GROTTO',
    cols,
    rows,
    cellSize: 76,
    pulseBudget: 12,
    start: { col: 1, row: midRow },
    exit: { col: cols - 2, row: midRow },
    walls,
    stalactites: [
      { col: 7, row: midRow - 2 },
      { col: 9, row: midRow + 2 },
      { col: 16, row: midRow - 1 },
      { col: 20, row: midRow + 2 },
      { col: 23, row: midRow - 2 },
    ],
    moths: [
      { col: 8, row: midRow + 3 },
      { col: 14, row: 2 },
      { col: 18, row: midRow + 1 },
      { col: 22, row: midRow - 3 },
    ],
    crystals: [
      { col: 11, row: 2 },
      { col: 21, row: rows - 3 },
    ],
    owls: [{ col: 17, row: rows - 3 }],
    updatedAt: Date.now(),
  };
}

export function createRandomBlueprint(cols = 28, rows = 14): import('./types').CustomCaveBlueprint {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  const rng = mulberry32(seed);
  const midRow = Math.floor(rows / 2);
  const start = { col: 1, row: midRow };
  const exit = { col: cols - 2, row: Math.max(2, Math.min(rows - 3, midRow + Math.floor((rng() - 0.5) * 4))) };

  const occupied = new Set<string>([
    `${start.col},${start.row}`,
    `${start.col + 1},${start.row}`,
    `${exit.col},${exit.row}`,
    `${exit.col - 1},${exit.row}`,
  ]);

  const walls: { col: number; row: number }[] = [];
  const stalactites: { col: number; row: number }[] = [];
  const moths: { col: number; row: number }[] = [];
  const crystals: { col: number; row: number }[] = [];
  const owls: { col: number; row: number }[] = [];

  const isFree = (c: number, r: number) =>
    c >= 1 && c <= cols - 2 && r >= 1 && r <= rows - 2 && !occupied.has(`${c},${r}`);

  // Scatter rock wall outcrops along top/bottom
  for (let c = 3; c < cols - 3; c++) {
    if (rng() < 0.35) {
      const r = rng() < 0.5 ? 1 : rows - 2;
      if (isFree(c, r)) {
        walls.push({ col: c, row: r });
        occupied.add(`${c},${r}`);
      }
    }
  }

  // Place stalactites
  const numStal = Math.floor(cols * 0.42);
  for (let i = 0; i < numStal; i++) {
    const c = 3 + Math.floor(rng() * (cols - 6));
    const r = 2 + Math.floor(rng() * (rows - 4));
    if (isFree(c, r)) {
      stalactites.push({ col: c, row: r });
      occupied.add(`${c},${r}`);
    }
  }

  // Place 4-6 moths
  const numMoths = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < numMoths; i++) {
    const c = 4 + Math.floor(((i + 0.5) / numMoths) * (cols - 8));
    const r = 2 + Math.floor(rng() * (rows - 4));
    if (isFree(c, r)) {
      moths.push({ col: c, row: r });
      occupied.add(`${c},${r}`);
    }
  }

  // Place 2 crystals
  for (let i = 0; i < 2; i++) {
    const c = Math.floor(cols * (0.32 + i * 0.36));
    const r = i % 2 === 0 ? 2 : rows - 3;
    if (isFree(c, r)) {
      crystals.push({ col: c, row: r });
      occupied.add(`${c},${r}`);
    }
  }

  // Place 1-2 sleeping owls
  const numOwls = cols >= 26 ? 2 : 1;
  for (let i = 0; i < numOwls; i++) {
    const c = Math.floor(cols * (0.42 + i * 0.28));
    const r = i % 2 === 0 ? rows - 3 : 2;
    if (isFree(c, r)) {
      owls.push({ col: c, row: r });
      occupied.add(`${c},${r}`);
    }
  }

  const prefixes = ['ECHO', 'SHADOW', 'CRYSTAL', 'SONIC', 'VELVET', 'DEEP', 'ABYSSAL'];
  const nouns = ['GROTTO', 'CHASM', 'HOLLOW', 'SPIRE', 'LABYRINTH', 'VAULT', 'RIFT'];
  const name = `${prefixes[Math.floor(rng() * prefixes.length)]} ${nouns[Math.floor(rng() * nouns.length)]}`;

  return {
    id: `custom_${Date.now().toString(36)}`,
    name,
    cols,
    rows,
    cellSize: 76,
    pulseBudget: 12,
    start,
    exit,
    walls,
    stalactites,
    moths,
    crystals,
    owls,
    updatedAt: Date.now(),
  };
}

export function buildCustomCaveData(bp: import('./types').CustomCaveBlueprint): CaveData {
  const cell = bp.cellSize || 76;
  const padX = 80;
  const padY = 96;
  const width = bp.cols * cell + padX * 2;
  const height = bp.rows * cell + padY * 2;

  const signature = JSON.stringify({
    cols: bp.cols,
    rows: bp.rows,
    pulseBudget: bp.pulseBudget,
    start: bp.start,
    exit: bp.exit,
    walls: bp.walls,
    stalactites: bp.stalactites,
    moths: bp.moths,
    crystals: bp.crystals,
    owls: bp.owls,
  });
  const seed = hashBlueprintString(signature);
  const rng = mulberry32(seed);

  const cellToWorld = (col: number, row: number): Vec2 => ({
    x: padX + (col + 0.5) * cell,
    y: padY + (row + 0.5) * cell,
  });

  // Build rugged organic outer ceiling and floor walls framing the grid
  const topWall: Vec2[] = [];
  const bottomWall: Vec2[] = [];
  const centerline: Vec2[] = [];
  const stepX = 76;
  const numCols = Math.ceil(width / stepX) + 1;
  for (let i = 0; i < numCols; i++) {
    const x = Math.min(width, i * stepX);
    const jagT = (rng() - 0.5) * 18;
    const jagB = (rng() - 0.5) * 18;
    topWall.push({ x, y: Math.max(44, padY - 12 + jagT) });
    bottomWall.push({ x, y: Math.min(height - 44, height - padY + 12 + jagB) });
    centerline.push({ x, y: height * 0.5 });
  }

  const wallSegments: Segment[] = [];
  for (let i = 0; i < topWall.length - 1; i++) {
    wallSegments.push({ x1: topWall[i].x, y1: topWall[i].y, x2: topWall[i + 1].x, y2: topWall[i + 1].y });
  }
  for (let i = 0; i < bottomWall.length - 1; i++) {
    wallSegments.push({ x1: bottomWall[i].x, y1: bottomWall[i].y, x2: bottomWall[i + 1].x, y2: bottomWall[i + 1].y });
  }
  wallSegments.push({ x1: topWall[0].x, y1: topWall[0].y, x2: bottomWall[0].x, y2: bottomWall[0].y });
  wallSegments.push({
    x1: topWall[topWall.length - 1].x,
    y1: topWall[topWall.length - 1].y,
    x2: bottomWall[bottomWall.length - 1].x,
    y2: bottomWall[bottomWall.length - 1].y,
  });

  let nextId = 1;
  const stalactites: Stalactite[] = [];

  // Solid rock wall blocks
  for (const w of bp.walls) {
    const pos = cellToWorld(w.col, w.row);
    const half = cell * 0.48;
    const poly = buildWallBlockPolygon(pos.x, pos.y, half, rng);
    stalactites.push({
      id: nextId++,
      x: pos.x,
      y: pos.y,
      radius: half * 1.15,
      vertices: poly.vertices,
      segments: poly.segments,
      isWallBlock: true,
    });
  }

  // Jagged stalactite pillars
  for (const st of bp.stalactites) {
    const pos = cellToWorld(st.col, st.row);
    const radius = cell * 0.36;
    const poly = buildRockPolygon(pos.x, pos.y, radius, 7, rng);
    stalactites.push({
      id: nextId++,
      x: pos.x,
      y: pos.y,
      radius,
      vertices: poly.vertices,
      segments: poly.segments,
    });
  }

  const moths: Moth[] = bp.moths.map((m) => {
    const pos = cellToWorld(m.col, m.row);
    return {
      id: nextId++,
      baseX: pos.x,
      baseY: pos.y,
      x: pos.x,
      y: pos.y,
      phase: rng() * Math.PI * 2,
      collected: false,
      echoTimer: 0,
    };
  });

  const crystals: Crystal[] = bp.crystals.map((c, idx) => {
    const pos = cellToWorld(c.col, c.row);
    return {
      id: nextId++,
      x: pos.x,
      y: pos.y,
      phase: rng() * Math.PI * 2,
      collected: false,
      echoTimer: 0,
      pulsesRestored: 2,
      colorVariant: idx % 2 === 0 ? 'cyan' : 'magenta',
      isInTunnel: false,
    };
  });

  const owls: Owl[] = bp.owls.map((o) => {
    const pos = cellToWorld(o.col, o.row);
    return {
      id: nextId++,
      homeX: pos.x,
      homeY: pos.y,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      angle: Math.PI,
      radius: 22,
      state: 'sleeping',
      wakeThreshold: 0.62,
      targetX: pos.x,
      targetY: pos.y,
      loudestHeard: 0,
      alertTimer: 0,
      echoTimer: 0,
    };
  });

  const start = cellToWorld(bp.start.col, bp.start.row);
  const exit = cellToWorld(bp.exit.col, bp.exit.row);

  return {
    seed,
    caveKey: `custom_${bp.id}_${seed}`,
    customId: bp.id,
    customName: bp.name,
    levelIndex: 1,
    isDaily: false,
    dailyDate: '',
    width,
    height,
    start,
    exit,
    exitRadius: 46,
    pulseBudget: bp.pulseBudget,
    topWall,
    bottomWall,
    wallSegments,
    stalactites,
    movingObstacles: [],
    moths,
    owls,
    bossBats: [],
    crystals,
    relics: [],
    puzzleDoors: [],
    sideTunnels: [],
    centerline,
  };
}

/**
 * Deterministic endless pitch-black abyss safe-corridor function for Blind Swarm mode.
 * Gently winds up and down and gradually narrows as depth increases.
 */
export function getAbyssCorridorAtX(
  x: number,
  seed: number
): { centerY: number; halfWidth: number; topY: number; bottomY: number } {
  const height = 1160;
  const p1 = ((seed & 0xff) / 255) * Math.PI * 2;
  const p2 = (((seed >>> 8) & 0xff) / 255) * Math.PI * 2;
  const p3 = (((seed >>> 16) & 0xff) / 255) * Math.PI * 2;

  const progress = Math.max(0, (x - 160) / 14000); // ~0 -> 1 over first 1000m
  const easeIn = Math.min(1, Math.max(0, (x - 120) / 480));
  const amp1 = (175 + Math.min(95, progress * 95)) * easeIn;
  const amp2 = (82 + Math.min(48, progress * 48)) * easeIn;
  const amp3 = (38 + Math.min(28, progress * 28)) * easeIn;

  const wave =
    Math.sin(x * 0.00165 + p1) * amp1 +
    Math.sin(x * 0.00375 + p2) * amp2 +
    Math.cos(x * 0.0074 + p3) * amp3;

  const centerY = Math.max(255, Math.min(height - 255, height * 0.5 + wave));
  const baseHalf = Math.max(152, 248 - progress * 72);
  const breath = Math.sin(x * 0.0048 + p2 * 1.3) * 24;
  const halfWidth = Math.max(138, baseHalf + breath);

  return {
    centerY,
    halfWidth,
    topY: Math.max(54, centerY - halfWidth),
    bottomY: Math.min(height - 54, centerY + halfWidth),
  };
}

/**
 * Refreshes the rolling abyssal boundary polylines & segments around anchorX so sonar rays,
 * acoustic reflections, and boundary collision stay seamless across endless distance.
 */
export function refreshSwarmAbyssWalls(cave: CaveData, anchorX: number): void {
  const stepX = 80;
  const minX = Math.max(0, Math.floor((anchorX - 960) / stepX) * stepX);
  const maxX = Math.max(minX + 3200, Math.ceil((anchorX + 2400) / stepX) * stepX);

  const topWall: Vec2[] = [];
  const bottomWall: Vec2[] = [];
  const centerline: Vec2[] = [];

  for (let x = minX; x <= maxX; x += stepX) {
    const b = getAbyssCorridorAtX(x, cave.seed);
    topWall.push({ x, y: b.topY });
    bottomWall.push({ x, y: b.bottomY });
    centerline.push({ x, y: b.centerY });
  }

  const wallSegments: Segment[] = [];
  for (let i = 0; i < topWall.length - 1; i++) {
    wallSegments.push({
      x1: topWall[i].x,
      y1: topWall[i].y,
      x2: topWall[i + 1].x,
      y2: topWall[i + 1].y,
    });
  }
  for (let i = 0; i < bottomWall.length - 1; i++) {
    wallSegments.push({
      x1: bottomWall[i].x,
      y1: bottomWall[i].y,
      x2: bottomWall[i + 1].x,
      y2: bottomWall[i + 1].y,
    });
  }
  // Left boundary cap behind spawn so player cannot fly off into negative X
  if (minX <= 0) {
    wallSegments.push({
      x1: topWall[0].x,
      y1: topWall[0].y,
      x2: bottomWall[0].x,
      y2: bottomWall[0].y,
    });
  }

  cave.topWall = topWall;
  cave.bottomWall = bottomWall;
  cave.centerline = centerline;
  cave.wallSegments = wallSegments;
  cave.width = Math.max(cave.width, maxX + 1200);
}

/**
 * Generates an endless, pitch-black 3D abyss for Blind Swarm Challenge Mode:
 * zero static stalactites, zero owls, zero puzzle doors — pure spectral flock navigation.
 */
export function generateSwarmAbyss(seed: number, dailyDate: string): CaveData {
  const startX = 180;
  const startBounds = getAbyssCorridorAtX(startX, seed);
  const cave: CaveData = {
    seed,
    caveKey: `swarm_${seed}`,
    levelIndex: 1,
    isDaily: false,
    isSwarmAbyss: true,
    dailyDate,
    width: 100000,
    height: 1160,
    start: { x: startX, y: startBounds.centerY },
    exit: { x: 9999999, y: startBounds.centerY }, // Endless mode — no fixed exit
    exitRadius: 0,
    pulseBudget: 10,
    topWall: [],
    bottomWall: [],
    wallSegments: [],
    stalactites: [],
    movingObstacles: [],
    moths: [],
    owls: [],
    bossBats: [],
    crystals: [],
    relics: [],
    puzzleDoors: [],
    sideTunnels: [],
    centerline: [],
  };
  refreshSwarmAbyssWalls(cave, startX);
  return cave;
}

