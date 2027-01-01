// Temporal motion guard (G-05b): tracks camera cuts, rapid dives/orbits, rain, and spray so TAA never smears.
import * as THREE from 'three';

/** Position displacement threshold (metres) that forces a full temporal history reset. */
export const CUT_DISTANCE_M = 6.0;
/** Camera forward angle jump threshold (degrees) that forces a full temporal history reset. */
export const CUT_ANGLE_DEG = 25.0;
const CUT_COS = Math.cos((CUT_ANGLE_DEG * Math.PI) / 180);

/** Steady-state temporal feedback weight when scene and camera are calm. */
export const BASE_FEEDBACK = 0.72;

export interface Vec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Pure camera discontinuity detector: returns true on the first frame (missing previous pose),
 * teleports larger than 6 m, angular jumps larger than 25 degrees, or non-finite inputs.
 */
export function cameraCutDetected(
  prevPos: Vec3Like | null | undefined,
  curPos: Vec3Like,
  prevForward: Vec3Like | null | undefined,
  curForward: Vec3Like,
): boolean {
  if (!prevPos || !prevForward) return true;
  if (
    !Number.isFinite(prevPos.x) || !Number.isFinite(prevPos.y) || !Number.isFinite(prevPos.z) ||
    !Number.isFinite(curPos.x) || !Number.isFinite(curPos.y) || !Number.isFinite(curPos.z) ||
    !Number.isFinite(prevForward.x) || !Number.isFinite(prevForward.y) || !Number.isFinite(prevForward.z) ||
    !Number.isFinite(curForward.x) || !Number.isFinite(curForward.y) || !Number.isFinite(curForward.z)
  ) {
    return true;
  }

  const dx = curPos.x - prevPos.x;
  const dy = curPos.y - prevPos.y;
  const dz = curPos.z - prevPos.z;
  if (dx * dx + dy * dy + dz * dz > CUT_DISTANCE_M * CUT_DISTANCE_M) return true;

  const plen = Math.hypot(prevForward.x, prevForward.y, prevForward.z);
  const clen = Math.hypot(curForward.x, curForward.y, curForward.z);
  if (plen < 1e-6 || clen < 1e-6) return true;

  const dot = (prevForward.x * curForward.x + prevForward.y * curForward.y + prevForward.z * curForward.z) / (plen * clen);
  return dot < CUT_COS;
}

/**
 * Dynamic temporal blend alpha clamp in `[0, baseFeedback]`.
 * - Drops smoothly as camera/scene `motionMag` rises (fast turns, wakes, flight).
 * - Clamps tighter when `isMovingOverlay` is active (camera dive, orbit drag, dense spray/ropes).
 * - Reduces feedback during rainfall (`rain` in `[0, 1]`) so streaks stay crisp without trailing ghosts.
 */
export function dynamicBlend(
  motionMag: number,
  isMovingOverlay = false,
  rain = 0,
  baseFeedback = BASE_FEEDBACK,
): number {
  if (!Number.isFinite(motionMag) || !Number.isFinite(baseFeedback) || baseFeedback <= 0) return 0;
  const m = Math.max(0, motionMag);
  const r = Number.isFinite(rain) ? Math.max(0, Math.min(1, rain)) : 0;

  // Smooth exponential attenuation under rapid camera or vessel motion.
  const motionAtten = Math.exp(-m * 0.65);
  // Rain streaks move fast across the entire frame; trim history weight so droplets stay razor sharp.
  const rainAtten = 1 - r * 0.42;
  let alpha = baseFeedback * motionAtten * rainAtten;

  // Active flight/orbit/spray overlays clamp feedback strictly lower to eliminate trails.
  if (isMovingOverlay) {
    const overlayCap = Math.min(baseFeedback, 0.42) * (1 - r * 0.25);
    alpha = Math.min(alpha * 0.65, overlayCap);
  }

  return Math.max(0, Math.min(baseFeedback, alpha));
}

/**
 * Dynamic Halton sub-pixel jitter amplitude scale in `[0, 1]`.
 * - Returns `1.0` when calm/stationary so steady views receive full TAA anti-aliasing.
 * - Ramps down smoothly via `exp(-motionMag * 1.4)` as camera/boat motion rises so fast-moving
 *   frames never suffer 60 Hz sub-pixel jitter.
 * - Drops cleanly to `0` on camera cuts, helm-screen dives, or rapid orbits/turns.
 */
export function dynamicJitterScale(
  motionMag: number,
  isCut = false,
  diving = false,
  orbiting = false,
): number {
  if (isCut || diving || !Number.isFinite(motionMag)) return 0;
  const m = Math.max(0, motionMag);
  let scale = Math.exp(-m * 1.4);
  if (orbiting) {
    const orbitRamp = Math.max(0, 1 - m / 1.1);
    scale *= orbitRamp * 0.5;
  } else if (m > 1.8) {
    scale *= Math.max(0, 1 - (m - 1.8) / 0.8);
  }
  return scale < 0.02 ? 0 : Math.max(0, Math.min(1, scale));
}

export interface MotionHints {
  /** Frame delta time in seconds. */
  dt?: number;
  /** Rainfall intensity in `[0, 1]`. */
  rain?: number;
  /** Bow/wake spray intensity in `[0, 1]`. */
  spray?: number;
  /** Camera helm-screen dive progress in `[0, 1]` (0 = driving view, 1 = helm screen). */
  dive?: number;
  /** True while player is orbiting, dragging, or sweeping around the boat. */
  orbiting?: boolean;
  /** Explicit cut request (e.g. first frame, boat switch, portrait toggle, map reload). */
  cut?: boolean;
  /** Optional unjittered projection matrix if camera currently has TAA jitter applied. */
  unjitteredProj?: THREE.Matrix4;
}

/**
 * Tracks previous camera view-projection, inverse view-projection, camera cuts, dive/orbit
 * transitions, rainfall, spray, and transient motion impulses for TAA anti-smear control.
 */
export class MotionGuard {
  readonly prevViewProj = new THREE.Matrix4();
  readonly curViewProj = new THREE.Matrix4();
  readonly invViewProj = new THREE.Matrix4();
  readonly prevPos = new THREE.Vector3();
  readonly curPos = new THREE.Vector3();
  readonly prevForward = new THREE.Vector3(0, 0, -1);
  readonly curForward = new THREE.Vector3(0, 0, -1);

  hasHistory = false;
  isCut = true;
  motionMag = 0;
  rain = 0;
  spray = 0;
  dive = 0;
  isMovingOverlay = false;
  blendAlpha = 0;
  /** Halton sub-pixel jitter amplitude scale in `[0, 1]`: 1 when calm, 0 on cuts/dives/rapid motion. */
  jitterScale = 0;
  /** Variance clipping radius for YCoCg AABB: 1.0 when calm, tighter down to 0.65 during rain/spray/flight. */
  varianceGamma = 1.0;
  /** Monotonic update counter so TAA can detect whether MotionGuard was already updated this frame. */
  stamp = 0;

  private prevDive = 0;
  private impulse = 0;

  /** Adds a short-lived anti-smear impulse (e.g. wave slam, collision jolt, or sudden view mode change). */
  pulse(strength: number) {
    if (!Number.isFinite(strength) || strength <= 0) return;
    this.impulse = Math.min(4, Math.max(this.impulse, strength));
  }

  /** Forces the next frame to discard history cleanly. */
  reset() {
    this.hasHistory = false;
    this.isCut = true;
    this.motionMag = 0;
    this.blendAlpha = 0;
    this.jitterScale = 0;
    this.varianceGamma = 1.0;
    this.impulse = 0;
    this.prevDive = 0;
    this.dive = 0;
    this.isMovingOverlay = false;
  }

  /**
   * Advances camera history and computes anti-smear parameters for the current frame.
   * Call once per frame after the camera pose is finalized (using unjittered projection).
   */
  update(cam: THREE.PerspectiveCamera, hints: MotionHints = {}) {
    cam.updateMatrixWorld();

    if (this.hasHistory) {
      this.prevViewProj.copy(this.curViewProj);
      this.prevPos.copy(this.curPos);
      this.prevForward.copy(this.curForward);
    }

    const proj = hints.unjitteredProj ?? cam.projectionMatrix;
    this.curViewProj.multiplyMatrices(proj, cam.matrixWorldInverse);
    this.invViewProj.copy(this.curViewProj).invert();

    this.curPos.setFromMatrixPosition(cam.matrixWorld);
    // Extract normalized world-space forward (-Z column of matrixWorld).
    const e = cam.matrixWorld.elements;
    this.curForward.set(-e[8], -e[9], -e[10]);
    if (this.curForward.lengthSq() > 1e-12) this.curForward.normalize();
    else this.curForward.set(0, 0, -1);

    const dt = hints.dt != null && Number.isFinite(hints.dt) ? Math.max(0, hints.dt) : 1 / 60;
    const rain = hints.rain != null && Number.isFinite(hints.rain) ? Math.max(0, Math.min(1, hints.rain)) : 0;
    const spray = hints.spray != null && Number.isFinite(hints.spray) ? Math.max(0, Math.min(1, hints.spray)) : 0;
    const dive = hints.dive != null && Number.isFinite(hints.dive) ? Math.max(0, Math.min(1, hints.dive)) : 0;
    const diveDelta = Math.abs(dive - this.prevDive);
    const diving = (dive > 0.005 && dive < 0.995) || diveDelta > 0.02;

    const cut =
      !!hints.cut ||
      diveDelta > 0.35 ||
      cameraCutDetected(
        this.hasHistory ? this.prevPos : null,
        this.curPos,
        this.hasHistory ? this.prevForward : null,
        this.curForward,
      );

    this.rain = rain;
    this.spray = spray;
    this.dive = dive;
    this.prevDive = dive;

    if (cut) {
      this.isCut = true;
      this.prevViewProj.copy(this.curViewProj);
      this.prevPos.copy(this.curPos);
      this.prevForward.copy(this.curForward);
      this.motionMag = 0;
      this.isMovingOverlay = diving || !!hints.orbiting || spray > 0.35 || rain > 0.25;
      this.blendAlpha = 0;
      this.jitterScale = 0;
      this.varianceGamma = 0.75;
      this.impulse = 0;
      this.hasHistory = true;
      this.stamp++;
      return;
    }

    // Decay transient impulse over time.
    if (this.impulse > 1e-4 && dt > 0) this.impulse *= Math.exp(-dt * 6.0);
    else if (this.impulse <= 1e-4) this.impulse = 0;

    const posStep = this.curPos.distanceTo(this.prevPos);
    const cosAng = Math.max(-1, Math.min(1, this.curForward.dot(this.prevForward)));
    const angStep = Math.acos(cosAng);

    // Combine camera step, turn rate, helm dive flight, spray/rain dynamics, and impulses.
    const camMotion = posStep / 2.2 + angStep / 0.09;
    const flightMotion = diveDelta * 10.0 + (diving ? 1.15 : 0);
    const envMotion = spray * 0.85 + (hints.orbiting ? 0.55 : 0);

    this.isCut = false;
    this.motionMag = camMotion + flightMotion + envMotion + this.impulse;
    this.isMovingOverlay = diving || !!hints.orbiting || spray > 0.35;
    this.blendAlpha = dynamicBlend(this.motionMag, this.isMovingOverlay, this.rain);
    this.jitterScale = dynamicJitterScale(this.motionMag, false, diving, !!hints.orbiting);

    // Tighten YCoCg variance box under rain, spray, or flight so thin ropes and droplets never trail.
    const tighten = Math.min(1, this.rain * 0.55 + this.spray * 0.45 + (this.isMovingOverlay ? 0.35 : 0) + Math.min(0.4, this.motionMag * 0.12));
    this.varianceGamma = 1.0 - tighten * 0.35;
    this.hasHistory = true;
    this.stamp++;
  }
}
