import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fogFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uFireIntensity;
  uniform float uFlicker;
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;
  uniform vec2 uLightUv;
  uniform float uLightRadius;
  uniform float uNoiseScale;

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
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(4.3, 1.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Organic billowing turbulence drifting lazily across cave interior
    vec2 flow1 = vUv * vec2(2.8, 1.9) * uNoiseScale + vec2(uTime * uSpeed, -uTime * abs(uSpeed) * 0.24);
    float warp = fbm(flow1 * 0.85);
    vec2 flow2 = vUv * vec2(4.6, 3.1) * uNoiseScale + vec2(-uTime * uSpeed * 0.62 + warp * 0.48, uTime * abs(uSpeed) * 0.16);

    float m1 = fbm(flow1 + warp * 0.36);
    float m2 = fbm(flow2);
    float mist = smoothstep(0.22, 0.78, m1 * 0.60 + m2 * 0.40);

    // Soft irregular vertical & horizontal envelopes (zero rectangular cutoff)
    float vEnv = smoothstep(0.02, 0.30, vUv.y) * (1.0 - smoothstep(0.48, 0.97, vUv.y));
    float hEnv = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));

    // Natural Mie-like warm amber scattering around spark / campfire center
    vec2 deltaL = (vUv - uLightUv) * vec2(1.28, 1.0);
    float distCenter = length(deltaL);
    float centerGlow = exp(-distCenter * uLightRadius) * uFireIntensity * uFlicker;
    vec3 fireScatter = vec3(1.0, 0.44, 0.08);

    // When uLightRadius > 3.5 (localized Scene 01 collision mist), smoothly confine mist around the impact zone
    float localizedMask = uLightRadius > 3.5
      ? smoothstep(0.68, 0.12, distCenter)
      : 1.0;

    vec3 col = mix(uCoolColor, uWarmColor, clamp(m1 * 0.55 + centerGlow * 0.78, 0.0, 1.0));
    col = mix(col, fireScatter, clamp(centerGlow * 0.58, 0.0, 0.72));

    float alpha = mist * vEnv * hEnv * localizedMask * uOpacity * (0.78 + centerGlow * 0.35);
    if (alpha < 0.004) {
      discard;
    }

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.72));
  }
`;

const depthTextFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uBlurMix;
  uniform float uLuminanceScale;

  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (uBlurMix > 0.01) {
      float r = uBlurMix * 0.0032;
      vec4 b = texture2D(uMap, clamp(vUv + vec2(r, 0.0), 0.001, 0.999))
             + texture2D(uMap, clamp(vUv - vec2(r, 0.0), 0.001, 0.999))
             + texture2D(uMap, clamp(vUv + vec2(0.0, r), 0.001, 0.999))
             + texture2D(uMap, clamp(vUv - vec2(0.0, r), 0.001, 0.999));
      tex = mix(tex, b * 0.25, 0.65);
    }
    float alpha = tex.a * uOpacity;
    if (alpha < 0.008) {
      discard;
    }
    // Keep linear text radiance strictly below selective bloom threshold (1.05)
    // so letters stay razor-crisp warm-white with zero artificial glow halo
    gl_FragColor = vec4(tex.rgb * uLuminanceScale, alpha);
  }
`;

export function createVolumetricFogMaterial(options?: {
  coolColor?: number;
  warmColor?: number;
  speed?: number;
  lightUv?: [number, number];
  lightRadius?: number;
  noiseScale?: number;
}): THREE.ShaderMaterial {
  const [lx, ly] = options?.lightUv ?? [0.5, 0.25];
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: fogFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uSpeed: { value: options?.speed ?? 0.025 },
      uFireIntensity: { value: 0 },
      uFlicker: { value: 1.0 },
      uCoolColor: { value: new THREE.Color(options?.coolColor ?? 0x3b1f14) },
      uWarmColor: { value: new THREE.Color(options?.warmColor ?? 0xa65a36) },
      uLightUv: { value: new THREE.Vector2(lx, ly) },
      uLightRadius: { value: options?.lightRadius ?? 2.2 },
      uNoiseScale: { value: options?.noiseScale ?? 1.0 },
    },
  });
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  centerY: number,
  trackingEm: number,
  fontSize: number,
  align: 'center' | 'left' = 'center'
): void {
  const chars = Array.from(text);
  const trackingPx = trackingEm * fontSize;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, w) => acc + w, 0) + Math.max(0, chars.length - 1) * trackingPx;

  let cursorX = align === 'left' ? anchorX : anchorX - totalWidth / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursorX, centerY);
    cursorX += widths[i] + trackingPx;
  }
}

export interface DepthTextOptions {
  modernSansSubtitle?: boolean;
  subtitlePosition?: 'above' | 'below' | 'lower-clearing';
  headlineSize?: number;
  eyebrowFontSize?: number;
  subtitleFontSize?: number;
  trackingEm?: number;
  eyebrowAmber?: boolean;
  heavyDropShadow?: boolean;
  align?: 'center' | 'left';
  canvasHeight?: number;
}

export function createDepthTextTexture(
  headlineLines: string[],
  subtitle?: string,
  options: DepthTextOptions = {}
): THREE.CanvasTexture {
  const isTall = options.subtitlePosition === 'lower-clearing';
  const align = options.align ?? 'center';
  const anchorX = align === 'left' ? 115 : 2560 / 2;
  const canvas = document.createElement('canvas');
  canvas.width = 2560;
  canvas.height = options.canvasHeight ?? (isTall ? 1680 : 980);
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const fontSize = options.headlineSize ?? 200;
  const trackingEm = options.trackingEm ?? -0.025;
  const subPos = options.subtitlePosition ?? 'above';
  const isThreeLine = headlineLines.length >= 3;

  // Crisp letter edges with unified dark cinema backing (zero muddy bloom halo)
  const drawCleanCopy = () => {
    const lineHeight = fontSize * 0.94;
    const centerOffset = isTall
      ? 420
      : isThreeLine
        ? canvas.height * 0.56
        : subtitle && subPos === 'above'
          ? canvas.height * 0.54
          : canvas.height / 2;
    const startY = centerOffset - ((headlineLines.length - 1) * lineHeight) / 2;

    if (headlineLines.length > 0) {
      ctx.font = `900 ${fontSize}px "Montserrat", "Manrope", Arial Black, sans-serif`;
      if (options.heavyDropShadow) {
        // Soft wide ambient contrast backing so cream typography stays crisp even over bright ivory cinema cloth
        ctx.save();
        ctx.fillStyle = 'rgba(10, 6, 3, 0.28)';
        ctx.shadowColor = 'rgba(6, 4, 2, 0.88)';
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 10;
        headlineLines.forEach((line, idx) => {
          drawTrackedText(
            ctx,
            line.toUpperCase(),
            anchorX,
            startY + idx * lineHeight,
            trackingEm,
            fontSize,
            align
          );
        });
        ctx.restore();
      }

      ctx.fillStyle = '#F6EFE6';
      ctx.shadowColor = options.heavyDropShadow ? 'rgba(8, 5, 3, 0.90)' : 'rgba(8, 5, 3, 0.62)';
      ctx.shadowBlur = options.heavyDropShadow ? 16 : 12;
      ctx.shadowOffsetY = options.heavyDropShadow ? 6 : 4;

      headlineLines.forEach((line, idx) => {
        drawTrackedText(
          ctx,
          line.toUpperCase(),
          anchorX,
          startY + idx * lineHeight,
          trackingEm,
          fontSize,
          align
        );
      });
    }

    if (subtitle) {
      ctx.save();
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(8, 5, 3, 0.92)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 2;

      if (options.eyebrowAmber) {
        const subFontSize = options.eyebrowFontSize ?? 36;
        ctx.font = `600 ${subFontSize}px "Manrope", -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = '#E4A552';
        // Mathematically uniform vertical clearance above the top edge of the first heading line
        const firstLineTop = startY - fontSize * 0.46;
        const eyebrowY = Math.max(subFontSize * 1.4, firstLineTop - fontSize * 0.34);
        drawTrackedText(
          ctx,
          subtitle.toUpperCase(),
          anchorX,
          eyebrowY,
          0.22,
          subFontSize,
          align
        );
      } else if (options.modernSansSubtitle) {
        const subFontSize = options.subtitleFontSize ?? 49;
        ctx.font = `500 ${subFontSize}px "Manrope", -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = 'rgba(246, 239, 229, 0.94)';
        const subY = isTall ? 1515 : subPos === 'below' ? 805 : 132;
        drawTrackedText(ctx, subtitle, anchorX, subY, 0.025, subFontSize, align);
      } else {
        const subFontSize = options.subtitleFontSize ?? 49;
        ctx.font = `500 ${subFontSize}px "Manrope", -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = 'rgba(246, 239, 229, 0.94)';
        drawTrackedText(ctx, subtitle, anchorX, 132, 0.025, subFontSize, align);
      }
      ctx.restore();
    }
  };

  drawCleanCopy();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createDepthTextMaterial(
  texture: THREE.Texture,
  luminanceScale = 0.86
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: depthTextFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: texture },
      uOpacity: { value: 0 },
      uBlurMix: { value: 0 },
      uLuminanceScale: { value: luminanceScale },
    },
  });
}
