import { Texture } from '../../messier-engine/src/engine/material';
import { Mesh, VERTEX_STRIDE_FLOATS } from '../../messier-engine/src/engine/mesh';

/** Use different cuts from the same veneer so adjacent squares don't repeat the grain. */
export function veneerTiles(cube: Mesh): Mesh[] {
  return [0, 0.12, 0.26, 0.39].map((offset, index) => {
    const vertices = cube.vertices.slice();
    for (let i = 0; i < vertices.length; i += VERTEX_STRIDE_FLOATS) {
      vertices[i + 6] = vertices[i + 6] * 0.83 + index * 0.048;
      vertices[i + 7] = vertices[i + 7] * 0.60 + offset;
    }
    return new Mesh('Veneer tile ' + index, vertices, cube.indices);
  });
}

/** Neutral grain that the maple and walnut materials tint in the renderer. */
export async function makeWoodGrain(): Promise<Texture | null> {
  if (typeof createImageBitmap !== 'function') return null;
  const width = 256;
  const height = 128;
  const pixels = new Uint8ClampedArray(width * height * 4);
  let seed = 49;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sway = Math.sin(x * 0.023 + y * 0.015) * 2.8 + Math.sin(x * 0.046) * 0.6;
      const fiber = y + sway;
      const grain = Math.sin(fiber * 0.78) * 5 + Math.sin(fiber * 1.64 + x * 0.017) * 3;
      const growth = (1 + Math.cos(fiber * 0.29)) ** 4;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const value = 249 + grain - growth * 1.22 - (seed >>> 29) * 0.55;
      const i = (y * width + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }
  try {
    const bitmap = await createImageBitmap(new ImageData(pixels, width, height), {
      colorSpaceConversion: 'none', premultiplyAlpha: 'none',
    });
    return new Texture(bitmap, 'Veneer grain');
  } catch {
    return null;
  }
}
