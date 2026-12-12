import * as THREE from 'three';

/**
 * Custom GLSL shaders & procedural walnut workbench generator for Section 04
 * ("04 THE ZOETROPE — STILL FRAMES BEGAN TO BREATHE."):
 * 1. Procedural high-res Dark Walnut Wood Workbench texture with horizontal grain,
 *    subtle upper tabletop horizon bevel (matching reference), warm studio lamp key light,
 *    and radial iris reveal transition out of Section 03 Shadow Theatre.
 * 2. Spinning Zoetrope Drum (`s4_drum_acb9ca21.webp`) with:
 *    - Smooth circular alpha rim & radial iris entrance
 *    - World-space fixed warm directional lamp specular sheen across brass hub & paper disk
 *    - Subtle velocity-reactive tangential motion blur when scrolling rapidly
 * 3. Grounded soft radial drop shadow beneath the spinning drum on the walnut surface.
 */

const quadVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// High-resolution procedural American Black Walnut workbench texture
// with organic cathedral/burl grain arches, fine wood pores, and upper tabletop bevel ledge
export function createWalnutWorkbenchTexture(): THREE.CanvasTexture {
  const w = 1536;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich dark espresso-walnut vertical base tone (deeper upper ledge + warm lit tabletop)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0.0, '#140b06');
  baseGrad.addColorStop(0.16, '#231309');
  baseGrad.addColorStop(0.172, '#3d2212');
  baseGrad.addColorStop(0.48, '#4c2b16');
  baseGrad.addColorStop(0.84, '#361d0e');
  baseGrad.addColorStop(1.0, '#1c0e06');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  const drawOrganicWalnutBand = (
    yStart: number,
    yEnd: number,
    fiberCount: number,
    phaseOffset: number,
    contrast: number,
    archCount: number
  ) => {
    const bandH = yEnd - yStart;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, yStart, w, bandH);
    ctx.clip();

    // 1. Broad soft walnut color variation patches (heartwood vs sapwood warmth)
    for (let p = 0; p < 9; p++) {
      const px = ((p * 263 + phaseOffset * 137) % w);
      const py = yStart + ((p * 119 + 47) % Math.max(16, Math.floor(bandH)));
      const rad = 220 + (p % 4) * 110;
      const g = ctx.createRadialGradient(px, py, 10, px, py, rad);
      const warmPatch = p % 2 === 0;
      g.addColorStop(0, warmPatch ? 'rgba(132, 78, 38, 0.16)' : 'rgba(16, 8, 4, 0.24)');
      g.addColorStop(1, 'rgba(24, 12, 6, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(px, py, rad * 1.6, rad * 0.42, (p % 3 - 1) * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Organic cathedral grain arches (nested elongated elliptical rings like real planed walnut)
    for (let a = 0; a < archCount; a++) {
      const cx = ((a * 317 + phaseOffset * 251) % (w + 200)) - 100;
      const cy = yStart + ((a * 151 + 63) % Math.max(20, Math.floor(bandH)));
      const rot = ((a % 5) - 2) * 0.032;
      for (let ring = 1; ring <= 14; ring++) {
        const rx = ring * (26 + (a % 3) * 9);
        const ry = ring * (5.2 + (a % 4) * 1.4);
        const darkRing = ring % 2 === 0;
        ctx.strokeStyle = darkRing
          ? `rgba(18, 8, 3, ${(0.18 * contrast).toFixed(3)})`
          : `rgba(154, 98, 52, ${(0.095 * contrast).toFixed(3)})`;
        ctx.lineWidth = darkRing ? 1.8 + (ring % 3) * 0.7 : 1.1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 3. Sweeping organic wood fibers deflected around growth knots
    const knotAX = w * 0.22;
    const knotAY = yStart + bandH * 0.42;
    const knotBX = w * 0.79;
    const knotBY = yStart + bandH * 0.56;

    for (let i = 0; i < fiberCount; i++) {
      const t = i / fiberCount;
      const baseY = yStart + t * bandH;
      const isDark = i % 3 !== 1;
      const alpha = (isDark ? 0.17 : 0.095) * contrast;
      ctx.strokeStyle = isDark
        ? `rgba(16, 7, 3, ${alpha.toFixed(3)})`
        : `rgba(162, 106, 58, ${alpha.toFixed(3)})`;
      ctx.lineWidth = isDark ? 0.9 + (i % 4) * 0.55 : 0.8 + (i % 3) * 0.45;

      ctx.beginPath();
      const freq1 = 0.0021 + (i % 7) * 0.00038;
      const freq2 = 0.0058 + (i % 5) * 0.0009;
      const amp1 = 8.0 + (i % 8) * 2.2;
      const amp2 = 2.6 + (i % 4) * 1.2;

      for (let x = 0; x <= w; x += 20) {
        const dxa = (x - knotAX) / 180;
        const dya = (baseY - knotAY) / 95;
        const pullA = Math.exp(-(dxa * dxa + dya * dya)) * Math.sign(baseY - knotAY + 0.1) * 24;

        const dxb = (x - knotBX) / 195;
        const dyb = (baseY - knotBY) / 105;
        const pullB = Math.exp(-(dxb * dxb + dyb * dyb)) * Math.sign(baseY - knotBY + 0.1) * 26;

        const y =
          baseY +
          Math.sin(x * freq1 + i * 0.29 + phaseOffset) * amp1 +
          Math.cos(x * freq2 - i * 0.18 + phaseOffset * 0.6) * amp2 +
          pullA +
          pullB;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 4. Fine horizontal walnut pore ticks for tactile close-up realism
    ctx.fillStyle = `rgba(12, 5, 2, ${(0.22 * contrast).toFixed(3)})`;
    for (let p = 0; p < fiberCount * 3; p++) {
      const px = ((p * 419 + phaseOffset * 73) % w);
      const py = yStart + ((p * 233 + 19) % Math.max(8, Math.floor(bandH)));
      const pw = 8 + (p % 18);
      ctx.fillRect(px, py, pw, 1);
    }

    ctx.restore();
  };

  // Back shadowed ledge strip (upper 16.8%) + main walnut tabletop plank
  drawOrganicWalnutBand(0, h * 0.168, 52, 1.3, 0.85, 3);
  drawOrganicWalnutBand(h * 0.168, h, 260, 4.7, 1.0, 9);

  // Subtle horizontal workbench bevel & warm edge catchlight at y = 16.8% (matching reference tabletop ledge)
  const ledgeY = Math.round(h * 0.168);
  const ledgeShadow = ctx.createLinearGradient(0, ledgeY - 16, 0, ledgeY + 24);
  ledgeShadow.addColorStop(0, 'rgba(8, 4, 2, 0)');
  ledgeShadow.addColorStop(0.38, 'rgba(6, 3, 1, 0.72)');
  ledgeShadow.addColorStop(0.50, 'rgba(186, 128, 76, 0.30)');
  ledgeShadow.addColorStop(0.62, 'rgba(10, 5, 2, 0.14)');
  ledgeShadow.addColorStop(1, 'rgba(10, 5, 2, 0)');
  ctx.fillStyle = ledgeShadow;
  ctx.fillRect(0, ledgeY - 16, w, 40);

  // Warm overhead studio lamp illumination pooling softly behind the zoetrope center + deep studio edge vignette
  const lampGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, 70, w * 0.5, h * 0.50, w * 0.60);
  lampGrad.addColorStop(0, 'rgba(255, 204, 134, 0.18)');
  lampGrad.addColorStop(0.45, 'rgba(170, 102, 46, 0.05)');
  lampGrad.addColorStop(1, 'rgba(6, 3, 1, 0.64)');
  ctx.fillStyle = lampGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// 1. Walnut Wood Workbench with Sleek Circular Optical Brass Iris Aperture Reveal from Section 03
//    and Clean Center Portal Cutout when Zooming Inside the Zoetrope's Golden Ring into Section 05!
const woodBgFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uIrisProgress;
  uniform float uAspect;
  uniform float uTime;
  uniform float uPortalHoleRadius;
  uniform float uPortalCenterY;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005 || uIrisProgress < 0.004) discard;

    // Aspect-corrected radial distance from center so the optical iris aperture is a TRUE circle!
    vec2 aspectScale = vec2(max(1.0, uAspect), max(1.0, 1.0 / max(0.25, uAspect)));
    vec2 centered = (vUv - 0.5) * aspectScale;
    float dist = length(centered);
    float maxR = length(aspectScale * 0.54);

    float irisRadius = uIrisProgress * maxR * 1.18;
    float edgeSoft = 0.042 + 0.028 * (1.0 - uIrisProgress);
    float irisMask = 1.0 - smoothstep(irisRadius - edgeSoft, irisRadius + edgeSoft * 0.35, dist);
    if (irisMask < 0.005) discard;

    // Punch a clean circular hole behind the zooming golden brass center ring when entering Section 05!
    float portalMask = 1.0;
    if (uPortalHoleRadius > 0.001) {
      vec2 holeCentered = (vUv - vec2(0.5, 0.5 + uPortalCenterY)) * aspectScale;
      float holeDist = length(holeCentered);
      portalMask = smoothstep(uPortalHoleRadius - 0.015, uPortalHoleRadius + 0.015, holeDist);
      if (portalMask < 0.005) discard;
    }

    vec3 col = texture2D(uMap, clamp(vUv, 0.002, 0.998)).rgb;

    // Refined antique brass shutter ring glinting tightly along the expanding circular optical iris edge
    float irisFade = 1.0 - smoothstep(0.84, 1.0, uIrisProgress);
    float fineRim = exp(-pow((dist - irisRadius) / 0.018, 2.0)) * irisFade;
    float warmBevel = exp(-pow((dist - irisRadius) / 0.052, 2.0)) * irisFade;
    col += vec3(1.0, 0.74, 0.34) * fineRim * 0.42 + vec3(0.75, 0.38, 0.10) * warmBevel * 0.22;

    // Subtle warm ambient studio lamp breathing
    float lampPulse = 0.975 + 0.025 * sin(uTime * 1.15);
    col *= lampPulse;

    gl_FragColor = vec4(col, irisMask * portalMask * uOpacity);
  }
`;

export function createZoetropeWoodMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: woodBgFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uIrisProgress: { value: 0 },
      uAspect: { value: 1.778 },
      uTime: { value: 0 },
      uPortalHoleRadius: { value: 0 },
      uPortalCenterY: { value: 0 },
    },
  });
}

// 2. Grounded Soft Drop Shadow Beneath the Spinning Zoetrope Wheel
const drumShadowFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;
    float d = length((vUv - 0.5) * 2.0);
    // Soft ambient occlusion halo matching circular wheel rim
    float contact = smoothstep(1.0, 0.56, d);
    float core = smoothstep(0.90, 0.72, d) * 0.65;
    float alpha = (contact * 0.52 + core * 0.40) * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(0.025, 0.012, 0.005, alpha);
  }
`;

export function createZoetropeShadowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: drumShadowFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uOpacity: { value: 0 },
    },
  });
}

// 3. Spinning Zoetrope Wheel (`s4_drum_acb9ca21.webp`) — Razor-Sharp when Settled,
//    with Tasteful Velocity-Reactive Tangential Motion Blur ONLY during Rapid Scroll Cranking,
//    Fixed World-Space Warm Studio Specular Glint, AND Golden Center-Ring Optical Portal into Section 05!
const drumFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uAngle;
  uniform float uSpinVel;
  uniform float uTime;
  uniform float uPortalHole;     // 0 -> solid hub, >0 -> circular portal punched right through center golden ring!
  uniform float uPortalFlicker;  // warm lantern light catching the zoomed metallic brass ring rim

  varying vec2 vUv;

  vec2 rotate2d(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  }

  void main() {
    if (uOpacity < 0.005) discard;

    // Map square mesh UVs cleanly into the circular drum region of 4:3 s4_drum_acb9ca21.webp
    vec2 p = vUv - 0.5;
    float r = length(p);
    if (r > 0.505) discard;

    // Center golden brass ring portal cutout (opens right inside the dark inner center of the brass hub!)
    float holeMask = 1.0;
    float brassPortalRim = 0.0;
    float brassInnerGlow = 0.0;
    if (uPortalHole > 0.001) {
      float holeR = uPortalHole;
      float edgeSoft = max(0.0009, holeR * 0.065);
      holeMask = smoothstep(holeR - edgeSoft, holeR + edgeSoft, r);
      if (holeMask < 0.005) discard;

      // Crisp procedural metallic golden-brass ring bevel wrapping seamlessly around the zoomed hub!
      // Keeps the golden ring razor-sharp & gleaming even at 15x-30x zoom!
      float ringWidth = max(0.011, holeR * 0.42);
      float ringT = clamp((r - holeR) / ringWidth, 0.0, 1.0);
      float inRingBand = smoothstep(holeR - edgeSoft, holeR + edgeSoft * 1.5, r) *
                         (1.0 - smoothstep(holeR + ringWidth * 0.72, holeR + ringWidth * 1.25, r));
      // Smooth rounded 3D torus bevel highlight peaking along the crown of the brass ring
      float bevelProfile = sin(ringT * 3.14159);
      brassPortalRim = inRingBand * bevelProfile;
      // Warm flickering lantern inner-edge catchlight right along the inner aperture lip
      brassInnerGlow = exp(-pow((r - holeR) / max(0.0022, holeR * 0.12), 2.0));
    }

    vec2 aspectFix = vec2(0.75, 1.0); // 4:3 image: horizontal span = 0.75 * vertical span
    // Subtle kinetic rotational shutter blur ONLY during active fast scroll/entrance spin-up
    float blurArc = clamp(abs(uSpinVel) * 0.0075, 0.0, 0.042) * smoothstep(0.10, 0.44, r);

    vec4 acc;
    if (blurArc < 0.0012) {
      // Single razor-sharp direct sample when gently gliding or stationary
      vec2 rp = rotate2d(p, uAngle);
      vec2 texUv = vec2(0.5, 0.5) + rp * aspectFix * 0.688;
      acc = texture2D(uMap, clamp(texUv, 0.002, 0.998));
    } else {
      acc = vec4(0.0);
      float weights[5];
      weights[0] = 0.12;
      weights[1] = 0.22;
      weights[2] = 0.32;
      weights[3] = 0.22;
      weights[4] = 0.12;

      for (int i = 0; i < 5; i++) {
        float offset = (float(i) - 2.0) * 0.5 * blurArc * sign(uSpinVel + 0.0001);
        vec2 rp = rotate2d(p, uAngle + offset);
        vec2 texUv = vec2(0.5, 0.5) + rp * aspectFix * 0.688;
        acc += texture2D(uMap, clamp(texUv, 0.002, 0.998)) * weights[i];
      }
    }

    // Crisp smooth outer wooden rim mask (prevents any residual border fringe)
    float outerCut = smoothstep(0.502, 0.486, r);
    float alpha = acc.a * outerCut * holeMask * uOpacity;
    if (alpha < 0.015) discard;

    vec3 col = acc.rgb;

    // World-space fixed warm overhead-left studio lamp shading (stays stationary while wheel rotates!)
    vec2 lightDir = normalize(vec2(-0.42, 0.58));
    float directional = dot(p, lightDir);
    col *= 0.95 + directional * 0.16;

    // Subtle metallic brass hub glint at center (r < 0.065) catching warm studio lamp
    float brassMask = smoothstep(0.072, 0.025, r);
    float hubSpec = exp(-pow(length(p - vec2(-0.012, 0.014)) * 26.0, 2.0));
    col += vec3(0.45, 0.34, 0.16) * hubSpec * brassMask * (0.75 + 0.25 * sin(uTime * 1.8));

    // Enhanced gleaming metallic gold brass ring finish during zoom-through into Section 05!
    if (uPortalHole > 0.001) {
      float zoomBlend = smoothstep(0.004, 0.020, uPortalHole);
      vec2 ringDir = normalize(p + 1e-5);
      float specAngle = pow(max(0.0, dot(ringDir, normalize(vec2(-0.45, 0.65)))), 3.0) +
                        pow(max(0.0, dot(ringDir, normalize(vec2(0.55, -0.45)))), 4.0) * 0.55;
      vec3 antiqueGold = mix(vec3(0.46, 0.31, 0.10), vec3(0.95, 0.74, 0.30), clamp(0.45 + specAngle * 0.85, 0.0, 1.0));
      col = mix(col, antiqueGold, brassPortalRim * 0.78 * zoomBlend);
      // Warm flickering lantern firelight kissing the inner brass lip
      col += vec3(1.0, 0.72, 0.28) * brassInnerGlow * 0.58 * uPortalFlicker * zoomBlend;
    }

    // Subtle warm bevel rim catchlight along top-left wooden edge
    float rimRing = smoothstep(0.44, 0.485, r) * smoothstep(0.502, 0.488, r);
    float rimLight = clamp(dot(normalize(p + 1e-4), lightDir), 0.0, 1.0);
    col += vec3(0.28, 0.17, 0.08) * rimRing * rimLight * 0.62;

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createZoetropeDrumMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: quadVertexShader,
    fragmentShader: drumFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0 },
      uAngle: { value: 0 },
      uSpinVel: { value: 0 },
      uTime: { value: 0 },
      uPortalHole: { value: 0 },
      uPortalFlicker: { value: 1.0 },
    },
  });
}
