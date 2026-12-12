import * as THREE from 'three';

/**
 * Final Cinematic ACES Filmic Tone Mapping, Warm Film Color Grading,
 * Optical Lens Vignette, Subtle Chromatic Edge Falloff, and Fine 35mm Grain.
 */
export const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uExposure: { value: 1.06 },
    uWarmth: { value: 0.12 },
    uVignette: { value: 0.34 },
    uGrainAmount: { value: 0.018 },
    uSparkFlash: { value: 0.0 },
    uFirePortal: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uExposure;
    uniform float uWarmth;
    uniform float uVignette;
    uniform float uGrainAmount;
    uniform float uSparkFlash;
    uniform float uFirePortal;

    varying vec2 vUv;

    // Fitted ACES Filmic Tone Mapping curve (Stephen Hill / Narkowicz cinema grade)
    vec3 acesFilmic(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float filmHash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 uv = vUv;

      // Rising heat-wave refraction shimmer when zooming directly inside the campfire flames
      if (uFirePortal > 0.005) {
        float waveA = sin(uv.y * 26.0 - uTime * 9.5 + uv.x * 7.0);
        float waveB = cos(uv.y * 42.0 - uTime * 14.0 - uv.x * 11.0);
        vec2 heatShift = vec2(waveA * 0.010 + waveB * 0.005, waveB * 0.006) * uFirePortal;
        // Subtle radial zoom-in warp pulling eyes into the fiery core
        vec2 fromCenter = uv - vec2(0.5, 0.42);
        uv = clamp(uv + heatShift - fromCenter * uFirePortal * 0.055, 0.002, 0.998);
      }

      vec3 hdr = texture2D(tDiffuse, uv).rgb;

      // Intense molten amber-orange firelight portal with swirling turbulent flame structure
      if (uFirePortal > 0.005) {
        float coreDist = length((vUv - vec2(0.5, 0.44)) * vec2(1.05, 0.92));
        float radialCore = exp(-coreDist * coreDist * 2.1);
        float swirlA = sin(vUv.x * 11.0 + sin(vUv.y * 8.0 - uTime * 7.5) * 1.4 + uTime * 5.2);
        float swirlB = cos(vUv.y * 14.0 - uTime * 10.5 - vUv.x * 6.5);
        float flameVeil = clamp(0.5 + 0.5 * (swirlA * 0.6 + swirlB * 0.4), 0.0, 1.0);

        vec3 deepEmber = vec3(0.42, 0.09, 0.012);
        vec3 moltenOrange = vec3(1.18, 0.36, 0.03);
        vec3 goldenCore = vec3(1.55, 0.88, 0.28);
        vec3 fireWall = mix(deepEmber, moltenOrange, clamp(flameVeil * 0.65 + radialCore * 0.75, 0.0, 1.0));
        fireWall = mix(fireWall, goldenCore, pow(radialCore, 1.8) * (0.65 + 0.35 * flameVeil));

        float portalMix = smoothstep(0.0, 1.0, uFirePortal);
        hdr = mix(hdr, hdr * 0.28 + fireWall * (0.85 + flameVeil * 0.25), portalMix * 0.86);
        hdr += vec3(0.95, 0.36, 0.04) * radialCore * uFirePortal * uFirePortal * 0.52;
      }

      // Subtle optical lens exposure response during peak collision spark
      float expScale = uExposure * (1.0 + uSparkFlash * 0.08 + uFirePortal * 0.04);
      hdr *= expScale;

      // Filmic split-tone before ACES: rich dark obsidian-umber shadows, warm golden highlights
      float luma = dot(hdr, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.95, 0.94, 0.99);
      vec3 highlightTint = vec3(1.06, 1.01, 0.93);
      vec3 gradeTint = mix(shadowTint, highlightTint, smoothstep(0.05, 0.65, luma));
      hdr *= mix(vec3(1.0), gradeTint, 0.55 + uWarmth);

      // ACES Filmic tone mapping
      vec3 mapped = acesFilmic(hdr);

      // Gentle filmic S-curve contrast preserving deep cave shadows and crisp highlights
      mapped = mix(mapped, mapped * mapped * (3.0 - 2.0 * mapped), 0.16);

      // Natural cinema lens edge falloff (optical cos^4 vignette)
      vec2 centered = (vUv - 0.5) * vec2(1.25, 1.0);
      float r2 = dot(centered, centered);
      float vig = clamp(1.0 - r2 * uVignette, 0.42, 1.0);
      mapped *= vig;

      // Exact Linear -> sRGB encoding
      vec3 srgb = pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2));

      // Ultra-fine 35mm cinema grain in sRGB space (silky shadow gradients without amplified noise)
      float grain = (filmHash(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0) - 0.5) * (uGrainAmount * 0.78);
      srgb = clamp(srgb + grain * (0.45 + 0.55 * (1.0 - luma)), 0.0, 1.0);

      gl_FragColor = vec4(srgb, 1.0);
    }
  `,
};
