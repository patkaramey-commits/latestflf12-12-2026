import * as THREE from 'three';

const vertexShader = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec3 aVelocity;
  attribute float aSeed;
  attribute float aSize;
  attribute float aStretch;
  attribute float aDepthGroup; // 0 = background, 1 = midground, 2 = foreground DOF

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uFireIntensity;
  uniform float uOpacity;

  varying float vAlpha;
  varying float vAngle;
  varying float vStretch;
  varying float vTemp;
  varying float vDepthGroup;

  void main() {
    float lifeSpeed = aVelocity.y;
    float life = fract(aSeed + uTime * lifeSpeed);

    // Heat-driven rise + sinusoidal wind curl + organic sideways drift
    float rise = life * (2.6 + aDepthGroup * 1.8);
    float windX = sin(uTime * (0.9 + fract(aSeed * 7.3) * 0.7) + aSeed * 25.0 + life * 4.5) * (0.28 + life * 0.65);
    float driftZ = cos(uTime * 0.7 + aSeed * 19.0) * 0.25;

    vec3 worldPos = aOrigin + vec3(
      aVelocity.x * life + windX,
      rise,
      aVelocity.z * life + driftZ
    );

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    // Slight cooling & fade at birth and end of lifetime
    float env = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.55, 1.0, life));
    float groupDim = aDepthGroup < 0.5 ? 0.45 : (aDepthGroup < 1.5 ? 0.90 : 1.05);

    vAlpha = env * groupDim * uOpacity * (0.25 + 0.75 * uFireIntensity);
    vTemp = clamp(1.0 - life * 0.78, 0.0, 1.0);
    vStretch = aStretch;
    vDepthGroup = aDepthGroup;

    // Elongated angle aligned roughly along upward motion + wind tilt
    vAngle = atan(aVelocity.x + windX * 0.35, 1.0) + (aSeed - 0.5) * 0.45;

    float perspectiveSize = aSize * uPixelRatio * (260.0 / max(1.5, -mvPos.z));
    gl_PointSize = clamp(perspectiveSize, 2.0, 64.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying float vAlpha;
  varying float vAngle;
  varying float vStretch;
  varying float vTemp;
  varying float vDepthGroup;

  void main() {
    if (vAlpha < 0.01) {
      discard;
    }

    vec2 p = gl_PointCoord - vec2(0.5);
    float c = cos(vAngle);
    float s = sin(vAngle);
    vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

    // Elongate spark shape organically (never plain circles!)
    rp.x *= vStretch;
    float d = length(rp);

    // Foreground group (2) gets softer DOF blur halo; midground (1) crisp hot ember
    float sharpness = vDepthGroup > 1.5 ? 6.5 : 13.5;
    float core = exp(-d * sharpness);
    float hotCenter = smoothstep(0.18, 0.02, d);
    float halo = exp(-d * 4.5) * (vDepthGroup > 1.5 ? 0.65 : 0.38);

    // Blackbody ember cooling: #FFF4C4 -> #FFB52E -> #FF6A00 -> #FF4500
    vec3 cRed = vec3(1.00, 0.27, 0.00);
    vec3 cOrange = vec3(1.00, 0.415, 0.00);
    vec3 cGold = vec3(1.00, 0.71, 0.18);
    vec3 cWhite = vec3(1.00, 0.957, 0.768);

    vec3 col = mix(cRed, cOrange, vTemp);
    col = mix(col, cGold, hotCenter * 0.75 + vTemp * 0.35);
    col = mix(col, cWhite, hotCenter * vTemp * 0.85);

    float alpha = clamp((core + halo) * vAlpha, 0.0, 1.0);
    if (alpha < 0.01) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createEmberParticleMaterial(pixelRatio: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uFireIntensity: { value: 0 },
      uOpacity: { value: 0 },
    },
  });
}
