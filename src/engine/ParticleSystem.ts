import * as THREE from 'three';
import { createVolumetricSparkMaterial } from '../shaders/sparkShader';
import { createEmberParticleMaterial } from '../shaders/emberParticleShader';
import {
  createCollisionStreakMaterial,
  createCollisionFlashMaterial,
  createBokehDustMaterial,
} from '../shaders/collisionSparkShader';

function createSoftGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
  grad.addColorStop(0.0, 'rgba(255, 244, 196, 1.0)');
  grad.addColorStop(0.20, 'rgba(255, 181, 46, 0.92)');
  grad.addColorStop(0.50, 'rgba(255, 106, 0, 0.38)');
  grad.addColorStop(1.0, 'rgba(255, 69, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSmokeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(182, 118, 84, 0.24)');
  grad.addColorStop(0.45, 'rgba(104, 62, 42, 0.12)');
  grad.addColorStop(1.0, 'rgba(18, 9, 7, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildEmberGroupPoints(
  count: number,
  depthGroup: 0 | 1 | 2,
  pixelRatio: number
): { points: THREE.Points; geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial } {
  const positions = new Float32Array(count * 3);
  const origins = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const stretches = new Float32Array(count);
  const groups = new Float32Array(count);

  const rand = (n: number) => ((Math.sin(n * 127.1 + depthGroup * 31.7) * 43758.5453) % 1 + 1) % 1;

  for (let i = 0; i < count; i++) {
    const r1 = rand(i * 3.1 + 1);
    const r2 = rand(i * 5.7 + 2);
    const r3 = rand(i * 7.3 + 3);
    const r4 = rand(i * 11.9 + 4);
    const r5 = rand(i * 13.3 + 5);

    const fromFire = r4 < (depthGroup === 1 ? 0.72 : 0.45);
    const ox = fromFire ? (r1 - 0.5) * 1.65 : (r1 - 0.5) * 12.5;
    const oy = fromFire ? -1.72 + r2 * 0.45 : -2.1 + r2 * 2.8;
    const oz =
      depthGroup === 0
        ? -2.8 + r3 * 1.4
        : depthGroup === 1
          ? -0.25 + r3 * 1.1
          : 1.4 + r3 * 1.8;

    origins[i * 3] = ox;
    origins[i * 3 + 1] = oy;
    origins[i * 3 + 2] = oz;

    velocities[i * 3] = (r3 - 0.5) * (fromFire ? 1.45 : 2.1);
    velocities[i * 3 + 1] = 0.14 + r5 * (depthGroup === 2 ? 0.22 : 0.18);
    velocities[i * 3 + 2] = (r2 - 0.5) * 0.4;

    seeds[i] = rand(i * 17.1 + 9);
    sizes[i] =
      depthGroup === 0
        ? 0.055 + r5 * 0.05
        : depthGroup === 1
          ? 0.085 + r5 * 0.085
          : 0.14 + r5 * 0.13;
    stretches[i] = 1.65 + r4 * 1.85;
    groups[i] = depthGroup;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
  geo.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aStretch', new THREE.BufferAttribute(stretches, 1));
  geo.setAttribute('aDepthGroup', new THREE.BufferAttribute(groups, 1));

  const mat = createEmberParticleMaterial(pixelRatio);
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = depthGroup === 0 ? 5.8 : depthGroup === 1 ? 8.6 : 16.0;
  return { points, geo, mat };
}

function buildCollisionSparkInstancedGeo(isMobile: boolean): THREE.InstancedBufferGeometry {
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;

  const primaryCount = isMobile ? 120 : 285;
  const liveCount = isMobile ? 42 : 95;
  const totalCount = primaryCount + liveCount;
  geo.instanceCount = totalCount;

  const aVel = new Float32Array(totalCount * 3);
  const aParams = new Float32Array(totalCount * 4); // delay, life, drag, widthScale
  const aMisc = new Float32Array(totalCount * 4);   // lengthScale, seed, isFragment, burstMode

  // Deterministic pseudo-random generator (organic non-uniform clusters, never circular rings)
  const hash = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };

  for (let i = 0; i < totalCount; i++) {
    const isLive = i >= primaryCount;
    const r1 = hash(i * 1.7 + 0.13);
    const r2 = hash(i * 3.3 + 2.41);
    const r3 = hash(i * 5.9 + 7.17);
    const r4 = hash(i * 8.1 + 13.7);
    const r5 = hash(i * 11.3 + 19.3);
    const r6 = hash(i * 14.9 + 29.1);
    const r7 = hash(i * 19.7 + 41.9);

    // Natural grazing flint-strike angular distribution:
    // Biased into irregular directional jets (up-left, down-right, outward radial sprays)
    // avoiding uniform circular rings or spirals.
    let theta: number;
    if (r1 < 0.34) {
      // Upper-left & upper-right energetic glancing sprays
      const side = r2 < 0.5 ? 0.0 : Math.PI;
      theta = side + (r3 - 0.35) * 1.15 + (r2 < 0.5 ? 0.35 : -0.35);
    } else if (r1 < 0.68) {
      // Downward-sweeping gravity-assisted cascade fan
      theta = -Math.PI * 0.5 + (r2 - 0.5) * 2.15;
    } else {
      // Wide irregular 360-degree scatter with clumped jitter
      theta = r2 * Math.PI * 2 + (r3 - 0.5) * 0.85;
    }

    // Power-law speed distribution: wide high-speed fiery needles + arcing mid sparks + tumbling glowing fragments
    const isFragment = !isLive && r4 > 0.85;
    const isFastNeedle = !isFragment && r4 < 0.46;

    let speed: number;
    if (isLive) {
      speed = 1.85 + Math.pow(r5, 1.2) * 4.8;
    } else if (isFragment) {
      speed = 1.45 + r5 * 3.1;
    } else if (isFastNeedle) {
      speed = 4.6 + Math.pow(r5, 0.82) * 7.2;
    } else {
      speed = 2.1 + Math.pow(r5, 1.1) * 4.6;
    }

    // 3D depth spray (some sparks fly slightly toward camera, some deeper into cave)
    const zAngle = (r6 - 0.48) * 1.05;
    const cosZ = Math.cos(zAngle);
    const vx = Math.cos(theta) * cosZ * speed;
    const vy = Math.sin(theta) * cosZ * speed + (isFastNeedle ? 0.85 : 0.35);
    const vz = Math.sin(zAngle) * speed * 0.58;

    aVel[i * 3] = vx;
    aVel[i * 3 + 1] = vy;
    aVel[i * 3 + 2] = vz;

    const delay = isLive
      ? r7 * 0.12
      : isFastNeedle
        ? r7 * 0.032
        : 0.01 + r7 * 0.085;

    const life = isLive
      ? 0.28 + r3 * 0.38
      : isFragment
        ? 0.58 + r3 * 0.52
        : isFastNeedle
          ? 0.32 + r3 * 0.42
          : 0.46 + r3 * 0.56;

    const drag = isFragment ? 0.48 + r6 * 0.45 : isFastNeedle ? 1.15 + r6 * 1.05 : 0.78 + r6 * 0.72;
    const widthScale = isFragment
      ? 0.82 + r6 * 0.92
      : isFastNeedle
        ? 0.48 + r6 * 0.52
        : 0.62 + r6 * 0.74;

    aParams[i * 4] = delay;
    aParams[i * 4 + 1] = life;
    aParams[i * 4 + 2] = drag;
    aParams[i * 4 + 3] = widthScale;

    const lengthScale = isFragment
      ? 0.45
      : isFastNeedle
        ? 1.25 + r2 * 1.35
        : 0.82 + r2 * 0.92;

    aMisc[i * 4] = lengthScale;
    aMisc[i * 4 + 1] = r1 * 0.63 + r7 * 0.37;
    aMisc[i * 4 + 2] = isFragment ? 1.0 : 0.0;
    aMisc[i * 4 + 3] = isLive ? 1.0 : 0.0;
  }

  geo.setAttribute('aVel', new THREE.InstancedBufferAttribute(aVel, 3));
  geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(aParams, 4));
  geo.setAttribute('aMisc', new THREE.InstancedBufferAttribute(aMisc, 4));

  return geo;
}

export class ParticleSystem {
  public readonly group = new THREE.Group();
  private glowTex: THREE.CanvasTexture;
  private smokeTex: THREE.CanvasTexture;

  // Volumetric GLSL Hero Falling Spark (continuous from P=0.14 through P=0.67)
  private heroSparkMesh: THREE.Mesh;
  private heroSparkMat: THREE.ShaderMaterial;
  private heroHaloSprite: THREE.Sprite;

  // Delicate falling spark trail
  private trailCount: number;
  private trailGeo: THREE.BufferGeometry;
  private trailPos: Float32Array;
  private trailMat: THREE.PointsMaterial;
  private trailPoints: THREE.Points;

  // GPU-accelerated Photorealistic Stone Collision Spark Streaks + Central Ignition Core (Scene 01)
  private collisionStreaksGeo: THREE.InstancedBufferGeometry;
  private collisionStreaksMat: THREE.ShaderMaterial;
  private collisionStreaksMesh: THREE.Mesh;

  private collisionFlashGeo: THREE.PlaneGeometry;
  private collisionFlashMat: THREE.ShaderMaterial;
  private collisionFlashMesh: THREE.Mesh;

  // Depth-Aware Optical Bokeh Cave Dust Motes (Scenes 01 & 02)
  private dustCount: number;
  private dustGeo: THREE.BufferGeometry;
  private dustPos: Float32Array;
  private dustBase: Float32Array;
  private dustMat: THREE.ShaderMaterial;
  private dustPoints: THREE.Points;

  // Campfire smoke wisps (Scene 03)
  private smokeCount: number;
  private smokeGeo: THREE.BufferGeometry;
  private smokePos: Float32Array;
  private smokeSeed: Float32Array;
  private smokeMat: THREE.PointsMaterial;
  private smokePoints: THREE.Points;

  // Three distinct GPU-animated elongated ember depth layers (Scene 03)
  private bgEmbers: ReturnType<typeof buildEmberGroupPoints>;
  private midEmbers: ReturnType<typeof buildEmberGroupPoints>;
  private fgEmbers: ReturnType<typeof buildEmberGroupPoints>;

  constructor(isMobile: boolean) {
    this.glowTex = createSoftGlowTexture();
    this.smokeTex = createSmokeTexture();

    this.trailCount = isMobile ? 38 : 72;
    this.dustCount = isMobile ? 54 : 115;
    this.smokeCount = isMobile ? 10 : 20;

    const pr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);

    // 1. Volumetric GLSL Hero Falling Spark + soft bloom (preserved for Scene 01 -> 02 -> 03 transition)
    const sparkGeo = new THREE.PlaneGeometry(1, 1);
    this.heroSparkMat = createVolumetricSparkMaterial();
    this.heroSparkMesh = new THREE.Mesh(sparkGeo, this.heroSparkMat);
    this.heroSparkMesh.renderOrder = 20;

    const haloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xff9a2e,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      opacity: 0,
    });
    this.heroHaloSprite = new THREE.Sprite(haloMat);
    this.heroHaloSprite.renderOrder = 19;
    this.group.add(this.heroHaloSprite, this.heroSparkMesh);

    // 2. Irregular glowing ember trail streaming upward behind the falling spark
    this.trailCount = isMobile ? 52 : 96;
    this.trailPos = new Float32Array(this.trailCount * 3);
    const trailColors = new Float32Array(this.trailCount * 3);
    for (let i = 0; i < this.trailCount; i++) {
      const f = i / Math.max(1, this.trailCount - 1);
      // Warm white-gold near the spark core tapering to rich molten amber-orange higher up
      const c = new THREE.Color().setRGB(
        1.0,
        THREE.MathUtils.lerp(0.88, 0.36, Math.pow(f, 0.72)),
        THREE.MathUtils.lerp(0.55, 0.05, Math.pow(f, 0.62))
      );
      trailColors[i * 3] = c.r;
      trailColors[i * 3 + 1] = c.g;
      trailColors[i * 3 + 2] = c.b;
    }
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));
    this.trailMat = new THREE.PointsMaterial({
      map: this.glowTex,
      vertexColors: true,
      size: 0.072,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      opacity: 0,
    });
    this.trailPoints = new THREE.Points(this.trailGeo, this.trailMat);
    this.trailPoints.frustumCulled = false;
    this.trailPoints.renderOrder = 18;
    this.group.add(this.trailPoints);

    // 3a. GPU-Accelerated Stone Collision Velocity-Aligned Spark Streaks & Glowing Fragments
    this.collisionStreaksGeo = buildCollisionSparkInstancedGeo(isMobile);
    this.collisionStreaksMat = createCollisionStreakMaterial();
    this.collisionStreaksMesh = new THREE.Mesh(this.collisionStreaksGeo, this.collisionStreaksMat);
    this.collisionStreaksMesh.frustumCulled = false;
    this.collisionStreaksMesh.renderOrder = 22;
    this.group.add(this.collisionStreaksMesh);

    // 3b. Compact White-Hot Central Flint Ignition Core
    this.collisionFlashGeo = new THREE.PlaneGeometry(1, 1);
    this.collisionFlashMat = createCollisionFlashMaterial();
    this.collisionFlashMesh = new THREE.Mesh(this.collisionFlashGeo, this.collisionFlashMat);
    this.collisionFlashMesh.frustumCulled = false;
    this.collisionFlashMesh.renderOrder = 23;
    this.group.add(this.collisionFlashMesh);

    // 4. Depth-Aware Optical Bokeh Atmospheric Cave Dust Motes (Scenes 01 & 02)
    this.dustPos = new Float32Array(this.dustCount * 3);
    this.dustBase = new Float32Array(this.dustCount * 3);
    const dustSizes = new Float32Array(this.dustCount);
    const dustSeeds = new Float32Array(this.dustCount);

    for (let i = 0; i < this.dustCount; i++) {
      const bx = ((Math.sin(i * 12.9898 + 1.3) * 43758.5453) % 1 + 1) % 1;
      const by = ((Math.sin(i * 78.233 + 4.7) * 19341.123) % 1 + 1) % 1;
      const bz = ((Math.sin(i * 39.425 + 9.1) * 28471.713) % 1 + 1) % 1;
      const bs = ((Math.sin(i * 63.17 + 2.9) * 15731.41) % 1 + 1) % 1;

      // Distribute across 3 optical depth zones:
      // 40% foreground bokeh (closer than hands: z 4.8..7.0),
      // 35% focal-plane crisp specks (z 2.4..4.6),
      // 25% deeper cave ambient dust (z -2.2..1.8)
      let zPos: number;
      if (i % 5 < 2) {
        zPos = 4.9 + bz * 2.15;
      } else if (i % 5 < 4) {
        zPos = 2.4 + bz * 2.2;
      } else {
        zPos = -2.0 + bz * 3.8;
      }

      // Concentrate ~65% inside Scene 01 cave volume (Y: 16..27) and ~35% along cliff descent (Y: 3..16)
      const inScene1 = i < this.dustCount * 0.68;
      const yPos = inScene1 ? 16.5 + by * 10.5 : 2.5 + by * 14.5;
      const xSpread = zPos > 4.8 ? 9.5 : 14.0;

      this.dustBase[i * 3] = (bx - 0.5) * xSpread;
      this.dustBase[i * 3 + 1] = yPos;
      this.dustBase[i * 3 + 2] = zPos;
      dustSizes[i] = 0.032 + bs * 0.048;
      dustSeeds[i] = bs;
    }

    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizes, 1));
    this.dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 1));
    this.dustMat = createBokehDustMaterial(pr);
    this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.renderOrder = 24;
    this.group.add(this.dustPoints);

    // 5. Campfire rising starter/ambient smoke (Scene 03)
    this.smokePos = new Float32Array(this.smokeCount * 3);
    this.smokeSeed = new Float32Array(this.smokeCount * 2);
    for (let i = 0; i < this.smokeCount; i++) {
      this.smokeSeed[i * 2] = i / this.smokeCount;
      this.smokeSeed[i * 2 + 1] = (((i * 29) % 100) / 100 - 0.5) * 0.9;
    }
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));
    this.smokeMat = new THREE.PointsMaterial({
      map: this.smokeTex,
      color: 0xa65a36,
      size: 1.45,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      opacity: 0,
    });
    this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.renderOrder = 8.2;
    this.group.add(this.smokePoints);

    // 6. Three-depth GPU elongated fire embers (Scene 03)
    this.bgEmbers = buildEmberGroupPoints(isMobile ? 22 : 46, 0, pr);
    this.midEmbers = buildEmberGroupPoints(isMobile ? 36 : 78, 1, pr);
    this.fgEmbers = buildEmberGroupPoints(isMobile ? 14 : 30, 2, pr);
    this.group.add(this.bgEmbers.points, this.midEmbers.points, this.fgEmbers.points);
  }

  public setPixelRatio(pr: number): void {
    this.bgEmbers.mat.uniforms.uPixelRatio.value = pr;
    this.midEmbers.mat.uniforms.uPixelRatio.value = pr;
    this.fgEmbers.mat.uniforms.uPixelRatio.value = pr;
    this.dustMat.uniforms.uPixelRatio.value = pr;
  }

  public setAspect(aspect: number): void {
    this.collisionStreaksMat.uniforms.uAspect.value = aspect;
  }

  public update(
    progress: number,
    time: number,
    camera: THREE.Camera,
    strikeOriginWorld: THREE.Vector3,
    heroSparkWorld: THREE.Vector3,
    heroSparkOpacity: number,
    heroSparkScale: number,
    heroSparkStreak: number,
    fireCenterWorld: THREE.Vector3,
    fireIntensity: number,
    strikeFlashIntensity: number,
    dofStrength: number,
    portalSurge = 0,
    shadowsEmberYOffset = 0,
    shadowsEmberZOffset = 0,
    emberFade = 1
  ): void {
    // 1. Volumetric Hero Falling Spark (preserved transition into Scene 02 & Scene 03)
    this.heroSparkMesh.visible = heroSparkOpacity > 0.008;
    this.heroHaloSprite.visible = heroSparkOpacity > 0.008;
    if (this.heroSparkMesh.visible) {
      this.heroSparkMesh.position.copy(heroSparkWorld);
      this.heroSparkMesh.quaternion.copy(camera.quaternion);
      this.heroSparkMesh.scale.set(heroSparkScale, heroSparkScale * 1.65, 1);

      this.heroSparkMat.uniforms.uTime.value = time;
      this.heroSparkMat.uniforms.uOpacity.value = heroSparkOpacity;
      this.heroSparkMat.uniforms.uStreak.value = heroSparkStreak;
      this.heroSparkMat.uniforms.uIntensity.value =
        1.15 + 0.55 * THREE.MathUtils.smoothstep(progress, 0.17, 0.27);

      this.heroHaloSprite.position.set(
        heroSparkWorld.x,
        heroSparkWorld.y - heroSparkScale * 0.16,
        heroSparkWorld.z - 0.02
      );
      this.heroHaloSprite.scale.setScalar(heroSparkScale * 0.92);
      this.heroHaloSprite.material.opacity = heroSparkOpacity * 0.17;
    }

    // 2. Tapering irregular glowing ember trail streaming behind the falling spark
    // Only unfurls once the hands part and the spark begins descending (never shoots upward through Scene 01 title!)
    const trailUnfurl = THREE.MathUtils.smoothstep(progress, 0.275, 0.365);
    const trailVis =
      trailUnfurl *
      (1.0 - THREE.MathUtils.smoothstep(progress, 0.64, 0.685));
    this.trailMat.opacity = trailVis * 0.92;
    this.trailPoints.visible = trailVis > 0.01;
    if (this.trailPoints.visible) {
      const wakeLength = (0.55 + heroSparkStreak * 1.15) * (0.25 + trailUnfurl * 0.75);
      for (let i = 0; i < this.trailCount; i++) {
        const f = i / Math.max(1, this.trailCount - 1);
        const fSpread = Math.pow(f, 0.82);
        // Organic ascending ember ribbon with irregular scatter (tight near teardrop core, drifting wider above)
        const seedA = Math.sin(i * 19.37 + 1.1);
        const seedB = Math.cos(i * 31.13 + 4.7);
        const seedC = Math.sin(i * 47.91 + 2.3);
        const isPeelOff = (i % 3 === 0) ? 2.15 : 0.78;
        const ribbonSway = Math.sin(time * 4.2 + f * 7.2) * 0.085 * fSpread;
        const driftX = (seedA * 0.14 + Math.sin(time * 2.9 + i * 2.1) * 0.055) * fSpread * isPeelOff;
        const driftZ = seedB * 0.12 * fSpread;
        const jitterY = seedC * 0.16 * fSpread;
        const riseY = Math.pow(f, 1.18) * (1.25 + 3.55 * wakeLength) + jitterY;
        this.trailPos[i * 3] = heroSparkWorld.x + ribbonSway + driftX;
        this.trailPos[i * 3 + 1] = heroSparkWorld.y - 0.06 + riseY;
        this.trailPos[i * 3 + 2] = heroSparkWorld.z + driftZ;
      }
      this.trailGeo.attributes.position.needsUpdate = true;
    }

    // 3a. GPU-Accelerated Stone Collision Spark Burst (synchronized to flint impact P = 0.132 -> 0.33)
    const burstNorm = THREE.MathUtils.clamp((progress - 0.130) / 0.195, 0, 1);
    const burstTime = burstNorm * 0.98;
    const burstOpacity =
      THREE.MathUtils.smoothstep(progress, 0.134, 0.154) *
      (1.0 - THREE.MathUtils.smoothstep(progress, 0.27, 0.34));
    // Subtle live micro-sparks strictly inside peak contact zone (never continuous explosions)
    const liveContact =
      THREE.MathUtils.smoothstep(progress, 0.145, 0.168) *
      (1.0 - THREE.MathUtils.smoothstep(progress, 0.205, 0.245));

    this.collisionStreaksMesh.visible = burstOpacity > 0.006;
    if (this.collisionStreaksMesh.visible) {
      this.collisionStreaksMat.uniforms.uOrigin.value.copy(strikeOriginWorld);
      this.collisionStreaksMat.uniforms.uBurstTime.value = burstTime;
      this.collisionStreaksMat.uniforms.uTime.value = time;
      this.collisionStreaksMat.uniforms.uLiveIntensity.value = liveContact * 0.85;
      this.collisionStreaksMat.uniforms.uOpacity.value = burstOpacity;
    }

    // 3b. Compact White-Hot Central Ignition Core right at flint impact seam
    this.collisionFlashMesh.visible = strikeFlashIntensity > 0.006;
    if (this.collisionFlashMesh.visible) {
      const flashSize = 0.46 + strikeFlashIntensity * 0.24;
      this.collisionFlashMesh.position.copy(strikeOriginWorld);
      this.collisionFlashMesh.quaternion.copy(camera.quaternion);
      this.collisionFlashMesh.scale.set(flashSize, flashSize, 1);
      this.collisionFlashMat.uniforms.uTime.value = time;
      this.collisionFlashMat.uniforms.uIntensity.value = strikeFlashIntensity * 0.92;
    }

    // 4. Depth-Aware Optical Bokeh Atmospheric Dust Motes (Scenes 01 & 02)
    const dustVis = 1.0 - THREE.MathUtils.smoothstep(progress, 0.55, 0.72);
    this.dustPoints.visible = dustVis > 0.02;
    if (this.dustPoints.visible) {
      const camShiftX = camera.position.x * 0.65;
      for (let i = 0; i < this.dustCount; i++) {
        const idx = i * 3;
        const speed = 0.28 + (i % 5) * 0.06;
        this.dustPos[idx] = this.dustBase[idx] + Math.sin(time * speed + i * 1.13) * 0.28 - camShiftX;
        this.dustPos[idx + 1] =
          this.dustBase[idx + 1] + Math.cos(time * speed * 0.85 + i * 0.71) * 0.22 + Math.sin(time * 0.18 + i) * 0.14;
        this.dustPos[idx + 2] = this.dustBase[idx + 2] + Math.sin(time * 0.25 + i * 2.1) * 0.12;
      }
      this.dustGeo.attributes.position.needsUpdate = true;
      this.dustMat.uniforms.uOpacity.value = 0.36 * dustVis;
      this.dustMat.uniforms.uTime.value = time;
      this.dustMat.uniforms.uDofStrength.value = dofStrength;
      this.dustMat.uniforms.uSparkIntensity.value = strikeFlashIntensity;
      this.dustMat.uniforms.uSparkWorldPos.value.copy(strikeOriginWorld);
    }

    // 5. Campfire starter & gentle upper smoke wisps (Scene 03 & Shadows)
    const kindlingSmoke =
      (THREE.MathUtils.smoothstep(progress, 0.635, 0.68) * 0.14 + fireIntensity * 0.16) * emberFade;
    this.smokeMat.opacity = kindlingSmoke * (1.0 - portalSurge * 0.6);
    this.smokePoints.visible = this.smokeMat.opacity > 0.02;
    if (this.smokePoints.visible) {
      for (let i = 0; i < this.smokeCount; i++) {
        const phase = this.smokeSeed[i * 2];
        const drift = this.smokeSeed[i * 2 + 1];
        const life = (phase + time * 0.13) % 1;
        this.smokePos[i * 3] =
          fireCenterWorld.x + drift * (0.14 + life * 1.1) + Math.sin(time * 1.1 + i) * 0.16;
        this.smokePos[i * 3 + 1] = fireCenterWorld.y + 0.15 + life * 2.9;
        this.smokePos[i * 3 + 2] = fireCenterWorld.z - 0.05;
      }
      this.smokeGeo.attributes.position.needsUpdate = true;
    }

    // 6. Three-depth GPU elongated ember particle layers (Scene 03 -> Fire Zoom Surge -> Shadows bottom campfire)
    const emberVis = THREE.MathUtils.smoothstep(progress, 0.45, 0.68) * emberFade;
    const boostedFire = Math.min(1.85, fireIntensity + portalSurge * 0.95);
    for (const grp of [this.bgEmbers, this.midEmbers, this.fgEmbers]) {
      grp.points.visible = emberVis > 0.01;
      if (grp.points.visible) {
        grp.points.position.set(0, shadowsEmberYOffset, shadowsEmberZOffset);
        grp.mat.uniforms.uTime.value = time * (1.0 + portalSurge * 0.35);
        grp.mat.uniforms.uFireIntensity.value = boostedFire;
        grp.mat.uniforms.uOpacity.value = Math.min(1.0, emberVis + portalSurge * 0.4);
      }
    }
  }

  public dispose(): void {
    this.glowTex.dispose();
    this.smokeTex.dispose();
    this.heroSparkMesh.geometry.dispose();
    this.heroSparkMat.dispose();
    this.heroHaloSprite.material.dispose();
    this.trailGeo.dispose();
    this.trailMat.dispose();
    this.collisionStreaksGeo.dispose();
    this.collisionStreaksMat.dispose();
    this.collisionFlashGeo.dispose();
    this.collisionFlashMat.dispose();
    this.dustGeo.dispose();
    this.dustMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.bgEmbers.geo.dispose();
    this.bgEmbers.mat.dispose();
    this.midEmbers.geo.dispose();
    this.midEmbers.mat.dispose();
    this.fgEmbers.geo.dispose();
    this.fgEmbers.mat.dispose();
  }
}
