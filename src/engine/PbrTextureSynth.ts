import * as THREE from 'three';

export interface SynthesizedPbrMaps {
  normalMap: THREE.DataTexture;
  ormMap: THREE.DataTexture; // R: Ambient Occlusion, G: Roughness, B: Height/Displacement
  dispose: () => void;
}

export interface SynthOptions {
  maxWidth: number;
  maxHeight: number;
  normalStrength: number;
  repeat: boolean;
  anisotropy: number;
  roughnessMin?: number;
  roughnessMax?: number;
  aoStrength?: number;
}

/**
 * Synthesizes genuine linear-space PBR data maps (Tangent-Space Normal,
 * Ambient Occlusion, Roughness, and Height/Displacement) from a high-resolution
 * photographic rock albedo texture using multi-scale Sobel gradients and
 * local-cavity ambient occlusion extraction.
 */
export function synthesizeRockPbrMaps(
  sourceTexture: THREE.Texture,
  options: SynthOptions
): SynthesizedPbrMaps {
  const img = sourceTexture.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  const srcW = img ? ('naturalWidth' in img ? img.naturalWidth : img.width) : 256;
  const srcH = img ? ('naturalHeight' in img ? img.naturalHeight : img.height) : 256;

  const scale = Math.min(1, options.maxWidth / Math.max(1, srcW), options.maxHeight / Math.max(1, srcH));
  const w = Math.max(64, Math.round(srcW * scale));
  const h = Math.max(64, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  if (img) {
    ctx.drawImage(img, 0, 0, w, h);
  } else {
    ctx.fillStyle = '#332822';
    ctx.fillRect(0, 0, w, h);
  }

  const rgba = ctx.getImageData(0, 0, w, h).data;
  const pixelCount = w * h;

  // 1. Extract linearized perceptual height + warm mineral chroma cue
  const heightRaw = new Float32Array(pixelCount);
  const satRaw = new Float32Array(pixelCount);

  let minH = 1.0;
  let maxH = 0.0;
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;

    // Approximate linear luminance
    const luma = 0.2126 * r * r + 0.7152 * g * g + 0.0722 * b * b;
    const hVal = Math.pow(Math.max(0, luma), 0.58);
    heightRaw[i] = hVal;

    const cMax = Math.max(r, g, b);
    const cMin = Math.min(r, g, b);
    satRaw[i] = cMax > 0.001 ? (cMax - cMin) / cMax : 0;

    if (hVal < minH) minH = hVal;
    if (hVal > maxH) maxH = hVal;
  }

  // Normalize height to [0, 1] with gentle S-curve for rich rock relief
  const invSpan = 1 / Math.max(0.05, maxH - minH);
  const height = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const t = Math.max(0, Math.min(1, (heightRaw[i] - minH) * invSpan));
    height[i] = t * t * (3 - 2 * t) * 0.65 + t * 0.35;
  }

  // 2. Separable box blur of height (radius ~6px) for macro relief & local cavity AO
  const blurTmp = new Float32Array(pixelCount);
  const blurH = new Float32Array(pixelCount);
  const rad = Math.max(3, Math.round(Math.min(w, h) * 0.012));

  const sampleIdx = (x: number, y: number): number => {
    const sx = options.repeat ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const sy = options.repeat ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return sy * w + sx;
  };

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      let cnt = 0;
      for (let k = -rad; k <= rad; k += 2) {
        const sx = options.repeat ? ((x + k) % w + w) % w : Math.max(0, Math.min(w - 1, x + k));
        acc += height[rowOff + sx];
        cnt++;
      }
      blurTmp[rowOff + x] = acc / cnt;
    }
  }
  // Vertical pass
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      let cnt = 0;
      for (let k = -rad; k <= rad; k += 2) {
        const sy = options.repeat ? ((y + k) % h + h) % h : Math.max(0, Math.min(h - 1, y + k));
        acc += blurTmp[sy * w + x];
        cnt++;
      }
      blurH[y * w + x] = acc / cnt;
    }
  }

  // 3. Build Tangent-Space Normal Map (OpenGL +Y up) & Packed ORM Map (R=AO, G=Roughness, B=Height)
  const normalData = new Uint8Array(pixelCount * 4);
  const ormData = new Uint8Array(pixelCount * 4);

  const roughMin = options.roughnessMin ?? 0.42;
  const roughMax = options.roughnessMax ?? 0.94;
  const aoStrength = options.aoStrength ?? 1.0;
  const strength = options.normalStrength;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;

      // Fine 3x3 Sobel gradient
      const tl = height[sampleIdx(x - 1, y - 1)];
      const t = height[sampleIdx(x, y - 1)];
      const tr = height[sampleIdx(x + 1, y - 1)];
      const l = height[sampleIdx(x - 1, y)];
      const r = height[sampleIdx(x + 1, y)];
      const bl = height[sampleIdx(x - 1, y + 1)];
      const b = height[sampleIdx(x, y + 1)];
      const br = height[sampleIdx(x + 1, y + 1)];

      const dXFine = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dYFine = (bl + 2 * b + br) - (tl + 2 * t + tr);

      // Broad 2px-strided Sobel gradient for bold rock plane bevels
      const l2 = blurH[sampleIdx(x - 2, y)];
      const r2 = blurH[sampleIdx(x + 2, y)];
      const t2 = blurH[sampleIdx(x, y - 2)];
      const b2 = blurH[sampleIdx(x, y + 2)];

      const dXMacro = (r2 - l2) * 3.0;
      const dYMacro = (b2 - t2) * 3.0;

      // In WebGL UV space (flipY=true), canvas top (y=0) is v=1, so +dY in canvas is -v in UV
      const nx = -(dXFine * 0.65 + dXMacro * 0.35) * strength;
      const ny = (dYFine * 0.65 + dYMacro * 0.35) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      // Flip Y into Three.js DataTexture row order (row 0 = bottom)
      const outRow = (h - 1 - y) * w + x;
      const oIdx = outRow * 4;

      normalData[oIdx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      normalData[oIdx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      normalData[oIdx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      normalData[oIdx + 3] = 255;

      // Cavity AO: recessed cracks (height < local blur) & deep dark crevices get strong occlusion
      const localCavity = Math.max(0, blurH[i] - height[i]);
      const macroShadow = Math.pow(Math.max(0.08, height[i]), 0.55);
      const aoRaw = Math.max(0.12, Math.min(1.0, macroShadow * (1.0 - localCavity * 2.4)));
      const ao = 1.0 - (1.0 - aoRaw) * aoStrength;

      // Roughness: sharp exposed mineral ridges & crystalline flecks are smoother;
      // dusty recesses & mossy pockets are rougher
      const slopeMag = Math.min(1.0, Math.hypot(dXFine, dYFine) * 1.45);
      const mineralCue = Math.max(0, height[i] - 0.55) * 1.1 + slopeMag * 0.32;
      const dustCue = satRaw[i] * 0.25 + localCavity * 1.4;
      const roughT = Math.max(0, Math.min(1, 0.72 + dustCue - mineralCue * 0.62));
      const roughness = roughMin + roughT * (roughMax - roughMin);

      // Combined displacement height (smooth macro relief + fine fracture relief)
      const disp = Math.max(0, Math.min(1, blurH[i] * 0.62 + height[i] * 0.38));

      ormData[oIdx] = Math.round(ao * 255);
      ormData[oIdx + 1] = Math.round(roughness * 255);
      ormData[oIdx + 2] = Math.round(disp * 255);
      ormData[oIdx + 3] = 255;
    }
  }

  const configureMap = (data: Uint8Array): THREE.DataTexture => {
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace; // Linear PBR data
    tex.wrapS = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = options.anisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  const normalMap = configureMap(normalData);
  const ormMap = configureMap(ormData);

  return {
    normalMap,
    ormMap,
    dispose: () => {
      normalMap.dispose();
      ormMap.dispose();
    },
  };
}
