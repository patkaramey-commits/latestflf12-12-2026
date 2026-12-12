import * as THREE from 'three';

/**
 * Custom GLSL shaders for Section 06 -> 07 Creative "Through the Silver Screen" Transition
 * & Section 07 ("07 THE STUDIO — FIRE LIGHT FILMS"):
 *
 * 1. Studio Clean-Plate Soundstage (`07-Studio_Output_3de2cd93.png`):
 *    - Crops strictly to the interior wooden soundstage frame (no baked UI chrome or corner marks).
 *    - Seamlessly clears the center wall/floor behind the logo & title using sampled surrounding acoustic-panel
 *      and studio-floor textures so the live animated logo & typography emerge cleanly with zero ghosting.
 *    - Adds live Fresnel spotlight warm-up, diagonal converging studio light beams, wall sconce flicker,
 *      and responsive center-stage ember glow as the logo ignites.
 * 2. Signature Animated Fire Light Films Logo (`logo_a9eaed47.webp`):
 *    - Stage 1: Molten ignition spark traces twin symmetrical golden fire arcs 360° around the emblem rim.
 *    - Stage 2: Radial luminous iris bloom reveals the crisp enamel emblem with a diagonal specular sheen sweep.
 *    - Stage 3: Continuous living fiery ember corona around the rim + gentle inner flame pulse + twinkling badge stars.
 * 3. Cinema-to-Studio Burning Silver-Screen Portal Overlay:
 *    - Soft circular molten-gold aperture ignites from the center of Section 06's linen screen and expands
 *      outward like stepping through the silver screen into the soundstage behind it.
 * 4. Studio Foreground Golden Embers & Dust Motes:
 *    - Crisp drifting sparks & cinematic dust motes rising around the studio crest and warm wooden floor.
 */

const quadVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 1. Clean-Plate Timber Film Soundstage (`07-Studio_Output_3de2cd93.png`) + Live Fresnel Spotlights & Volumetric Beams
const studioStageFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uLightsUp;   // 0 -> 1 studio Fresnel spotlights warming up
  uniform float uLogoGlow;   // 0 -> 1 warm golden back-wall bounce from igniting logo
  uniform float uTime;
  uniform float uFlicker;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.12);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  // Smooth box mask in source image UV coordinates
  float softRect(vec2 uv, vec2 mn, vec2 mx, vec2 feather) {
    vec2 lo = smoothstep(mn - feather, mn + feather, uv);
    vec2 hi = 1.0 - smoothstep(mx - feather, mx + feather, uv);
    return lo.x * lo.y * hi.x * hi.y;
  }

  // Smooth mirror-wrapped 2D sampling inside a guaranteed-clean patch [pMin, pMax]
  vec3 sampleCleanTile(sampler2D tex, vec2 uv, vec2 pMin, vec2 pMax, vec2 tileFreq) {
    vec2 t = abs(fract(uv * tileFreq) * 2.0 - 1.0);
    // Smooth the fold slightly near 0 & 1 so derivatives never crease
    t = t * t * (3.0 - 2.0 * t);
    vec2 sampleUv = mix(pMin, pMax, t);
    return texture2D(tex, sampleUv).rgb;
  }

  void main() {
    if (uOpacity < 0.005) discard;

    // Preserve full 16:9 soundstage framing so both left film-reel table & right vintage lamp desk stay in view!
    // Only extend the extreme top bar (v > 0.878, behind live dark header) and bottom bar (v < 0.078, behind live timeline)
    vec2 srcUv = vUv;
    vec3 col;
    if (srcUv.y > 0.876) {
      float tTop = clamp((srcUv.y - 0.876) / 0.124, 0.0, 1.0);
      vec2 beamUv = vec2(srcUv.x, 0.876 - tTop * 0.045);
      col = texture2D(uMap, clamp(beamUv, 0.002, 0.998)).rgb * mix(0.95, 0.42, tTop);
    } else if (srcUv.y < 0.078) {
      float tBot = clamp((0.078 - srcUv.y) / 0.078, 0.0, 1.0);
      vec2 floorUv = vec2(srcUv.x, 0.078 + tBot * 0.032);
      col = texture2D(uMap, clamp(floorUv, 0.002, 0.998)).rgb * mix(0.92, 0.45, tBot);
    } else {
      col = texture2D(uMap, clamp(srcUv, 0.002, 0.998)).rgb;
    }

    // --- SURGICAL 2D CLEAN-PLATE HEALING OF BAKED CENTER GRAPHICS & CORNER MARK ---
    // A. Tiny bottom-right diamond watermark near (0.94..0.975, 0.065..0.115)
    float cornerMark = softRect(srcUv, vec2(0.935, 0.060), vec2(0.985, 0.122), vec2(0.014, 0.012));
    if (cornerMark > 0.001) {
      vec3 patchFloor = texture2D(uMap, clamp(vec2(srcUv.x - 0.055, max(0.084, srcUv.y + 0.012)), 0.002, 0.998)).rgb;
      col = mix(col, patchFloor, cornerMark);
    }

    // B. Top "07 THE STUDIO" baked eyebrow near (0.435..0.565, 0.785..0.838)
    float eyebrowMask = softRect(srcUv, vec2(0.425, 0.782), vec2(0.575, 0.840), vec2(0.024, 0.016));
    if (eyebrowMask > 0.001) {
      vec3 trussL = texture2D(uMap, vec2(srcUv.x - 0.145, srcUv.y)).rgb;
      vec3 trussR = texture2D(uMap, vec2(srcUv.x + 0.145, srcUv.y)).rgb;
      vec3 cleanTruss = mix(trussL, trussR, smoothstep(0.42, 0.58, srcUv.x)) * 0.82;
      col = mix(col, cleanTruss, eyebrowMask);
    }

    // C. Center baked emblem + fiery aura + "FIRE LIGHT" + "FILMS" + "CRAFTING CINEMA FROM THE FIRST SPARK."
    //    Uses genuine 2D untouched acoustic back-wall & concrete floor patches — ZERO 1D row smearing or ghosting!
    float logoEllipseD = length((srcUv - vec2(0.500, 0.578)) / vec2(0.148, 0.218));
    float logoMask = 1.0 - smoothstep(0.80, 1.16, logoEllipseD);
    float headlineMask = softRect(srcUv, vec2(0.284, 0.262), vec2(0.716, 0.402), vec2(0.026, 0.024));
    float filmsMask = softRect(srcUv, vec2(0.368, 0.160), vec2(0.632, 0.282), vec2(0.026, 0.022));
    float subMask = softRect(srcUv, vec2(0.318, 0.110), vec2(0.682, 0.172), vec2(0.026, 0.018));
    float centerHeal = clamp(max(max(logoMask, headlineMask), max(filmsMask, subMask)), 0.0, 1.0);

    if (centerHeal > 0.001) {
      // Untouched 2D acoustic back-wall panel region: u ∈ [0.282, 0.348], v ∈ [0.550, 0.660]
      vec3 wallA = sampleCleanTile(uMap, srcUv + vec2(0.03, 0.01), vec2(0.282, 0.550), vec2(0.348, 0.660), vec2(5.5, 4.2));
      vec3 wallB = sampleCleanTile(uMap, srcUv * 0.85 + vec2(0.17, 0.29), vec2(0.652, 0.550), vec2(0.712, 0.660), vec2(4.8, 3.8));
      float wallBlend = smoothstep(0.28, 0.72, srcUv.x);
      vec3 cleanWall = mix(wallA, wallB, wallBlend);
      // Natural vertical depth shading (darker near upper ceiling rafters, slightly warmer near studio floor)
      float wallVertGrad = mix(0.82, 1.05, smoothstep(0.78, 0.32, srcUv.y));
      // Subtle acoustic panel seam grid matching the flanking studio walls
      float panelV = 0.94 + 0.06 * smoothstep(0.0, 0.06, abs(fract(srcUv.x * 11.0) - 0.5));
      float panelH = 0.95 + 0.05 * smoothstep(0.0, 0.08, abs(fract(srcUv.y * 8.0) - 0.5));
      float grainW = 0.94 + 0.06 * noise2(srcUv * vec2(74.0, 52.0));
      cleanWall *= wallVertGrad * panelV * panelH * grainW * 0.86;

      // Untouched 2D concrete studio floor region (strictly clear of tripod legs, cables, and chairs):
      // Center-bottom unobstructed concrete apron u ∈ [0.380, 0.620], v ∈ [0.082, 0.110]
      vec3 floorA = sampleCleanTile(uMap, srcUv, vec2(0.380, 0.082), vec2(0.500, 0.108), vec2(3.2, 5.2));
      vec3 floorB = sampleCleanTile(uMap, srcUv + vec2(0.19, 0.07), vec2(0.500, 0.082), vec2(0.620, 0.108), vec2(2.8, 4.6));
      vec3 cleanFloor = mix(floorA, floorB, wallBlend);
      float floorGrad = mix(0.84, 1.06, smoothstep(0.08, 0.26, srcUv.y));
      float grainF = 0.94 + 0.06 * noise2(srcUv * vec2(68.0, 96.0));
      cleanFloor *= floorGrad * grainF * 0.92;

      // Subtle architectural wooden baseboard dividing back wall and concrete floor around v = 0.275
      float isWall = smoothstep(0.258, 0.292, srcUv.y);
      float baseboard = exp(-pow((srcUv.y - 0.275) / 0.012, 2.0));
      vec3 cleanStudio = mix(cleanFloor, cleanWall, isWall) * (1.0 - baseboard * 0.22);

      // Gentle warm ambient spotlight falloff across empty center stage
      vec2 sp = (srcUv - vec2(0.50, 0.50)) * vec2(1.5, 1.15);
      float stageHaze = exp(-dot(sp, sp) * 2.8);
      cleanStudio += vec3(0.048, 0.028, 0.011) * stageHaze;

      col = mix(col, cleanStudio, centerHeal);
    }

    // --- LIVE CINEMATIC STUDIO LIGHTING & FRESNEL BEAMS ---
    // Dim studio slightly before Fresnel lamps warm up during entrance transition
    float lampPower = mix(0.46, 1.0, uLightsUp);
    col *= lampPower;

    // Live warm pulsing on left & right Fresnel studio spotlights + wall sconces
    float pulseL = 0.93 + 0.07 * sin(uTime * 5.2 + 0.4) * uFlicker;
    float pulseR = 0.93 + 0.07 * cos(uTime * 4.7 + 1.9) * uFlicker;

    vec2 spotL = vec2(0.162, 0.555);
    vec2 spotR = vec2(0.832, 0.555);
    vec2 centerStage = vec2(0.50, 0.56);

    // Crisp glowing Fresnel lens cores
    vec2 dSpotL = (srcUv - spotL) * vec2(1.78, 1.0);
    vec2 dSpotR = (srcUv - spotR) * vec2(1.78, 1.0);
    float flareL = exp(-dot(dSpotL, dSpotL) * 48.0) * pulseL;
    float flareR = exp(-dot(dSpotR, dSpotR) * 48.0) * pulseR;
    col += vec3(0.62, 0.40, 0.14) * (flareL + flareR) * 0.18 * uLightsUp;

    // Subtle diagonal volumetric spotlight cones converging on the studio emblem
    vec2 dirL = normalize(centerStage - spotL);
    vec2 relL = srcUv - spotL;
    float alongL = dot(relL, dirL);
    float acrossL = abs(dot(relL, vec2(-dirL.y, dirL.x)));
    float coneL = smoothstep(0.0, 0.05, alongL) * (1.0 - smoothstep(0.28, 0.56, alongL))
                * exp(-pow(acrossL / (0.022 + max(0.0, alongL) * 0.32), 2.0) * 2.0);

    vec2 dirR = normalize(centerStage - spotR);
    vec2 relR = srcUv - spotR;
    float alongR = dot(relR, dirR);
    float acrossR = abs(dot(relR, vec2(-dirR.y, dirR.x)));
    float coneR = smoothstep(0.0, 0.05, alongR) * (1.0 - smoothstep(0.28, 0.56, alongR))
                * exp(-pow(acrossR / (0.022 + max(0.0, alongR) * 0.32), 2.0) * 2.0);

    col += vec3(0.80, 0.52, 0.18) * (coneL * pulseL + coneR * pulseR) * 0.075 * uLightsUp;

    // Controlled warm fiery radial bounce cast onto the soundstage wall & concrete floor by the igniting emblem
    vec2 logoDist = (vUv - vec2(0.50, 0.58)) * vec2(1.65, 1.05);
    float logoWallBounce = exp(-dot(logoDist, logoDist) * 4.2);
    vec2 floorDist = (vUv - vec2(0.50, 0.16)) * vec2(1.5, 2.8);
    float floorBounce = exp(-dot(floorDist, floorDist) * 2.6);
    float fireBreath = 0.92 + 0.08 * sin(uTime * 6.8) * cos(uTime * 3.9);
    col += vec3(0.48, 0.20, 0.04) * (logoWallBounce * 0.24 + floorBounce * 0.14) * uLogoGlow * fireBreath;

    // Rich cinema framing vignette around the outer timber beams
    vec2 vc = (vUv - vec2(0.5, 0.50)) * vec2(1.06, 1.10);
    float vig = 1.0 - smoothstep(0.52, 1.04, length(vc)) * 0.26;
    col *= vig;

    gl_FragColor = vec4(col, uOpacity);
  }
`;

export function createStudioStageMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: studioStageFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uLightsUp: { value: 1.0 },
      uLogoGlow: { value: 0 },
      uTime: { value: 0 },
      uFlicker: { value: 1.0 },
    },
  });
}

// 2. Signature Animated Fire Light Films Logo Emblem (`logo_a9eaed47.webp`)
//    Features: Twin-Arc Molten Ring Ignition -> Radial Luminous Emblem Reveal -> Diagonal Specular Sweep -> Crisp Living Fire Corona & Twinkling Stars
const studioLogoFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uReveal;   // 0.0 -> 1.0 scroll-driven appearance choreography
  uniform float uTime;
  uniform float uFlicker;

  varying vec2 vUv;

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

  void main() {
    if (uOpacity < 0.004 || uReveal < 0.004) discard;

    // Mesh quad has 1.48x generous padding around the circular logo so the fiery outer corona & sparks never clip!
    vec2 p = (vUv - 0.5) * 1.48;
    float r = length(p);
    // Angle 0 at bottom center (-PI/2), symmetric left & right climbing up to PI at top center
    float angFromBottom = abs(atan(p.x, -p.y)); // 0 (bottom) -> PI (top)
    float normArc = angFromBottom / 3.14159265;
    float fullAngle = atan(p.y, p.x);

    // --- STAGE 1: TWIN SYMMETRICAL MOLTEN FIRE ARCS TRACING THE CIRCULAR RING (uReveal: 0.04 -> 0.56) ---
    float traceProg = smoothstep(0.04, 0.54, uReveal);
    float traceFade = 1.0 - smoothstep(0.54, 0.86, uReveal);
    float ringBand = exp(-pow((r - 0.494) / 0.018, 2.0));
    float arcVisible = 1.0 - smoothstep(traceProg - 0.04, traceProg + 0.03, normArc);
    float arcHead = exp(-pow((normArc - traceProg) / 0.052, 2.0)) * smoothstep(0.02, 0.10, traceProg) * (1.0 - smoothstep(0.92, 1.0, traceProg));
    float traceRing = ringBand * arcVisible * traceFade;
    float sparkHeads = exp(-pow((r - 0.494) / 0.038, 2.0)) * arcHead * 1.35 * traceFade;

    // Center initial ignition spark before the ring opens
    float centerIgnition = exp(-r * r * 72.0) * smoothstep(0.0, 0.14, uReveal) * (1.0 - smoothstep(0.26, 0.50, uReveal));

    // --- STAGE 2: RADIAL LUMINOUS EMBLEM REVEAL (logo_a9eaed47.webp) (uReveal: 0.24 -> 0.78) ---
    float emblemProg = smoothstep(0.24, 0.78, uReveal);
    float irisRadius = mix(0.0, 0.525, pow(emblemProg, 0.82));
    // Soft luminous radial curtain opening inside the golden ring
    float irisMask = 1.0 - smoothstep(irisRadius - 0.060, irisRadius + 0.014, r);
    // Molten golden leading edge right along the expanding reveal wave
    float revealEdgeGlow = exp(-pow((r - irisRadius) / 0.042, 2.0))
                         * smoothstep(0.02, 0.16, emblemProg)
                         * (1.0 - smoothstep(0.84, 0.99, emblemProg));

    // Sample circular logo texture cleanly (logo UV spans p ∈ [-0.5, +0.5] -> uv ∈ [0, 1])
    vec2 logoUv = p + 0.5;
    float circleClip = 1.0 - smoothstep(0.495, 0.503, r);
    vec4 logoTex = vec4(0.0);
    if (circleClip > 0.002 && logoUv.x >= 0.0 && logoUv.x <= 1.0 && logoUv.y >= 0.0 && logoUv.y <= 1.0) {
      logoTex = texture2D(uMap, logoUv);
    }
    float logoAlpha = logoTex.a * circleClip * irisMask * smoothstep(0.20, 0.40, uReveal);
    vec3 logoCol = logoTex.rgb;

    // Subtle living inner flame warmth on the central orange/cream campfire of the badge + twinkling sky stars
    float flameZone = exp(-dot((p - vec2(0.0, 0.07)) * vec2(3.8, 3.2), (p - vec2(0.0, 0.07)) * vec2(3.8, 3.2)));
    float isWarmFlame = smoothstep(0.25, 0.72, logoCol.r - logoCol.b * 0.65);
    float innerFlamePulse = 0.5 + 0.5 * sin(uTime * 7.4 + p.y * 12.0) * cos(uTime * 4.3);
    logoCol += vec3(0.22, 0.10, 0.02) * flameZone * isWarmFlame * innerFlamePulse * 0.35 * emblemProg;

    // Gentle twinkle on the bright cream stars in the upper teal sky of the emblem
    float upperSky = smoothstep(0.12, 0.30, p.y) * smoothstep(0.44, 0.34, r);
    float starMask = smoothstep(0.75, 0.95, min(logoCol.r, min(logoCol.g, logoCol.b))) * upperSky;
    float starTwinkle = 0.65 + 0.35 * sin(uTime * 4.8 + p.x * 38.0 + p.y * 24.0);
    logoCol += vec3(0.26, 0.28, 0.22) * starMask * starTwinkle * emblemProg;

    // --- STAGE 2B: DIAGONAL SPECULAR GLASS/ENAMEL LIGHT SWEEP ACROSS THE CREST (uReveal: 0.60 -> 0.96) ---
    float sheenProg = smoothstep(0.60, 0.96, uReveal);
    float sheenPos = mix(-0.85, 0.85, sheenProg);
    float diag = p.x * 0.78 + p.y * 0.62;
    float sheenBand = exp(-pow((diag - sheenPos) / 0.075, 2.0))
                    * smoothstep(0.02, 0.15, sheenProg)
                    * (1.0 - smoothstep(0.86, 1.0, sheenProg));
    logoCol += vec3(1.0, 0.92, 0.74) * sheenBand * 0.38 * circleClip;

    // --- STAGE 3: TIGHT, FIERY AMBER-ORANGE CORONA HALO AROUND THE CRISP CIRCULAR RIM (matches 07-Studio_Output.png!) ---
    float coronaStrength = smoothstep(0.32, 0.88, uReveal);
    float flameNoiseA = noise1(fullAngle * 11.0 + uTime * 2.1);
    float flameNoiseB = noise1(fullAngle * 23.0 - uTime * 3.4 + r * 8.0);
    float flameNoiseC = noise1(fullAngle * 37.0 + uTime * 4.8);
    float flameWisp = 0.42 + 0.34 * flameNoiseA + 0.24 * flameNoiseB + 0.16 * flameNoiseC;
    // Slightly taller fiery tongues rising along the sides & upper rim
    float upwardBias = 0.80 + 0.30 * smoothstep(-0.35, 0.48, p.y);
    // Tight exponential falloff right outside the cream ring (r >= 0.496) so the emblem border stays razor-sharp!
    float outerBand = smoothstep(0.488, 0.504, r) * exp(-max(0.0, r - 0.500) * (15.5 - flameWisp * 5.2));
    float softAura = exp(-pow(max(0.0, r - 0.498) / 0.115, 2.0)) * smoothstep(0.46, 0.504, r);
    float coronaFlicker = 0.89 + 0.11 * sin(uTime * 8.2) * cos(uTime * 5.1) * uFlicker;

    // Rich burnt-orange -> warm golden amber gradient (stays vivid orange-gold instead of clipping to white in bloom!)
    vec3 coronaCol = mix(vec3(0.92, 0.24, 0.02), vec3(1.0, 0.64, 0.16), smoothstep(0.585, 0.502, r));
    vec3 fxCol = vec3(0.0);
    // Crisp fiery rim wisps + warm outer amber glow
    fxCol += coronaCol * outerBand * flameWisp * upwardBias * 0.88 * coronaStrength * coronaFlicker;
    fxCol += vec3(0.86, 0.34, 0.05) * softAura * 0.26 * coronaStrength * coronaFlicker;
    // Stage 1 golden ring trace & ignition sparks (fade cleanly out once full crest arrives)
    fxCol += vec3(1.0, 0.72, 0.24) * traceRing * 0.92;
    fxCol += vec3(1.0, 0.92, 0.68) * (sparkHeads + centerIgnition * 1.25 + revealEdgeGlow * 0.72);

    // Subtle soft drop shadow directly behind the crest so it sits naturally in 3D space off the soundstage wall
    float dropShadow = exp(-pow(max(0.0, r - 0.492) / 0.048, 2.0)) * 0.42 * emblemProg * (1.0 - circleClip);

    // Composite opaque crisp emblem cleanly over the fiery outer corona (minimal bleed onto cream ring!)
    float fxAlpha = clamp(max(fxCol.r, max(fxCol.g, fxCol.b)), 0.0, 1.0);
    vec3 outCol = mix(fxCol, logoCol + fxCol * 0.06, logoAlpha);
    float outAlpha = clamp(max(logoAlpha, max(fxAlpha * 0.88, dropShadow)), 0.0, 1.0) * uOpacity;

    if (outAlpha < 0.004) discard;
    gl_FragColor = vec4(outCol, outAlpha);
  }
`;

export function createStudioLogoMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: studioLogoFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uReveal: { value: 0 },
      uTime: { value: 0 },
      uFlicker: { value: 1.0 },
    },
  });
}

// 3. Creative Section 06 -> 07 "Through the Silver Screen" Molten Golden Aperture Portal
//    Ignites from the center of the linen cinema screen and expands outward into the soundstage!
const cinemaStudioPortalFragmentShader = /* glsl */ `
  uniform float uProgress;  // 0.0 (start ignite) -> 0.5 (peak glowing aperture sweep) -> 1.0 (fully cleared into studio)
  uniform float uIntensity; // overall visibility bell curve
  uniform float uTime;
  uniform float uAspect;

  varying vec2 vUv;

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

  void main() {
    if (uIntensity < 0.004) discard;

    // Aperture originates right at the stretched linen cinema screen center (~0.56, 0.53) and glides to exact studio center (0.50, 0.58)
    vec2 origin = mix(vec2(0.56, 0.53), vec2(0.50, 0.58), smoothstep(0.0, 0.65, uProgress));
    vec2 delta = vUv - origin;
    vec2 aDelta = vec2(delta.x * max(0.6, uAspect), delta.y);
    float dist = length(aDelta);
    float ang = atan(aDelta.y, aDelta.x);

    // Organic flickering golden celluloid/ember edge wave expanding smoothly outward
    float wave = 0.025 * noise1(ang * 12.0 + uTime * 2.4) + 0.014 * noise1(ang * 28.0 - uTime * 3.8);
    float ringRadius = mix(0.04, 1.45, pow(uProgress, 1.25));
    float ringGlow = exp(-pow((dist - ringRadius + wave) / mix(0.08, 0.22, uProgress), 2.0));

    // Warm golden radial light wash inside the opening aperture as the silver screen dissolves into the studio
    float centerSpark = exp(-dist * dist * mix(18.0, 2.2, uProgress)) * (1.0 - smoothstep(0.45, 0.92, uProgress));
    float rays = 0.68 + 0.24 * noise1(ang * 18.0 + uTime * 1.1) + 0.14 * sin(ang * 36.0 - uProgress * 6.0);

    vec3 emberGold = vec3(1.0, 0.62, 0.18);
    vec3 warmIvory = vec3(1.0, 0.93, 0.72);
    vec3 col = emberGold * ringGlow * (0.85 + 0.35 * rays) + warmIvory * (centerSpark * 1.15 + ringGlow * 0.42);

    float energy = clamp(max(col.r, max(col.g, col.b)) * uIntensity, 0.0, 1.0);
    if (energy < 0.004) discard;
    gl_FragColor = vec4(col * uIntensity, energy);
  }
`;

export function createCinemaToStudioPortalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: cinemaStudioPortalFragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uProgress: { value: 0 },
      uIntensity: { value: 0 },
      uTime: { value: 0 },
      uAspect: { value: 1.778 },
    },
  });
}

// 4. Studio Floating Golden Embers & Atmospheric Sparks Overlay (ties Section 07 back to "The First Spark")
const studioEmbersFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.12);
    return fract(p.x * p.y);
  }

  float sparkLayer(vec2 uv, float scale, float speed, float t, float seed) {
    vec2 g = uv * vec2(scale * 1.6, scale);
    g.y -= t * speed;
    g.x += sin(t * 0.65 + g.y * 0.55 + seed) * 0.35;
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    float rnd = hash21(cell + seed);
    if (rnd < 0.72) return 0.0;
    vec2 off = (vec2(hash21(cell + 13.7 + seed), hash21(cell + 71.3 + seed)) - 0.5) * 0.68;
    vec2 d = f - off;
    // Slight elongated golden streak along upward ember drift
    d.x *= 1.55;
    d.y *= 0.85;
    float rad = mix(0.032, 0.082, fract(rnd * 19.7));
    float ember = smoothstep(rad, 0.0, length(d));
    float flicker = 0.55 + 0.45 * sin(t * (3.5 + rnd * 5.0) + rnd * 24.0);
    return ember * ember * flicker;
  }

  void main() {
    if (uOpacity < 0.004) discard;

    float s1 = sparkLayer(vUv, 10.5, 0.32, uTime, 1.3);
    float s2 = sparkLayer(vUv + vec2(0.37, 0.19), 18.0, 0.46, uTime, 7.9) * 0.72;
    float s3 = sparkLayer(vUv + vec2(0.61, 0.53), 28.0, 0.22, uTime, 15.4) * 0.45;

    // Concentrate embers gracefully around the glowing central emblem & lower studio floor
    vec2 cDist = (vUv - vec2(0.50, 0.46)) * vec2(1.15, 1.0);
    float focusMask = 0.35 + 0.85 * exp(-dot(cDist, cDist) * 2.2);

    float total = (s1 + s2 + s3) * focusMask;
    if (total * uOpacity < 0.005) discard;

    vec3 col = mix(vec3(1.0, 0.48, 0.08), vec3(1.0, 0.88, 0.48), clamp(total * 1.4, 0.0, 1.0));
    gl_FragColor = vec4(col * total * uOpacity * 1.25, clamp(total * uOpacity, 0.0, 1.0));
  }
`;

export function createStudioEmbersMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: studioEmbersFragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
  });
}
