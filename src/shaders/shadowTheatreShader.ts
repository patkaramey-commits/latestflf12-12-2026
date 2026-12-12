import * as THREE from 'three';

/**
 * Custom GLSL shaders & procedural campfire stone-pit generator for Section 3
 * ("03 SHADOW THEATRE — LIGHT LEARNED TO CAST EMPIRES"):
 * 1. Night Sky with subtle procedural twinkling stars & horizon firelight haze (`s3_sky`).
 * 2. Outdoor Theatre Screen, Wooden Posts & Desert Ground (`s3_theatre` + `s3_cloth_matte`),
 *    cleaning stray border specks, rippling woven cloth subtly in night breeze, and casting
 *    warm flickering campfire bounce light on the lower cloth & desert dirt.
 * 3. Dedicated Backlit Shadow Puppets Overlay (`s3_king` + `s3_queen`) clipped strictly inside
 *    `uClothMatteMap` so both puppets overlap crisply IN FRONT OF the giant "CAST EMPIRES" title!
 * 4. Foreground Desert Cacti & Rocks Silhouettes (`s3_foreground`) with warm inner firelight rim.
 * 5. Seamless Nocturnal Desert Ground Extension (zero bottom/side seam on any aspect ratio).
 * 6. Grounded Stone Campfire Ring + Stacked Burning Charred Logs + Animated Ember Bed.
 */

const quadVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 1. Night Desert Sky with Subtle Twinkling Stars & Distant Warm Fire Horizon
const nightSkyFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uFireIntensity;
  uniform float uFlicker;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    if (uOpacity < 0.005) discard;

    vec3 col = texture2D(uMap, clamp(vUv, 0.002, 0.998)).rgb;

    // Deepen zenith toward #070B10 while preserving natural atmospheric desert horizon
    float horizonFactor = 1.0 - smoothstep(0.05, 0.62, vUv.y);
    col = mix(col * vec3(0.84, 0.90, 1.02), col, horizonFactor * 0.65 + 0.35);

    // Subtle procedural twinkling starfield layered cleanly in upper night sky
    if (vUv.y > 0.28) {
      vec2 grid = vUv * vec2(110.0, 72.0);
      vec2 cell = floor(grid);
      vec2 local = fract(grid) - 0.5;
      float rnd = hash21(cell);
      if (rnd > 0.968) {
        vec2 jitter = (vec2(hash21(cell + 17.3), hash21(cell + 39.7)) - 0.5) * 0.55;
        float d = length(local - jitter);
        float starMask = smoothstep(0.16, 0.015, d);
        float twinkle = 0.55 + 0.45 * sin(uTime * (1.4 + fract(rnd * 37.1) * 2.6) + rnd * 62.8);
        float skyFade = smoothstep(0.28, 0.56, vUv.y);
        vec3 starTint = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.92, 0.76), fract(rnd * 13.7));
        col += starTint * starMask * twinkle * skyFade * 0.55;
      }
    }

    // Subtle warm amber firelight glow bleeding gently into the lower desert horizon behind the theatre
    float fireDist = length((vUv - vec2(0.5, 0.16)) * vec2(1.15, 2.2));
    float horizonGlow = exp(-fireDist * fireDist * 2.4) * uFireIntensity * uFlicker;
    col += vec3(0.32, 0.12, 0.03) * horizonGlow * 0.58;

    gl_FragColor = vec4(col, uOpacity);
  }
`;

export function createShadowNightSkyMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: nightSkyFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uFireIntensity: { value: 1.0 },
      uFlicker: { value: 1.0 },
    },
  });
}

// 2. Outdoor Woven Screen Theatre, Wooden Posts & Desert Ground (puppets rendered in separate front layer)
const theatreFragmentShader = /* glsl */ `
  uniform sampler2D uTheatreMap;
  uniform sampler2D uClothMatteMap;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uFireIntensity;
  uniform float uFlicker;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;

    // Clean out stray extraction specks along extreme top sky & outer edges (posts peak at v=0.815)
    float cleanBounds = 1.0;
    if (vUv.y > 0.835) {
      cleanBounds = 0.0;
    } else if (vUv.y > 0.255 && (vUv.x < 0.08 || vUv.x > 0.92)) {
      cleanBounds = 0.0;
    }
    if (cleanBounds < 0.5) discard;

    // Sample clean cloth matte strictly inside woven canvas bounds
    float inClothBox =
      step(0.19, vUv.x) * step(vUv.x, 0.81) *
      step(0.26, vUv.y) * step(vUv.y, 0.77);
    float clothAlpha = texture2D(uClothMatteMap, vUv).a * inClothBox;
    float clothMask = smoothstep(0.18, 0.72, clothAlpha);

    // Subtle organic night-breeze wave rippling strictly across the woven fabric center (posts stay rigid!)
    float centerWeight = sin(clamp((vUv.x - 0.21) / 0.58, 0.0, 1.0) * 3.14159265);
    float breezeX = sin(uTime * 1.35 + vUv.y * 5.2 + vUv.x * 3.0) * 0.0020 * clothMask * centerWeight;
    float breezeY = cos(uTime * 1.10 + vUv.x * 6.5) * 0.0016 * clothMask * centerWeight;
    vec2 sampleUv = clamp(vUv + vec2(breezeX, breezeY), 0.002, 0.998);

    vec4 baseTex = texture2D(uTheatreMap, sampleUv);
    float alpha = baseTex.a * cleanBounds;
    if (alpha < 0.015) discard;

    vec3 col = baseTex.rgb;

    // Warm animated firelight radiance cast onto the backlit woven amber canvas & desert ground
    vec2 fireOrigin = vec2(0.50, 0.13);
    float dFire = length((vUv - fireOrigin) * vec2(1.05, 1.35));
    float fireFalloff = exp(-dFire * dFire * 3.2);

    // Cloth internal warm backlit hearth glow (strongest at center-bottom above campfire)
    vec2 clothCenter = vec2(0.50, 0.43);
    float dCloth = length((vUv - clothCenter) * vec2(1.38, 2.05));
    float hearthBacklight = exp(-dCloth * dCloth * 1.8) * (0.80 + 0.20 * uFlicker);

    // Lower woven edge catches lively warm flickering orange-gold light from the burning campfire below
    float lowerClothEdge = smoothstep(0.58, 0.27, vUv.y) * exp(-pow((vUv.x - 0.5) * 2.9, 2.0));
    vec3 clothLit = col * (0.86 + hearthBacklight * 0.46 * uFireIntensity);
    clothLit += vec3(0.46, 0.20, 0.035) * lowerClothEdge * uFireIntensity * uFlicker * 0.58;
    clothLit += vec3(0.22, 0.10, 0.02) * hearthBacklight * uFireIntensity * 0.36;

    // Ground & wooden posts receive realistic warm flickering firelight falloff + cool nocturnal shadows
    float isGround = smoothstep(0.28, 0.20, vUv.y);
    vec3 envLit = col * (0.70 + fireFalloff * 0.75 * uFireIntensity * uFlicker);
    envLit += vec3(0.36, 0.14, 0.03) * fireFalloff * isGround * uFireIntensity * uFlicker * 0.54;
    envLit += vec3(0.015, 0.024, 0.038) * (1.0 - fireFalloff) * 0.50;

    col = mix(envLit, clothLit, clothMask);

    // Feather outer desert-ground edges seamlessly into the extended desert floor plane
    float bottomFeather = smoothstep(0.0, 0.055, vUv.y);
    float sideGroundFeather = mix(
      1.0,
      smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x),
      smoothstep(0.25, 0.18, vUv.y)
    );
    float finalAlpha = alpha * bottomFeather * sideGroundFeather * uOpacity;

    gl_FragColor = vec4(col, finalAlpha);
  }
`;

export function createShadowTheatreMaterial(
  theatreMap: THREE.Texture,
  clothMatteMap: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: theatreFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTheatreMap: { value: theatreMap },
      uClothMatteMap: { value: clothMatteMap },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uFireIntensity: { value: 1.0 },
      uFlicker: { value: 1.0 },
    },
  });
}

// 3. Dual Backlit Shadow Puppets (King + Queen) Clipped Strictly Inside Cloth Matte,
//    Rendered ABOVE "LIGHT LEARNED TO / CAST EMPIRES" so silhouettes overlap the giant letters!
const puppetsFragmentShader = /* glsl */ `
  uniform sampler2D uClothMatteMap;
  uniform sampler2D uKingMap;
  uniform sampler2D uQueenMap;
  uniform float uOpacity;
  uniform float uFlicker;

  uniform float uKingReveal;
  uniform vec2 uKingPos;
  uniform float uKingTilt;
  uniform float uKingScale;

  uniform float uQueenReveal;
  uniform vec2 uQueenPos;
  uniform float uQueenTilt;
  uniform float uQueenScale;

  varying vec2 vUv;

  vec3 samplePuppet(
    sampler2D puppetTex,
    vec2 uv,
    vec2 pivot,
    vec2 targetPos,
    float tilt,
    float scale,
    float reveal,
    float blurR
  ) {
    if (reveal < 0.005) return vec3(0.0);
    vec2 p = (uv - targetPos) / max(0.25, scale);
    float c = cos(tilt);
    float s = sin(tilt);
    vec2 rotP = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    vec2 puv = rotP + pivot;

    if (puv.x <= 0.015 || puv.x >= 0.985 || puv.y <= 0.015 || puv.y >= 0.985) {
      return vec3(0.0);
    }

    vec4 centerTex = texture2D(puppetTex, puv);
    float aCenter = centerTex.a;
    float dDiag = blurR * 0.7071;
    // 8-tap optical penumbra blur simulates real campfire light diffusing softly through woven burlap cloth
    float aSoft = (
      aCenter * 0.24 +
      texture2D(puppetTex, puv + vec2(blurR, 0.0)).a * 0.11 +
      texture2D(puppetTex, puv - vec2(blurR, 0.0)).a * 0.11 +
      texture2D(puppetTex, puv + vec2(0.0, blurR)).a * 0.11 +
      texture2D(puppetTex, puv - vec2(0.0, blurR)).a * 0.11 +
      texture2D(puppetTex, puv + vec2(dDiag, dDiag)).a * 0.08 +
      texture2D(puppetTex, puv + vec2(-dDiag, dDiag)).a * 0.08 +
      texture2D(puppetTex, puv + vec2(dDiag, -dDiag)).a * 0.08 +
      texture2D(puppetTex, puv + vec2(-dDiag, -dDiag)).a * 0.08
    );

    // Preserve subtle translucent silk/veil lightness (e.g. Queen's veil in s3_queen.webp)
    float luma = dot(centerTex.rgb, vec3(0.299, 0.587, 0.114));
    float core = smoothstep(0.16, 0.80, aCenter) * reveal;
    float penumbra = smoothstep(0.03, 0.62, aSoft) * reveal;
    return vec3(core, penumbra, luma);
  }

  void main() {
    if (uOpacity < 0.005) discard;

    // Strict cloth matte clip so both arms emerge cleanly from the lower cloth corners
    float inClothBox =
      step(0.19, vUv.x) * step(vUv.x, 0.81) *
      step(0.25, vUv.y) * step(vUv.y, 0.78);
    if (inClothBox < 0.5) discard;

    float clothAlpha = texture2D(uClothMatteMap, vUv).a;
    float clothMask = smoothstep(0.16, 0.70, clothAlpha);
    if (clothMask < 0.01) discard;

    // Softer, wider firelight penumbra that breathes subtly with campfire flicker
    float blurR = 0.0054 + 0.0018 * (1.0 - uFlicker);

    // King native stick/hand anchor at (0.31, 0.39)
    vec3 king = samplePuppet(
      uKingMap,
      vUv,
      vec2(0.31, 0.39),
      uKingPos,
      uKingTilt,
      uKingScale,
      uKingReveal,
      blurR
    );

    // Queen native stick/hand anchor at (0.74, 0.40)
    vec3 queen = samplePuppet(
      uQueenMap,
      vUv,
      vec2(0.74, 0.40),
      uQueenPos,
      uQueenTilt,
      uQueenScale,
      uQueenReveal,
      blurR
    );

    float core = max(king.x, queen.x) * clothMask;
    float penumbra = max(king.y, queen.y) * clothMask;
    float veilTint = (queen.x >= king.x ? queen.z : king.z);

    // Authentic lighter backlit shadow-puppet translucency:
    // Woven burlap grain and warm firelight softly bleed through the shadow rather than flat solid black!
    float isVeil = smoothstep(0.14, 0.45, veilTint);
    float dFire = length((vUv - vec2(0.5, 0.24)) * vec2(1.35, 1.45));
    float fireProximity = exp(-dFire * dFire * 2.2) * uFlicker;

    // Subtle woven burlap cloth texture modulation so the shadow visibly sits IN the cloth fibers
    float clothWeave = 0.92 + 0.08 * sin(vUv.x * 340.0) * sin(vUv.y * 260.0);

    // Lighter realistic silhouette density (~0.74–0.80 core, softer 0.48 veil, delicate 0.40 feathered penumbra)
    // Shows warm burlap weave & golden firelight bleeding through without turning harsh solid black or washed out
    float coreOpacity = mix(0.79 - fireProximity * 0.07, 0.48, isVeil) * clothWeave;
    float penumbraOpacity = 0.40 * clothWeave;
    float totalAlpha = max(core * coreOpacity, penumbra * penumbraOpacity) * uOpacity;
    if (totalAlpha < 0.01) discard;

    // Warm roasted-umber & sepia backlit shadow tones (clearly readable yet lighter & softer than flat black)
    vec3 deepShadow = vec3(0.115, 0.054, 0.020);
    vec3 warmMidShadow = vec3(0.22, 0.11, 0.038);
    vec3 penumbraShadow = vec3(0.38, 0.20, 0.068);
    vec3 veilGlow = vec3(0.46, 0.30, 0.15);

    vec3 bodyCol = mix(warmMidShadow, deepShadow, smoothstep(0.20, 0.85, core) * (1.0 - fireProximity * 0.32));
    vec3 col = mix(penumbraShadow, bodyCol, smoothstep(0.08, 0.72, core));
    col = mix(col, veilGlow, isVeil * 0.60);

    // Warm golden campfire bounce & backlit edge scatter along silhouette edges
    float edgeSoftness = clamp(penumbra - core * 0.72, 0.0, 1.0);
    col += vec3(0.28, 0.135, 0.035) * (fireProximity * 0.36 + edgeSoftness * 0.30) * uFlicker;

    gl_FragColor = vec4(col, totalAlpha);
  }
`;

export function createShadowPuppetsMaterial(
  clothMatteMap: THREE.Texture,
  kingMap: THREE.Texture,
  queenMap: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: puppetsFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uClothMatteMap: { value: clothMatteMap },
      uKingMap: { value: kingMap },
      uQueenMap: { value: queenMap },
      uOpacity: { value: 0 },
      uFlicker: { value: 1.0 },
      uKingReveal: { value: 0 },
      uKingPos: { value: new THREE.Vector2(0.385, 0.375) },
      uKingTilt: { value: 0 },
      uKingScale: { value: 0.94 },
      uQueenReveal: { value: 0 },
      uQueenPos: { value: new THREE.Vector2(0.615, 0.375) },
      uQueenTilt: { value: 0 },
      uQueenScale: { value: 0.94 },
    },
  });
}

// 4. Realistic Nocturnal Desert Boulder & Scrub Outer Framing Outcrops (Left / Right)
const foregroundFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFireIntensity;
  uniform float uFlicker;
  uniform float uSide; // -1.0 = left outcrop, +1.0 = right outcrop

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;

    vec4 tex = texture2D(uMap, clamp(vUv, 0.002, 0.998));
    if (tex.a < 0.02) discard;

    // Preserve realistic nocturnal stone shading with subtle twilight coolness in deep shadows
    vec3 col = tex.rgb * vec3(0.86, 0.84, 0.86);

    // Dynamic warm flickering golden-amber campfire bounce grazing the inner rock facets facing the hearth
    float innerFace = uSide < 0.0
      ? smoothstep(0.18, 0.86, vUv.x)
      : smoothstep(0.82, 0.14, vUv.x);
    float lowHeight = smoothstep(0.62, 0.08, vUv.y);
    float rim = innerFace * (0.40 + 0.60 * lowHeight) * uFireIntensity * uFlicker;
    col += tex.rgb * vec3(0.54, 0.25, 0.06) * rim * 0.52;
    col += vec3(0.09, 0.036, 0.008) * rim * 0.35;

    // Softly feather the extreme inner sand lip (near vUv.y < 0.22 on the stage-facing edge)
    // so the rock base blends invisibly into the main desert floor without any hard rectangle seam
    float innerEdgeDist = uSide < 0.0 ? (1.0 - vUv.x) : vUv.x;
    float sandFeather = mix(
      1.0,
      smoothstep(0.0, 0.16, innerEdgeDist),
      smoothstep(0.24, 0.06, vUv.y)
    );

    gl_FragColor = vec4(col, tex.a * sandFeather * uOpacity);
  }
`;

export function createShadowForegroundMaterial(
  map: THREE.Texture,
  side: -1 | 1 = -1
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: foregroundFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uFireIntensity: { value: 1.0 },
      uFlicker: { value: 1.0 },
      uSide: { value: side },
    },
  });
}

// 5. Seamless Nocturnal Desert Ground Extension (locked strictly below horizon, zero flat brown stripe)
const desertGroundExtFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uFireIntensity;
  uniform float uFlicker;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    if (uOpacity < 0.005) discard;

    // Soft top horizon feather so desert floor melts smoothly into dark night horizon
    float topFade = smoothstep(1.0, 0.88, vUv.y);
    float distFromCenter = length((vUv - vec2(0.5, 0.78)) * vec2(1.48, 1.12));
    float firePool = exp(-distFromCenter * distFromCenter * 2.9) * uFireIntensity * uFlicker;

    // Match exact realistic nocturnal cracked desert floor tones (deep dark charcoal-umber flanks -> warm amber hearth glow)
    vec3 edgeEarth = vec3(0.055, 0.044, 0.042);
    vec3 midEarth = vec3(0.14, 0.10, 0.075);
    vec3 litEarth = vec3(0.36, 0.22, 0.125);
    float n1 = vnoise(vUv * vec2(42.0, 26.0));
    float n2 = vnoise(vUv * vec2(130.0, 82.0));
    float soilTex = n1 * 0.65 + n2 * 0.35;

    vec3 col = mix(edgeEarth, midEarth, smoothstep(0.12, 0.85, firePool + 0.18));
    col = mix(col, litEarth, firePool * 0.88);
    col *= 0.86 + soilTex * 0.28;
    col += vec3(0.22, 0.09, 0.02) * firePool * smoothstep(0.30, 0.88, vUv.y) * 0.50;

    gl_FragColor = vec4(col, topFade * uOpacity);
  }
`;

export function createShadowDesertGroundMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: desertGroundExtFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uOpacity: { value: 0 },
      uFireIntensity: { value: 1.0 },
      uFlicker: { value: 1.0 },
    },
  });
}

// 6. Grounded Stone Campfire Ring + Crossed Burning Wooden Logs + Glowing Ember Bed
//    Eliminates floating campfire look and matches the cinematic stone-ringed hearth!
function drawPolygonRock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  fireCenterX: number,
  fireCenterY: number
): void {
  const pts: Array<[number, number]> = [];
  const sides = 8;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + seed * 0.3;
    const jitter = 0.78 + 0.34 * Math.abs(Math.sin(seed * 13.7 + i * 2.9));
    pts.push([cx + Math.cos(a) * rx * jitter, cy + Math.sin(a) * ry * jitter]);
  }

  // Ground contact shadow beneath each rock
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx + (cx - fireCenterX) * 0.09, cy + ry * 0.45, rx * 1.15, ry * 0.55, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 6, 4, 0.72)';
  ctx.fill();

  // Rock body with directional firelight gradient (warm amber facing fire, cool umber outside)
  ctx.beginPath();
  pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();

  const dx = fireCenterX - cx;
  const dy = fireCenterY - cy;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = dx / len;
  const ny = dy / len;
  const grad = ctx.createLinearGradient(
    cx + nx * rx * 0.85,
    cy + ny * ry * 0.85,
    cx - nx * rx * 0.95,
    cy - ny * ry * 0.95
  );
  grad.addColorStop(0, '#c2793d');
  grad.addColorStop(0.32, '#6b4d3a');
  grad.addColorStop(0.72, '#3a2c24');
  grad.addColorStop(1, '#1d1613');
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp illustrated-cinematic rock facet highlight & dark contour
  ctx.strokeStyle = 'rgba(14, 9, 6, 0.86)';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Top-inner facet catching fiery rimlight
  ctx.beginPath();
  ctx.moveTo(cx + nx * rx * 0.42, cy + ny * ry * 0.42);
  ctx.lineTo(pts[0][0] * 0.55 + cx * 0.45, pts[0][1] * 0.55 + cy * 0.45);
  ctx.lineTo(pts[2][0] * 0.6 + cx * 0.4, pts[2][1] * 0.6 + cy * 0.4);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 186, 98, 0.24)';
  ctx.fill();
  ctx.restore();
}

function drawCharredLog(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  glowTipEnd: 'start' | 'end'
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const length = Math.hypot(x2 - x1, y2 - y1);

  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(angle);

  // Dark contact shadow beneath log
  ctx.fillStyle = 'rgba(12, 6, 3, 0.65)';
  ctx.beginPath();
  ctx.roundRect(-6, -thickness * 0.35 + 8, length + 12, thickness * 0.9, thickness * 0.4);
  ctx.fill();

  // Log cylinder shading (bark brown -> charred ember core)
  const logGrad = ctx.createLinearGradient(0, -thickness * 0.5, 0, thickness * 0.5);
  logGrad.addColorStop(0, '#9e6232');
  logGrad.addColorStop(0.28, '#53321e');
  logGrad.addColorStop(0.68, '#28170e');
  logGrad.addColorStop(1, '#140b07');
  ctx.fillStyle = logGrad;
  ctx.beginPath();
  ctx.roundRect(0, -thickness * 0.5, length, thickness, thickness * 0.34);
  ctx.fill();

  ctx.strokeStyle = 'rgba(12, 6, 4, 0.9)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Bark grain grooves
  ctx.strokeStyle = 'rgba(20, 10, 5, 0.55)';
  ctx.lineWidth = 2;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(length * 0.12, i * thickness * 0.22);
    ctx.lineTo(length * 0.88, i * thickness * 0.18);
    ctx.stroke();
  }

  // Incandescent orange-gold ember glow near the fire center end
  const glowX = glowTipEnd === 'end' ? length * 0.78 : length * 0.22;
  const emberGrad = ctx.createRadialGradient(glowX, 0, 2, glowX, 0, length * 0.48);
  emberGrad.addColorStop(0, 'rgba(255, 198, 90, 0.88)');
  emberGrad.addColorStop(0.45, 'rgba(242, 92, 16, 0.52)');
  emberGrad.addColorStop(1, 'rgba(242, 92, 16, 0)');
  ctx.fillStyle = emberGrad;
  ctx.beginPath();
  ctx.roundRect(0, -thickness * 0.5, length, thickness, thickness * 0.34);
  ctx.fill();

  ctx.restore();
}

export function createCampfirePitTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.56;

  // 1. Wide soft ambient ground shadow & warm glowing ash pit under stones
  const shadowGrad = ctx.createRadialGradient(cx, cy + 28, 30, cx, cy + 28, 430);
  shadowGrad.addColorStop(0, 'rgba(18, 9, 4, 0.86)');
  shadowGrad.addColorStop(0.58, 'rgba(22, 12, 6, 0.54)');
  shadowGrad.addColorStop(1, 'rgba(22, 12, 6, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 32, 430, 148, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Back arc of campfire stones (behind the logs & flames)
  const backRocks: Array<[number, number, number, number, number]> = [
    [cx - 250, cy - 16, 56, 36, 1.1],
    [cx - 178, cy - 42, 62, 38, 2.4],
    [cx - 96, cy - 58, 58, 36, 3.7],
    [cx + 6, cy - 64, 62, 34, 4.9],
    [cx + 108, cy - 56, 58, 36, 6.2],
    [cx + 190, cy - 38, 60, 38, 7.5],
    [cx + 258, cy - 12, 54, 34, 8.8],
  ];
  for (const [rx, ry, rw, rh, seed] of backRocks) {
    drawPolygonRock(ctx, rx, ry, rw, rh, seed, cx, cy);
  }

  // 3. Hot glowing charcoal & ember bed in center of stone ring
  const coalGrad = ctx.createRadialGradient(cx, cy + 2, 10, cx, cy + 6, 210);
  coalGrad.addColorStop(0, 'rgba(255, 224, 125, 0.96)');
  coalGrad.addColorStop(0.32, 'rgba(255, 118, 22, 0.88)');
  coalGrad.addColorStop(0.68, 'rgba(135, 32, 8, 0.72)');
  coalGrad.addColorStop(1, 'rgba(30, 12, 6, 0)');
  ctx.fillStyle = coalGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, 215, 76, 0, 0, Math.PI * 2);
  ctx.fill();

  // 4. Crossed stacked charred wooden logs inside the hearth
  drawCharredLog(ctx, cx - 185, cy + 34, cx + 48, cy - 86, 36, 'end');
  drawCharredLog(ctx, cx + 190, cy + 38, cx - 52, cy - 82, 34, 'end');
  drawCharredLog(ctx, cx - 150, cy - 22, cx + 148, cy + 42, 32, 'start');
  drawCharredLog(ctx, cx + 128, cy - 32, cx - 135, cy + 54, 30, 'start');
  drawCharredLog(ctx, cx - 88, cy + 56, cx + 22, cy - 98, 28, 'end');

  // 5. Front arc of campfire stones (overlapping front log tips, grounding the pit!)
  const frontRocks: Array<[number, number, number, number, number]> = [
    [cx - 285, cy + 34, 68, 42, 9.4],
    [cx - 206, cy + 74, 72, 44, 10.7],
    [cx - 104, cy + 96, 68, 40, 11.9],
    [cx + 8, cy + 102, 74, 42, 13.2],
    [cx + 120, cy + 94, 68, 40, 14.5],
    [cx + 216, cy + 70, 72, 44, 15.8],
    [cx + 290, cy + 30, 64, 40, 17.1],
  ];
  for (const [rx, ry, rw, rh, seed] of frontRocks) {
    drawPolygonRock(ctx, rx, ry, rw, rh, seed, cx, cy);
  }

  // 6. Subtle incandescent sparks resting right on the glowing coals
  for (let i = 0; i < 28; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt((i + 1) / 28) * 145;
    const ex = cx + Math.cos(a) * r;
    const ey = cy + Math.sin(a) * r * 0.34;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 238, 170, 0.92)' : 'rgba(255, 126, 26, 0.82)';
    ctx.beginPath();
    ctx.arc(ex, ey, 2.5 + (i % 3) * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const firepitFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFlicker;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;
    vec4 tex = texture2D(uMap, clamp(vUv, 0.002, 0.998));

    // Soft elliptical grounded ambient-occlusion shadow resting naturally on the desert sand under the stone ring
    vec2 shadowP = (vUv - vec2(0.50, 0.36)) * vec2(2.05, 3.25);
    float shadowD = length(shadowP);
    float groundShadow = exp(-shadowD * shadowD * 1.95) * 0.62;

    float stoneAlpha = tex.a;
    float outAlpha = max(stoneAlpha, groundShadow) * uOpacity;
    if (outAlpha < 0.01) discard;

    vec3 col = tex.rgb;
    // Animate warm pulsing ember heart inside the stacked charred logs & inner rock reflections
    float dCore = length((vUv - vec2(0.50, 0.50)) * vec2(2.6, 3.0));
    float emberPulse = exp(-dCore * dCore * 2.5) * (0.85 + 0.15 * sin(uTime * 7.8) * uFlicker);
    col *= 0.90 + 0.16 * uFlicker;
    col += vec3(0.46, 0.15, 0.02) * emberPulse * 0.42;

    // Composite grounded shadow behind stones seamlessly
    vec3 shadowCol = vec3(0.05, 0.025, 0.012);
    vec3 finalCol = mix(shadowCol, col, smoothstep(0.05, 0.65, stoneAlpha));

    gl_FragColor = vec4(finalCol, outAlpha);
  }
`;

export function createShadowFirepitMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: firepitFragmentShader,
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
