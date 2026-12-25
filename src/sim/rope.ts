// Position-Based Verlet Rope & Chain Physics Engine (zero per-frame allocations, 100% pure & testable).
// Operates in Three.js world space: X = east, Y = up (waterline = 0), Z = -north.

export interface RopeParams {
  /** Number of segments (particle count = segments + 1). */
  segments: number;
  /** Gravitational acceleration in air (m/s^2, positive downward). */
  gravity?: number;
  /** Effective gravity underwater (m/s^2; negative values float lightly like polypropylene dock lines). */
  submergedGravity?: number;
  /** Air velocity damping rate (1/s). */
  airDrag?: number;
  /** Underwater hydrodynamic damping rate (1/s). */
  waterDrag?: number;
  /** How strongly wind accelerates particles above the waterline. */
  windScale?: number;
  /** How strongly water current pushes submerged particles. */
  currentScale?: number;
  /** Bending resistance [0..0.45] via second-neighbor constraints (e.g. thick shore-power cable). */
  bendStiffness?: number;
  /** Distance-constraint solver passes per substep. */
  iterations?: number;
  /** Physical radius (m) for floor/deck clearance. */
  radius?: number;
}

export interface RopeContact {
  x: number;
  y: number;
  z: number;
}

export interface RopePierBox {
  /** Pier centerline endpoints in sim coordinates (x = east, y = north; world Z = -y). */
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Pier half-width (m). */
  r: number;
  /** Pier deck top height above waterline (m). */
  topY: number;
  /** Optional raised wooden edge trim protrusion beyond `r` (m, e.g. 0.18 m for pier bull-rail). */
  trimOut?: number;
  /** Optional raised wooden edge trim height above `topY` (m, e.g. 0.21 m for pier bull-rail). */
  trimH?: number;
}

export interface RopeCylinder {
  /** Cylinder center in Three.js world XZ (x = east, z = -north). */
  x: number;
  z: number;
  /** Cylinder radius (m). */
  r: number;
  bottomY: number;
  topY: number;
}

export interface RopeHullBox {
  /** Boat center in sim coordinates (x = east, y = north). */
  x: number;
  y: number;
  /** sin(heading) and cos(heading) where heading = 0 is north (-Z). */
  sh: number;
  ch: number;
  /** Waterline vertical offset (heave). */
  baseY: number;
  /** Half hull length (m) and max half-beam (m) inset slightly inside cleats/sockets. */
  halfLen: number;
  halfBeam: number;
  bottomY: number;
  topY: number;
}

/**
 * Resolves a rope particle against a solid 3D pier (deck footprint + raised wooden edge trim/bull-rail + vertical side wall).
 * Pushes particles cleanly up and over the dock trim or outward off the vertical outer face so lines never clip through dock trim.
 */
export function resolvePierBox(pt: RopeContact, rad: number, pier: RopePierBox): boolean {
  const trimOut = pier.trimOut ?? 0;
  const trimH = pier.trimH ?? 0;
  const maxTop = pier.topY + trimH + rad;
  if (pt.y >= maxTop) return false;

  // Convert Three.js (x, z) to sim (sx, sy) where sy = -z
  const sx = pt.x;
  const sy = -pt.z;
  const abx = pier.bx - pier.ax;
  const aby = pier.by - pier.ay;
  const ab2 = abx * abx + aby * aby;
  let t = 0;
  if (ab2 > 1e-6) {
    t = ((sx - pier.ax) * abx + (sy - pier.ay) * aby) / ab2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = pier.ax + abx * t;
  const cy = pier.ay + aby * t;
  const dx = sx - cx;
  const dy = sy - cy;
  const d = Math.hypot(dx, dy);
  const outerLim = pier.r + trimOut + rad;
  if (d >= outerLim) return false;

  // Along the pier edge band (d >= r - 0.12), the raised timber trim sits trimH above the main deck.
  const inTrim = trimH > 0 && d >= Math.max(0, pier.r - 0.12);
  const localTop = pier.topY + (inTrim ? trimH : 0) + rad;
  if (pt.y >= localTop) return false;

  const penTop = localTop - pt.y;
  const penSide = outerLim - d;
  // Prefer lifting over the top of the trim/deck when near deck height; push horizontally off the outer face when hanging alongside.
  if (penTop <= penSide + 0.10) {
    pt.y = localTop;
  } else if (d > 1e-5) {
    const push = outerLim / d;
    pt.x = cx + dx * push;
    pt.z = -(cy + dy * push);
  } else {
    pt.y = localTop;
  }
  return true;
}

/**
 * Resolves a rope particle against a solid vertical cylinder (charging post, marina piling, rock, buoy).
 */
export function resolveCylinder(pt: RopeContact, rad: number, cyl: RopeCylinder): boolean {
  if (pt.y < cyl.bottomY - rad || pt.y > cyl.topY + rad) return false;
  const dx = pt.x - cyl.x;
  const dz = pt.z - cyl.z;
  const d = Math.hypot(dx, dz);
  const lim = cyl.r + rad;
  if (d >= lim) return false;

  const penTop = cyl.topY + rad - pt.y;
  const penSide = lim - d;
  if (penTop >= 0 && penTop < penSide * 0.7) {
    pt.y = cyl.topY + rad;
  } else if (d > 1e-5) {
    const f = lim / d;
    pt.x = cyl.x + dx * f;
    pt.z = cyl.z + dz * f;
  } else {
    pt.x = cyl.x + lim;
  }
  return true;
}

/**
 * Resolves a rope particle against a solid tapered boat hull (prevents lines, cables, anchor chains,
 * and tow hawsers from slicing through the hull flanks, bow stem, or stern transom).
 */
export function resolveHullBox(pt: RopeContact, rad: number, hull: RopeHullBox): boolean {
  const yLocal = pt.y - hull.baseY;
  const top = hull.topY + rad;
  const bot = hull.bottomY - rad;
  if (yLocal >= top || yLocal <= bot) return false;

  // Transform world (x, z) into boat local space: +lx = starboard, -lz = bow (forward), +lz = stern (aft).
  const dx = pt.x - hull.x;
  const dy = -pt.z - hull.y;
  const lx = dx * hull.ch - dy * hull.sh;
  const forward = dx * hull.sh + dy * hull.ch;
  const lz = -forward;

  const limZ = hull.halfLen + rad;
  if (Math.abs(lz) >= limZ) return false;

  // Taper local half-beam smoothly toward the pointed bow (lz < 0) while keeping aft quarters full.
  const bowFrac = lz < 0 ? Math.min(1, -lz / Math.max(0.5, hull.halfLen)) : 0;
  const taper = 1 - 0.72 * bowFrac * bowFrac;
  const limX = hull.halfBeam * taper + rad;
  const absX = Math.abs(lx);
  if (absX >= limX) return false;

  const penSide = limX - absX;
  const penEnd = limZ - Math.abs(lz);
  const penTop = top - yLocal;

  let nlx = lx;
  let nlz = lz;
  if (penTop < penSide && penTop < penEnd && penTop < 0.28) {
    pt.y = hull.baseY + top;
    return true;
  }
  if (penSide <= penEnd) {
    nlx = (lx >= 0 ? 1 : -1) * limX;
  } else {
    nlz = (lz >= 0 ? 1 : -1) * limZ;
  }
  const nFwd = -nlz;
  pt.x = hull.x + nlx * hull.ch + nFwd * hull.sh;
  pt.z = -(hull.y - nlx * hull.sh + nFwd * hull.ch);
  return true;
}

export interface RopeStepEnv {
  /** Wind velocity in world XZ (m/s: wx = east, wz = -north). */
  wx?: number;
  wz?: number;
  /** Current velocity in world XZ (m/s: cx = east, cz = -north). */
  cx?: number;
  cz?: number;
  /** Simulation time (s) for subtle wind flutter. */
  t?: number;
  /** Live wave surface height at (x, z); defaults to 0. */
  waterY?: (x: number, z: number) => number;
  /** Minimum surface Y at (x, z) — e.g. pier deck or seabed. */
  floorY?: (x: number, z: number) => number;
  /** Optional 3D physical object collider (docks, hull, posts, pilings, rocks); returns true on contact for surface friction. */
  collide?: (pt: RopeContact, radius: number) => boolean;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Multi-segment Verlet particle chain with bidirectional PBD distance constraints,
 * optional bending stiffness, wind/current drag, water-surface buoyancy, and floor/deck contact.
 */
export class RopeSim {
  readonly segments: number;
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;

  readonly gravity: number;
  readonly submergedGravity: number;
  readonly airDrag: number;
  readonly waterDrag: number;
  readonly windScale: number;
  readonly currentScale: number;
  readonly bendStiffness: number;
  readonly iterations: number;
  readonly radius: number;

  restLength = 4;
  pinStart = true;
  pinEnd = true;
  /** Normalized line tension (0 = slack drape, 1 = pulled taut). */
  tension = 0;
  /** Current polyline arc length in metres. */
  arcLength = 4;
  private initialized = false;
  private ax = 0;
  private ay = 0;
  private az = 0;
  private bx = 0;
  private by = 0;
  private bz = 0;
  private readonly hitPt: RopeContact = { x: 0, y: 0, z: 0 };

  constructor(params: RopeParams) {
    this.segments = Math.max(2, Math.floor(params.segments));
    this.count = this.segments + 1;
    this.x = new Float32Array(this.count);
    this.y = new Float32Array(this.count);
    this.z = new Float32Array(this.count);
    this.px = new Float32Array(this.count);
    this.py = new Float32Array(this.count);
    this.pz = new Float32Array(this.count);

    this.gravity = params.gravity ?? 9.81;
    this.submergedGravity = params.submergedGravity ?? 3.0;
    this.airDrag = params.airDrag ?? 1.8;
    this.waterDrag = params.waterDrag ?? 8.5;
    this.windScale = params.windScale ?? 0.32;
    this.currentScale = params.currentScale ?? 0.65;
    this.bendStiffness = clamp(params.bendStiffness ?? 0, 0, 0.45);
    this.iterations = Math.max(4, Math.floor(params.iterations ?? 14));
    this.radius = Math.max(0.005, params.radius ?? 0.02);
  }

  get ready(): boolean {
    return this.initialized;
  }

  /** Resets the chain smoothly along an initial catenary between A and B with zero velocity. */
  reset(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    restLength: number,
    sagHint?: number,
    floorY?: (x: number, z: number) => number,
    collide?: (pt: RopeContact, radius: number) => boolean,
  ) {
    this.ax = ax;
    this.ay = ay;
    this.az = az;
    this.bx = bx;
    this.by = by;
    this.bz = bz;
    const dist = Math.hypot(bx - ax, by - ay, bz - az);
    this.restLength = Math.max(0.15, restLength);
    const excess = Math.max(0, this.restLength - dist);
    const sag = sagHint ?? Math.min(this.restLength * 0.45, Math.sqrt(excess * Math.max(0.4, dist)) * 0.55);

    const n = this.segments;
    const pt = this.hitPt;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      let xi = ax + (bx - ax) * u;
      let zi = az + (bz - az) * u;
      let yi = ay + (by - ay) * u - 4 * u * (1 - u) * sag;
      if (i > 0 && i < n) {
        if (collide) {
          pt.x = xi; pt.y = yi; pt.z = zi;
          if (collide(pt, this.radius)) { xi = pt.x; yi = pt.y; zi = pt.z; }
        }
        if (floorY) {
          const minY = floorY(xi, zi) + this.radius;
          if (yi < minY) yi = minY;
        }
      }
      this.x[i] = this.px[i] = xi;
      this.y[i] = this.py[i] = yi;
      this.z[i] = this.pz[i] = zi;
    }
    this.initialized = true;
    this.measure();
  }

  /** Gives the free (unpinned) tail end an initial toss velocity (e.g. throwing a dock line ashore). */
  impulseEnd(vx: number, vy: number, vz: number, dt = 1 / 60) {
    if (!this.initialized) return;
    const n = this.segments;
    // Taper impulse smoothly along the outer half of the rope so it whips naturally.
    const start = Math.floor(n * 0.35);
    for (let i = start; i <= n; i++) {
      const w = (i - start) / Math.max(1, n - start);
      this.px[i] = this.x[i] - vx * dt * w;
      this.py[i] = this.y[i] - vy * dt * w;
      this.pz[i] = this.z[i] - vz * dt * w;
    }
  }

  /** Updates endpoints & rest length; auto-resets cleanly on first call or large teleports. */
  setEndpoints(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    restLength: number,
    pinEnd = true,
    floorY?: (x: number, z: number) => number,
    collide?: (pt: RopeContact, radius: number) => boolean,
  ) {
    this.pinStart = true;
    this.pinEnd = pinEnd;
    if (!this.initialized) {
      this.reset(ax, ay, az, bx, by, bz, restLength, undefined, floorY, collide);
      return;
    }
    const jumpA = Math.hypot(ax - this.ax, ay - this.ay, az - this.az);
    const jumpB = pinEnd ? Math.hypot(bx - this.bx, by - this.by, bz - this.bz) : 0;
    if (jumpA > 10 || jumpB > 10) {
      this.reset(ax, ay, az, bx, by, bz, restLength, undefined, floorY, collide);
      return;
    }
    this.ax = ax;
    this.ay = ay;
    this.az = az;
    this.bx = bx;
    this.by = by;
    this.bz = bz;
    this.restLength = Math.max(0.15, restLength);
  }

  /** Steps the Verlet simulation forward by `dt` seconds (clamped & substepped for stability). */
  step(dt: number, env: RopeStepEnv = {}) {
    if (!this.initialized) return;
    const clampedDt = clamp(dt, 0, 0.05);
    if (clampedDt <= 1e-5) {
      this.enforcePins(env.floorY, env.collide);
      this.measure();
      return;
    }

    const steps = clampedDt > 0.022 ? (clampedDt > 0.038 ? 3 : 2) : 1;
    const h = clampedDt / steps;
    const h2 = h * h;

    const wx = env.wx ?? 0;
    const wz = env.wz ?? 0;
    const cx = env.cx ?? 0;
    const cz = env.cz ?? 0;
    const t = env.t ?? 0;
    const waterY = env.waterY;
    const floorY = env.floorY;
    const collide = env.collide;
    const pt = this.hitPt;

    const n = this.segments;
    const x = this.x, y = this.y, z = this.z;
    const px = this.px, py = this.py, pz = this.pz;
    const gAir = this.gravity;
    const gSub = this.submergedGravity;
    const dAir = this.airDrag;
    const dSub = this.waterDrag;
    const wScale = this.windScale;
    const cScale = this.currentScale;
    const bend = this.bendStiffness;
    const rad = this.radius;
    const segLen = this.restLength / n;
    const bendDist = segLen * 1.96;
    const windSpd = Math.hypot(wx, wz);

    for (let s = 0; s < steps; s++) {
      // 1. Pin endpoints before integration.
      if (this.pinStart) {
        x[0] = px[0] = this.ax;
        y[0] = py[0] = this.ay;
        z[0] = pz[0] = this.az;
      }
      if (this.pinEnd) {
        x[n] = px[n] = this.bx;
        y[n] = py[n] = this.by;
        z[n] = pz[n] = this.bz;
      }

      // 2. Verlet integration with smooth air <-> water buoyancy & drag transition.
      const last = this.pinEnd ? n - 1 : n;
      for (let i = 1; i <= last; i++) {
        const xi = x[i], yi = y[i], zi = z[i];
        const wy = waterY ? waterY(xi, zi) : 0;
        const sub = clamp((wy - yi) / 0.14, 0, 1);
        const air = 1 - sub;

        const damp = Math.exp(-(dAir * air + dSub * sub) * h);
        const vx = (xi - px[i]) * damp;
        const vy = (yi - py[i]) * damp;
        const vz = (zi - pz[i]) * damp;

        // Effective gravity (buoyancy floats buoyant lines cleanly back up onto the live wave surface).
        let ayAcc = -(gAir * air + gSub * sub);
        if (sub > 0.02 && gSub < 0) {
          ayAcc += Math.min(18, (wy - yi) * 22);
        }

        // Wind sway above water (+ subtle organic flutter in stronger gusts) and current drag underwater.
        let axAcc = cx * cScale * sub;
        let azAcc = cz * cScale * sub;
        if (air > 0.01 && windSpd > 0.2) {
          const flutter = 1 + 0.22 * Math.sin(t * 4.3 + i * 0.72);
          const wf = wScale * air * flutter * (0.45 + 0.08 * Math.min(18, windSpd));
          axAcc += wx * wf;
          azAcc += wz * wf;
        }

        px[i] = xi;
        py[i] = yi;
        pz[i] = zi;
        x[i] = xi + vx + axAcc * h2;
        y[i] = yi + vy + ayAcc * h2;
        z[i] = zi + vz + azAcc * h2;
      }

      // 3. Bidirectional PBD distance + bending constraint passes + floor contact.
      const passes = Math.max(this.iterations, 14);
      for (let it = 0; it < passes; it++) {
        const rev = (it & 1) === 1;
        for (let k = 0; k < n; k++) {
          const i = rev ? n - 1 - k : k;
          const j = i + 1;
          const dx = x[j] - x[i];
          const dy = y[j] - y[i];
          const dz = z[j] - z[i];
          const d = Math.hypot(dx, dy, dz);
          if (d < 1e-6) continue;
          const diff = (d - segLen) / d;
          const pinI = this.pinStart && i === 0;
          const pinJ = this.pinEnd && j === n;
          if (pinI && pinJ) continue;
          if (pinI) {
            x[j] -= dx * diff;
            y[j] -= dy * diff;
            z[j] -= dz * diff;
          } else if (pinJ) {
            x[i] += dx * diff;
            y[i] += dy * diff;
            z[i] += dz * diff;
          } else {
            const half = diff * 0.5;
            x[i] += dx * half;
            y[i] += dy * half;
            z[i] += dz * half;
            x[j] -= dx * half;
            y[j] -= dy * half;
            z[j] -= dz * half;
          }
        }

        // Optional bending stiffness (prevents sharp kinks in heavy rubber charging cables).
        if (bend > 0 && it < 2) {
          for (let i = 0; i <= n - 2; i++) {
            const j = i + 2;
            const dx = x[j] - x[i];
            const dy = y[j] - y[i];
            const dz = z[j] - z[i];
            const d = Math.hypot(dx, dy, dz);
            if (d < 1e-5 || d >= bendDist) continue;
            const diff = ((d - bendDist) / d) * bend;
            const pinI = this.pinStart && i === 0;
            const pinJ = this.pinEnd && j === n;
            if (pinI && pinJ) continue;
            if (pinI) {
              x[j] -= dx * diff;
              y[j] -= dy * diff;
              z[j] -= dz * diff;
            } else if (pinJ) {
              x[i] += dx * diff;
              y[i] += dy * diff;
              z[i] += dz * diff;
            } else {
              const half = diff * 0.5;
              x[i] += dx * half;
              y[i] += dy * half;
              z[i] += dz * half;
              x[j] -= dx * half;
              y[j] -= dy * half;
              z[j] -= dz * half;
            }
          }
        }

        if (collide) {
          for (let i = 1; i <= last; i++) {
            pt.x = x[i];
            pt.y = y[i];
            pt.z = z[i];
            if (collide(pt, rad)) {
              x[i] = pt.x;
              y[i] = pt.y;
              z[i] = pt.z;
              // Surface friction when pressing against docks, hull flanks, posts, or pilings.
              px[i] += (x[i] - px[i]) * 0.35;
              py[i] += (y[i] - py[i]) * 0.18;
              pz[i] += (z[i] - pz[i]) * 0.35;
            }
          }
        }

        if (floorY) {
          for (let i = 1; i <= last; i++) {
            const minY = floorY(x[i], z[i]) + rad;
            if (y[i] < minY) {
              y[i] = minY;
              // Friction when resting on pier deck or seabed.
              px[i] += (x[i] - px[i]) * 0.35;
              pz[i] += (z[i] - pz[i]) * 0.35;
            }
          }
        }
      }

      // 4. Long-Range Attachment (LRA) inextensibility clamp: keeps taut marine lines crisp without elastic bungee stretch.
      const lraEnd = this.pinEnd ? n - 1 : n;
      for (let i = 1; i <= lraEnd; i++) {
        if (this.pinStart) {
          const maxA = i * segLen;
          const dx = x[i] - this.ax, dy = y[i] - this.ay, dz = z[i] - this.az;
          const d = Math.hypot(dx, dy, dz);
          if (d > maxA && d > 1e-6) {
            const f = maxA / d;
            x[i] = this.ax + dx * f;
            y[i] = this.ay + dy * f;
            z[i] = this.az + dz * f;
          }
        }
        if (this.pinEnd) {
          const maxB = (n - i) * segLen;
          const dx = x[i] - this.bx, dy = y[i] - this.by, dz = z[i] - this.bz;
          const d = Math.hypot(dx, dy, dz);
          if (d > maxB && d > 1e-6) {
            const f = maxB / d;
            x[i] = this.bx + dx * f;
            y[i] = this.by + dy * f;
            z[i] = this.bz + dz * f;
          }
        }
      }

      this.enforcePins(floorY, collide);
    }

    this.measure();
  }

  private enforcePins(
    floorY?: (x: number, z: number) => number,
    collide?: (pt: RopeContact, radius: number) => boolean,
  ) {
    const n = this.segments;
    if (this.pinStart) {
      this.x[0] = this.ax;
      this.y[0] = this.ay;
      this.z[0] = this.az;
    }
    if (this.pinEnd) {
      this.x[n] = this.bx;
      this.y[n] = this.by;
      this.z[n] = this.bz;
    }
    const last = this.pinEnd ? n - 1 : n;
    if (collide) {
      const pt = this.hitPt;
      for (let i = 1; i <= last; i++) {
        pt.x = this.x[i];
        pt.y = this.y[i];
        pt.z = this.z[i];
        if (collide(pt, this.radius)) {
          this.x[i] = pt.x;
          this.y[i] = pt.y;
          this.z[i] = pt.z;
        }
      }
    }
    if (floorY) {
      for (let i = 1; i <= last; i++) {
        const minY = floorY(this.x[i], this.z[i]) + this.radius;
        if (this.y[i] < minY) this.y[i] = minY;
      }
    }
  }

  private measure() {
    const n = this.segments;
    let total = 0;
    for (let i = 0; i < n; i++) {
      total += Math.hypot(this.x[i + 1] - this.x[i], this.y[i + 1] - this.y[i], this.z[i + 1] - this.z[i]);
    }
    this.arcLength = total;
    if (this.pinStart && this.pinEnd) {
      const span = Math.hypot(this.bx - this.ax, this.by - this.ay, this.bz - this.az);
      this.tension = clamp((span / Math.max(0.1, this.restLength) - 0.90) / 0.12, 0, 1.5);
    } else {
      this.tension = 0;
    }
  }

  /**
   * Zero-allocation arc-length sampler along the simulated chain.
   * Writes interpolated position and unit tangent into `pos` and optional `tan`.
   */
  sample(
    dist: number,
    pos: { x: number; y: number; z: number },
    tan?: { x: number; y: number; z: number },
  ) {
    const n = this.segments;
    if (dist <= 0) {
      pos.x = this.x[0];
      pos.y = this.y[0];
      pos.z = this.z[0];
      if (tan) this.writeTan(0, tan);
      return;
    }
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const dx = this.x[i + 1] - this.x[i];
      const dy = this.y[i + 1] - this.y[i];
      const dz = this.z[i + 1] - this.z[i];
      const seg = Math.hypot(dx, dy, dz);
      if (acc + seg >= dist || i === n - 1) {
        const u = seg > 1e-6 ? clamp((dist - acc) / seg, 0, 1) : 0;
        pos.x = this.x[i] + dx * u;
        pos.y = this.y[i] + dy * u;
        pos.z = this.z[i] + dz * u;
        if (tan) {
          if (seg > 1e-6) {
            tan.x = dx / seg;
            tan.y = dy / seg;
            tan.z = dz / seg;
          } else {
            this.writeTan(i, tan);
          }
        }
        return;
      }
      acc += seg;
    }
  }

  private writeTan(i: number, out: { x: number; y: number; z: number }) {
    const a = Math.max(0, i);
    const b = Math.min(this.segments, i + 1);
    const dx = this.x[b] - this.x[a];
    const dy = this.y[b] - this.y[a];
    const dz = this.z[b] - this.z[a];
    const l = Math.hypot(dx, dy, dz) || 1;
    out.x = dx / l;
    out.y = dy / l;
    out.z = dz / l;
  }
}
