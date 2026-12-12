import * as THREE from 'three';

/**
 * Custom GLSL shaders for Section 05 -> 06 Heavy Flash-Light Transition & Section 06 ("06 THE CINEMA"):
 * 1. Cinema Hall & Stretched Linen Screen (`s6_room_screen_93f22747.webp`):
 *    Live flickering warm wall sconces, footlight shimmer, and subtle 24fps silver-halide projection gate flicker on the canvas.
 * 2. Projected Running Horse (`horse_00..39.webp` 40-frame sprite sequence):
 *    Clean edge de-fringing (kills WebP alpha block halos), linen-screen perspective clipping so the horse enters/exits
 *    cleanly inside the stretched canvas, subtle woven-cloth projection texture & 24fps projector gate warmth.
 * 3. Overhead Cinema Booth & Volumetric Projector Beam:
 *    Vintage illuminated booth lens at upper-left casting a flickering diagonal cone of silver-gold light & drifting dust motes onto the screen.
 * 4. Foreground Vintage Audience (`s6_audience_d61cefbd.webp`):
 *    Surgical removal of stray top-edge cutout specks & hat-rim fringe cleanup + dynamic warm silver-amber screen bounce lighting.
 * 5. Heavy Lantern-to-Cinema Optical Flash-Light Bridge:
 *    Surges from the magic lantern's right-hand condenser lens into a blazing, full-viewport volumetric optical projector flash,
 *    then focuses smoothly into the upper-left cinema projector beam as Section 06 emerges.
 */

const quadVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 1. Dark Timber Cinema Hall + Stretched Linen Projection Screen
const cinemaRoomFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.12);
    return fract(p.x * p.y);
  }

  void main() {
    if (uOpacity < 0.005) discard;

    vec3 col = texture2D(uMap, clamp(vUv, 0.002, 0.998)).rgb;

    // Slight warm vintage cinema hall depth grade
    col = pow(max(col, vec3(0.0)), vec3(1.04));

    // Stretched linen projection screen mask inside s6_room_screen_93f22747.webp
    // (Screen canvas spans u: 0.296..0.704, v: 0.362..0.668)
    float inScreenX = smoothstep(0.292, 0.308, vUv.x) * (1.0 - smoothstep(0.692, 0.708, vUv.x));
    float inScreenY = smoothstep(0.358, 0.376, vUv.y) * (1.0 - smoothstep(0.654, 0.672, vUv.y));
    float screenMask = inScreenX * inScreenY;

    // 24fps vintage projector shutter flicker + delicate warm silver-halide pulse on the linen cloth
    float gateFlicker = 0.94 + 0.06 * sin(uTime * 22.0) * cos(uTime * 13.7) + 0.04 * (uFlicker - 1.0);
    float grain = (hash21(floor(vUv * vec2(420.0, 315.0)) + floor(uTime * 24.0)) - 0.5) * 0.022;
    vec2 scDelta = (vUv - vec2(0.50, 0.515)) * vec2(2.6, 3.6);
    float screenHotspot = exp(-dot(scDelta, scDelta) * 0.55);

    col += vec3(0.11, 0.09, 0.055) * screenMask * screenHotspot * gateFlicker;
    col = mix(col, col * gateFlicker + vec3(grain), screenMask * 0.65);

    // Live warm oil-sconce flame flicker on left wall (0.078, 0.505) & right wall (0.922, 0.505)
    vec2 sconceL = (vUv - vec2(0.078, 0.505)) * vec2(1.0, 0.75);
    vec2 sconceR = (vUv - vec2(0.922, 0.505)) * vec2(1.0, 0.75);
    float glowL = exp(-dot(sconceL, sconceL) * 48.0);
    float glowR = exp(-dot(sconceR, sconceR) * 48.0);
    float sconcePulseL = 0.86 + 0.14 * sin(uTime * 9.3 + 0.5) + 0.07 * cos(uTime * 17.1);
    float sconcePulseR = 0.86 + 0.14 * sin(uTime * 8.7 + 2.4) + 0.07 * cos(uTime * 15.9);
    col += vec3(0.65, 0.36, 0.10) * (glowL * sconcePulseL + glowR * sconcePulseR) * 0.34;

    // Warm brass footlights shimmer along the wooden stage apron
    vec2 footL = (vUv - vec2(0.427, 0.285)) * vec2(2.4, 2.8);
    vec2 footR = (vUv - vec2(0.573, 0.285)) * vec2(2.4, 2.8);
    float footGlow = exp(-dot(footL, footL) * 32.0) + exp(-dot(footR, footR) * 32.0);
    col += vec3(0.58, 0.34, 0.10) * footGlow * 0.22 * sconcePulseL;

    // Subtle atmospheric theatre corner vignette
    vec2 vc = (vUv - vec2(0.5, 0.48)) * vec2(1.12, 1.18);
    float vig = 1.0 - smoothstep(0.44, 0.98, length(vc)) * 0.26;
    col *= vig;

    gl_FragColor = vec4(col, uOpacity);
  }
`;

export function createCinemaRoomMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: cinemaRoomFragmentShader,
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

// 2. Projected 40-Frame Galloping Horse on the Linen Screen (Aspect-Locked + De-Fringed + Cloth-Integrated)
const cinemaHorseFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;
  uniform float uParallaxShiftX; // horizontal scroll parallax & full-canvas gallop sweep
  uniform float uPlaneAspect;    // live world-space width / height of the linen screen quad
  uniform float uSpriteAspect;   // exact native sprite aspect ratio (720 / 405 = 1.7778)

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;

    // Soft cinema screen border feather so horse emerges & exits cleanly inside the lashed linen edges!
    float screenMaskX = smoothstep(0.015, 0.055, vUv.x) * (1.0 - smoothstep(0.945, 0.985, vUv.x));
    float screenMaskY = smoothstep(0.02, 0.07, vUv.y) * (1.0 - smoothstep(0.93, 0.98, vUv.y));
    float screenClip = screenMaskX * screenMaskY;
    if (screenClip < 0.005) discard;

    // Aspect-locked UV projection: guarantees 1:1 undistorted horse & rider proportions at every viewport aspect!
    float planeAsp = max(0.5, uPlaneAspect);
    float spriteAsp = max(0.5, uSpriteAspect);
    float scaleX = max(1.0, planeAsp / spriteAsp);
    float scaleY = max(1.0, spriteAsp / planeAsp);
    vec2 centered = vUv - vec2(0.5);
    vec2 sampleUv = vec2(
      centered.x * scaleX + 0.5 - uParallaxShiftX,
      centered.y * scaleY + 0.5
    );
    if (sampleUv.x < 0.004 || sampleUv.x > 0.996 || sampleUv.y < 0.004 || sampleUv.y > 0.996) discard;

    vec4 tex = texture2D(uMap, sampleUv);

    // Tight alpha threshold strips 100% of faint WebP block compression fringes around transparent edges!
    float cleanA = smoothstep(0.28, 0.62, tex.a);
    if (cleanA < 0.015) discard;

    // Recover crisp un-darkened edge pigment when sampling partially transparent border pixels
    vec3 col = tex.rgb / max(0.32, smoothstep(0.18, 0.85, tex.a));
    col = clamp(col, vec3(0.0), vec3(1.0));

    // Integrate projected print onto the warm woven ivory linen screen (subtle cloth texture + 24fps gate pulse)
    float weave = 0.975 + 0.025 * sin(vUv.x * 260.0) * sin(vUv.y * 165.0);
    float projFlicker = 0.95 + 0.05 * sin(uTime * 23.4) * cos(uTime * 11.2) + 0.03 * (uFlicker - 1.0);
    // Warm vintage projector illumination tint (matches 06_The_Cinema_output reference warmth)
    col = col * vec3(1.03, 0.98, 0.90) * weave * projFlicker;
    // Slight dark cinema ink lift so horse shadows read rich & crisp like projected celluloid on cloth
    col = mix(col, pow(max(col, vec3(0.0)), vec3(1.08)), 0.35);

    gl_FragColor = vec4(col, cleanA * screenClip * uOpacity * 0.96);
  }
`;

export function createCinemaHorseMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: cinemaHorseFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uFlicker: { value: 1.0 },
      uTime: { value: 0 },
      uParallaxShiftX: { value: 0 },
      uPlaneAspect: { value: 16 / 9 },
      uSpriteAspect: { value: 720 / 405 },
    },
  });
}

// 3. Upper-Left Vintage Cinema Booth Lens & Diagonal Volumetric Flickering Projector Beam
const cinemaBeamFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;
  uniform vec2 uOrigin; // Projector aperture UV on viewport (upper-left ~ (0.21, 0.84))
  uniform vec2 uTarget; // Cinema screen center UV (~ (0.64, 0.56))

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

  float dustMotes(vec2 p, float t, float scale) {
    vec2 g = p * scale;
    g.y -= t * 0.11;
    g.x += sin(t * 0.38 + g.y * 0.32) * 0.24;
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    float rnd = hash21(cell);
    if (rnd < 0.66) return 0.0;
    vec2 off = (vec2(hash21(cell + 17.1), hash21(cell + 89.7)) - 0.5) * 0.65;
    off.x += sin(t * (0.8 + rnd * 1.2) + rnd * 16.0) * 0.10;
    off.y += cos(t * (0.7 + rnd * 1.1) + rnd * 11.0) * 0.10;
    float d = length(f - off);
    float tw = 0.55 + 0.45 * sin(t * (2.6 + rnd * 4.5) + rnd * 22.0);
    return smoothstep(mix(0.05, 0.11, fract(rnd * 17.3)), 0.0, d) * tw;
  }

  void main() {
    if (uOpacity < 0.005) discard;

    vec2 axis = normalize(uTarget - uOrigin);
    vec2 perp = vec2(-axis.y, axis.x);
    vec2 rel = vUv - uOrigin;

    float along = dot(rel, axis);
    float across = dot(rel, perp);

    // 24fps vintage cinema projector shutter flicker
    float shutter = 0.90 + 0.07 * sin(uTime * 23.0) + 0.05 * cos(uTime * 11.3) * uFlicker;

    // Glowing vintage projector booth brass condenser lens right at uOrigin
    vec2 lensD = rel * vec2(1.0, 0.68);
    float lensCore = exp(-dot(lensD, lensD) * 2100.0);
    float lensHalo = exp(-dot(lensD, lensD) * 290.0);

    // Expanding volumetric beam cone slicing diagonally from upper-left booth down onto the linen screen
    float coneLen = length(uTarget - uOrigin);
    float spread = 0.018 + max(0.0, along) * 0.27;
    float yNorm = across / spread;
    float ang = atan(across, max(0.008, along + 0.02));
    float shafts = 0.62 + 0.28 * noise1(ang * 32.0 + uTime * 0.35)
                        + 0.18 * noise1(ang * 72.0 - uTime * 0.62);

    float forwardMask = smoothstep(-0.008, 0.024, along) * (1.0 - smoothstep(coneLen * 0.80, coneLen * 1.40, along));
    float innerCone = exp(-yNorm * yNorm * 2.3) * exp(-max(0.0, along) * 1.80);
    float outerCone = exp(-yNorm * yNorm * 0.82) * exp(-max(0.0, along) * 1.50);
    float beam = forwardMask * (innerCone * 0.74 + outerCone * 0.36) * shafts;

    float motes = (dustMotes(vUv, uTime, 32.0) + dustMotes(vUv + 0.41, uTime * 0.75, 52.0) * 0.65)
                  * smoothstep(0.04, 0.26, beam);

    vec3 beamCol = mix(vec3(1.0, 0.93, 0.76), vec3(0.92, 0.74, 0.44), clamp(along * 1.4, 0.0, 1.0));
    vec3 total = vec3(1.0, 0.96, 0.84) * lensCore * 0.92
               + vec3(1.0, 0.84, 0.50) * lensHalo * 0.24
               + beamCol * beam * 0.56
               + vec3(1.0, 0.94, 0.76) * motes * 0.52;
    total *= shutter;

    float maxC = max(total.r, max(total.g, total.b));
    if (maxC * uOpacity < 0.004) discard;
    gl_FragColor = vec4(total * uOpacity, clamp(maxC * uOpacity, 0.0, 1.0));
  }
`;

export function createCinemaProjectorBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: cinemaBeamFragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uOpacity: { value: 0 },
      uFlicker: { value: 1.0 },
      uTime: { value: 0 },
      uOrigin: { value: new THREE.Vector2(0.22, 0.84) },
      uTarget: { value: new THREE.Vector2(0.65, 0.55) },
    },
  });
}

// 4. Foreground Vintage Victorian Cinema Audience (`s6_audience_d61cefbd.webp`)
const cinemaAudienceFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;

    // Surgical cleanup: strip 100% of stray top-edge white cutout specks above audience silhouette
    if (vUv.y > 0.285) discard;

    vec4 tex = texture2D(uMap, clamp(vUv, 0.001, 0.999));

    // Clean tight alpha matte kills stray 1-2px bright hat-edge cutout dots
    float cleanA = smoothstep(0.30, 0.62, tex.a);
    if (cleanA < 0.015) discard;

    vec3 col = tex.rgb;

    // Subtle dark rich shadow depth on lower backs + live flickering warm silver-amber screen rim light on hats & shoulders!
    float topRim = smoothstep(0.11, 0.25, vUv.y);
    float screenBounce = 0.88 + 0.12 * sin(uTime * 18.5) * cos(uTime * 9.7) * uFlicker;
    float centerFocus = 1.0 - smoothstep(0.12, 0.62, abs(vUv.x - 0.52)) * 0.42;
    col *= mix(0.84, 1.02, topRim);
    col += vec3(0.18, 0.13, 0.07) * topRim * centerFocus * screenBounce * 0.36;

    gl_FragColor = vec4(col, cleanA * uOpacity);
  }
`;

export function createCinemaAudienceMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: cinemaAudienceFragmentShader,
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

// 5. Heavy Lantern-Beam Optical Flash Transition (Section 05 -> Section 06)
//    Surges smoothly from the magic lantern's right condenser lens into a heavy white-gold optical flash,
//    then sweeps & focuses cleanly into Section 06's upper-left cinema projector lens!
const cinemaFlashFragmentShader = /* glsl */ `
  uniform float uIntensity; // 0 -> 1 -> 0 smooth flash bell curve
  uniform float uPhase;     // 0 = lantern right-lens surge, 0.5 = full optical flash peak, 1.0 = cinema upper-left retract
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

    // Flash source glides seamlessly from Section 05's right brass condenser lens -> center -> Section 06's upper-left projector booth!
    vec2 startPos = vec2(0.76, 0.49);
    vec2 midPos = vec2(0.54, 0.54);
    vec2 endPos = vec2(0.245, 0.848);
    vec2 origin = uPhase < 0.5
      ? mix(startPos, midPos, smoothstep(0.0, 0.5, uPhase))
      : mix(midPos, endPos, smoothstep(0.5, 1.0, uPhase));

    vec2 delta = vUv - origin;
    vec2 aspectDelta = vec2(delta.x * max(0.6, uAspect), delta.y);
    float dist = length(aspectDelta);
    float ang = atan(aspectDelta.y, aspectDelta.x);

    // Dramatic shimmering radial optical god-ray bursts
    float rays = 0.58
      + 0.28 * noise1(ang * 14.0 + uTime * 0.9 + uPhase * 4.0)
      + 0.18 * noise1(ang * 34.0 - uTime * 1.4)
      + 0.12 * sin(ang * 52.0 + uPhase * 8.0);

    // Expanding heavy flash-light envelope + blazing horizontal anamorphic cinema lens streak!
    float radius = mix(0.26, 2.15, pow(uIntensity, 0.76));
    float radialFlare = exp(-pow(dist / max(0.08, radius), 1.45));
    float coreHotspot = exp(-dist * dist * mix(16.0, 1.4, uIntensity));
    float anamorphicStreak = exp(-abs(delta.y) * mix(18.0, 4.2, uIntensity))
                           * exp(-abs(delta.x) * mix(2.2, 0.32, uIntensity));

    // At peak flash (uIntensity -> 1.0), heavy warm amber-gold -> blinding silver-ivory optical light floods the frame
    float whiteoutWash = pow(uIntensity, 1.65);
    float edgeGlow = clamp(radialFlare * (0.68 + 0.52 * rays) + anamorphicStreak * 0.72, 0.0, 1.25);
    float flareEnergy = clamp(
      edgeGlow * uIntensity + whiteoutWash * 0.92,
      0.0,
      1.0
    );

    // Rich golden lantern warmth around edges, blazing creamy silver-white in core & anamorphic streak
    vec3 warmAmber = vec3(1.0, 0.68, 0.22);
    vec3 warmGold = vec3(1.0, 0.87, 0.56);
    vec3 pureCore = vec3(1.0, 0.99, 0.94);

    vec3 col = mix(warmAmber, warmGold, smoothstep(0.10, 0.72, edgeGlow));
    col = mix(col, pureCore, clamp(coreHotspot * 0.85 + anamorphicStreak * 0.55 + whiteoutWash * 0.65, 0.0, 1.0));

    float alpha = clamp(flareEnergy * (0.90 + whiteoutWash * 0.10), 0.0, 1.0);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createCinemaFlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: cinemaFlashFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uIntensity: { value: 0 },
      uPhase: { value: 0 },
      uTime: { value: 0 },
      uAspect: { value: 1.778 },
    },
  });
}
