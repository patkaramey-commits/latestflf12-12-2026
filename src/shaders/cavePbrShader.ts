import * as THREE from 'three';

const vertexShader = /* glsl */ `
  uniform sampler2D uMacroOrmMap;
  uniform float uDisplacementScale;
  uniform float uCaveCurvature;
  uniform vec2 uPlaneSize;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vViewPos;
  varying vec3 vGeoNormal;
  varying float vMacroDisp;

  void main() {
    vUv = uv;

    // Sample macro height/displacement (B channel) for physical 3D rock ledges
    float h = texture2D(uMacroOrmMap, uv).b;
    vMacroDisp = h;

    vec3 pos = position;

    // Subtle organic cave concavity: edges curve gently toward viewer like natural cave walls
    float edgeX = (uv.x - 0.5) * 2.0;
    float edgeBowl = edgeX * edgeX * uCaveCurvature;

    // Displace vertices forward along local +Z proportional to rock prominence
    float dispZ = (h - 0.45) * uDisplacementScale + edgeBowl;
    pos.z += dispZ;

    // Estimate perturbed geometric normal from local height & cave wall curvature
    vec2 texel = vec2(0.012, 0.008);
    float hL = texture2D(uMacroOrmMap, clamp(uv - vec2(texel.x, 0.0), 0.002, 0.998)).b;
    float hR = texture2D(uMacroOrmMap, clamp(uv + vec2(texel.x, 0.0), 0.002, 0.998)).b;
    float hD = texture2D(uMacroOrmMap, clamp(uv - vec2(0.0, texel.y), 0.002, 0.998)).b;
    float hU = texture2D(uMacroOrmMap, clamp(uv + vec2(0.0, texel.y), 0.002, 0.998)).b;

    // Compute true world-space geometric slope accounting for actual plane dimensions
    float slopeX = (hL - hR) * (uDisplacementScale / max(1.0, uPlaneSize.x)) * 18.0 - edgeX * (uCaveCurvature / max(1.0, uPlaneSize.x)) * 4.5;
    float slopeY = (hD - hU) * (uDisplacementScale / max(1.0, uPlaneSize.y)) * 18.0;
    vec3 worldN = normalize(vec3(slopeX, slopeY, 1.0));

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vViewPos = mvPos.xyz;
    vGeoNormal = worldN;

    gl_Position = projectionMatrix * mvPos;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uAlbedoMap;
  uniform sampler2D uMacroNormalMap;
  uniform sampler2D uMacroOrmMap;

  uniform sampler2D uMicroAlbedoMap;
  uniform sampler2D uMicroNormalMap;
  uniform sampler2D uMicroOrmMap;

  uniform float uOpacity;
  uniform float uMotionBlur;
  uniform float uTime;
  uniform float uMicroStrength;
  uniform vec2 uPlaneSize;
  uniform float uOverhangCutout;

  // Dynamic 3D Stone Collision Spark Point Light (Scene 01)
  uniform vec3 uSparkWorldPos;
  uniform vec3 uSparkColor;
  uniform float uSparkIntensity;
  uniform float uSparkFlicker;

  // Traveling Hero Falling Spark Point Light (Scene 01 -> Scene 02)
  uniform vec3 uHeroSparkWorldPos;
  uniform float uHeroSparkIntensity;

  // Ambient Cave Lighting & Atmospheric Tint
  uniform vec3 uAmbientTop;
  uniform vec3 uAmbientBottom;
  uniform vec3 uFogColor;
  uniform float uFogAmount;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vViewPos;
  varying vec3 vGeoNormal;
  varying float vMacroDisp;

  const float PI = 3.14159265359;

  // Reoriented Normal Mapping (RNM) — physically accurate multi-scale normal blending
  vec3 blendRNM(vec3 n1, vec3 n2) {
    vec3 t = n1 + vec3(0.0, 0.0, 1.0);
    vec3 u = n2 * vec3(-1.0, -1.0, 1.0);
    return normalize(t * dot(t, u) - u * t.z);
  }

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float rockFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * valueNoise(p);
      p = p * 2.08 + vec2(3.7, 1.9);
      a *= 0.5;
    }
    return v;
  }

  // Cook-Torrance GGX Microfacet Specular + Oren-Nayar-inspired rough rock diffuse
  vec3 evaluatePointLightPBR(
    vec3 N,
    vec3 V,
    vec3 L,
    float dist,
    vec3 albedo,
    float roughness,
    float ao,
    vec3 lightColor,
    float intensity
  ) {
    float NdotL = max(dot(N, L), 0.0);
    // Subtle wrap bounce on rough dusty stone so crevices catch soft indirect warmth
    float wrapDiffuse = clamp((dot(N, L) + 0.22) / 1.22, 0.0, 1.0);

    vec3 H = normalize(V + L);
    float NdotV = max(dot(N, V), 0.001);
    float NdotH = max(dot(N, H), 0.0);
    float HdotV = max(dot(H, V), 0.0);

    // Physical GGX Distribution
    float a = roughness * roughness;
    float a2 = max(0.002, a * a);
    float denom = (NdotH * NdotH * (a2 - 1.0) + 1.0);
    float D = a2 / (PI * denom * denom);

    // Schlick-GGX Geometry
    float k = (roughness + 1.0);
    k = (k * k) * 0.125;
    float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));

    // Dielectric stone F0 = 0.04 (slightly elevated for mineral mica specks)
    vec3 F0 = vec3(0.045);
    vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - HdotV, 0.0, 1.0), 5.0);

    vec3 specular = (D * G * F) / max(0.001, 4.0 * NdotV * NdotL);
    vec3 kD = (vec3(1.0) - F);

    // Physical inverse-square falloff tuned to cave scale
    float atten = 1.0 / (1.0 + 0.024 * dist * dist + 0.045 * dist);

    vec3 diffuse = (kD * albedo / PI) * mix(NdotL, wrapDiffuse, 0.28);
    // Specular slightly attenuated in occluded crevices
    vec3 rad = lightColor * intensity * atten;
    return (diffuse * mix(0.45, 1.0, ao) + specular * NdotL * ao * 1.35) * rad;
  }

  vec3 sampleMacroAlbedo(vec2 uv) {
    if (abs(uMotionBlur) < 0.0008) {
      return texture2D(uAlbedoMap, uv).rgb;
    }
    float stepY = uMotionBlur * 0.014;
    vec3 acc = vec3(0.0);
    acc += texture2D(uAlbedoMap, vec2(uv.x, clamp(uv.y - 2.0 * stepY, 0.002, 0.998))).rgb * 0.12;
    acc += texture2D(uAlbedoMap, vec2(uv.x, clamp(uv.y - 1.0 * stepY, 0.002, 0.998))).rgb * 0.22;
    acc += texture2D(uAlbedoMap, uv).rgb * 0.32;
    acc += texture2D(uAlbedoMap, vec2(uv.x, clamp(uv.y + 1.0 * stepY, 0.002, 0.998))).rgb * 0.22;
    acc += texture2D(uAlbedoMap, vec2(uv.x, clamp(uv.y + 2.0 * stepY, 0.002, 0.998))).rgb * 0.12;
    return acc;
  }

  void main() {
    if (uOpacity < 0.01) {
      discard;
    }

    vec3 V = normalize(cameraPosition - vWorldPos);

    // Aspect-corrected world UV for zero-stretch micro-rock detail
    vec2 worldUv = vec2(vUv.x * uPlaneSize.x, vUv.y * uPlaneSize.y);

    // Parallax micro-relief offset along view vector for crisp surface depth
    float macroHeight = texture2D(uMacroOrmMap, vUv).b;
    vec2 parallaxUv = clamp(vUv + V.xy * (macroHeight - 0.5) * 0.0038, 0.002, 0.998);

    // Organic jagged cave overhang arch along lower cliff edge (replaces opacity crossfade!)
    // Solid opaque PBR rock above the fractured rock lip; smooth anti-aliased silhouette below revealing twilight vista.
    float overhangEdgeDist = 1.0;
    float overhangAlpha = 1.0;
    if (uOverhangCutout > 0.5) {
      float ex = (vUv.x - 0.5) * 2.0;
      // Natural vaulted cave arch: higher in center opening, lower rocky buttresses on left & right
      float archProfile = 0.08 + (1.0 - clamp(ex * ex, 0.0, 1.0)) * 0.16;
      float rockCrag = (rockFbm(vec2(vUv.x * 7.2, vUv.y * 5.2 + 1.3)) - 0.5) * 0.085;
      float boulderStep = (macroHeight - 0.5) * 0.055;
      float lipY = archProfile + rockCrag + boulderStep;
      overhangEdgeDist = vUv.y - lipY;
      float aaWidth = max(0.0085, fwidth(overhangEdgeDist) * 1.85);
      overhangAlpha = smoothstep(-aaWidth, aaWidth * 1.35, overhangEdgeDist);
      if (overhangAlpha < 0.004) {
        discard;
      }
    }

    // 1. Sample Macro 4K Cave Rock Maps (sRGB albedo -> already linear in Three.js shader!)
    vec3 macroAlbedo = sampleMacroAlbedo(parallaxUv);
    vec3 macroNormal = texture2D(uMacroNormalMap, parallaxUv).xyz * 2.0 - 1.0;
    vec3 macroOrm = texture2D(uMacroOrmMap, parallaxUv).rgb; // R=AO, G=Roughness, B=Height

    // 2. Tri-Octave Rotated Stochastic Micro-Rock Detail (eliminates tiling & delivers 4K-8K crispness)
    vec2 microUvA = worldUv * 0.22;
    mat2 rot37 = mat2(0.7986, -0.6018, 0.6018, 0.7986);
    mat2 rot71 = mat2(0.3256, -0.9455, 0.9455, 0.3256);
    vec2 microUvB = (rot37 * worldUv) * 0.44 + vec2(3.17, 7.41);
    vec2 microUvC = (rot71 * worldUv) * 0.88 + vec2(11.3, 2.7);

    float blendMask = smoothstep(0.22, 0.78, valueNoise(worldUv * 0.18));

    vec3 microAlbA = texture2D(uMicroAlbedoMap, microUvA).rgb;
    vec3 microAlbB = texture2D(uMicroAlbedoMap, microUvB).rgb;
    vec3 microAlbC = texture2D(uMicroAlbedoMap, microUvC).rgb;
    vec3 microAlbedo = mix(microAlbA, microAlbB, blendMask);
    // Inject ultra-fine mineral grain & hairline fissures from 3rd octave
    float fineLuma = dot(microAlbC, vec3(0.2126, 0.7152, 0.0722));
    microAlbedo *= clamp(0.72 + fineLuma * 1.45, 0.55, 1.42);

    vec3 microNormA = texture2D(uMicroNormalMap, microUvA).xyz * 2.0 - 1.0;
    vec3 microNormB = texture2D(uMicroNormalMap, microUvB).xyz * 2.0 - 1.0;
    vec3 microNormC = texture2D(uMicroNormalMap, microUvC).xyz * 2.0 - 1.0;
    microNormB.xy = mat2(0.7986, 0.6018, -0.6018, 0.7986) * microNormB.xy;
    microNormC.xy = mat2(0.3256, 0.9455, -0.9455, 0.3256) * microNormC.xy;

    vec3 microNormal = normalize(mix(microNormA, microNormB, blendMask));
    microNormal = blendRNM(microNormal, normalize(vec3(microNormC.xy * 0.72, microNormC.z)));
    microNormal.xy *= 1.15 * uMicroStrength;
    microNormal = normalize(microNormal);

    vec3 microOrmA = texture2D(uMicroOrmMap, microUvA).rgb;
    vec3 microOrmB = texture2D(uMicroOrmMap, microUvB).rgb;
    vec3 microOrmC = texture2D(uMicroOrmMap, microUvC).rgb;
    vec3 microOrm = mix(microOrmA, microOrmB, blendMask);
    microOrm.r *= mix(0.75, 1.0, microOrmC.r);

    // 3. Fuse Macro + Micro Albedo preserving natural basalt/limestone rock color & crisp crevices
    float microLuma = dot(microAlbedo, vec3(0.2126, 0.7152, 0.0722));
    float detailContrast = mix(1.0, clamp(0.46 + microLuma * 2.65, 0.34, 1.72), 0.72 * uMicroStrength);
    // Slightly neutralize excessive macro warmth so cave rock reads as authentic natural cavern stone
    float macroGray = dot(macroAlbedo, vec3(0.299, 0.587, 0.114));
    vec3 naturalMacro = mix(vec3(macroGray) * vec3(1.04, 0.97, 0.90), macroAlbedo, 0.62);
    vec3 albedo = naturalMacro * detailContrast;
    albedo = mix(albedo, albedo * (microAlbedo * 2.4 + 0.32), 0.34 * uMicroStrength);
    // Lift very deep crushed macro albedos slightly so rock strata remain visible in ambient cave light
    albedo = max(albedo, vec3(0.022, 0.018, 0.016) * detailContrast);

    // 4. Fuse Normals (Geometric 3D relief + Macro Rock + Crisp Multi-Scale Fractures via RNM)
    vec3 detailN = blendRNM(macroNormal, microNormal);
    vec3 N = blendRNM(normalize(vGeoNormal), detailN);

    // 5. Physically Calibrated AO & Roughness
    float ao = clamp(macroOrm.r * mix(1.0, microOrm.r, 0.65 * uMicroStrength), 0.12, 1.0);
    ao *= smoothstep(0.02, 0.34, macroHeight) * 0.45 + 0.55;

    float roughness = clamp(
      macroOrm.g * 0.62 + microOrm.g * 0.38,
      0.30,
      0.95
    );
    float mineralGlint = smoothstep(0.64, 0.90, microLuma) * smoothstep(0.38, 0.80, macroHeight);
    roughness = mix(roughness, 0.24, mineralGlint * 0.62);

    // 6. Photorealistic Moody Cinema Cave Ambient Lighting
    // Reveals natural dark cavern rock formations, cracks & crevices across both sides of the cave
    float hemi = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 ambientFill = mix(uAmbientBottom, uAmbientTop, hemi) * albedo * ao * 1.78;

    // Primary dim cave-opening grazing light from upper-left
    vec3 rimDir = normalize(vec3(-0.28, 0.72, 0.63));
    float rimNdotL = max(dot(N, rimDir), 0.0);
    vec3 rimH = normalize(V + rimDir);
    float rimSpec = pow(max(dot(N, rimH), 0.0), mix(18.0, 56.0, 1.0 - roughness)) * (1.0 - roughness) * 0.24;
    vec3 ambientKey = (albedo * rimNdotL * 1.05 + vec3(0.52, 0.48, 0.45) * rimSpec) * vec3(0.84, 0.76, 0.68) * ao;

    // Subtle secondary bounce fill from upper-right so recessed right-side rock crevices retain 3D relief
    vec3 fillDir = normalize(vec3(0.45, 0.35, 0.82));
    float fillNdotL = max(dot(N, fillDir), 0.0);
    vec3 ambientBounce = albedo * fillNdotL * vec3(0.42, 0.34, 0.28) * ao * 0.72;

    vec3 color = ambientFill + ambientKey + ambientBounce;

    // 7. Dynamic 3D Stone Collision Spark Point Light (natural warm amber bounce on nearby cave rocks)
    if (uSparkIntensity > 0.002) {
      vec3 toSpark = uSparkWorldPos - vWorldPos;
      float sparkDist = length(toSpark);
      vec3 L = toSpark / max(0.001, sparkDist);
      vec3 sparkBounce = evaluatePointLightPBR(
        N, V, L, sparkDist, albedo, roughness, ao,
        uSparkColor,
        uSparkIntensity * uSparkFlicker * 34.0
      );
      // Soft shoulder prevents red/orange oversaturation on close rock ledges
      color += sparkBounce / (vec3(1.0) + sparkBounce * 0.65);
    }

    // 8. Traveling Hero Falling Spark Illumination (Scene 01 -> Scene 02)
    if (uHeroSparkIntensity > 0.002) {
      vec3 toHero = uHeroSparkWorldPos - vWorldPos;
      float heroDist = length(toHero);
      vec3 Lh = toHero / max(0.001, heroDist);
      color += evaluatePointLightPBR(
        N, V, Lh, heroDist, albedo, roughness, ao,
        vec3(1.0, 0.62, 0.26),
        uHeroSparkIntensity * 24.0
      );
    }

    // 9. Natural Dark Cave Framing & Depth Atmospheric Perspective
    float radialCenter = length((vUv - vec2(0.5, 0.62)) * vec2(1.35, 1.0));
    float caveShadowFrame = 1.0 - smoothstep(0.30, 0.92, radialCenter) * 0.46;
    color *= caveShadowFrame;

    // Subtle recessed cavity mist
    float recessMist = (1.0 - macroHeight) * 0.45 + 0.55;
    color = mix(color, uFogColor, clamp(uFogAmount * recessMist, 0.0, 0.35));

    // Warm sunset twilight bounce grazing the underside lip of the jagged rock overhang
    if (uOverhangCutout > 0.5) {
      float lipRim = exp(-max(0.0, overhangEdgeDist) * 32.0);
      float downFace = clamp(-N.y * 0.55 + 0.45, 0.0, 1.0);
      color += vec3(0.46, 0.21, 0.08) * lipRim * (0.45 + downFace * 0.72) * (0.55 + macroHeight * 0.75);
      // Soft atmospheric sunset scatter wrapping around the backlit silhouette edge
      float edgeWrap = 1.0 - smoothstep(0.0, 0.022, max(0.0, overhangEdgeDist));
      color = mix(color, vec3(0.36, 0.16, 0.07), edgeWrap * 0.28);
    }

    gl_FragColor = vec4(color, uOpacity * overhangAlpha);
  }
`;

export function createCavePbrMaterial(
  albedoMap: THREE.Texture,
  macroNormalMap: THREE.Texture,
  macroOrmMap: THREE.Texture,
  microAlbedoMap: THREE.Texture,
  microNormalMap: THREE.Texture,
  microOrmMap: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    uniforms: {
      uAlbedoMap: { value: albedoMap },
      uMacroNormalMap: { value: macroNormalMap },
      uMacroOrmMap: { value: macroOrmMap },
      uMicroAlbedoMap: { value: microAlbedoMap },
      uMicroNormalMap: { value: microNormalMap },
      uMicroOrmMap: { value: microOrmMap },
      uDisplacementScale: { value: 3.15 },
      uCaveCurvature: { value: 3.60 },
      uPlaneSize: { value: new THREE.Vector2(46.0, 33.0) },
      uOverhangCutout: { value: 1.0 },
      uOpacity: { value: 1.0 },
      uMotionBlur: { value: 0.0 },
      uTime: { value: 0.0 },
      uMicroStrength: { value: 1.25 },
      uSparkWorldPos: { value: new THREE.Vector3(0, 21.8, 3.5) },
      uSparkColor: { value: new THREE.Color(0xff9c48) },
      uSparkIntensity: { value: 0.0 },
      uSparkFlicker: { value: 1.0 },
      uHeroSparkWorldPos: { value: new THREE.Vector3(0, 21.6, 3.5) },
      uHeroSparkIntensity: { value: 0.0 },
      uAmbientTop: { value: new THREE.Color(0x756456) },
      uAmbientBottom: { value: new THREE.Color(0x2e231c) },
      uFogColor: { value: new THREE.Color(0x160e0a) },
      uFogAmount: { value: 0.09 },
    },
  });
}
