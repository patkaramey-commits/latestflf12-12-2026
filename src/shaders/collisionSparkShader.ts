import * as THREE from 'three';

/**
 * GPU-Accelerated Photorealistic Stone Collision Spark Streak Ribbons
 * Renders velocity-aligned ballistic incandescent spark trails AND tumbling
 * irregular glowing flint fragments in a single instanced draw call.
 * Uses true HDR radiance (> 1.0) so only the hottest cores trigger selective bloom.
 */
const streakVertexShader = /* glsl */ `
  attribute vec3 aVel;       // Initial ejection velocity vector
  attribute vec4 aParams;    // x: delay, y: lifetime, z: drag, w: widthScale
  attribute vec4 aMisc;      // x: lengthScale, y: seed, z: isFragment (0=streak, 1=fragment), w: burstMode (0=scroll-burst, 1=live-micro)

  uniform vec3 uOrigin;
  uniform float uBurstTime;      // Scroll-synchronized elapsed seconds since stone impact
  uniform float uTime;           // Continuous real time for micro-crackle & turbulence
  uniform float uLiveIntensity;  // Intensity of subtle live sparks when paused right at collision
  uniform float uOpacity;
  uniform float uGravity;
  uniform float uAspect;

  varying vec2 vUv;
  varying float vTemp;
  varying float vAlpha;
  varying float vSeed;
  varying float vIsFrag;
  varying float vSpeedNorm;

  void main() {
    vUv = uv;
    vSeed = aMisc.y;
    vIsFrag = aMisc.z;

    float delay = aParams.x;
    float life = max(0.08, aParams.y);
    float drag = aParams.z;
    float widthScale = aParams.w;
    float lengthScale = aMisc.x;
    float isLive = aMisc.w;

    float age = 0.0;
    float modeAlpha = 1.0;

    if (isLive < 0.5) {
      // Primary scroll-driven radial flint collision burst
      age = uBurstTime - delay;
      modeAlpha = uOpacity;
    } else {
      // Subtle continuous micro-sparks crackling right at contact seam during collision window
      float cycle = life * 1.15;
      age = mod(uTime * 1.15 + vSeed * cycle * 7.0, cycle) - delay * 0.25;
      modeAlpha = uLiveIntensity * uOpacity;
    }

    if (age <= 0.0 || age >= life || modeAlpha < 0.005) {
      vAlpha = 0.0;
      vTemp = 0.0;
      vSpeedNorm = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float normAge = clamp(age / life, 0.0, 1.0);

    // Ballistic kinematics with exponential aerodynamic drag + gravity
    float expDrag = exp(-drag * age);
    float dragIntegral = (1.0 - expDrag) / max(0.001, drag);

    // Subtle organic air-current turbulence curl
    float turbPhase = age * 7.5 + vSeed * 37.0;
    vec3 turb = vec3(
      sin(turbPhase) * 0.075,
      cos(turbPhase * 0.82 + 1.3) * 0.04,
      sin(turbPhase * 1.15 + 2.7) * 0.05
    ) * (age * age);

    vec3 headPos = uOrigin
      + aVel * dragIntegral
      + vec3(0.0, -0.5 * uGravity * age * age, 0.0)
      + turb;

    vec3 vel = aVel * expDrag + vec3(0.0, -uGravity * age, 0.0);
    float speed = length(vel);
    vSpeedNorm = clamp(speed * 0.28, 0.0, 1.0);

    // Compute camera-billboarded ribbon aligned to instantaneous 3D velocity vector
    vec4 headClip = projectionMatrix * modelViewMatrix * vec4(headPos, 1.0);
    vec2 headNdc = headClip.xy / max(0.0001, headClip.w);

    // Motion-blurred tail position along negative velocity vector (shutter exposure ~1/48s)
    float streakDur = (isLive > 0.5 ? 0.026 : 0.048) * lengthScale * mix(0.65, 1.35, 1.0 - normAge * 0.35);
    vec3 tailPos = headPos - vel * streakDur;
    vec4 tailClip = projectionMatrix * modelViewMatrix * vec4(tailPos, 1.0);
    vec2 tailNdc = tailClip.xy / max(0.0001, tailClip.w);

    // Screen-space tangent direction (aspect-corrected so ribbons never distort on ultrawide/mobile)
    vec2 deltaScreen = (headNdc - tailNdc) * vec2(uAspect, 1.0);
    float screenLen = length(deltaScreen);
    vec2 dir = screenLen > 0.0001
      ? deltaScreen / screenLen
      : normalize(vec2(aVel.x, aVel.y) + vec2(0.001));
    vec2 perp = vec2(-dir.y, dir.x);

    // Perspective distance scale
    vec4 mvPos = modelViewMatrix * vec4(headPos, 1.0);
    float distScale = 4.65 / max(0.8, -mvPos.z);

    // Irregular fragments stay compact; streaks elongate into razor-fine incandescent golden needles
    float baseWidth = (vIsFrag > 0.5 ? 0.0105 : 0.0038) * widthScale * distScale;
    float minLen = (vIsFrag > 0.5 ? baseWidth * 1.4 : baseWidth * 3.0);
    float maxLen = vIsFrag > 0.5 ? baseWidth * 2.2 : 0.30 * lengthScale * distScale;
    float finalLen = clamp(screenLen, minLen, maxLen);

    // Taper tail width cleanly so sparks look like crisp photographic spark filaments
    float alongT = uv.y; // 1.0 = leading hot tip, 0.0 = trailing tail
    float widthTaper = vIsFrag > 0.5 ? 1.0 : mix(0.24, 1.0, pow(alongT, 0.72));

    vec2 offsetAspect =
      dir * ((alongT - 1.0) * finalLen) +
      perp * (position.x * 2.0 * baseWidth * widthTaper);

    vec2 finalNdc = headNdc + offsetAspect / vec2(uAspect, 1.0);
    gl_Position = vec4(finalNdc * headClip.w, headClip.z, headClip.w);

    // Physical blackbody cooling temperature: brief white-hot birth -> rich golden-orange -> crimson
    float tempCurve = pow(max(0.0, 1.0 - normAge), 1.15);
    float crackle = 0.85 + 0.15 * sin(uTime * 38.0 + vSeed * 91.0 + normAge * 14.0);
    vTemp = clamp(tempCurve * crackle, 0.0, 1.0);

    // Rapid birth, smooth natural fadeout
    float envIn = smoothstep(0.0, 0.035, normAge);
    float envOut = 1.0 - smoothstep(0.50, 1.0, normAge);
    float shimmer = 0.78 + 0.22 * sin(vSeed * 43.0 + age * 28.0);
    vAlpha = envIn * envOut * modeAlpha * shimmer;
  }
`;

const streakFragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying float vTemp;
  varying float vAlpha;
  varying float vSeed;
  varying float vIsFrag;
  varying float vSpeedNorm;

  float hash12(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    if (vAlpha < 0.008) {
      discard;
    }

    // vUv.x: 0..1 across width, vUv.y: 0=tail -> 1=hot leading tip
    float dx = (vUv.x - 0.5) * 2.0;
    float along = vUv.y;

    float shape = 0.0;
    float coreHot = 0.0;

    if (vIsFrag > 0.5) {
      // Irregular tumbling faceted glowing flint fragment (never a smooth round dot!)
      vec2 p = (vUv - 0.5) * 2.0;
      float ang = atan(p.y, p.x) + vSeed * 6.2831;
      float facet = 0.72 + 0.28 * sin(ang * 3.0 + vSeed * 19.0) * cos(ang * 2.0 - vSeed * 11.0);
      float r = length(p * vec2(1.15, 0.88)) / max(0.35, facet);
      shape = smoothstep(1.0, 0.18, r);
      coreHot = smoothstep(0.55, 0.05, r);
    } else {
      // Razor-sharp incandescent spark streak: bright intense head, fine glowing tapering filament tail
      float crossProfile = exp(-dx * dx * 5.8);
      float headCap = smoothstep(1.0, 0.86, along);
      float tailFade = pow(smoothstep(0.0, 0.92, along), 1.35);

      // Subtle hot leading droplet right at the spark tip
      vec2 tipD = vec2(dx * 1.15, (along - 0.88) * 6.5);
      float tipCore = exp(-dot(tipD, tipD) * 1.9);

      shape = crossProfile * tailFade * headCap * 0.88 + tipCore * 0.95;
      coreHot = tipCore * 0.9 + crossProfile * pow(along, 2.2) * 0.55;
    }

    // Blackbody incandescent gradient: rich crimson -> fiery orange -> bright golden-yellow -> selective white-hot tip
    float localTemp = clamp(vTemp * mix(0.45, 1.05, along), 0.0, 1.0);

    vec3 cCrimson = vec3(0.75, 0.08, 0.005);
    vec3 cOrange  = vec3(1.00, 0.30, 0.02);
    vec3 cGold    = vec3(1.00, 0.68, 0.14);
    vec3 cWhite   = vec3(1.00, 0.94, 0.78);

    vec3 col = mix(cCrimson, cOrange, smoothstep(0.05, 0.42, localTemp));
    col = mix(col, cGold, smoothstep(0.38, 0.78, localTemp));
    col = mix(col, cWhite, smoothstep(0.78, 0.99, localTemp) * coreHot * 0.82);

    // Controlled HDR radiance boost: golden-orange trails stay rich & saturated while hottest tips trigger selective bloom
    float hdrBoost = mix(1.0, 2.35, coreHot * localTemp) * (0.85 + 0.30 * vSpeedNorm);
    col *= hdrBoost;

    float alpha = clamp(shape * vAlpha, 0.0, 1.0);
    if (alpha < 0.008) {
      discard;
    }

    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

export function createCollisionStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: streakVertexShader,
    fragmentShader: streakFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uOrigin: { value: new THREE.Vector3(0, 21.6, 3.5) },
      uBurstTime: { value: 0 },
      uTime: { value: 0 },
      uLiveIntensity: { value: 0 },
      uOpacity: { value: 0 },
      uGravity: { value: 6.85 },
      uAspect: { value: 16 / 9 },
    },
  });
}

/**
 * Compact White-Hot Central Ignition Core right at the physical flint collision seam.
 * Asymmetric micro-plasma core + crisp directional rays + restrained golden glow.
 * Never a flat circular orb or screen-washing explosion.
 */
const flashVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const flashFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    if (uIntensity < 0.004) {
      discard;
    }

    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);

    // Asymmetric jagged flint-contact ignition spikes (never a uniform sphere)
    float rayN1 = noise(vec2(cos(ang) * 4.2 + uTime * 3.5, sin(ang) * 4.2 - uTime * 2.8));
    float rayN2 = noise(vec2(cos(ang * 2.0) * 6.5, sin(ang * 2.0) * 6.5 + uTime * 5.0));
    float spikes = pow(clamp(rayN1 * 0.65 + rayN2 * 0.35, 0.0, 1.0), 1.8);

    // 1. Small razor-sharp white-hot flint contact ignition point (never a big white orb!)
    float whiteCore = exp(-r * r * 145.0);
    // 2. Compact jagged molten golden-orange inner contact burst
    float innerBurst = exp(-r * mix(14.5, 6.8, spikes)) * (0.45 + 0.65 * spikes);
    // 3. Restrained warm fiery scatter tightly around the stone contact seam
    float softGlow = exp(-r * 5.2) * (1.0 - smoothstep(0.45, 1.0, r)) * 0.20;
    // 4. Crisp horizontal flint strike micro-glint
    float glint = exp(-abs(p.y) * 44.0) * exp(-abs(p.x) * 4.8) * 0.26;

    float flicker = 0.88 + 0.12 * sin(uTime * 31.0) * cos(uTime * 19.3);

    vec3 col = vec3(0.0);
    col += vec3(1.00, 0.32, 0.03) * softGlow * 0.95;
    col += vec3(1.00, 0.58, 0.12) * (innerBurst * 1.45 + glint * 1.05);
    col += vec3(1.00, 0.96, 0.86) * whiteCore * 2.65;

    col *= uIntensity * flicker;
    float alpha = clamp((whiteCore + innerBurst * 0.78 + softGlow + glint) * uIntensity, 0.0, 1.0);
    if (alpha < 0.005) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createCollisionFlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: flashVertexShader,
    fragmentShader: flashFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
  });
}

/**
 * Depth-Aware Optical Bokeh Airborne Dust Motes.
 * Particles near the focal plane stay tiny & crisp; particles closer to the cinema
 * lens expand naturally into soft circular bokeh discs illuminated by the spark.
 */
const dustVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;

  uniform float uPixelRatio;
  uniform float uFocusDist;
  uniform float uDofStrength;
  uniform float uSparkIntensity;
  uniform vec3 uSparkWorldPos;

  varying float vBokeh;
  varying float vSparkLit;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vSeed = aSeed;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    gl_Position = projectionMatrix * mvPos;

    float viewDist = max(0.35, -mvPos.z);

    // Circle of confusion relative to stone focal plane (4.65 units)
    float distFromFocus = abs(viewDist - uFocusDist);
    // Foreground particles closer than hands get creamy cinema bokeh
    float fgBias = viewDist < uFocusDist ? 1.55 : 0.72;
    float coc = clamp((distFromFocus / max(1.0, viewDist)) * fgBias * uDofStrength, 0.0, 1.0);
    vBokeh = coc;

    // Proximity to dynamic spark point light
    float sparkDist = distance(worldPos.xyz, uSparkWorldPos);
    vSparkLit = exp(-sparkDist * 0.42) * uSparkIntensity;

    // Fade very near camera clipping plane smoothly
    float nearFade = smoothstep(0.45, 1.45, viewDist);
    // Conserve energy as bokeh disc expands (larger disc = softer peak opacity)
    float energyConserv = mix(1.0, 0.36, coc);
    vAlpha = nearFade * energyConserv;

    float basePx = aSize * uPixelRatio * (180.0 / viewDist);
    float bokehBoost = mix(1.0, 3.6, coc);
    gl_PointSize = clamp(basePx * bokehBoost, 1.5, 44.0);
  }
`;

const dustFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;

  varying float vBokeh;
  varying float vSparkLit;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    // Sharp pinpoint dust near focal plane -> soft optical circular bokeh disc with subtle ring edge when out of focus
    float sharpDot = exp(-r * r * 6.0);
    float bokehDisc = smoothstep(1.0, 0.52, r) * (0.76 + 0.24 * smoothstep(0.35, 0.82, r));
    float profile = mix(sharpDot, bokehDisc, vBokeh);

    // Subtle organic shimmer as dust tumbles through dim cave light
    float glint = 0.72 + 0.28 * sin(uTime * 1.4 + vSeed * 41.0);

    vec3 ambientDust = vec3(0.68, 0.54, 0.42);
    vec3 sparkWarmDust = vec3(1.00, 0.62, 0.22);
    vec3 col = mix(ambientDust, sparkWarmDust, clamp(vSparkLit * 1.35, 0.0, 1.0));
    col *= (0.65 + vSparkLit * 1.15) * glint;

    float alpha = clamp(profile * vAlpha * uOpacity * (0.65 + vSparkLit * 0.9), 0.0, 0.75);
    if (alpha < 0.006) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createBokehDustMaterial(pixelRatio: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: dustVertexShader,
    fragmentShader: dustFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: pixelRatio },
      uFocusDist: { value: 4.65 },
      uDofStrength: { value: 1.0 },
      uSparkIntensity: { value: 0.0 },
      uSparkWorldPos: { value: new THREE.Vector3(0, 21.6, 3.5) },
      uOpacity: { value: 0.34 },
      uTime: { value: 0.0 },
    },
  });
}
