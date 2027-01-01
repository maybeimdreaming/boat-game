// Temporal motion guard (G-05b): tracks camera cuts, rapid dives/orbits, rain, and spray so TAA never smears.
import * as THREE from 'three';

/** Position displacement threshold (metres) that forces a full temporal history reset. */
export const CUT_DISTANCE_M = 6.0;
/** Camera forward angle jump threshold (degrees) that forces a full temporal history reset. */
export const CUT_ANGLE_DEG = 25.0;
const CUT_COS = Math.cos((CUT_ANGLE_DEG * Math.PI) / 180);

/** Steady-state temporal feedback weight when scene and camera are calm. */
export const BASE_FEEDBACK = 0.9;

/** See `MotionGuard.varianceGamma`. Any tighter and jitter alone clips thin letters and rails, which then crawl. */
export const CALM_GAMMA = 1.5;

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
 * How much of the last frame to keep, in `[0, baseFeedback]`.
 * - Where the camera goes is known exactly, so turning and cruising lower it only a little. Cutting it there left the picture
 *   with no smoothing at all whenever the boat moved.
 * - Rain and `spray` have no depth to follow, so they get less of the past and stay bright.
 * - `isMovingOverlay`, the camera's flight to the helm screen, keeps least.
 */
export function dynamicBlend(
  motionMag: number,
  isMovingOverlay = false,
  rain = 0,
  baseFeedback = BASE_FEEDBACK,
  spray = 0,
): number {
  if (!Number.isFinite(motionMag) || !Number.isFinite(baseFeedback) || baseFeedback <= 0) return 0;
  const unit = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  const m = Math.max(0, motionMag);

  let alpha = baseFeedback * Math.exp(-m * 0.3) * (1 - Math.max(unit(rain) * 0.5, unit(spray) * 0.33));
  if (isMovingOverlay) alpha = Math.min(alpha * 0.65, baseFeedback * 0.5);

  return Math.max(0, Math.min(baseFeedback, alpha));
}

/**
 * How much of the sub-pixel jitter to use, in `[0, 1]`, for a frame that keeps `alpha` of the last one. Jitter only cancels out
 * when several frames are blended. With little of the past kept it would show as a tremble, so it fades out with it.
 */
export function dynamicJitterScale(alpha: number, isCut = false, diving = false): number {
  if (isCut || diving || !Number.isFinite(alpha)) return 0;
  const t = Math.max(0, Math.min(1, (alpha - 0.25) / 0.5));
  return t * t * (3 - 2 * t);
}

/** The player's boat: where she is, and the box round her in metres (half the beam, the height, half the length). */
export interface Craft {
  readonly matrix: THREE.Matrix4;
  readonly half: readonly [number, number, number];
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
  /** Explicit cut request (e.g. first frame, boat switch, portrait toggle, map reload). */
  cut?: boolean;
  /** The player's own boat, which moves with the camera while the world goes by. */
  craft?: Craft;
  /** There are no depths to go by, as on Balanced. */
  blind?: boolean;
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

  /** From the world into the boat, from where a point aboard is now to where it was, and the box of `Craft`. All 0 without a boat. */
  readonly toCraft = new THREE.Matrix4();
  readonly craftBack = new THREE.Matrix4();
  readonly craftHalf = new THREE.Vector3();
  private craftWas = new THREE.Matrix4();
  private hasCraft = false;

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
  /** How far history may stray from its neighbours, in standard deviations: 1.5 when calm, down to 1 in rain, spray or flight. */
  varianceGamma = CALM_GAMMA;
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
    this.varianceGamma = CALM_GAMMA;
    this.hasCraft = false;
    this.craftHalf.set(0, 0, 0);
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

    const craft = hints.craft;
    if (craft) {
      this.toCraft.copy(craft.matrix).invert();
      this.craftBack.multiplyMatrices(this.craftWas, this.toCraft);
      if (this.hasCraft && !cut) this.craftHalf.set(...craft.half);
      else this.craftHalf.set(0, 0, 0);
      this.craftWas.copy(craft.matrix);
    } else this.craftHalf.set(0, 0, 0);
    this.hasCraft = !!craft;

    if (cut) {
      this.isCut = true;
      this.prevViewProj.copy(this.curViewProj);
      this.prevPos.copy(this.curPos);
      this.prevForward.copy(this.curForward);
      this.motionMag = 0;
      this.isMovingOverlay = diving;
      this.blendAlpha = 0;
      this.jitterScale = 0;
      this.varianceGamma = CALM_GAMMA;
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

    this.isCut = false;
    this.motionMag = camMotion + flightMotion + this.impulse;
    this.isMovingOverlay = diving;
    this.blendAlpha = dynamicBlend(this.motionMag, this.isMovingOverlay, this.rain, BASE_FEEDBACK, this.spray);
    // Without depths nobody knows how far a near post slides when the camera moves along, and a guess garbles signs. A
    // centimetre a frame is enough for that, so the past only helps while the camera stays where it is, turning or not.
    if (hints.blind) this.blendAlpha *= Math.exp(-posStep * 250);
    this.jitterScale = dynamicJitterScale(this.blendAlpha, false, diving);

    const tighten = Math.min(1, Math.max(this.rain, this.spray * 0.5, this.isMovingOverlay ? 1 : 0, Math.min(0.5, this.motionMag * 0.3)));
    this.varianceGamma = CALM_GAMMA - tighten * 0.5;
    this.hasHistory = true;
    this.stamp++;
  }
}
