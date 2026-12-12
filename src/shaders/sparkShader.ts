import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uIntensity;
  uniform float uStreak;
  uniform float uSeed;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.1 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Crisp teardrop incandescent spark core with tapering luminous upward trail
    vec2 center = vec2(0.5, 0.22);
    vec2 d = vUv - center;

    // Subtle organic aerodynamic sway along the rising plasma trail (+Y)
    float trailNorm = clamp(d.y / 0.76, 0.0, 1.0);
    float sway = sin(uTime * 7.8 + d.y * 14.0 + uSeed) * 0.012 * smoothstep(0.0, 0.45, max(0.0, d.y));
    d.x += sway;

    // Teardrop elongation: crisp rounded tip at bottom, smoothly tapered top neck
    float tearX = d.x * mix(2.25, 3.10, smoothstep(-0.04, 0.14, d.y));
    float tearY = d.y * (d.y < 0.0 ? 2.10 : 1.18);
    float angle = atan(tearY, tearX);
    float facet = fbm(vec2(cos(angle) * 2.6 + uTime * 1.6, sin(angle) * 2.6 - uTime * 2.4));
    float emberDist = length(vec2(tearX, tearY)) * (0.84 + facet * 0.30);

    // 1. Intense white-hot incandescent core (triggers selective HDR lens bloom)
    float whiteCore = exp(-emberDist * 38.0);

    // 2. Molten golden-amber teardrop flame body
    float crust = fbm(d * 30.0 - vec2(0.0, uTime * 5.6));
    float emberBody = exp(-emberDist * 16.5) * (0.72 + 0.42 * crust);

    // 3. Restrained warm golden atmospheric scatter (tight falloff — never a flat red disc!)
    float scatterDist = length(d * vec2(1.65, 1.15));
    float scatter = exp(-scatterDist * 13.5) * 0.30;

    // 4. Naturally tapering luminous plasma wake streaming upward (+Y)
    float wakeWidth = mix(0.020, 0.0028, pow(trailNorm, 0.68));
    float filamentNoise = fbm(vec2(d.x * 32.0, d.y * 10.5 - uTime * 11.5));
    float wake = exp(-abs(d.x) / max(0.0022, wakeWidth))
      * smoothstep(-0.01, 0.03, d.y)
      * (1.0 - smoothstep(0.08, 0.76, d.y))
      * (0.42 + 0.85 * filamentNoise)
      * uStreak;

    // 5. Fine glowing micro-sparks peeling off the flanks of the tapering wake
    float wispBand = exp(-abs(abs(d.x) - 0.022 * (1.0 - trailNorm * 0.65)) * 95.0)
      * smoothstep(0.04, 0.16, d.y)
      * (1.0 - smoothstep(0.22, 0.66, d.y))
      * smoothstep(0.48, 0.86, filamentNoise)
      * uStreak * 0.65;

    // 6. Delicate horizontal cinema anamorphic glint
    float glint = exp(-abs(d.y) * 115.0) * exp(-abs(d.x) * 13.0) * 0.24 * uIntensity;

    vec3 col = vec3(0.0);
    col += vec3(0.95, 0.36, 0.05) * (scatter * 0.72 + wispBand * 0.9);
    col += vec3(1.00, 0.62, 0.14) * (emberBody * 0.95 + wake * 0.95 + wispBand * 0.4);
    col += vec3(1.00, 0.86, 0.48) * (emberBody * 0.65 + wake * 0.45 + glint);
    col += vec3(1.00, 0.98, 0.92) * whiteCore * 1.75;

    float flicker = 0.90 + 0.10 * sin(uTime * 21.0 + uSeed) * cos(uTime * 13.7);
    col *= uIntensity * flicker;

    float alpha = clamp((whiteCore + emberBody * 0.88 + scatter * 0.55 + wake * 0.85 + wispBand + glint) * uOpacity, 0.0, 1.0);
    if (alpha < 0.005) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createVolumetricSparkMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uIntensity: { value: 1.25 },
      uStreak: { value: 0.4 },
      uSeed: { value: 1.37 },
    },
  });
}
