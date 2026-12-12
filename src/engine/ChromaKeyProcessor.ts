import * as THREE from 'three';

export interface ChromaKeyProcessOptions {
  /** Max processing width to keep preload fast while preserving crisp detail */
  maxWidth?: number;
  /** Texture anisotropy level */
  anisotropy?: number;
  /** Number of RGB dilation passes into transparent pixels to prevent chroma mip/bilinear bleed */
  dilationPasses?: number;
  /** Extra aggressive chroma fringe suppression for silhouettes against sky */
  aggressiveDespill?: boolean;
  /** Optional vertical mirror repeat */
  mirrorY?: boolean;
  /** Chroma key backdrop color: default 'green' (#00FF00) or 'blue' (#0040FF) to preserve natural green moss */
  keyColor?: 'green' | 'blue';
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Converts a green-screen (#00FF00) or blue-screen (#0040FF) image into a crisp RGBA CanvasTexture
 * with zero outlines, zero chroma-key contamination, and RGB color dilation
 * into transparent border pixels so bilinear filtering & hardware mipmaps never bleed chroma.
 */
export function processChromaKeyTexture(
  sourceTex: THREE.Texture,
  options: ChromaKeyProcessOptions = {}
): THREE.CanvasTexture {
  const img = sourceTex.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  const srcW = (img as HTMLImageElement)?.naturalWidth || (img as HTMLCanvasElement)?.width || 2;
  const srcH = (img as HTMLImageElement)?.naturalHeight || (img as HTMLCanvasElement)?.height || 2;

  const maxWidth = options.maxWidth ?? 2560;
  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const w = Math.max(2, Math.round(srcW * scale));
  const h = Math.max(2, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  if (img) {
    ctx.drawImage(img, 0, 0, w, h);
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const pixelCount = w * h;
  const alphaBuf = new Uint8Array(pixelCount);

  const aggressive = options.aggressiveDespill ?? false;
  const isBlueKey = options.keyColor === 'blue';

  // PASS 1: Studio-grade chroma-key alpha matte + despill
  for (let p = 0; p < pixelCount; p++) {
    const idx = p << 2;
    let r = data[idx];
    let g = data[idx + 1];
    let b = data[idx + 2];

    let alpha = 255;

    if (isBlueKey) {
      const maxRG = r > g ? r : g;
      const bExcess = b - maxRG;
      const brightBlue = smoothstep(14, 54, bExcess) * smoothstep(42, 108, b);
      const ratioBlue =
        b > 52 && b > r * 1.24 && b > g * 1.18
          ? smoothstep(8, 30, bExcess) * smoothstep(46, 104, b)
          : 0;
      const keyStrength = Math.max(brightBlue, ratioBlue);
      alpha = Math.round((1 - keyStrength) * 255);
      if (alpha < 46) {
        alpha = 0;
      }

      // Blue despill while preserving 100% of warm stone and olive-green moss
      if (alpha > 0 && bExcess > 0) {
        const isEdge = alpha < 245;
        const spillFactor = isEdge
          ? 1.0
          : aggressive
            ? smoothstep(2, 20, bExcess)
            : smoothstep(8, 30, bExcess);
        if (spillFactor > 0.001) {
          const targetB = Math.round(maxRG * (isEdge ? 0.78 : 0.88));
          b = Math.round(b + (targetB - b) * spillFactor);
          if (isEdge) {
            r = Math.min(255, Math.round(r * 0.98 + 4));
          }
        }
      }
    } else {
      const maxRB = r > b ? r : b;
      const gExcess = g - maxRB;

      // Detect neon green matte & WebP 4:2:0 subsampled green edge bleed.
      // Preserves dark earthy olive/brown moss & ferns (low g & warm r/g ratio)
      // while removing all green-screen sky & bright green edge ringing.
      const brightGreen =
        smoothstep(10, 42, gExcess) * smoothstep(32, 86, g);
      const ratioGreen =
        g > 46 && g > r * 1.12 && g > b * 1.18
          ? smoothstep(6, 26, gExcess) * smoothstep(42, 96, g)
          : 0;
      const keyStrength = Math.max(brightGreen, ratioGreen);

      alpha = Math.round((1 - keyStrength) * 255);

      // Strip any faint semi-transparent green residue (< 18%) cleanly
      if (alpha < 42) {
        alpha = 0;
      }

      // Despill all remaining pixels that have excess green
      if (alpha > 0 && gExcess > 0) {
        const isEdge = alpha < 245;
        // Preserve subtle dark organic foliage when solidly opaque & dark,
        // otherwise clamp green cleanly to neutral rock/earth luminance.
        const isDarkMoss = !aggressive && !isEdge && g < 105 && r > g * 0.56 && gExcess < 28;
        if (!isDarkMoss) {
          const spillFactor = isEdge
            ? 1.0
            : aggressive
              ? smoothstep(2, 22, gExcess)
              : smoothstep(8, 34, gExcess) * smoothstep(45, 115, g);
          if (spillFactor > 0.001) {
            const targetG = Math.round(maxRB * (isEdge ? 0.88 : 0.94));
            g = Math.round(g + (targetG - g) * spillFactor);
            // Warm slightly on edge pixels to match twilight stone ambiance
            if (isEdge) {
              r = Math.min(255, Math.round(r * 0.96 + 6));
              b = Math.round(b * 0.90);
            }
          }
        }
      }
    }

    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = alpha;
    alphaBuf[p] = alpha;
  }

  // PASS 2: Clean 1px outer chroma-ringing fringe on pixels touching transparency
  const erodedAlpha = new Uint8Array(alphaBuf);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const p = row + x;
      const a = alphaBuf[p];
      if (a === 0) continue;

      const minN = Math.min(
        alphaBuf[p - 1],
        alphaBuf[p + 1],
        alphaBuf[p - w],
        alphaBuf[p + w]
      );
      if (minN === 0) {
        const idx = p << 2;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        if (isBlueKey) {
          const maxRG = r > g ? r : g;
          if (b >= maxRG - 4) {
            data[idx + 2] = Math.round(maxRG * 0.78);
            if (b - maxRG > 6 || a < 185) {
              erodedAlpha[p] = 0;
            } else {
              erodedAlpha[p] = Math.round(a * 0.65);
            }
          } else if (a < 130) {
            erodedAlpha[p] = Math.round(a * 0.6);
          }
        } else {
          const maxRB = r > b ? r : b;
          // If this boundary pixel still has ANY green cast or low opacity, nuke green & tighten edge
          if (g >= maxRB - 2) {
            data[idx + 1] = Math.round(maxRB * 0.84);
            data[idx + 2] = Math.round(b * 0.88);
            if (g - maxRB > 6 || a < 185) {
              erodedAlpha[p] = 0;
            } else {
              erodedAlpha[p] = Math.round(a * 0.65);
            }
          } else if (a < 130) {
            erodedAlpha[p] = Math.round(a * 0.6);
          }
        }
      }
    }
  }

  // Apply eroded alpha + secondary 1px despill ring around the newly eroded boundary
  for (let p = 0; p < pixelCount; p++) {
    data[(p << 2) + 3] = erodedAlpha[p];
  }
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const p = row + x;
      if (erodedAlpha[p] === 0) continue;
      if (
        erodedAlpha[p - 1] === 0 ||
        erodedAlpha[p + 1] === 0 ||
        erodedAlpha[p - w] === 0 ||
        erodedAlpha[p + w] === 0
      ) {
        const idx = p << 2;
        if (isBlueKey) {
          const maxRG = Math.max(data[idx], data[idx + 1]);
          if (data[idx + 2] > maxRG * 0.88) {
            data[idx + 2] = Math.round(maxRG * 0.80);
          }
        } else {
          const maxRB = Math.max(data[idx], data[idx + 2]);
          if (data[idx + 1] > maxRB * 0.92) {
            data[idx + 1] = Math.round(maxRB * 0.88);
          }
        }
      }
    }
  }

  // PASS 3: Multi-pass RGB Color Dilation into transparent pixels.
  // Replaces #00FF00 RGB inside alpha=0 regions with nearest solid rock RGB so
  // GPU bilinear filtering & mipmaps NEVER sample green across any rock boundary.
  const passes = options.dilationPasses ?? 6;
  let valid = new Uint8Array(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    valid[p] = erodedAlpha[p] > 0 ? 1 : 0;
  }
  let nextValid = new Uint8Array(valid);

  for (let pass = 0; pass < passes; pass++) {
    nextValid.set(valid);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const p = row + x;
        if (valid[p]) continue;

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let count = 0;

        const n0 = p - 1;
        const n1 = p + 1;
        const n2 = p - w;
        const n3 = p + w;

        if (valid[n0]) { const i = n0 << 2; sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; count++; }
        if (valid[n1]) { const i = n1 << 2; sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; count++; }
        if (valid[n2]) { const i = n2 << 2; sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; count++; }
        if (valid[n3]) { const i = n3 << 2; sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; count++; }

        if (count > 0) {
          const idx = p << 2;
          data[idx] = Math.round(sr / count);
          data[idx + 1] = Math.round(sg / count);
          data[idx + 2] = Math.round(sb / count);
          nextValid[p] = 1;
        }
      }
    }
    const tmp = valid;
    valid = nextValid;
    nextValid = tmp;
  }

  // Fill any remaining distant transparent pixels with warm dark stone earth tone (never #00FF00!)
  for (let p = 0; p < pixelCount; p++) {
    if (!valid[p]) {
      const idx = p << 2;
      data[idx] = 22;
      data[idx + 1] = 15;
      data[idx + 2] = 11;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = options.anisotropy ?? 4;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = options.mirrorY ? THREE.MirroredRepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
