import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fireFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uIntensity;
  uniform float uFlicker;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.86, -0.5, 0.5, 0.86);
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.08 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  // Computes a single organic flame tongue layer with splitting/merging turbulence
  float flameLayer(vec2 uv, float speed, float scale, float seed) {
    vec2 p = uv;
    // Narrow flame cone upward while swirling organically
    float heightT = clamp(p.y, 0.0, 1.0);
    float sway = sin(p.y * 6.5 - uTime * speed * 1.4 + seed) * 0.07 * heightT;
    float x = (p.x - 0.5 + sway) * mix(1.15, 2.75, pow(heightT, 0.85));

    // Upward turbulent advection
    float turb1 = fbm(vec2(x * scale, p.y * scale * 0.9 - uTime * speed + seed));
    float turb2 = fbm(vec2(x * scale * 2.1 + turb1 * 1.15, p.y * scale * 1.8 - uTime * speed * 1.45));

    // Split outer licks from central flame core
    float radial = abs(x + (turb1 - 0.5) * 0.34);
    float envelope = 1.0 - smoothstep(0.04, 0.42 * (1.0 - heightT * 0.68), radial);
    float verticalMask = smoothstep(0.02, 0.14, p.y) * (1.0 - smoothstep(0.38, 0.96, p.y + (turb2 - 0.5) * 0.28));

    float density = envelope * verticalMask * (0.45 + 0.95 * turb2);
    return clamp(density, 0.0, 1.4);
  }

  void main() {
    // 3 overlapping procedural flame layers at distinct speeds & scales
    float fBase = flameLayer(vUv, 2.3, 3.8, 0.0);
    float fMid  = flameLayer(vUv + vec2(0.02, -0.02), 3.1, 5.4, 11.7);
    float fLick = flameLayer(vUv + vec2(-0.02, 0.01), 3.9, 7.6, 27.3);

    float combined = fBase * 0.52 + fMid * 0.38 + fLick * 0.32;

    // Hot ember base intensity boost
    float baseHeat = exp(-distance(vUv, vec2(0.5, 0.13)) * 5.2) * 0.55;
    float heat = (combined + baseHeat * (fBase + 0.3)) * uIntensity * uFlicker;

    // Physical blackbody campfire palette from Section 8:
    // #120907 -> #FF4500 -> #FF6A00 -> #FFB52E -> #FFF4C4
    vec3 cEmber = vec3(1.00, 0.27, 0.00); // #FF4500
    vec3 cOrange = vec3(1.00, 0.415, 0.00); // #FF6A00
    vec3 cGold = vec3(1.00, 0.71, 0.18); // #FFB52E
    vec3 cCore = vec3(1.00, 0.957, 0.768); // #FFF4C4

    vec3 col = vec3(0.0);
    col = mix(col, cEmber, smoothstep(0.06, 0.28, heat));
    col = mix(col, cOrange, smoothstep(0.24, 0.52, heat));
    col = mix(col, cGold, smoothstep(0.48, 0.80, heat));
    col = mix(col, cCore, smoothstep(0.76, 1.15, heat));

    // Subtle detached fiery wisps at top
    float wisps = smoothstep(0.18, 0.42, fLick) * smoothstep(0.45, 0.88, vUv.y) * (1.0 - smoothstep(0.88, 0.99, vUv.y));
    col += cOrange * wisps * 0.65 * uIntensity;

    // Soft heat shimmer aura
    float aura = exp(-distance(vUv * vec2(1.15, 0.85), vec2(0.575, 0.26)) * 3.8) * 0.22 * uIntensity * uFlicker;
    col += cEmber * aura;

    float alpha = clamp((smoothstep(0.05, 0.45, heat) + wisps * 0.45 + aura * 0.5) * uOpacity, 0.0, 1.0);
    if (alpha < 0.006) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

const charcoalFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpread;
  uniform float uFlicker;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.15 + vec2(3.1, 5.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = (vUv - vec2(0.5, 0.48)) * vec2(1.0, 1.95);
    float r = length(p);
    float radius = mix(0.10, 0.48, uSpread);

    // Emissive cracks & glowing charcoal pockets inside logs
    float cracks = abs(fbm(vUv * 16.0 + vec2(0.0, -uTime * 0.35)) - 0.5) * 2.0;
    float vein = 1.0 - smoothstep(0.04, 0.24, cracks);
    float coalMask = fbm(vUv * 10.5 + vec2(2.1, 4.7));
    float falloff = 1.0 - smoothstep(radius * 0.22, radius, r);

    float heat = falloff * (vein * 0.85 + smoothstep(0.45, 0.85, coalMask) * 0.55) * uFlicker;

    vec3 col = vec3(0.0);
    col += vec3(1.00, 0.27, 0.00) * smoothstep(0.06, 0.35, heat); // #FF4500
    col += vec3(1.00, 0.48, 0.04) * smoothstep(0.30, 0.65, heat); // #FF6A00
    col += vec3(1.00, 0.85, 0.45) * smoothstep(0.62, 0.98, heat); // #FFF4C4 cracks

    float alpha = clamp(heat * uOpacity * 1.15, 0.0, 1.0);
    if (alpha < 0.01) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createPhotorealisticFireMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: fireFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uIntensity: { value: 1.0 },
      uFlicker: { value: 1.0 },
    },
  });
}

export function createCharredWoodEmberMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: charcoalFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uSpread: { value: 0 },
      uFlicker: { value: 1.0 },
    },
  });
}
