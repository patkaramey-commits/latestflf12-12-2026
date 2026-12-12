import * as THREE from 'three';

export interface EnvironmentShaderOptions {
  chromaKey?: boolean;
  preKeyed?: boolean;
  fogAmount?: number;
  fireResponse?: number;
  sparkResponse?: number;
  repeatY?: number;
  mirrorRepeatY?: boolean;
  opacity?: number;
  softHorizon?: boolean;
  skyExtend?: boolean;
  depthWrite?: boolean;
  depthTest?: boolean;
  gradeTint?: number;
  sharpen?: number;
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uChromaKey;
  uniform float uPreKeyed;
  uniform float uOpacity;
  uniform float uFogAmount;
  uniform vec3 uFogColor;
  uniform vec3 uGradeTint;
  uniform float uFireResponse;
  uniform float uFireIntensity;
  uniform vec2 uFireCenter;
  uniform float uSparkResponse;
  uniform vec3 uSparkWorldPos;
  uniform float uSparkIntensity;
  uniform float uMotionBlur;
  uniform float uRepeatY;
  uniform float uMirrorRepeatY;
  uniform float uScrollOffsetY;
  uniform float uSoftHorizon;
  uniform float uSkyExtend;
  uniform float uSharpen;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  vec2 mapEnvUv(vec2 uv) {
    float x = clamp(uv.x, 0.002, 0.998);
    if (uMirrorRepeatY > 0.5) {
      float t = uv.y * uRepeatY + uScrollOffsetY;
      float m = 1.0 - abs(mod(t, 2.0) - 1.0);
      return vec2(x, clamp(m, 0.004, 0.996));
    }
    if (uRepeatY > 1.001) {
      float y = fract(uv.y * uRepeatY + uScrollOffsetY);
      return vec2(x, clamp(y, 0.002, 0.998));
    }
    return vec2(x, clamp(uv.y, 0.002, 0.998));
  }

  vec4 sampleEnv(vec2 uv) {
    vec2 mapped = mapEnvUv(uv);
    // Avoid smearing alpha silhouettes with vertical blur
    if (abs(uMotionBlur) < 0.0008 || uPreKeyed > 0.5 || uChromaKey > 0.5) {
      return texture2D(uMap, mapped);
    }
    float stepY = uMotionBlur * 0.011;
    vec4 acc = vec4(0.0);
    acc += texture2D(uMap, vec2(mapped.x, clamp(mapped.y - 2.0 * stepY, 0.002, 0.998))) * 0.12;
    acc += texture2D(uMap, vec2(mapped.x, clamp(mapped.y - 1.0 * stepY, 0.002, 0.998))) * 0.22;
    acc += texture2D(uMap, mapped) * 0.32;
    acc += texture2D(uMap, vec2(mapped.x, clamp(mapped.y + 1.0 * stepY, 0.002, 0.998))) * 0.22;
    acc += texture2D(uMap, vec2(mapped.x, clamp(mapped.y + 2.0 * stepY, 0.002, 0.998))) * 0.12;
    return acc;
  }

  void main() {
    vec4 tex = sampleEnv(vUv);
    vec3 col = tex.rgb;
    float alpha = uPreKeyed > 0.5 ? tex.a : 1.0;

    // Optional cinema unsharp detail enhancement strictly on solid interior pixels (zero edge haloing)
    if (uSharpen > 0.001 && alpha > 0.85) {
      vec2 mapped = mapEnvUv(vUv);
      vec2 stepUv = vec2(1.0 / 3840.0, 1.0 / 2160.0) * 1.15;
      vec3 blurAvg = (
        texture2D(uMap, clamp(mapped + vec2(stepUv.x, 0.0), 0.002, 0.998)).rgb +
        texture2D(uMap, clamp(mapped - vec2(stepUv.x, 0.0), 0.002, 0.998)).rgb +
        texture2D(uMap, clamp(mapped + vec2(0.0, stepUv.y), 0.002, 0.998)).rgb +
        texture2D(uMap, clamp(mapped - vec2(0.0, stepUv.y), 0.002, 0.998)).rgb
      ) * 0.25;
      float interiorMask = smoothstep(0.85, 0.99, alpha);
      col = clamp(col + (col - blurAvg) * uSharpen * interiorMask, vec3(0.0), vec3(1.0));
    }

    if (uPreKeyed > 0.5) {
      // Crisp, clean alpha cutoff with zero semi-transparent ghost fringes
      alpha = smoothstep(0.18, 0.68, alpha);
      if (alpha < 0.02) {
        discard;
      }
      // Secondary safety despill guard ensuring zero green tint can ever survive
      float maxRB = max(col.r, col.b);
      float gExcess = col.g - maxRB;
      if (gExcess > 0.02 && col.g > 0.24) {
        float spill = smoothstep(0.02, 0.12, gExcess);
        col.g = mix(col.g, maxRB * 0.90, spill);
      }
    } else if (uChromaKey > 0.5) {
      float maxRB = max(col.r, col.b);
      float greenExcess = col.g - maxRB;
      float neonGreen = smoothstep(0.03, 0.13, greenExcess) * smoothstep(0.11, 0.28, col.g);
      alpha = 1.0 - neonGreen;
      if (greenExcess > 0.0) {
        float spill = clamp(greenExcess * 4.0, 0.0, 1.0) * smoothstep(0.07, 0.24, col.g);
        col.g = mix(col.g, maxRB * 0.86, spill);
      }
    }

    // Subtle rich twilight sunset extension for sky backdrop (eliminates any upper/lower clamping seams)
    if (uSkyExtend > 0.5) {
      float cloudDrift = vnoise(vec2(vUv.x * 5.0 + uTime * 0.008, vUv.y * 4.0)) * 0.05;
      // Enhance golden amber horizon warmth right behind the mountain range
      float horizonBand = exp(-pow((vUv.y - 0.34) * 5.2, 2.0));
      col += vec3(0.20, 0.09, 0.025) * horizonBand * (0.85 + cloudDrift * 3.0);
      // Smoothly deepen the very upper storm sky into rich obsidian twilight
      float zenithFade = smoothstep(0.76, 1.0, vUv.y);
      col = mix(col, vec3(0.06, 0.038, 0.032), zenithFade * 0.45);
      // Smoothly ground the lower horizon into warm dusky mountain valley mist
      float lowerMist = 1.0 - smoothstep(0.0, 0.22, vUv.y);
      col = mix(col, vec3(0.11, 0.065, 0.042), lowerMist * 0.65);
    }

    // Cohesive cinematic color grading matching cave & twilight atmosphere
    col *= uGradeTint;

    // Dynamic world-space falling spark illumination on foreground canyon cliffs & rocky ground
    if (uSparkResponse > 0.001 && uSparkIntensity > 0.001) {
      vec3 toSpark = uSparkWorldPos - vWorldPos;
      float dist = length(toSpark);
      float atten = 1.0 / (1.0 + 0.026 * dist * dist + 0.055 * dist);
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 sparkWarm = mix(vec3(0.95, 0.42, 0.09), vec3(1.0, 0.72, 0.30), atten);
      col += sparkWarm * atten * uSparkIntensity * uSparkResponse * (0.28 + luma * 1.15);
    }

    // Dynamic campfire light illumination across cave walls, ground, and foreground boulders
    if (uFireResponse > 0.001 && uFireIntensity > 0.001) {
      float flicker = 0.90 + 0.10 * sin(uTime * 9.7 + 0.4) * cos(uTime * 6.1);
      float d = distance(vUv, uFireCenter);
      float radial = exp(-d * 2.35);
      vec3 warmLight = mix(vec3(0.88, 0.42, 0.10), vec3(1.0, 0.72, 0.34), radial);
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col += warmLight * radial * uFireIntensity * uFireResponse * flicker * (0.35 + luma * 0.95);
    }

    // Atmospheric haze & depth perspective tint
    col = mix(col, uFogColor, clamp(uFogAmount, 0.0, 0.85));

    // Organic noise-perturbed far-horizon feathering on tilted ground plane (zero straight horizontal line!)
    if (uSoftHorizon > 0.5) {
      float n = (vnoise(vUv * vec2(14.0, 6.0)) - 0.5) * 0.12;
      float farFade = 1.0 - smoothstep(0.56 + n, 0.94 + n * 0.5, vUv.y);
      float sideFade = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);
      alpha *= farFade * sideFade;
    }

    float finalAlpha = clamp(alpha * uOpacity, 0.0, 1.0);
    if (finalAlpha < 0.015) {
      discard;
    }

    gl_FragColor = vec4(col, finalAlpha);
  }
`;

export function createEnvironmentMaterial(
  texture: THREE.Texture,
  options: EnvironmentShaderOptions = {}
): THREE.ShaderMaterial {
  const depthWrite = options.depthWrite ?? false;
  const depthTest = options.depthTest ?? false;
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: !depthWrite || Boolean(options.preKeyed) || Boolean(options.chromaKey) || Boolean(options.softHorizon),
    depthWrite,
    depthTest,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: texture },
      uChromaKey: { value: options.chromaKey ? 1.0 : 0.0 },
      uPreKeyed: { value: options.preKeyed ? 1.0 : 0.0 },
      uOpacity: { value: options.opacity ?? 1.0 },
      uFogAmount: { value: options.fogAmount ?? 0.0 },
      uFogColor: { value: new THREE.Color(0x18110c) },
      uGradeTint: { value: new THREE.Color(options.gradeTint ?? 0xffffff) },
      uFireResponse: { value: options.fireResponse ?? 0.0 },
      uFireIntensity: { value: 0.0 },
      uFireCenter: { value: new THREE.Vector2(0.5, 0.25) },
      uSparkResponse: { value: options.sparkResponse ?? 0.0 },
      uSparkWorldPos: { value: new THREE.Vector3(0, 10, 2) },
      uSparkIntensity: { value: 0.0 },
      uMotionBlur: { value: 0.0 },
      uRepeatY: { value: options.repeatY ?? 1.0 },
      uMirrorRepeatY: { value: options.mirrorRepeatY ? 1.0 : 0.0 },
      uScrollOffsetY: { value: 0.0 },
      uSoftHorizon: { value: options.softHorizon ? 1.0 : 0.0 },
      uSkyExtend: { value: options.skyExtend ? 1.0 : 0.0 },
      uSharpen: { value: options.sharpen ?? 0.0 },
      uTime: { value: 0.0 },
    },
  });
}
