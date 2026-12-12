import * as THREE from 'three';

/**
 * Custom GLSL shaders for Section 05 ("05 THE LANTERN — A BEAM CUT THROUGH THE DUSK."):
 * 1. Dark Timber & Plaster Workshop Wall (`s5_bg_dee043cb.webp`) with live flickering warm
 *    amber bounce illumination from the oil lamp and right-projecting magic lantern beam.
 * 2. Mahogany Slotted Drum, Brass Gears, Table & Condenser Lens (`s5_drum_lens_ed82f59a.webp`)
 *    with surgical cutout artifact removal (stray white sky specks & jagged pink halo fringe)
 *    plus live internal oil-flame flicker glowing through the vertical slits & curved glass lens.
 * 3. Oil Lamp & Brass Parabolic Mirror (`s5_lamp_9e1d8bf3.webp`) with surgical isolation of
 *    the lamp silhouette (erasing stray cutout specks & blocky yellow cone cutout) plus live
 *    flickering flame radiance on the wick & brass reflector.
 * 4. Volumetric Flickering Magic-Lantern Light Beams + God-Rays + Drifting Golden Dust Motes
 *    (additive GPU shader projecting both the oil-lamp-to-drum cone and the dramatic right
 *    projector lens beam with animated optical ray shafts and organic flame flicker).
 */

const quadVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 1. Dark Plaster & Timber Wall Backdrop with Flickering Lantern Bounce Light
const lanternBgFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;

    vec3 col = texture2D(uMap, clamp(vUv, 0.002, 0.998)).rgb;

    // Subtle rich dusk contrast so dark plaster & wood match 05_The_LANTERN reference
    col = pow(max(col, vec3(0.0)), vec3(1.06)) * 0.96;

    // Warm flickering oil-lamp wall bounce behind the left lamp & center drum
    vec2 lampDelta = (vUv - vec2(0.24, 0.45)) * vec2(1.15, 1.45);
    float lampBounce = exp(-dot(lampDelta, lampDelta) * 5.2) * uFlicker;
    col += vec3(0.46, 0.25, 0.08) * lampBounce * 0.34;

    // Warm flickering projector beam wash spilling across the right plaster wall
    vec2 beamOrig = vec2(0.76, 0.46);
    vec2 dBeam = vUv - beamOrig;
    float bx = max(0.0, dBeam.x);
    float halfSpread = 0.065 + bx * 0.62;
    float inCone = smoothstep(-0.02, 0.04, dBeam.x) *
                   exp(-pow(dBeam.y / max(0.02, halfSpread), 2.0) * 1.45) *
                   exp(-bx * 1.65);
    col += vec3(0.72, 0.44, 0.16) * inCone * (0.48 * uFlicker);

    // Subtle atmospheric edge vignette framing the dusk workshop room
    vec2 vc = (vUv - 0.5) * vec2(1.15, 1.25);
    float vig = 1.0 - smoothstep(0.35, 0.92, length(vc)) * 0.34;
    col *= vig;

    gl_FragColor = vec4(col, uOpacity);
  }
`;

export function createLanternBgMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: lanternBgFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uFlicker: { value: 1.0 },
      uTime: { value: 0 },
    },
  });
}

// 2. Mahogany Slotted Drum, Gears, Wooden Table & Brass Projector Lens (Cleaned & Live-Flickering)
const lanternDrumLensFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;

    // Surgical region cleanup eliminating all scattered white cutout dots in empty sky/edges
    if (vUv.y > 0.652) discard;
    if (vUv.x < 0.352 && vUv.y > 0.312) discard;
    if (vUv.x > 0.809) discard;
    if (vUv.x > 0.762 && vUv.y < 0.372) discard;
    // Remove upper-right stray specks above the chimney/brass barrel
    if (vUv.x > 0.635 && vUv.y > 0.635) discard;

    vec4 tex = texture2D(uMap, clamp(vUv, 0.001, 0.999));

    // Smoothly clip the ragged yellow-pink halo cutout extending beyond the right curved glass dome
    // (Glass dome sits cleanly centered around (0.785, 0.495), extending right to ~0.806)
    vec2 domeD = (vUv - vec2(0.784, 0.494)) / vec2(0.023, 0.072);
    float outsideDomeRight = smoothstep(0.790, 0.795, vUv.x) * smoothstep(0.84, 1.04, length(domeD));
    float domeMask = 1.0 - outsideDomeRight;

    // Despill & clip any residual magenta/pink cutout fringe right along the glass rim
    float pinkness = clamp((tex.r - tex.g) * 0.65 + (tex.b - tex.g) * 0.85, 0.0, 1.0);
    float nearLensEdge = smoothstep(0.778, 0.804, vUv.x);
    float pinkCut = 1.0 - smoothstep(0.06, 0.18, pinkness * nearLensEdge);

    // Gentle vertical fade near very bottom of table leg so portrait viewports never show a hard leg crop
    float bottomLegBlend = smoothstep(0.005, 0.055, vUv.y);

    // Tight alpha cleanup to kill any 1-pixel stray edge fuzz
    float cleanA = smoothstep(0.14, 0.36, tex.a) * domeMask * pinkCut * bottomLegBlend;
    if (cleanA < 0.015) discard;

    vec3 col = tex.rgb;

    // Subtle warm flickering oil-flame illumination inside the mahogany drum slits!
    float inSlits = smoothstep(0.37, 0.40, vUv.x) * (1.0 - smoothstep(0.60, 0.63, vUv.x)) *
                    smoothstep(0.37, 0.40, vUv.y) * (1.0 - smoothstep(0.53, 0.57, vUv.y));
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    float slitGlow = inSlits * smoothstep(0.42, 0.82, luma);
    float slitPulse = 0.88 + 0.24 * uFlicker + 0.06 * sin(uTime * 11.5 + vUv.x * 28.0);
    col = mix(col, col * vec3(1.08, 0.99, 0.88) * slitPulse + vec3(0.14, 0.07, 0.01) * (uFlicker - 0.85), slitGlow * 0.85);

    // Warm flickering condenser lens glow right inside the curved glass dome
    float lensCore = exp(-dot(domeD, domeD) * 1.15) * smoothstep(0.772, 0.794, vUv.x);
    col += vec3(0.42, 0.27, 0.09) * lensCore * uFlicker;

    // Warm oil-lamp rim catchlight kissing the left edge of the mahogany drum & table
    vec2 leftWarmD = (vUv - vec2(0.36, 0.45)) * vec2(2.6, 2.2);
    float leftRim = exp(-dot(leftWarmD, leftWarmD) * 2.5);
    col += vec3(0.22, 0.12, 0.04) * leftRim * uFlicker;

    gl_FragColor = vec4(col, cleanA * uOpacity);
  }
`;

export function createLanternDrumLensMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: lanternDrumLensFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uFlicker: { value: 1.0 },
      uTime: { value: 0 },
    },
  });
}

// 3. Oil Lamp & Brass Parabolic Reflector Mirror (Surgically Isolated from Cutout Cone & Specks)
const lanternLampFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;

    // Tight silhouette bounding box of the mirror + glass chimney + turned walnut/brass base
    // Erases 100% of scattered sky specks AND 100% of the jagged yellow cutout beam!
    if (vUv.x < 0.094 || vUv.x > 0.258 || vUv.y < 0.292 || vUv.y > 0.598) discard;

    // Construct exact union mask of the 3 clean physical parts of the oil lamp:
    // (a) Brass oval reflector mirror on left: center (0.139, 0.494), radii (0.045, 0.098)
    vec2 mD = (vUv - vec2(0.139, 0.494)) / vec2(0.045, 0.098);
    float inMirror = 1.0 - smoothstep(0.95, 1.06, length(mD));

    // (b) Tapered curved glass hurricane chimney (excludes right-side flat yellow cutout wedge!)
    float chimneyWidth = mix(0.036, 0.029, smoothstep(0.44, 0.54, vUv.y));
    vec2 cD = (vUv - vec2(0.193, 0.478)) / vec2(chimneyWidth, 0.079);
    float inChimney = 1.0 - smoothstep(0.88, 1.03, length(cD));

    // (c) Turned walnut & brass lamp base + brass arm: x in [0.138..0.255], y in [0.295..0.422]
    vec2 bD = (vUv - vec2(0.196, 0.358)) / vec2(0.058, 0.064);
    float inBase = 1.0 - smoothstep(0.94, 1.05, max(abs(bD.x), abs(bD.y)));

    float lampRegion = clamp(max(inMirror, max(inChimney, inBase)), 0.0, 1.0);
    if (lampRegion < 0.01) discard;

    vec4 tex = texture2D(uMap, clamp(vUv, 0.001, 0.999));

    // Strip any residual flat yellow cutout cone bleed right of the glass chimney shoulder or top gap
    float inUpperGap = smoothstep(0.168, 0.178, vUv.x) * smoothstep(0.544, 0.556, vUv.y);
    float rightShoulderWedge = smoothstep(0.220, 0.229, vUv.x) * smoothstep(0.424, 0.438, vUv.y);
    float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
    float yellowConeBleed = max(inUpperGap * smoothstep(0.70, 0.86, luma), rightShoulderWedge);
    float cleanA = smoothstep(0.16, 0.38, tex.a) * lampRegion * (1.0 - yellowConeBleed);
    if (cleanA < 0.015) discard;

    vec3 col = tex.rgb;

    // Live flickering flame core radiance inside the glass chimney (0.196, 0.456)
    vec2 flameD = (vUv - vec2(0.196, 0.456)) * vec2(18.0, 11.5);
    float flameGlow = exp(-dot(flameD, flameD) * 1.35);
    float microFlutter = 0.92 + 0.12 * sin(uTime * 15.7) + 0.06 * cos(uTime * 27.3);
    col += vec3(0.45, 0.28, 0.07) * flameGlow * uFlicker * microFlutter;

    // Synchronized flickering reflection inside the concave brass mirror (0.132, 0.468)
    vec2 reflD = (vUv - vec2(0.132, 0.468)) * vec2(22.0, 13.0);
    float reflGlow = exp(-dot(reflD, reflD) * 1.4);
    col += vec3(0.32, 0.20, 0.06) * reflGlow * uFlicker * microFlutter;

    gl_FragColor = vec4(col, cleanA * uOpacity);
  }
`;

export function createLanternLampMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: lanternLampFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uFlicker: { value: 1.0 },
      uTime: { value: 0 },
    },
  });
}

// 4. Additive GPU Volumetric Flickering Magic-Lantern Light Beams, Optical God-Rays & Dancing Dust Motes
//    Uses the exact same 4:3 coordinate mapping (with horizontal extension past u = 1.0 for widescreen right beam!)
const lanternBeamsFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;
  uniform float uExtendRight; // maps mesh UV.x [0..1] -> plate U [0 .. 1 + uExtendRight]

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise1(float x) {
    float i = floor(x);
    float f = fract(x);
    float u = f * f * (3.0 - 2.0 * f);
    return mix(
      fract(sin(i * 127.1) * 43758.5453),
      fract(sin((i + 1.0) * 127.1) * 43758.5453),
      u
    );
  }

  // Procedural shimmering airborne dust motes illuminated inside a volumetric beam mask
  float dustField(vec2 p, float t, float densityScale) {
    vec2 g = p * densityScale;
    g.y -= t * 0.14;
    g.x += sin(t * 0.42 + g.y * 0.35) * 0.28;
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    float rnd = hash21(cell);
    if (rnd < 0.62) return 0.0;
    vec2 offset = (vec2(hash21(cell + 19.3), hash21(cell + 73.1)) - 0.5) * 0.68;
    offset.x += sin(t * (0.9 + rnd * 1.4) + rnd * 18.0) * 0.11;
    offset.y += cos(t * (0.8 + rnd * 1.1) + rnd * 12.0) * 0.11;
    float d = length(f - offset);
    float twinkle = 0.55 + 0.45 * sin(t * (2.5 + rnd * 5.0) + rnd * 25.0);
    float radius = mix(0.055, 0.125, fract(rnd * 13.7));
    return smoothstep(radius, 0.0, d) * twinkle;
  }

  void main() {
    if (uOpacity < 0.005) discard;

    // Plate-space UV (exact alignment with s5_drum_lens & s5_lamp 4:3 grid, extended rightward for widescreen beam)
    vec2 pUv = vec2(vUv.x * (1.0 + uExtendRight), vUv.y);

    // Organic multi-frequency oil-lamp flame flicker (breathing + warm candle dance + subtle shimmer)
    float slowBreath = 0.89 + 0.11 * sin(uTime * 2.15 + 0.4);
    float flameDance = 0.91 + 0.09 * sin(uTime * 8.4) * cos(uTime * 5.3 + 0.9);
    float microSpark = 0.96 + 0.04 * sin(uTime * 19.7 + 1.2);
    float liveFlicker = uFlicker * slowBreath * flameDance * microSpark;

    vec3 totalLight = vec3(0.0);

    // =========================================================================
    // BEAM A: Oil Lamp Flame -> Slotted Mahogany Drum (smooth, zero hard clip!)
    // =========================================================================
    vec2 lampOrig = vec2(0.198, 0.462);
    vec2 dL = pUv - lampOrig;
    float lampEnv = smoothstep(-0.14, -0.04, dL.x) * (1.0 - smoothstep(0.20, 0.28, dL.x));
    if (lampEnv > 0.001) {
      // Soft spherical flame halo right inside/around the glass chimney
      vec2 flameHaloD = dL * vec2(1.0, 1.25);
      float flameHalo = exp(-dot(flameHaloD, flameHaloD) * 240.0) * 0.62;

      // Forward cone expanding gently from chimney right into the drum's illuminated slits
      float xL = max(0.0, dL.x);
      float spreadL = 0.030 + xL * 0.54;
      float yNormL = dL.y / spreadL;
      float angularL = atan(dL.y, max(0.004, dL.x));
      float raysL = 0.78 + 0.22 * noise1(angularL * 20.0 + uTime * 0.55)
                         + 0.12 * sin(angularL * 42.0 - uTime * 1.1);

      float coneMaskL =
        smoothstep(-0.005, 0.025, dL.x) *
        (1.0 - smoothstep(0.155, 0.215, dL.x)) *
        exp(-yNormL * yNormL * 1.55) *
        exp(-xL * 3.8);

      float dustL = (dustField(pUv, uTime, 38.0) + dustField(pUv + 0.37, uTime * 0.8, 56.0) * 0.65)
                    * smoothstep(0.03, 0.28, coneMaskL);

      vec3 warmLampCol = mix(vec3(1.0, 0.78, 0.42), vec3(0.95, 0.56, 0.18), clamp(xL * 4.2, 0.0, 1.0));
      totalLight += warmLampCol * (coneMaskL * raysL * 0.54 + flameHalo * 0.52) * lampEnv * liveFlicker;
      totalLight += vec3(1.0, 0.88, 0.62) * dustL * 0.58 * lampEnv * liveFlicker;
    }

    // =========================================================================
    // BEAM B: Dramatic Magic Lantern Brass Condenser Lens Projector God-Rays!
    //         (Smooth Gaussian halo envelope — zero vertical clip seams!)
    // =========================================================================
    vec2 lensOrig = vec2(0.792, 0.494);
    vec2 dR = pUv - lensOrig;
    float lensEnv = smoothstep(-0.24, -0.02, dR.x);
    if (lensEnv > 0.001) {
      // Warm luminous glass condenser lens bloom right at the curved dome (readable optics, no white blowout)
      vec2 coreD = (pUv - vec2(0.800, 0.494)) * vec2(1.85, 0.88);
      float lensLeftFade = smoothstep(-0.075, 0.015, dR.x);
      float lensCore = exp(-dot(coreD, coreD) * 155.0) * lensLeftFade;
      float lensHalo = exp(-dot(coreD, coreD) * 28.0) * smoothstep(-0.16, 0.02, dR.x);

      // Wide volumetric optical projector cone shooting smoothly rightward across the dark dusk wall
      float xR = max(0.0, dR.x);
      float spreadR = 0.042 + xR * 0.46;
      float yNormR = dR.y / spreadR;

      // Animated radial god-ray striations (layered high & medium angular shafts shifting subtly with flame flicker)
      float angR = atan(dR.y, max(0.005, dR.x + 0.035));
      float rayWave1 = noise1(angR * 26.0 + uTime * 0.45);
      float rayWave2 = noise1(angR * 64.0 - uTime * 0.72 + sin(uTime * 2.4) * 0.18);
      float rayWave3 = 0.5 + 0.5 * sin(angR * 96.0 + uTime * 1.15);
      float godRays = 0.58 + 0.36 * rayWave1 + 0.24 * rayWave2 + 0.14 * rayWave3;

      // Crisp optical beam core + softer outer atmospheric scatter cone
      float coneStart = smoothstep(-0.012, 0.018, dR.x);
      float innerShaft = exp(-yNormR * yNormR * 2.15) * exp(-xR * 1.68);
      float outerCone = exp(-yNormR * yNormR * 0.82) * exp(-xR * 1.40);
      float angleCutoff = 1.0 - smoothstep(0.95, 1.65, abs(yNormR));

      float beamEnergy = coneStart * angleCutoff * (innerShaft * 0.80 + outerCone * 0.46) * godRays;

      // Floating golden dust motes shimmering brightly inside the projector beam
      float dustR = (dustField(pUv + vec2(0.17, 0.09), uTime * 1.05, 34.0) +
                     dustField(pUv + vec2(0.51, 0.23), uTime * 0.75, 58.0) * 0.72)
                    * smoothstep(0.04, 0.30, beamEnergy);

      // Rich ivory-gold near the glass lens transitioning to warm antique amber across the dusk air
      vec3 beamCol = mix(
        vec3(1.0, 0.88, 0.62),
        vec3(0.96, 0.60, 0.22),
        clamp(xR * 2.2 + abs(yNormR) * 0.35, 0.0, 1.0)
      );

      totalLight += vec3(1.0, 0.90, 0.66) * lensCore * 0.54 * liveFlicker;
      totalLight += vec3(1.0, 0.74, 0.36) * lensHalo * 0.26 * liveFlicker;
      totalLight += beamCol * beamEnergy * 1.02 * liveFlicker;
      totalLight += vec3(1.0, 0.92, 0.70) * dustR * 0.78 * liveFlicker;
    }

    float maxC = max(totalLight.r, max(totalLight.g, totalLight.b));
    if (maxC * uOpacity < 0.004) discard;

    gl_FragColor = vec4(totalLight * uOpacity, clamp(maxC * uOpacity, 0.0, 1.0));
  }
`;

export function createLanternBeamsMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: lanternBeamsFragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uOpacity: { value: 0 },
      uFlicker: { value: 1.0 },
      uTime: { value: 0 },
      uExtendRight: { value: 0.45 },
    },
  });
}
