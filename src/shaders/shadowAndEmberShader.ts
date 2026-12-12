import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const shadowFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uFireIntensity;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    // Ground contact shadow beneath caveman feet, crouched torso, flanking stones, and woodpile
    vec2 p = vUv - vec2(0.5, 0.5);

    // Main crouched body + feet contact shadow
    float bodyShadow = exp(-dot(p * vec2(2.6, 4.4), p * vec2(2.6, 4.4)));

    // Left & right foot/stone lobes
    vec2 lFoot = vUv - vec2(0.32, 0.56);
    vec2 rFoot = vUv - vec2(0.68, 0.56);
    float feetShadow =
      exp(-dot(lFoot * vec2(6.0, 9.0), lFoot * vec2(6.0, 9.0))) * 0.75 +
      exp(-dot(rFoot * vec2(6.0, 9.0), rFoot * vec2(6.0, 9.0))) * 0.75;

    // Firewood pile dark ambient occlusion beneath twigs
    vec2 wood = vUv - vec2(0.5, 0.36);
    float woodShadow = exp(-dot(wood * vec2(3.6, 7.2), wood * vec2(3.6, 7.2))) * 0.9;

    // Slight cast shadow projecting backward behind him as the firelight rises in front
    vec2 castOffset = vUv - vec2(0.5, 0.66);
    float flicker = 0.94 + 0.06 * sin(uTime * 8.5);
    float castShadow =
      exp(-dot(castOffset * vec2(2.2, 3.6), castOffset * vec2(2.2, 3.6))) *
      (0.35 + 0.45 * uFireIntensity) * flicker;

    // Guarantee shadow fades cleanly to zero well inside quad bounds (no trapezoidal edge)
    float edgeFade = 1.0 - smoothstep(0.24, 0.47, length(vUv - vec2(0.5, 0.5)));

    float alpha = clamp((bodyShadow * 0.72 + feetShadow * 0.45 + woodShadow * 0.65 + castShadow * 0.5) * edgeFade * uOpacity, 0.0, 0.86);
    if (alpha < 0.01) {
      discard;
    }

    gl_FragColor = vec4(vec3(0.035, 0.022, 0.014), alpha);
  }
`;

const emberBedFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uSpread;
  uniform float uTime;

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
      p = p * 2.1 + vec2(3.1, 5.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = (vUv - vec2(0.5, 0.45)) * vec2(1.1, 1.85);
    float r = length(p);
    float radius = mix(0.08, 0.44, uSpread);

    float n = fbm(vUv * 12.0 - vec2(0.0, uTime * 0.75));
    float crackle = smoothstep(0.34, 0.74, n);
    float falloff = 1.0 - smoothstep(radius * 0.25, radius, r);

    float heat = falloff * (0.45 + 0.85 * crackle);
    float pulse = 0.86 + 0.14 * sin(uTime * 10.5 + n * 4.0);
    heat *= pulse;

    vec3 col = vec3(0.0);
    col += vec3(0.55, 0.09, 0.01) * smoothstep(0.05, 0.35, heat);
    col += vec3(1.00, 0.42, 0.06) * smoothstep(0.25, 0.65, heat);
    col += vec3(1.00, 0.84, 0.38) * smoothstep(0.55, 0.98, heat);

    float alpha = clamp(heat * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

const godRayFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    // Soft angled atmospheric light shafts inspired by cinematic valley rays
    vec2 uv = vUv;
    float tilt = uv.x + uv.y * 0.42;
    float ray1 = pow(max(0.0, sin(tilt * 16.0 + uTime * 0.12)), 3.0);
    float ray2 = pow(max(0.0, sin(tilt * 27.0 - 1.2)), 4.0);
    float beams = ray1 * 0.65 + ray2 * 0.35;

    float vFade = smoothstep(0.0, 0.35, uv.y) * (1.0 - smoothstep(0.55, 1.0, uv.y));
    float hFade = smoothstep(0.05, 0.32, uv.x) * (1.0 - smoothstep(0.68, 0.95, uv.x));

    float alpha = beams * vFade * hFade * uOpacity;
    if (alpha < 0.004) {
      discard;
    }

    gl_FragColor = vec4(vec3(0.95, 0.68, 0.38), alpha);
  }
`;

export function createCavemanShadowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: shadowFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uOpacity: { value: 0 },
      uFireIntensity: { value: 0 },
      uTime: { value: 0 },
    },
  });
}

export function createEmberBedMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: emberBedFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uSpread: { value: 0 },
      uTime: { value: 0 },
    },
  });
}

export function createGodRayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: godRayFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
  });
}
