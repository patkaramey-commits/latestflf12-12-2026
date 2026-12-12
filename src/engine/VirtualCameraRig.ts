import * as THREE from 'three';

export interface CameraSample {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  verticalSpeed: number;
  forwardSpeed: number;
}

interface Keyframe {
  p: number;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

const DESKTOP_KEYS: Keyframe[] = [
  { p: 0.00, pos: [0, 22.0, 8.2], target: [0, 21.8, 0], fov: 44 },
  { p: 0.15, pos: [0, 21.8, 7.6], target: [0, 21.6, 0], fov: 42 },
  { p: 0.28, pos: [0, 21.1, 7.9], target: [0, 20.1, 0], fov: 44 },
  { p: 0.38, pos: [0, 15.2, 9.4], target: [0, 13.6, 0], fov: 48 },
  { p: 0.48, pos: [0, 8.2, 13.6], target: [0, 5.8, 0], fov: 53 },
  { p: 0.57, pos: [0, 2.8, 16.6], target: [0, 1.0, 0], fov: 54 },
  { p: 0.65, pos: [0, 1.35, 14.5], target: [0, 0.20, 0], fov: 52 },
  { p: 0.78, pos: [0, 0.72, 10.6], target: [0, 0.28, 0], fov: 46 },
  { p: 0.90, pos: [0, 0.48, 8.20], target: [0, 0.43, 0], fov: 43 },
  { p: 1.00, pos: [0, 0.45, 7.65], target: [0, 0.46, 0], fov: 42 },
];

const MOBILE_KEYS: Keyframe[] = [
  { p: 0.00, pos: [0, 22.0, 10.6], target: [0, 21.8, 0], fov: 58 },
  { p: 0.15, pos: [0, 21.8, 9.8], target: [0, 21.6, 0], fov: 55 },
  { p: 0.28, pos: [0, 21.1, 10.2], target: [0, 20.1, 0], fov: 56 },
  { p: 0.38, pos: [0, 15.2, 11.4], target: [0, 13.6, 0], fov: 58 },
  { p: 0.48, pos: [0, 8.2, 15.4], target: [0, 5.8, 0], fov: 60 },
  { p: 0.57, pos: [0, 2.8, 18.4], target: [0, 1.1, 0], fov: 60 },
  { p: 0.65, pos: [0, 1.35, 16.0], target: [0, 0.20, 0], fov: 58 },
  { p: 0.78, pos: [0, 0.80, 12.6], target: [0, 0.28, 0], fov: 53 },
  { p: 0.90, pos: [0, 0.56, 10.4], target: [0, 0.42, 0], fov: 49 },
  { p: 1.00, pos: [0, 0.50, 9.75], target: [0, 0.46, 0], fov: 48 },
];

export const ACT123_END = 0.315;
export const FIRE_PORTAL_PEAK = 0.352;
export const SHADOWS_END = 0.448;
export const ZOETROPE_IRIS_START = 0.438;
export const ZOETROPE_FULL = 0.492;
export const ZOETROPE_END = 0.556;
export const LANTERN_FULL = 0.614;
export const LANTERN_END = 0.684;
export const CINEMA_FLASH_PEAK = 0.720;
export const CINEMA_FULL = 0.752;
export const CINEMA_END = 0.848;
export const STUDIO_PORTAL_PEAK = 0.888;
export const STUDIO_FULL = 0.922;

export class VirtualCameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  private keys: Keyframe[] = DESKTOP_KEYS;
  private isPortrait = false;
  private posCurve!: THREE.CatmullRomCurve3;
  private targetCurve!: THREE.CatmullRomCurve3;
  private tmpPos = new THREE.Vector3();
  private tmpTarget = new THREE.Vector3();
  private prevPos = new THREE.Vector3();
  private hasPrev = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(44, aspect, 0.1, 160);
    this.isPortrait = aspect < 0.85;
    this.keys = this.isPortrait ? MOBILE_KEYS : DESKTOP_KEYS;
    this.rebuildCurves(this.isPortrait);
  }

  public setViewport(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    const isPortrait = aspect < 0.85;
    this.isPortrait = isPortrait;
    const targetKeys = isPortrait ? MOBILE_KEYS : DESKTOP_KEYS;
    if (this.keys !== targetKeys) {
      this.keys = targetKeys;
      this.rebuildCurves(isPortrait);
    }
    this.camera.updateProjectionMatrix();
  }

  private rebuildCurves(_isPortrait: boolean): void {
    const posPoints = this.keys.map((k) => new THREE.Vector3(...k.pos));
    const targetPoints = this.keys.map((k) => new THREE.Vector3(...k.target));
    this.posCurve = new THREE.CatmullRomCurve3(posPoints, false, 'centripetal', 0.5);
    this.targetCurve = new THREE.CatmullRomCurve3(targetPoints, false, 'centripetal', 0.5);
  }

  /**
   * Maps normalized Act 1-3 progress (0..1) to curve parameter u (0..1)
   * matching the uneven spacing of keyframes cleanly.
   */
  private mapProgressToCurveU(p: number): number {
    const clamped = Math.max(0, Math.min(1, p));
    const n = this.keys.length - 1;
    for (let i = 0; i < n; i++) {
      const a = this.keys[i];
      const b = this.keys[i + 1];
      if (clamped >= a.p && clamped <= b.p) {
        const localT = (clamped - a.p) / Math.max(1e-5, b.p - a.p);
        return (i + localT) / n;
      }
    }
    return 1;
  }

  private sampleFov(p: number): number {
    const clamped = Math.max(0, Math.min(1, p));
    const n = this.keys.length - 1;
    for (let i = 0; i < n; i++) {
      const a = this.keys[i];
      const b = this.keys[i + 1];
      if (clamped >= a.p && clamped <= b.p) {
        const t = (clamped - a.p) / Math.max(1e-5, b.p - a.p);
        const smooth = t * t * (3 - 2 * t);
        return THREE.MathUtils.lerp(a.fov, b.fov, smooth);
      }
    }
    return this.keys[n].fov;
  }

  public update(masterP: number, dt: number, subtleTime: number): CameraSample {
    let fov: number;

    if (masterP <= ACT123_END) {
      // Exact preserved Act 1-3 spline (The First Spark -> Falling Spark -> The Birth of Fire)
      const p123 = THREE.MathUtils.clamp(masterP / ACT123_END, 0, 1);
      const u = this.mapProgressToCurveU(p123);
      this.posCurve.getPoint(u, this.tmpPos);
      this.targetCurve.getPoint(u, this.tmpTarget);
      fov = this.sampleFov(p123);
    } else if (masterP <= FIRE_PORTAL_PEAK) {
      // ZOOM INSIDE THE FIRE: push directly from Birth of Fire finale straight into the blazing flame core!
      const t = THREE.MathUtils.clamp(
        (masterP - ACT123_END) / (FIRE_PORTAL_PEAK - ACT123_END),
        0,
        1
      );
      const easeIn = t * t * (2.2 - 1.2 * t);
      const startPos = this.isPortrait ? [0, 0.50, 9.75] : [0, 0.45, 7.65];
      const startFov = this.isPortrait ? 48 : 42;

      this.tmpPos.set(
        0,
        THREE.MathUtils.lerp(startPos[1], -2.05, easeIn),
        THREE.MathUtils.lerp(startPos[2], -1.65, easeIn)
      );
      this.tmpTarget.set(
        0,
        THREE.MathUtils.lerp(0.46, -2.35, easeIn),
        THREE.MathUtils.lerp(0, -4.35, easeIn)
      );
      fov = THREE.MathUtils.lerp(startFov, this.isPortrait ? 68 : 64, easeIn);
    } else if (masterP <= ZOETROPE_FULL) {
      // SECTION 03 ("03 SHADOW THEATRE"): emerge out of campfire -> hero framing -> smooth push-in into woven hearth as Zoetrope iris opens
      const sT = THREE.MathUtils.clamp(
        (masterP - FIRE_PORTAL_PEAK) / (SHADOWS_END - FIRE_PORTAL_PEAK),
        0,
        1
      );
      const emergeT = THREE.MathUtils.smoothstep(sT, 0.0, 0.42);
      const dollyT = THREE.MathUtils.smoothstep(sT, 0.36, 0.94);
      const irisPushT = THREE.MathUtils.smoothstep(masterP, ZOETROPE_IRIS_START, ZOETROPE_FULL);

      const heroZ = this.isPortrait ? 16.4 : 10.1;
      const finalZ = this.isPortrait ? 15.0 : 9.2;
      const pushZ = this.isPortrait ? 10.4 : 5.8;

      const shadowZ = THREE.MathUtils.lerp(4.4, heroZ, emergeT) + (finalZ - heroZ) * dollyT;
      const zNow = THREE.MathUtils.lerp(shadowZ, pushZ, irisPushT);

      const baseY = this.isPortrait ? -0.32 : 0.02;
      const shadowY = THREE.MathUtils.lerp(-1.25, baseY, emergeT) + 0.14 * dollyT;
      const yNow = THREE.MathUtils.lerp(shadowY, 0.0, irisPushT);

      this.tmpPos.set(0, yNow, zNow);
      this.tmpTarget.set(
        0,
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(-0.55, baseY + 0.06, emergeT) + 0.10 * dollyT,
          0.0,
          irisPushT
        ),
        -8.5
      );
      const heroFov = this.isPortrait ? 52 : 44;
      const finalFov = this.isPortrait ? 49 : 42;
      const shadowFov =
        THREE.MathUtils.lerp(this.isPortrait ? 64 : 58, heroFov, emergeT) +
        (finalFov - heroFov) * dollyT;
      fov = THREE.MathUtils.lerp(shadowFov, this.isPortrait ? 50 : 42, irisPushT);
    } else if (masterP <= LANTERN_FULL) {
      // SECTION 04 ("04 THE ZOETROPE") -> QUICK ZOOM INSIDE CENTER GOLDEN RING -> SECTION 05 ("05 THE LANTERN")
      const zHoldT = THREE.MathUtils.clamp(
        (masterP - ZOETROPE_FULL) / (ZOETROPE_END - ZOETROPE_FULL),
        0,
        1
      );
      const easeZ = zHoldT * zHoldT * (3 - 2 * zHoldT);
      const ringDiveT = THREE.MathUtils.smoothstep(masterP, ZOETROPE_END, LANTERN_FULL);
      const diveCurve = Math.pow(ringDiveT, 1.15);

      const startZ = this.isPortrait ? 10.4 : 5.8;
      const holdEndZ = this.isPortrait ? 9.8 : 5.35;
      const lanternStartZ = this.isPortrait ? 10.0 : 5.85;

      const benchZ = THREE.MathUtils.lerp(startZ, holdEndZ, easeZ);
      const divePulse = Math.sin(ringDiveT * Math.PI);
      this.tmpPos.set(0, 0, THREE.MathUtils.lerp(benchZ, lanternStartZ, diveCurve) - divePulse * 0.55);
      this.tmpTarget.set(0, 0, -4.0);
      const benchFov = THREE.MathUtils.lerp(
        this.isPortrait ? 50 : 42,
        this.isPortrait ? 48.5 : 41,
        easeZ
      );
      fov = THREE.MathUtils.lerp(benchFov, this.isPortrait ? 50 : 42, diveCurve) + divePulse * 7.5;
    } else if (masterP <= CINEMA_FLASH_PEAK) {
      // SECTION 05 ("05 THE LANTERN") -> SURGE INTO BLAZING LANTERN BEAM FLASH!
      const lT = THREE.MathUtils.clamp(
        (masterP - LANTERN_FULL) / (LANTERN_END - LANTERN_FULL),
        0,
        1
      );
      const easeL = lT * lT * (3 - 2 * lT);
      const flashPush = THREE.MathUtils.smoothstep(masterP, LANTERN_END, CINEMA_FLASH_PEAK);
      const flashCurve = flashPush * flashPush;

      const startZ = this.isPortrait ? 10.0 : 5.85;
      const endZ = this.isPortrait ? 9.40 : 5.42;
      const lensPushZ = this.isPortrait ? 7.60 : 3.65;

      const baseX = THREE.MathUtils.lerp(0, this.isPortrait ? 0 : 0.10, easeL);
      const baseY = THREE.MathUtils.lerp(0, 0.03, easeL);
      const baseZ = THREE.MathUtils.lerp(startZ, endZ, easeL);

      this.tmpPos.set(
        THREE.MathUtils.lerp(baseX, this.isPortrait ? 0.32 : 0.95, flashCurve),
        THREE.MathUtils.lerp(baseY, -0.04, flashCurve),
        THREE.MathUtils.lerp(baseZ, lensPushZ, flashCurve)
      );
      this.tmpTarget.set(
        THREE.MathUtils.lerp(0, this.isPortrait ? 0.25 : 0.72, flashCurve),
        0,
        -4.0
      );
      const baseFov = THREE.MathUtils.lerp(
        this.isPortrait ? 50 : 42,
        this.isPortrait ? 48.8 : 41.0,
        easeL
      );
      fov = THREE.MathUtils.lerp(baseFov, this.isPortrait ? 60 : 54, flashCurve);
    } else if (masterP <= STUDIO_PORTAL_PEAK) {
      // SECTION 06 ("06 THE CINEMA — A HUNDRED STRANGERS DREAMED AS ONE.")
      // -> CREATIVE "THROUGH THE SILVER SCREEN" PUSH INTO SECTION 07 STUDIO!
      const emergeT = THREE.MathUtils.smoothstep(masterP, CINEMA_FLASH_PEAK, CINEMA_FULL);
      const cinemaT = THREE.MathUtils.clamp(
        (masterP - CINEMA_FULL) / (CINEMA_END - CINEMA_FULL),
        0,
        1
      );
      const easeC = cinemaT * cinemaT * (3 - 2 * cinemaT);
      const screenPush = THREE.MathUtils.smoothstep(masterP, CINEMA_END, STUDIO_PORTAL_PEAK);
      const pushEase = screenPush * screenPush * (2.4 - 1.4 * screenPush);

      const emergeStartZ = this.isPortrait ? 8.20 : 4.40;
      const hallStartZ = this.isPortrait ? 9.85 : 5.85;
      const hallEndZ = this.isPortrait ? 9.05 : 5.18;
      const portalZ = this.isPortrait ? 6.40 : 2.90;

      const baseZ = THREE.MathUtils.lerp(
        emergeStartZ,
        THREE.MathUtils.lerp(hallStartZ, hallEndZ, easeC),
        emergeT
      );
      const baseX = THREE.MathUtils.lerp(
        this.isPortrait ? -0.20 : -0.45,
        THREE.MathUtils.lerp(this.isPortrait ? -0.04 : -0.14, this.isPortrait ? 0.04 : 0.16, easeC),
        emergeT
      );
      const baseY = THREE.MathUtils.lerp(0.18, THREE.MathUtils.lerp(0.03, -0.04, easeC), emergeT);

      const zNow = THREE.MathUtils.lerp(baseZ, portalZ, pushEase);
      // Aim directly toward the glowing stretched linen cinema screen center as we step through it!
      const xNow = THREE.MathUtils.lerp(baseX, this.isPortrait ? 0.0 : 0.24, pushEase);
      const yNow = THREE.MathUtils.lerp(baseY, 0.06, pushEase);

      this.tmpPos.set(xNow, yNow, zNow);
      this.tmpTarget.set(THREE.MathUtils.lerp(baseX * 0.35, this.isPortrait ? 0.0 : 0.16, pushEase), yNow * 0.4, -4.0);
      const baseFov = THREE.MathUtils.lerp(
        this.isPortrait ? 56 : 50,
        THREE.MathUtils.lerp(this.isPortrait ? 50 : 42, this.isPortrait ? 48 : 40.2, easeC),
        emergeT
      );
      fov = THREE.MathUtils.lerp(baseFov, this.isPortrait ? 60 : 53, pushEase);
    } else {
      // SECTION 07 ("07 THE STUDIO — FIRE LIGHT FILMS"):
      // Step through the ignited silver-screen aperture and settle smoothly back into wide grand soundstage framing!
      const studioEmerge = THREE.MathUtils.smoothstep(masterP, STUDIO_PORTAL_PEAK, STUDIO_FULL);
      const studioHold = THREE.MathUtils.clamp(
        (masterP - STUDIO_FULL) / (1.0 - STUDIO_FULL),
        0,
        1
      );
      const easeS = studioHold * studioHold * (3 - 2 * studioHold);

      const startZ = this.isPortrait ? 7.60 : 4.35;
      const settleZ = this.isPortrait ? 10.0 : 5.95;
      const finalZ = this.isPortrait ? 9.60 : 5.62;

      const zNow = THREE.MathUtils.lerp(startZ, THREE.MathUtils.lerp(settleZ, finalZ, easeS), studioEmerge);
      const yNow = THREE.MathUtils.lerp(0.06, THREE.MathUtils.lerp(0.02, 0.0, easeS), studioEmerge);

      this.tmpPos.set(0, yNow, zNow);
      this.tmpTarget.set(0, 0, -4.0);
      fov = THREE.MathUtils.lerp(
        this.isPortrait ? 56 : 49,
        THREE.MathUtils.lerp(this.isPortrait ? 50 : 42, this.isPortrait ? 49 : 41.2, easeS),
        studioEmerge
      );
    }

    // Subtle organic breathing handheld micro-drift (rock-steady through cave walls so foreground rock never wobbles)
    const portalHeat =
      THREE.MathUtils.smoothstep(masterP, ACT123_END + 0.005, FIRE_PORTAL_PEAK) *
      (1.0 - THREE.MathUtils.smoothstep(masterP, FIRE_PORTAL_PEAK + 0.005, FIRE_PORTAL_PEAK + 0.045));
    const caveSteady = 1.0 - THREE.MathUtils.smoothstep(masterP, 0.08, 0.14) * (1.0 - THREE.MathUtils.smoothstep(masterP, ACT123_END, FIRE_PORTAL_PEAK)) * 0.85;
    const benchCalm = 1.0 - THREE.MathUtils.smoothstep(masterP, ZOETROPE_IRIS_START, ZOETROPE_FULL) * 0.68;
    const driftScale = dt > 0 ? (0.015 * caveSteady * benchCalm + portalHeat * 0.032) : 0;
    this.tmpPos.x += Math.sin(subtleTime * (0.55 + portalHeat * 6.0)) * driftScale;
    this.tmpPos.y += Math.cos(subtleTime * (0.42 + portalHeat * 7.5)) * driftScale * 0.65;

    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    let verticalSpeed = 0;
    let forwardSpeed = 0;
    if (this.hasPrev && dt > 0.0005) {
      verticalSpeed = (this.tmpPos.y - this.prevPos.y) / dt;
      forwardSpeed = (this.tmpPos.z - this.prevPos.z) / dt;
    }
    this.prevPos.copy(this.tmpPos);
    this.hasPrev = true;

    this.camera.position.copy(this.tmpPos);
    this.camera.lookAt(this.tmpTarget);

    return {
      position: this.tmpPos,
      target: this.tmpTarget,
      fov,
      verticalSpeed,
      forwardSpeed,
    };
  }
}
