import { CaveData, ScheduledWallEcho, Segment, Vec2 } from './types';

function raySegmentIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  seg: Segment,
  maxDist: number
): number {
  const rx = seg.x2 - seg.x1;
  const ry = seg.y2 - seg.y1;
  const denom = dx * ry - dy * rx;
  if (Math.abs(denom) < 1e-7) return maxDist;

  const qpx = seg.x1 - ox;
  const qpy = seg.y1 - oy;
  const t = (qpx * ry - qpy * rx) / denom;
  if (t < 0 || t > maxDist) return maxDist;

  const u = (qpx * dy - qpy * dx) / denom;
  if (u < 0 || u > 1) return maxDist;

  return t;
}

function rayCircleIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number,
  maxDist: number
): number {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * c;
  if (disc < 0) return maxDist;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) * 0.5;
  if (t1 >= 0 && t1 < maxDist) return t1;
  const t2 = (-b + disc) * 0.5;
  if (t2 >= 0 && t2 < maxDist) return t2;
  return maxDist;
}

/**
 * Computes a 360-degree raycasted visibility polygon from (ox, oy) up to maxDist.
 * Walls, stalactites, and moving obstacles block rays, creating genuine sound-shadows!
 */
export function computeVisibilityPolygon(
  ox: number,
  oy: number,
  maxDist: number,
  cave: CaveData,
  rayCount = 180,
  surfaceMargin = 26
): Vec2[] {
  // Broad-phase filter occluders within maxDist + margin
  const margin = maxDist + 100;
  const activeSegments: Segment[] = [];

  for (const seg of cave.wallSegments) {
    const minX = Math.min(seg.x1, seg.x2);
    const maxX = Math.max(seg.x1, seg.x2);
    if (maxX < ox - margin || minX > ox + margin) continue;
    activeSegments.push(seg);
  }

  for (const st of cave.stalactites) {
    if (Math.abs(st.x - ox) > margin + st.radius || Math.abs(st.y - oy) > margin + st.radius) {
      continue;
    }
    for (const seg of st.segments) {
      activeSegments.push(seg);
    }
  }

  for (const door of cave.puzzleDoors) {
    if (door.openProgress > 0.65) continue;
    if (Math.abs(door.x - ox) > margin + door.width || Math.abs(door.y - oy) > margin + door.width) {
      continue;
    }
    const halfW = door.width * 0.5 * (1 - door.openProgress * 0.85);
    activeSegments.push({
      x1: door.x - halfW,
      y1: door.y,
      x2: door.x + halfW,
      y2: door.y,
    });
  }

  const activeCircles: { x: number; y: number; r: number }[] = [];
  for (const obs of cave.movingObstacles) {
    if (Math.abs(obs.x - ox) > margin + obs.radius || Math.abs(obs.y - oy) > margin + obs.radius) {
      continue;
    }
    // Slightly inset shadow circle so the rock's front face is still illuminated while casting a crisp shadow behind it
    activeCircles.push({ x: obs.x, y: obs.y, r: obs.radius * 0.92 });
  }

  const poly: Vec2[] = new Array(rayCount);
  const step = (Math.PI * 2) / rayCount;

  for (let i = 0; i < rayCount; i++) {
    const angle = i * step;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let closest = maxDist;

    for (let j = 0; j < activeSegments.length; j++) {
      const hit = raySegmentIntersect(ox, oy, dx, dy, activeSegments[j], closest);
      if (hit < closest) closest = hit;
    }

    for (let j = 0; j < activeCircles.length; j++) {
      const c = activeCircles[j];
      const hit = rayCircleIntersect(ox, oy, dx, dy, c.x, c.y, c.r, closest);
      if (hit < closest) closest = hit;
    }

    // Extend into rock face so fractured cave_rock texture glows cleanly while preserving sound-shadows behind obstacles
    const finalDist = closest < maxDist ? Math.min(maxDist, closest + surfaceMargin) : maxDist;
    poly[i] = {
      x: ox + dx * finalDist,
      y: oy + dy * finalDist,
    };
  }

  return poly;
}

/**
 * Samples distinct directional cavern wall hit points around (ox, oy) up to maxDist
 * so expanding sonar wavefronts trigger crisp, spatially separated wall bounce echoes.
 */
export function sampleWallEchoPoints(
  ox: number,
  oy: number,
  maxDist: number,
  cave: CaveData,
  sectorCount = 16,
  maxPoints = 6
): ScheduledWallEcho[] {
  const margin = maxDist + 80;
  const activeWalls: Segment[] = [];
  for (const seg of cave.wallSegments) {
    const minX = Math.min(seg.x1, seg.x2);
    const maxX = Math.max(seg.x1, seg.x2);
    if (maxX < ox - margin || minX > ox + margin) continue;
    activeWalls.push(seg);
  }

  const activeStalactites: Segment[] = [];
  for (const st of cave.stalactites) {
    if (Math.abs(st.x - ox) > margin + st.radius || Math.abs(st.y - oy) > margin + st.radius) {
      continue;
    }
    for (const seg of st.segments) {
      activeStalactites.push(seg);
    }
  }

  const activeMoving: { x: number; y: number; r: number }[] = [];
  for (const obs of cave.movingObstacles) {
    if (Math.abs(obs.x - ox) > margin + obs.radius || Math.abs(obs.y - oy) > margin + obs.radius) {
      continue;
    }
    activeMoving.push({ x: obs.x, y: obs.y, r: obs.radius * 0.92 });
  }

  const candidates: ScheduledWallEcho[] = [];
  const step = (Math.PI * 2) / sectorCount;
  const angleOffset = ((ox * 0.013 + oy * 0.017) % 1) * step;

  for (let i = 0; i < sectorCount; i++) {
    const angle = i * step + angleOffset;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    let wallHit = maxDist;
    for (let j = 0; j < activeWalls.length; j++) {
      const hit = raySegmentIntersect(ox, oy, dx, dy, activeWalls[j], wallHit);
      if (hit < wallHit) wallHit = hit;
    }

    if (wallHit >= maxDist - 8 || wallHit < 18) continue;

    // Ensure no stalactite or moving obstacle blocks this wall ray
    let occluded = false;
    for (let j = 0; j < activeStalactites.length; j++) {
      if (raySegmentIntersect(ox, oy, dx, dy, activeStalactites[j], wallHit) < wallHit - 4) {
        occluded = true;
        break;
      }
    }
    if (occluded) continue;

    for (let j = 0; j < activeMoving.length; j++) {
      const c = activeMoving[j];
      if (rayCircleIntersect(ox, oy, dx, dy, c.x, c.y, c.r, wallHit) < wallHit - 4) {
        occluded = true;
        break;
      }
    }
    if (occluded) continue;

    candidates.push({
      x: ox + dx * wallHit,
      y: oy + dy * wallHit,
      dist: wallHit,
      angle,
      triggered: false,
    });
  }

  // Sort nearest-first so close reflections arrive crisply, and spatially deduplicate
  candidates.sort((a, b) => a.dist - b.dist);
  const selected: ScheduledWallEcho[] = [];
  const minSepSq = 120 * 120;

  for (const cand of candidates) {
    let tooClose = false;
    for (const kept of selected) {
      const dx = cand.x - kept.x;
      const dy = cand.y - kept.y;
      if (dx * dx + dy * dy < minSepSq) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      selected.push(cand);
      if (selected.length >= maxPoints) break;
    }
  }

  return selected;
}

/**
 * Checks clear acoustic line-of-sight between (ax, ay) and (bx, by).
 * Returns false if a cave wall, stalactite, or moving obstacle casts a sound-shadow between them.
 */
export function hasAcousticLineOfSight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cave: CaveData
): boolean {
  const vx = bx - ax;
  const vy = by - ay;
  const dist = Math.hypot(vx, vy);
  if (dist < 1) return true;
  const dx = vx / dist;
  const dy = vy / dist;
  const checkDist = Math.max(0, dist - 8);

  for (const seg of cave.wallSegments) {
    if (raySegmentIntersect(ax, ay, dx, dy, seg, checkDist) < checkDist) {
      return false;
    }
  }
  for (const st of cave.stalactites) {
    if (rayCircleIntersect(ax, ay, dx, dy, st.x, st.y, st.radius * 0.78, checkDist) < checkDist) {
      return false;
    }
  }
  for (const obs of cave.movingObstacles) {
    if (rayCircleIntersect(ax, ay, dx, dy, obs.x, obs.y, obs.radius * 0.88, checkDist) < checkDist) {
      return false;
    }
  }
  for (const door of cave.puzzleDoors) {
    if (door.openProgress > 0.65) continue;
    const halfW = door.width * 0.5 * (1 - door.openProgress * 0.85);
    if (
      raySegmentIntersect(
        ax,
        ay,
        dx,
        dy,
        { x1: door.x - halfW, y1: door.y, x2: door.x + halfW, y2: door.y },
        checkDist
      ) < checkDist
    ) {
      return false;
    }
  }
  return true;
}

export function distPointToSegmentSq(
  px: number,
  py: number,
  seg: Segment
): number {
  const vx = seg.x2 - seg.x1;
  const vy = seg.y2 - seg.y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) {
    const dx = px - seg.x1;
    const dy = py - seg.y1;
    return dx * dx + dy * dy;
  }
  let t = ((px - seg.x1) * vx + (py - seg.y1) * vy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = seg.x1 + t * vx;
  const cy = seg.y1 + t * vy;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

export function checkBatObstacleHit(
  bx: number,
  by: number,
  batRadius: number,
  cave: CaveData
): 'wall' | 'stalactite' | 'moving' | null {
  const rSq = batRadius * batRadius;

  for (const seg of cave.wallSegments) {
    if (distPointToSegmentSq(bx, by, seg) < rSq) {
      return 'wall';
    }
  }

  for (const st of cave.stalactites) {
    const approx = st.radius + batRadius + 10;
    if (Math.abs(bx - st.x) > approx || Math.abs(by - st.y) > approx) continue;
    for (const seg of st.segments) {
      if (distPointToSegmentSq(bx, by, seg) < rSq) {
        return 'stalactite';
      }
    }
  }

  for (const obs of cave.movingObstacles) {
    const hitR = obs.radius * 0.9 + batRadius;
    const dx = bx - obs.x;
    const dy = by - obs.y;
    if (dx * dx + dy * dy < hitR * hitR) {
      return 'moving';
    }
  }

  return null;
}

function closestPointOnSegment(
  px: number,
  py: number,
  seg: Segment
): { x: number; y: number; distSq: number } {
  const vx = seg.x2 - seg.x1;
  const vy = seg.y2 - seg.y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) {
    const dx = px - seg.x1;
    const dy = py - seg.y1;
    return { x: seg.x1, y: seg.y1, distSq: dx * dx + dy * dy };
  }
  let t = ((px - seg.x1) * vx + (py - seg.y1) * vy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = seg.x1 + t * vx;
  const cy = seg.y1 + t * vy;
  const dx = px - cx;
  const dy = py - cy;
  return { x: cx, y: cy, distSq: dx * dx + dy * dy };
}

/**
 * Finds the nearest cave wall, stalactite, or moving rock surface point to (bx, by)
 * within maxCheckDist, used for 3D spatialized wall-proximity audio cues.
 */
export function findClosestWallPoint(
  bx: number,
  by: number,
  cave: CaveData,
  maxCheckDist = 160
): { x: number; y: number; dist: number } | null {
  let bestDistSq = maxCheckDist * maxCheckDist;
  let bestX = 0;
  let bestY = 0;
  let found = false;

  for (const seg of cave.wallSegments) {
    const minX = Math.min(seg.x1, seg.x2) - maxCheckDist;
    const maxX = Math.max(seg.x1, seg.x2) + maxCheckDist;
    if (bx < minX || bx > maxX) continue;
    const pt = closestPointOnSegment(bx, by, seg);
    if (pt.distSq < bestDistSq) {
      bestDistSq = pt.distSq;
      bestX = pt.x;
      bestY = pt.y;
      found = true;
    }
  }

  for (const st of cave.stalactites) {
    const approx = st.radius + maxCheckDist;
    if (Math.abs(bx - st.x) > approx || Math.abs(by - st.y) > approx) continue;
    for (const seg of st.segments) {
      const pt = closestPointOnSegment(bx, by, seg);
      if (pt.distSq < bestDistSq) {
        bestDistSq = pt.distSq;
        bestX = pt.x;
        bestY = pt.y;
        found = true;
      }
    }
  }

  for (const obs of cave.movingObstacles) {
    const dx = bx - obs.x;
    const dy = by - obs.y;
    const centerDist = Math.hypot(dx, dy);
    const surfDist = Math.max(0, centerDist - obs.radius);
    if (surfDist * surfDist < bestDistSq && centerDist > 0.001) {
      bestDistSq = surfDist * surfDist;
      bestX = obs.x + (dx / centerDist) * obs.radius;
      bestY = obs.y + (dy / centerDist) * obs.radius;
      found = true;
    }
  }

  return found ? { x: bestX, y: bestY, dist: Math.sqrt(bestDistSq) } : null;
}

/**
 * Checks whether point (px, py) lies inside a directional sonar beam cone
 * originating at (ox, oy) along beamAngle with half-width halfAngle (radians).
 */
export function isPointInBeamCone(
  px: number,
  py: number,
  ox: number,
  oy: number,
  beamAngle: number,
  halfAngle: number
): boolean {
  const dx = px - ox;
  const dy = py - oy;
  if (dx * dx + dy * dy < 400) return true; // Within 20px of origin always inside beam start
  let diff = Math.atan2(dy, dx) - beamAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= halfAngle;
}

/**
 * Projects a point forward from (ox, oy) along angle up to desiredDist,
 * stopping cleanly before cave walls, stalactites, or sealed puzzle doors.
 */
export function castSafeProjectionPoint(
  ox: number,
  oy: number,
  angle: number,
  desiredDist: number,
  cave: CaveData,
  clearance = 28
): Vec2 {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let closest = desiredDist;

  for (const seg of cave.wallSegments) {
    const hit = raySegmentIntersect(ox, oy, dx, dy, seg, closest);
    if (hit < closest) closest = hit;
  }
  for (const st of cave.stalactites) {
    if (Math.abs(st.x - ox) > desiredDist + st.radius + 40) continue;
    for (const seg of st.segments) {
      const hit = raySegmentIntersect(ox, oy, dx, dy, seg, closest);
      if (hit < closest) closest = hit;
    }
  }
  for (const door of cave.puzzleDoors) {
    if (door.openProgress > 0.65) continue;
    const halfW = door.width * 0.5 * (1 - door.openProgress * 0.85);
    const hit = raySegmentIntersect(
      ox,
      oy,
      dx,
      dy,
      { x1: door.x - halfW, y1: door.y, x2: door.x + halfW, y2: door.y },
      closest
    );
    if (hit < closest) closest = hit;
  }

  const safeDist = closest < desiredDist ? Math.max(24, closest - clearance) : desiredDist;
  return {
    x: ox + dx * safeDist,
    y: oy + dy * safeDist,
  };
}

interface AcousticSegment {
  seg: Segment;
  surface: 'wall' | 'stalactite' | 'door';
  nx: number;
  ny: number;
}

/**
 * Raycasts surrounding cave walls, stalactites, moving boulders, and sealed puzzle doors around a
 * sound source and listener to compute physically-inspired 1st-order and 2nd-order cross-wall
 * early acoustic reflections (stereo pan, elevation offset, arrival delay, low-pass damping,
 * room enclosure, openness, and alcove resonance).
 */
export function sampleAcousticEnvironment(
  srcX: number,
  srcY: number,
  listenerX: number,
  listenerY: number,
  cave: CaveData,
  rayCount = 16,
  maxTaps = 6
): import('./types').AcousticEnvironmentProfile {
  const maxDist = 660;
  const margin = maxDist + 90;
  const activeSegments: AcousticSegment[] = [];

  const pushSeg = (seg: Segment, surface: 'wall' | 'stalactite' | 'door') => {
    const sx = seg.x2 - seg.x1;
    const sy = seg.y2 - seg.y1;
    const len = Math.hypot(sx, sy) || 1;
    activeSegments.push({ seg, surface, nx: -sy / len, ny: sx / len });
  };

  for (const seg of cave.wallSegments) {
    const minX = Math.min(seg.x1, seg.x2);
    const maxX = Math.max(seg.x1, seg.x2);
    if (maxX < srcX - margin || minX > srcX + margin) continue;
    pushSeg(seg, 'wall');
  }

  for (const st of cave.stalactites) {
    if (Math.abs(st.x - srcX) > margin + st.radius || Math.abs(st.y - srcY) > margin + st.radius) {
      continue;
    }
    for (const seg of st.segments) {
      pushSeg(seg, st.isWallBlock ? 'wall' : 'stalactite');
    }
  }

  for (const door of cave.puzzleDoors) {
    if (door.openProgress > 0.65) continue;
    if (Math.abs(door.x - srcX) > margin + door.width || Math.abs(door.y - srcY) > margin + door.width) {
      continue;
    }
    const halfW = door.width * 0.5 * (1 - door.openProgress * 0.85);
    pushSeg(
      { x1: door.x - halfW, y1: door.y, x2: door.x + halfW, y2: door.y },
      'door'
    );
  }

  const activeCircles: { x: number; y: number; r: number }[] = [];
  for (const obs of cave.movingObstacles) {
    if (Math.abs(obs.x - srcX) > margin + obs.radius || Math.abs(obs.y - srcY) > margin + obs.radius) {
      continue;
    }
    activeCircles.push({ x: obs.x, y: obs.y, r: obs.radius });
  }

  const directDist = Math.hypot(srcX - listenerX, srcY - listenerY);
  const step = (Math.PI * 2) / rayCount;
  const phaseOff = ((srcX * 0.011 + srcY * 0.017) % 1) * step;

  let sumWallDist = 0;
  let openRays = 0;
  let hitCount = 0;

  interface PrimaryHit {
    tap: import('./types').AcousticReflectionTap;
    dx: number;
    dy: number;
    nx: number;
    ny: number;
  }

  const primaryHits: PrimaryHit[] = [];
  const candidates: import('./types').AcousticReflectionTap[] = [];

  for (let i = 0; i < rayCount; i++) {
    const ang = i * step + phaseOff;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);

    let closest = maxDist;
    let hitSurface: 'wall' | 'stalactite' | 'door' = 'wall';
    let hitNx = -dx;
    let hitNy = -dy;

    for (let j = 0; j < activeSegments.length; j++) {
      const a = activeSegments[j];
      const hit = raySegmentIntersect(srcX, srcY, dx, dy, a.seg, closest);
      if (hit < closest) {
        closest = hit;
        hitSurface = a.surface;
        // Orient normal back toward incoming ray
        const dot = dx * a.nx + dy * a.ny;
        hitNx = dot > 0 ? -a.nx : a.nx;
        hitNy = dot > 0 ? -a.ny : a.ny;
      }
    }

    for (let j = 0; j < activeCircles.length; j++) {
      const c = activeCircles[j];
      const hit = rayCircleIntersect(srcX, srcY, dx, dy, c.x, c.y, c.r, closest);
      if (hit < closest) {
        closest = hit;
        hitSurface = 'stalactite';
        const hx = srcX + dx * hit;
        const hy = srcY + dy * hit;
        const nl = Math.hypot(hx - c.x, hy - c.y) || 1;
        hitNx = (hx - c.x) / nl;
        hitNy = (hy - c.y) / nl;
      }
    }

    sumWallDist += closest;
    hitCount += 1;
    if (closest >= maxDist * 0.72) openRays += 1;

    if (closest < maxDist - 8 && closest >= 16) {
      const hx = srcX + dx * closest;
      const hy = srcY + dy * closest;
      const toListener = Math.hypot(hx - listenerX, hy - listenerY);
      const totalDist = closest + toListener;
      const excessDist = Math.max(20, totalDist - directDist);

      // Wall-normal specular incidence: perpendicular faces reflect crisper, grazing faces diffuse
      const toLX = (listenerX - hx) / Math.max(1, toListener);
      const toLY = (listenerY - hy) / Math.max(1, toListener);
      const incidenceCos = Math.max(0.18, Math.min(1.0, Math.abs(toLX * hitNx + toLY * hitNy)));

      // Mirror the sound source across the wall plane to get its physical 3D virtual image origin
      const dToPlane = (srcX - hx) * hitNx + (srcY - hy) * hitNy;
      const virtualX = srcX - 2 * dToPlane * hitNx;
      const virtualY = srcY - 2 * dToPlane * hitNy;
      const virtualZ = -0.7 - Math.min(3.5, totalDist * 0.004);

      // Scaled cavern speed of sound (~2350 px/s -> 100px = 42ms, 350px = 149ms)
      const delaySec = Math.max(0.014, Math.min(0.32, excessDist / 2350));
      // Blend wall-hit stereo pan with wall-normal directional projection for crisp lateral cues
      const rawPan = (hx - listenerX) / 225;
      const normalBias = -hitNx * 0.16;
      const pan = Math.max(-0.98, Math.min(0.98, rawPan + normalBias));
      const elevationPan = Math.max(-0.95, Math.min(0.95, (hy - listenerY) / 220));
      // Mineral stalactites & stone doors reflect brighter highs than damp limestone walls
      const surfaceBright = hitSurface === 'stalactite' ? 460 : hitSurface === 'door' ? 620 : 0;
      const dampingHz = Math.max(
        440,
        Math.min(4100, 3100 + surfaceBright + incidenceCos * 420 - totalDist * 2.55)
      );
      const gain = Math.max(
        0.1,
        Math.min(0.72, (0.86 + incidenceCos * 0.34) / (1.0 + totalDist * 0.0033))
      );

      const tap: import('./types').AcousticReflectionTap = {
        x: hx,
        y: hy,
        nx: hitNx,
        ny: hitNy,
        incidenceCos,
        virtualX,
        virtualY,
        virtualZ,
        totalDist,
        wallDist: closest,
        delaySec,
        pan,
        elevationPan,
        dampingHz,
        gain,
        order: 1,
        surface: hitSurface,
      };
      candidates.push(tap);
      primaryHits.push({ tap, dx, dy, nx: hitNx, ny: hitNy });
    }
  }

  // Sample vertical corridor width (ceiling-to-floor span at sound source) for room-size reverb modulation
  let upDist = maxDist;
  let downDist = maxDist;
  for (let j = 0; j < activeSegments.length; j++) {
    const seg = activeSegments[j].seg;
    const hUp = raySegmentIntersect(srcX, srcY, 0, -1, seg, upDist);
    if (hUp < upDist) upDist = hUp;
    const hDown = raySegmentIntersect(srcX, srcY, 0, 1, seg, downDist);
    if (hDown < downDist) downDist = hDown;
  }
  const corridorWidth = Math.max(90, Math.min(1200, upDist + downDist));

  // Compute 2nd-order cross-wall bounces from the 3 closest primary hits for authentic multi-tap cavern echo
  primaryHits.sort((a, b) => a.tap.wallDist - b.tap.wallDist);
  const bounceSeeds = primaryHits.slice(0, 3);
  for (const seed of bounceSeeds) {
    const dot = seed.dx * seed.nx + seed.dy * seed.ny;
    const rx = seed.dx - 2 * dot * seed.nx;
    const ry = seed.dy - 2 * dot * seed.ny;
    const rLen = Math.hypot(rx, ry);
    if (rLen < 0.01) continue;
    const rdx = rx / rLen;
    const rdy = ry / rLen;
    const startX = seed.tap.x + seed.nx * 3.0;
    const startY = seed.tap.y + seed.ny * 3.0;
    const bounceMax = 560;
    let bounceHit = bounceMax;
    let bounceSurf: 'wall' | 'stalactite' | 'door' = 'wall';
    let bounceNx = -rdx;
    let bounceNy = -rdy;

    for (let j = 0; j < activeSegments.length; j++) {
      const a = activeSegments[j];
      const hit = raySegmentIntersect(startX, startY, rdx, rdy, a.seg, bounceHit);
      if (hit < bounceHit && hit > 18) {
        bounceHit = hit;
        bounceSurf = a.surface;
        const bDot = rdx * a.nx + rdy * a.ny;
        bounceNx = bDot > 0 ? -a.nx : a.nx;
        bounceNy = bDot > 0 ? -a.ny : a.ny;
      }
    }

    if (bounceHit < bounceMax - 8) {
      const bx = startX + rdx * bounceHit;
      const by = startY + rdy * bounceHit;
      const toListener2 = Math.hypot(bx - listenerX, by - listenerY);
      const totalDist2 = seed.tap.wallDist + bounceHit + toListener2;
      const excessDist2 = Math.max(48, totalDist2 - directDist);
      const delaySec2 = Math.max(0.036, Math.min(0.48, excessDist2 / 2250));
      const pan2 = Math.max(-0.98, Math.min(0.98, (bx - listenerX) / 225 - bounceNx * 0.14));
      const elev2 = Math.max(-0.95, Math.min(0.95, (by - listenerY) / 220));
      const inc2 = Math.max(
        0.18,
        Math.min(1.0, Math.abs(((listenerX - bx) * bounceNx + (listenerY - by) * bounceNy) / Math.max(1, toListener2)))
      );
      const dPlane2 = (seed.tap.virtualX - bx) * bounceNx + (seed.tap.virtualY - by) * bounceNy;
      const virtualX2 = seed.tap.virtualX - 2 * dPlane2 * bounceNx;
      const virtualY2 = seed.tap.virtualY - 2 * dPlane2 * bounceNy;
      const virtualZ2 = -2.2 - Math.min(4.5, totalDist2 * 0.0045);

      // 2nd-order bounces lose more high-frequency energy from two rock absorptions
      const dampingHz2 = Math.max(300, Math.min(2350, 2200 + inc2 * 260 - totalDist2 * 2.1));
      const gain2 = Math.max(0.06, Math.min(0.46, (0.62 + inc2 * 0.24) / (1.0 + totalDist2 * 0.004)));

      candidates.push({
        x: bx,
        y: by,
        nx: bounceNx,
        ny: bounceNy,
        incidenceCos: inc2,
        virtualX: virtualX2,
        virtualY: virtualY2,
        virtualZ: virtualZ2,
        totalDist: totalDist2,
        wallDist: seed.tap.wallDist + bounceHit,
        delaySec: delaySec2,
        pan: pan2,
        elevationPan: elev2,
        dampingHz: dampingHz2,
        gain: gain2,
        order: 2,
        surface: bounceSurf,
      });
    }
  }

  const avgWallDist = hitCount > 0 ? sumWallDist / hitCount : 240;
  const openness = hitCount > 0 ? Math.max(0, Math.min(1, openRays / hitCount)) : 0.25;

  // Detect if sound source is inside a recessed side tunnel / alcove
  let inAlcove = false;
  for (const t of cave.sideTunnels) {
    if (Math.hypot(srcX - t.innerX, srcY - t.innerY) < Math.max(125, t.depth * 0.95)) {
      inAlcove = true;
      break;
    }
  }

  // Tight tunnel: avgWallDist ~ 95..140, corridorWidth ~ 200 -> enclosure ~ 0.8..1.0
  // Open boss cathedral / abyss: avgWallDist ~ 310..580, corridorWidth ~ 520+ -> enclosure ~ 0.0..0.25
  const distEnc = Math.max(0, Math.min(1, 1 - (avgWallDist - 95) / 280));
  const widthEnc = Math.max(0, Math.min(1, 1 - (corridorWidth - 180) / 420));
  const rawEnclosure = distEnc * 0.62 + widthEnc * 0.38;
  const enclosure = Math.max(0, Math.min(1, rawEnclosure * (1 - openness * 0.25) + (inAlcove ? 0.18 : 0)));
  const reverbWetScale = (0.68 + (1 - enclosure) * 0.68 + openness * 0.24) * (inAlcove ? 1.14 : 1.0);
  // Estimated RT60 reverb tail duration (1.15s tight tunnel -> 3.65s wide cathedral / abyss)
  const reverbTailSec = Math.round((1.15 + (1 - enclosure) * 2.15 + openness * 0.35) * 100) / 100;
  // Acoustic pre-delay scales with room size (12ms tight tunnel -> 68ms wide abyss)
  const preDelaySec = Math.max(0.012, Math.min(0.068, (avgWallDist * 0.55 + corridorWidth * 0.22) / 5600));
  const dampingHz = Math.round(1350 + (1 - enclosure) * 1450 + openness * 320);

  // Sort earliest arrival first and pick spatially separated reflections (keep up to 2 second-order bounces)
  candidates.sort((a, b) => a.delaySec - b.delaySec);
  const taps: import('./types').AcousticReflectionTap[] = [];
  const minSepSq = 95 * 95;
  for (const cand of candidates) {
    let dup = false;
    for (const kept of taps) {
      if (kept.order !== cand.order) continue;
      const dx = cand.x - kept.x;
      const dy = cand.y - kept.y;
      if (dx * dx + dy * dy < minSepSq) {
        dup = true;
        break;
      }
    }
    if (!dup) {
      taps.push(cand);
      if (taps.length >= maxTaps) break;
    }
  }

  return {
    avgWallDist,
    corridorWidth,
    enclosure,
    openness,
    inAlcove,
    reverbWetScale,
    reverbTailSec,
    preDelaySec,
    dampingHz,
    taps,
  };
}


