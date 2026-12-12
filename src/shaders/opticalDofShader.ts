import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec2 uTexelSize;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform float uFocusDistance;
  uniform float uApertureScale;
  uniform float uMaxBlurPx;
  uniform float uDofStrength;
  uniform float uSampleCount;

  varying vec2 vUv;

  float linearizeDepth(float depthSample) {
    float zNdc = depthSample * 2.0 - 1.0;
    return (2.0 * uCameraNear * uCameraFar) /
      max(0.0001, (uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear)));
  }

  // Physically calibrated 50mm f/2.8 thin-lens Circle of Confusion (in pixels)
  float computeCoC(float viewDist) {
    // Focal plane at flint collision (~4.65 units).
    // Nearby protruding cave rocks (~10-12.5 units) get gentle optical softening (~2px)
    // preserving rock formations & crevices; deeper cave walls (~14.5-17+ units) get
    // smooth cinema f/2.8 bokeh (~7px).
    float delta = max(0.0, viewDist - uFocusDistance);
    float thinLens = delta / max(1.0, viewDist);
    float shaped = smoothstep(0.46, 0.78, thinLens);
    float baseSoft = smoothstep(0.22, 0.62, thinLens) * 0.24;
    return clamp(baseSoft + shaped * 0.76, 0.0, 1.0) * uMaxBlurPx * uDofStrength;
  }

  void main() {
    vec4 centerCol = texture2D(tColor, vUv);

    if (uDofStrength < 0.005) {
      gl_FragColor = vec4(centerCol.rgb, 1.0);
      return;
    }

    float centerDepth = linearizeDepth(texture2D(tDepth, vUv).r);
    float centerCoC = computeCoC(centerDepth);

    if (centerCoC < 0.35) {
      gl_FragColor = vec4(centerCol.rgb, 1.0);
      return;
    }

    // Golden-angle Vogel spiral optical circular bokeh gather
    // Preserves crisp nearby rock silhouettes while producing silky cinema lens defocus
    const float GOLDEN_ANGLE = 2.39996323;
    int maxSamples = uSampleCount > 18.0 ? 24 : 12;
    float invMax = 1.0 / float(maxSamples);

    vec3 accumColor = centerCol.rgb;
    float accumWeight = 1.0;

    for (int i = 0; i < 24; i++) {
      if (i >= maxSamples) break;
      float fi = float(i) + 0.5;
      float r = sqrt(fi * invMax);
      float theta = fi * GOLDEN_ANGLE;
      vec2 offset = vec2(cos(theta), sin(theta)) * r * centerCoC * uTexelSize;

      vec2 sampleUv = clamp(vUv + offset, vec2(0.002), vec2(0.998));
      vec3 sCol = texture2D(tColor, sampleUv).rgb;
      float sDepth = linearizeDepth(texture2D(tDepth, sampleUv).r);
      float sCoC = computeCoC(sDepth);

      // Depth-aware weight prevents sharp foreground rock ledges from smearing unnaturally
      float depthGate = sDepth >= centerDepth - 0.85
        ? 1.0
        : smoothstep(0.0, max(0.5, centerCoC), sCoC);

      // Optical bokeh highlight weighting: warm spark glints on damp rock facets form creamy circular discs
      float luma = dot(sCol, vec3(0.2126, 0.7152, 0.0722));
      float highlightBoost = 1.0 + pow(max(0.0, luma), 1.7) * 1.65;

      float w = depthGate * highlightBoost;
      accumColor += sCol * w;
      accumWeight += w;
    }

    vec3 finalRgb = accumColor / max(0.001, accumWeight);
    gl_FragColor = vec4(finalRgb, 1.0);
  }
`;

export function createOpticalDofMaterial(isMobile: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    depthWrite: false,
    depthTest: false,
    transparent: false,
    uniforms: {
      tColor: { value: null },
      tDepth: { value: null },
      uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
      uCameraNear: { value: 0.1 },
      uCameraFar: { value: 160.0 },
      uFocusDistance: { value: 4.65 },
      uApertureScale: { value: 1.20 },
      uMaxBlurPx: { value: isMobile ? 4.5 : 7.2 },
      uDofStrength: { value: 1.0 },
      uSampleCount: { value: isMobile ? 12.0 : 24.0 },
    },
  });
}
