import * as THREE from 'three';

export interface ChromaKeyParams {
  keyColor: THREE.Color;
  similarity: number;
  smoothness: number;
  spillSuppression: number;
  alphaScale: number;
  edgeColorCorrection: number;
}

export const DEFAULT_CHROMA_PARAMS: ChromaKeyParams = {
  keyColor: new THREE.Color(0x00ff00),
  similarity: 0.44,
  smoothness: 0.085,
  spillSuppression: 0.94,
  alphaScale: 1.0,
  edgeColorCorrection: 0.85,
};

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uKeyColor;
  uniform float uSimilarity;
  uniform float uSmoothness;
  uniform float uSpillSuppression;
  uniform float uAlphaScale;
  uniform float uEdgeColorCorrection;
  uniform float uOpacity;
  uniform float uMotionBlur;
  uniform float uBottomCrop;
  uniform float uRadialEmberOnly;
  uniform float uMaskWatermark;
  uniform float uFireGlow;
  uniform float uTime;

  varying vec2 vUv;

  vec2 rgbToCbCr(vec3 c) {
    float cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
    float cr =  0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
    return vec2(cb, cr);
  }

  vec4 sampleVideo(vec2 uv) {
    if (abs(uMotionBlur) < 0.0008) {
      return texture2D(uMap, uv);
    }
    vec4 acc = vec4(0.0);
    float stepY = uMotionBlur * 0.012;
    acc += texture2D(uMap, clamp(uv + vec2(0.0, -2.0 * stepY), 0.002, 0.998)) * 0.12;
    acc += texture2D(uMap, clamp(uv + vec2(0.0, -1.0 * stepY), 0.002, 0.998)) * 0.22;
    acc += texture2D(uMap, clamp(uv, 0.002, 0.998)) * 0.32;
    acc += texture2D(uMap, clamp(uv + vec2(0.0,  1.0 * stepY), 0.002, 0.998)) * 0.22;
    acc += texture2D(uMap, clamp(uv + vec2(0.0,  2.0 * stepY), 0.002, 0.998)) * 0.12;
    return acc;
  }

  void main() {
    if (vUv.y < uBottomCrop) {
      discard;
    }

    vec4 tex = sampleVideo(vUv);
    vec3 col = tex.rgb;

    // Identify true warm fire/spark core vs green-contaminated yellow sparks
    float maxRB = max(col.r, col.b);
    float greenExcess = max(0.0, col.g - maxRB);
    float warmCore = smoothstep(0.55, 0.92, col.r) * (1.0 - smoothstep(0.15, 0.65, col.b)) * (1.0 - smoothstep(0.0, 0.18, greenExcess));

    // Perceptual chroma distance
    vec2 keyCbCr = rgbToCbCr(uKeyColor);
    vec2 pixCbCr = rgbToCbCr(col);
    float chromaDist = distance(pixCbCr, keyCbCr);

    // Localized corner cleanup for faint translucent watermark over green screen
    float localSim = uSimilarity;
    if (uMaskWatermark > 0.5) {
      float inCornerX = smoothstep(0.86, 0.89, vUv.x) * (1.0 - smoothstep(0.95, 0.97, vUv.x));
      float inCornerY = smoothstep(0.09, 0.12, vUv.y) * (1.0 - smoothstep(0.21, 0.24, vUv.y));
      float cornerMask = inCornerX * inCornerY;
      localSim += cornerMask * 0.32 * (1.0 - warmCore);
    }

    // Strict chroma key with tight green-excess rejection to kill green rim halos
    float keySignal = chromaDist * 0.78 + (1.0 - clamp(greenExcess * 1.9, 0.0, 1.0)) * 0.30;
    float alpha = smoothstep(localSim, localSim + max(0.015, uSmoothness), keySignal);

    // Extra suppression on semi-saturated lime-green halo pixels around sparks & hands
    float limeHalo = smoothstep(0.06, 0.20, greenExcess) * smoothstep(0.28, 0.55, col.g);
    alpha *= (1.0 - limeHalo * 0.92 * (1.0 - warmCore));

    // Preserve incandescent orange/white spark cores
    alpha = max(alpha, smoothstep(0.55, 0.90, warmCore * col.r));

    // Gentle edge fade only at extreme 0.5% frame boundaries (preserves campfire logs at bottom)
    float edgeFadeX = smoothstep(0.0, 0.008, vUv.x) * smoothstep(1.0, 0.992, vUv.x);
    float edgeFadeY = (uBottomCrop > 0.01 ? smoothstep(uBottomCrop, uBottomCrop + 0.025, vUv.y) : smoothstep(0.0, 0.005, vUv.y))
      * smoothstep(1.0, 0.992, vUv.y);
    alpha *= edgeFadeX * edgeFadeY;

    // Optional circular ember isolation during Scene 02 falling spark
    if (uRadialEmberOnly > 0.01) {
      vec2 centered = (vUv - vec2(0.5, 0.505)) * vec2(1.7778, 1.0);
      float rad = length(centered);
      float radialMask = 1.0 - smoothstep(0.055, 0.125, rad);
      alpha *= mix(1.0, radialMask, uRadialEmberOnly);
    }

    // Aggressive green-spill suppression: converts lime-green spark fringes into golden amber
    if (col.r > 0.42 && col.b < 0.65 && col.g > col.r * 0.88) {
      // Bright yellow-green spark blended over green screen -> restore warm gold/orange
      float excessSparkG = col.g - col.r * 0.86;
      col.g -= excessSparkG * uSpillSuppression;
      col.r = min(1.0, col.r + excessSparkG * 0.25);
    } else {
      float spillWeight = uSpillSuppression * (1.0 - warmCore * 0.85);
      float despillGreen = min(col.g, maxRB * 0.88 + 0.008);
      col.g = mix(col.g, despillGreen, spillWeight);
    }

    // Edge color correction: replace semi-transparent fringe with warm dark umber or firelight
    float edgeBand = (1.0 - alpha) * smoothstep(0.02, 0.72, alpha);
    vec3 warmEdgeTint = mix(vec3(0.11, 0.07, 0.045), vec3(1.0, 0.55, 0.14), smoothstep(0.35, 0.85, col.r));
    col = mix(col, warmEdgeTint, edgeBand * uEdgeColorCorrection);

    // Dynamic warm firelight bounce onto caveman / hands in Scene 03
    if (uFireGlow > 0.001) {
      float flicker = 0.92 + 0.08 * sin(uTime * 11.0) * cos(uTime * 7.3);
      float fireDist = distance(vUv, vec2(0.5, 0.16));
      float glowFalloff = exp(-fireDist * 2.15) * uFireGlow * flicker;
      col += vec3(1.0, 0.48, 0.12) * glowFalloff * 0.22 * (1.0 - warmCore * 0.6);
    }

    float finalAlpha = clamp(alpha * uAlphaScale * uOpacity, 0.0, 1.0);
    if (finalAlpha < 0.015) {
      discard;
    }

    gl_FragColor = vec4(col, finalAlpha);
  }
`;

export function createChromaKeyMaterial(
  texture: THREE.Texture,
  params: ChromaKeyParams = DEFAULT_CHROMA_PARAMS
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
      uKeyColor: { value: params.keyColor.clone() },
      uSimilarity: { value: params.similarity },
      uSmoothness: { value: params.smoothness },
      uSpillSuppression: { value: params.spillSuppression },
      uAlphaScale: { value: params.alphaScale },
      uEdgeColorCorrection: { value: params.edgeColorCorrection },
      uOpacity: { value: 1.0 },
      uMotionBlur: { value: 0.0 },
      uBottomCrop: { value: 0.0 },
      uRadialEmberOnly: { value: 0.0 },
      uMaskWatermark: { value: 0.0 },
      uFireGlow: { value: 0.0 },
      uTime: { value: 0.0 },
    },
  });
}
