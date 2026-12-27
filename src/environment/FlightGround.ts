import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { lerp } from '@/utils/math';

export const FIELDS_M = 8000;

function canvasContext(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context oluşturulamadı');
  return ctx;
}

/** Bake the field boundaries and tracks once, in metres relative to the runway. */
function paintFields(ctx: CanvasRenderingContext2D, random: () => number): void {
  const scale = ctx.canvas.width / FIELDS_M;
  ctx.setTransform(scale, 0, 0, scale, ctx.canvas.width / 2, ctx.canvas.height / 2);
  ctx.fillStyle = '#697344';
  ctx.fillRect(-FIELDS_M / 2, -FIELDS_M / 2, FIELDS_M, FIELDS_M);

  const crops = [
    '#80874d',
    '#48663c',
    '#a59659',
    '#7a8659',
    '#96744e',
    '#687943',
    '#516542',
    '#ba9d65',
    '#888354',
  ];
  // Shared corners keep neighbouring parcels joined, with different widths and planting angles.
  const corners = Array.from({ length: 22 }, (_, j) =>
    Array.from({ length: 26 }, (_, i) => ({
      x: (i - 12.5) * 360 + Math.sin(j * 0.53) * 230 + (random() - 0.5) * 160,
      y: (j - 10.5) * 440 + Math.sin(i * 0.65) * 180 + (random() - 0.5) * 180,
    })),
  );
  for (let j = 1; j < corners.length; j++) {
    for (let i = 1; i < corners[j].length; i++) {
      const a = corners[j - 1][i - 1];
      const b = corners[j - 1][i];
      const c = corners[j][i];
      const d = corners[j][i - 1];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fillStyle = crops[Math.floor(random() * crops.length)];
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.translate(a.x, a.y);
      ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
      if (random() > 0.5) ctx.rotate(Math.PI / 2);
      // Keep some pastures intact, split others into long strips following the rows.
      const strips = (i * 7 + j * 3) % 4;
      for (let k = 1; k <= strips; k++) {
        const edge = (390 * k) / (strips + 1) + Math.sin(i * 7 + j * 13 + k) * 34;
        ctx.fillStyle = crops[(i * 3 + j + k * 5) % crops.length];
        ctx.fillRect(edge, -750, 750, 1500);
        ctx.fillStyle = 'rgba(48,57,24,.42)';
        ctx.fillRect(edge - 2, -750, 4, 1500);
      }
      const row = 10 + random() * 14;
      ctx.fillStyle = 'rgba(30,42,14,.14)';
      for (let x = -750; x < 750; x += row) ctx.fillRect(x, -750, row * 0.35, 1500);
      ctx.fillStyle = 'rgba(228,204,150,.28)';
      for (let x = -750; x < 750; x += row * 3) ctx.fillRect(x, -750, 3, 1500);
      ctx.restore();
      ctx.strokeStyle = 'rgba(40,58,30,0.38)';
      ctx.lineWidth = 3 + random() * 5;
      ctx.stroke();
      ctx.lineWidth *= 1.7;
      ctx.strokeStyle = 'rgba(28,50,24,0.22)';
      ctx.setLineDash([17, 11, 9, 4, 23, 20, 32, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (i % 4 === 0 || j % 3 === 0) {
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        if (i % 4 === 0) ctx.lineTo(a.x, a.y);
        else ctx.moveTo(a.x, a.y);
        if (j % 3 === 0) ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = '#c6ac77';
        ctx.lineWidth = 5;
        ctx.stroke();
      }
    }
  }
}

// R stays white noise for water and close grass. G stores fractured relief, BA
// its two slopes. Wrap both the noise lattice and the central differences.
function packDetail(pixels: Uint8ClampedArray, size: number) {
  const height = new Float32Array(size * size);
  let weight = 1;
  for (let cells = 8; cells <= size; cells *= 2) {
    for (let y = 0; y < size; y++) {
      const v = (y * cells) / size;
      const j = Math.floor(v);
      const row = j * size;
      const next = ((j + 1) % cells) * size;
      for (let x = 0; x < size; x++) {
        const u = (x * cells) / size;
        const a = Math.floor(u);
        const b = (a + 1) % cells;
        const top = lerp(pixels[(row + a) * 4], pixels[(row + b) * 4], u - a);
        const bottom = lerp(pixels[(next + a) * 4], pixels[(next + b) * 4], u - a);
        height[y * size + x] += (lerp(top, bottom, v - j) - 127.5) * weight;
      }
    }
    weight *= 0.62;
  }
  for (let i = 0; i < height.length; i++) {
    const h = height[i];
    height[i] = 112 + h * 0.5 + Math.abs(h) * 0.55 - Math.max(0, 32 - Math.abs(h));
  }
  for (let y = 0; y < size; y++) {
    const row = y * size;
    const up = ((y + size - 1) % size) * size;
    const down = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const i = row + x;
      const dx = height[row + ((x + size - 1) % size)] - height[row + ((x + 1) % size)];
      pixels[4 * i + 1] = height[i];
      pixels[4 * i + 2] = 128 + dx * 3;
      pixels[4 * i + 3] = 128 + (height[up + x] - height[down + x]) * 3;
    }
  }
}

export function createGroundTextures(maxAnisotropy: number) {
  let seed = 90210;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const fields = canvasContext(2048);
  paintFields(fields, random);
  fields.resetTransform();

  // Blend soft patches at several scales. Reuse the finest noise for grass self-shadowing up close.
  const grass = canvasContext(512);
  const grain = grass.createImageData(512, 512);
  for (const noise of [grass.createImageData(24, 24), grass.createImageData(96, 96), grain]) {
    const size = noise.width;
    for (let p = 0; p < noise.data.length; p += 4) {
      const shade = random() * 255;
      noise.data[p] = noise.data[p + 1] = noise.data[p + 2] = shade;
      noise.data[p + 3] = 255;
    }
    grass.putImageData(noise, 0, 0);
    fields.globalCompositeOperation = 'overlay';
    fields.globalAlpha = size === 512 ? 0.1 : 0.15;
    const width = fields.canvas.width;
    fields.drawImage(grass.canvas, 0, 0, size, size, 0, 0, width, width);
  }

  const map = new CanvasTexture(fields.canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = Math.min(maxAnisotropy, 8);
  packDetail(grain.data, grain.width);
  const detail = new DataTexture(new Uint8Array(grain.data.buffer), grain.width, grain.height);
  detail.generateMipmaps = true;
  detail.minFilter = LinearMipmapLinearFilter;
  detail.magFilter = LinearFilter;
  detail.needsUpdate = true;
  for (const texture of [map, detail]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
  }

  return { fields: map, detail };
}
