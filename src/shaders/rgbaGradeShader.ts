import * as THREE from 'three';

export interface RgbaGradeOptions {
  twilight?: number;
  despill?: number;
  fireResponse?: number;
  sparkResponse?: number;
  handLighting?: number;
  rimLight?: number;
  suppressBakedFlame?: number;
  hearthMask?: number;
  featherTop?: number;
  featherBottom?: number;
  featherSides?: number;
  fogAmount?: number;
  opacity?: number;
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uTwilight;
  uniform float uDespill;
  uniform float uFireResponse;
  uniform float uFireIntensity;
  uniform float uFlicker;
  uniform vec2 uFireCenter;
  uniform float uSparkResponse;
  uniform float uSparkIntensity;
  uniform vec2 uSparkUv;
  uniform float uHandLighting;
  uniform float uRimLight;
  uniform float uSuppressBakedFlame;
  uniform float uHearthMask;
  uniform float uFeatherTop;
  uniform float uFeatherBottom;
  uniform float uFeatherSides;
  uniform float uFogAmount;
  uniform vec3 uFogColor;
  uniform float uMotionBlur;
  uniform float uTime;

  varying vec2 vUv;

  vec4 sampleTex(vec2 uv) {
    if (abs(uMotionBlur) < 0.0008) {
      return texture2D(uMap, uv);
    }
    float stepY = uMotionBlur * 0.012;
    vec4 acc = vec4(0.0);
    acc += texture2D(uMap, clamp(uv + vec2(0.0, -2.0 * stepY), 0.001, 0.999)) * 0.12;
    acc += texture2D(uMap, clamp(uv + vec2(0.0, -1.0 * stepY), 0.001, 0.999)) * 0.22;
    acc += texture2D(uMap, clamp(uv, 0.001, 0.999)) * 0.32;
    acc += texture2D(uMap, clamp(uv + vec2(0.0,  1.0 * stepY), 0.001, 0.999)) * 0.22;
    acc += texture2D(uMap, clamp(uv + vec2(0.0,  2.0 * stepY), 0.001, 0.999)) * 0.12;
    return acc;
  }

  void main() {
    vec4 tex = sampleTex(vUv);
    vec3 col = tex.rgb;
    float alpha = tex.a;

    if (alpha < 0.01) {
      discard;
    }

    // Optional clean despill for flame sprite fringes
    if (uDespill > 0.01) {
      float maxRB = max(col.r, col.b);
      float gExcess = max(0.0, col.g - col.r * 0.90);
      if (col.r > 0.35 && col.b < 0.55 && col.g > col.r * 0.88) {
        col.g -= gExcess * uDespill;
        col.r = min(1.0, col.r + gExcess * 0.22);
      } else {
        float spill = max(0.0, col.g - maxRB);
        col.g -= spill * uDespill * 0.85;
      }
      float oliveHaze = smoothstep(0.04, 0.18, max(0.0, col.g - col.r * 0.92)) * (1.0 - smoothstep(0.55, 0.95, col.r));
      alpha *= (1.0 - oliveHaze * 0.75 * uDespill);
    }

    // Deepen and enrich baked flat yellow flame zone on character so photorealistic shader flames lead
    if (uSuppressBakedFlame > 0.01) {
      vec2 flameZone = (vUv - vec2(0.50, 0.17)) * vec2(1.4, 1.0);
      float inFlameArea = 1.0 - smoothstep(0.09, 0.23, length(flameZone));
      float isBrightYellow = smoothstep(0.65, 0.96, col.r) * smoothstep(0.52, 0.90, col.g) * (1.0 - smoothstep(0.35, 0.85, col.b));
      float tame = inFlameArea * isBrightYellow * uSuppressBakedFlame;
      col = mix(col, vec3(col.r * 0.85, col.g * 0.42, col.b * 0.15), tame * 0.55);
    }

    // Deep cinematic contrast & twilight shadow grade (#120907 shadow anchors)
    if (uTwilight > 0.01) {
      vec3 duskTint = vec3(0.45, 0.34, 0.29);
      vec3 graded = col * mix(vec3(1.0), duskTint, uTwilight);
      graded = mix(graded, pow(max(graded, vec3(0.0)), vec3(1.26)), uTwilight * 0.70);
      col = graded;
    }

    if (uHearthMask > 0.01) {
      vec2 hDist = (vUv - vec2(0.50, 0.49)) * vec2(1.0, 1.45);
      float hearth = 1.0 - smoothstep(0.06, 0.175, length(hDist));
      col = mix(col, vec3(0.07, 0.035, 0.025), hearth * uHearthMask);
    }

    // Physically-inspired Micro-Normal Dynamic Spark Lighting for Foreground Hands, Flint Stones & Wristbands
    if (uHandLighting > 0.5) {
      // Strip faint semi-transparent cutout debris from alpha edges so sparks never light ghost fringes
      alpha = smoothstep(0.22, 0.78, alpha);
      if (alpha < 0.01) {
        discard;
      }

      // Subtle ambient cave shadow falloff away from center so forearms recede naturally into dark cave
      vec2 toSparkUv = uSparkUv - vUv;
      float sd = length(toSparkUv * vec2(1.18, 1.0));
      float forearmFalloff = 1.0 - smoothstep(0.22, 0.60, sd) * 0.42;
      col *= forearmFalloff;

      if (uSparkIntensity > 0.002) {
        // Strictly restrict spark illumination to solid interior pixels (zero edge haloing)
        float solidMask = smoothstep(0.75, 0.99, alpha);

        // Compute micro-relief tangent-space normal from crisp hand/stone/rope texture gradients
        vec2 px = vec2(0.0018, 0.0024);
        vec4 tL = texture2D(uMap, clamp(vUv - vec2(px.x, 0.0), 0.001, 0.999));
        vec4 tR = texture2D(uMap, clamp(vUv + vec2(px.x, 0.0), 0.001, 0.999));
        vec4 tD = texture2D(uMap, clamp(vUv - vec2(0.0, px.y), 0.001, 0.999));
        vec4 tU = texture2D(uMap, clamp(vUv + vec2(0.0, px.y), 0.001, 0.999));

        vec3 lumaW = vec3(0.299, 0.587, 0.114);
        float hL = dot(tL.rgb, lumaW);
        float hR = dot(tR.rgb, lumaW);
        float hD = dot(tD.rgb, lumaW);
        float hU = dot(tU.rgb, lumaW);

        vec3 N = normalize(vec3((hL - hR) * 3.4, (hD - hU) * 3.4, 1.0));
        vec3 L = normalize(vec3(toSparkUv, 0.18));
        vec3 V = vec3(0.0, 0.0, 1.0);
        vec3 H = normalize(L + V);

        float wrap = clamp((dot(N, L) + 0.34) / 1.34, 0.0, 1.0);

        // Distinguish flint stone facets (low saturation near spark) vs skin/leather/rope
        float cMax = max(tex.r, max(tex.g, tex.b));
        float cMin = min(tex.r, min(tex.g, tex.b));
        float sat = cMax > 0.01 ? (cMax - cMin) / cMax : 0.0;
        float isStoneZone = (1.0 - smoothstep(0.07, 0.21, sd)) * (1.0 - smoothstep(0.18, 0.35, sat));

        float specPow = mix(20.0, 44.0, isStoneZone);
        float spec = pow(max(dot(N, H), 0.0), specPow) * mix(0.20, 0.52, isStoneZone);

        // Natural inverse-square falloff: warm highlights on stone facets & inner fingers, gentle graze on rope/leather cuffs
        float nearAtten = 1.0 / (1.0 + sd * sd * 44.0 + sd * 3.8);
        float cuffGraze = exp(-sd * 4.2) * 0.36;
        float lightPower = uSparkIntensity * uSparkResponse * uFlicker;

        vec3 coreWarm = vec3(1.00, 0.62, 0.22);
        vec3 bounceOrange = vec3(1.00, 0.38, 0.06);

        // Multiplicative warm diffuse bounce preserves rich skin, leather & rope grain without bleaching
        vec3 diffuseBounce = col * mix(bounceOrange, coreWarm, nearAtten * 0.52)
          * (nearAtten * 1.18 + cuffGraze) * wrap * lightPower * 0.90;

        // Warm orange-gold specular glints on flint stone facets, knuckles & braided rope fibers
        vec3 specGlint = mix(bounceOrange, coreWarm, 0.45) * spec * (nearAtten * 1.12 + cuffGraze * 0.48) * lightPower;

        vec3 sparkAdd = (diffuseBounce + specGlint) * solidMask;
        // Soft highlight shoulder keeps hands & stones richly lit and never overexposed to flat white
        col += sparkAdd / (vec3(1.0) + sparkAdd * 0.95);
      }
    } else if (uSparkResponse > 0.001 && uSparkIntensity > 0.001) {
      // Standard traveling spark illumination (Scene 03 caveman & cave arch)
      float sd = distance(vUv, uSparkUv);
      float sFalloff = exp(-sd * 3.8) * uSparkIntensity * uSparkResponse;
      col += vec3(1.0, 0.48, 0.12) * sFalloff * 0.55;
    }

    // Dynamic flickering campfire illumination (#FF6A00 / #FFB52E / #FFF4C4)
    if (uFireResponse > 0.001 && uFireIntensity > 0.001) {
      float fd = distance(vUv, uFireCenter);
      float radial = exp(-fd * 2.15);
      vec3 fireTint = mix(vec3(1.00, 0.415, 0.00), vec3(1.00, 0.71, 0.18), radial);
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col += fireTint * radial * uFireIntensity * uFireResponse * uFlicker * (0.04 + luma * 1.45);
    }

    // Subtle warm firelight rim highlight along character silhouette edges (strictly inset on solid pixels)
    if (uRimLight > 0.001 && uFireIntensity > 0.01) {
      float tx = 0.0038;
      float aL = texture2D(uMap, clamp(vUv - vec2(tx, 0.0), 0.0, 1.0)).a;
      float aR = texture2D(uMap, clamp(vUv + vec2(tx, 0.0), 0.0, 1.0)).a;
      float aD = texture2D(uMap, clamp(vUv - vec2(0.0, tx), 0.0, 1.0)).a;
      float edge = clamp(1.0 - min(min(aL, aR), aD), 0.0, 1.0) * smoothstep(0.76, 0.99, alpha);
      float rimMask = smoothstep(0.15, 0.85, 1.0 - vUv.y * 0.6);
      col += vec3(1.00, 0.44, 0.08) * edge * rimMask * uRimLight * uFireIntensity * uFlicker * 0.62;
    }

    if (uFogAmount > 0.001) {
      col = mix(col, uFogColor, clamp(uFogAmount, 0.0, 0.85));
    }

    if (uFeatherTop > 0.001) {
      alpha *= 1.0 - smoothstep(1.0 - uFeatherTop, 1.0, vUv.y);
    }
    if (uFeatherBottom > 0.001) {
      // Organic rock-contour noise perturbation prevents any straight horizontal seam
      float bn = fract(sin(dot(floor(vUv * vec2(18.0, 8.0)), vec2(127.1, 311.7))) * 43758.5453);
      float bn2 = sin(vUv.x * 21.0) * 0.018 + cos(vUv.x * 47.0) * 0.009 + (bn - 0.5) * 0.012;
      alpha *= smoothstep(0.0, uFeatherBottom, vUv.y + bn2);
    }
    if (uFeatherSides > 0.001) {
      float sn = sin(vUv.y * 19.0) * 0.015 + cos(vUv.y * 41.0) * 0.008;
      // Only soften low earthen flanks on far edges while keeping upper cave boulders 100% solid
      float sideMask = smoothstep(0.0, uFeatherSides, vUv.x + sn) * smoothstep(1.0, 1.0 - uFeatherSides, vUv.x - sn);
      alpha *= sideMask;
    }

    float finalAlpha = clamp(alpha * uOpacity, 0.0, 1.0);
    if (finalAlpha < 0.008) {
      discard;
    }

    gl_FragColor = vec4(col, finalAlpha);
  }
`;

export function createRgbaGradeMaterial(
  texture: THREE.Texture,
  options: RgbaGradeOptions = {}
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: texture },
      uOpacity: { value: options.opacity ?? 1.0 },
      uTwilight: { value: options.twilight ?? 0.0 },
      uDespill: { value: options.despill ?? 0.0 },
      uFireResponse: { value: options.fireResponse ?? 0.0 },
      uFireIntensity: { value: 0.0 },
      uFlicker: { value: 1.0 },
      uFireCenter: { value: new THREE.Vector2(0.5, 0.42) },
      uSparkResponse: { value: options.sparkResponse ?? 0.0 },
      uSparkIntensity: { value: 0.0 },
      uSparkUv: { value: new THREE.Vector2(0.5, 0.5) },
      uHandLighting: { value: options.handLighting ?? 0.0 },
      uRimLight: { value: options.rimLight ?? 0.0 },
      uSuppressBakedFlame: { value: options.suppressBakedFlame ?? 0.0 },
      uHearthMask: { value: options.hearthMask ?? 0.0 },
      uFeatherTop: { value: options.featherTop ?? 0.0 },
      uFeatherBottom: { value: options.featherBottom ?? 0.0 },
      uFeatherSides: { value: options.featherSides ?? 0.0 },
      uFogAmount: { value: options.fogAmount ?? 0.0 },
      uFogColor: { value: new THREE.Color(0x120907) },
      uMotionBlur: { value: 0.0 },
      uTime: { value: 0.0 },
    },
  });
}
