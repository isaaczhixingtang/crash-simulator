// Coordinates, horizontal radii and summit height in metres.
const islands = [
  [480, -550, 390, 525, 108],
  [-315, -330, 165, 122, 39],
  [-590, -1050, 490, 380, 138],
  [68, -1110, 86, 64, 19],
  [-104, -670, 52, 72, 16],
  [715, 215, 196, 145, 53],
  [-520, 520, 490, 300, 89],
  [220, 410, 82, 103, 22],
  [1180, -960, 175, 274, 56],
  [480, -1920, 680, 470, 145],
  [-740, -1830, 216, 255, 72],
  [-1380, -355, 175, 280, 62],
  [-1700, 960, 508, 720, 125],
  [1440, 960, 570, 460, 126],
  [180, 1530, 315, 260, 56],
  [-1720, -1750, 510, 440, 120],
  [1980, -1280, 455, 670, 99],
];
const peaks = [
  [680, 100, 390],
  [-890, -920, 470],
  [765, -1740, 430],
  [-1250, 940, 380],
  [1650, 1380, 490],
];

function sample(map: number, x: number, z: number) {
  if (map === 3) {
    const u =
      x + 23 * Math.sin(z * 0.012) + 9 * Math.cos(x * 0.023 + z * 0.019);
    const v =
      z + 26 * Math.cos(x * 0.009) + 8 * Math.sin(z * 0.028 - x * 0.014);
    let h = 0;
    for (const [cx, cz, w, d, top] of islands) {
      const t = 1 - ((u - cx) / w) ** 2 - ((v - cz) / d) ** 2;
      if (t > 0)
        h = Math.max(
          h,
          top *
            t *
            t *
            (0.8 + 0.14 * Math.sin(x * 0.027) + 0.09 * Math.cos(z * 0.024)),
        );
    }
    return h;
  }
  const hills =
    32 +
    14 * Math.sin(x * 0.011 + z * 0.009) +
    10 * Math.cos(z * 0.017 - x * 0.008) +
    6 * Math.sin(x * 0.034 + z * 0.021);
  let ridge = 0;
  for (const [cx, cz, top] of peaks) {
    const t = Math.max(0, 1 - Math.hypot(x - cx, z - cz) / 660);
    ridge = Math.max(ridge, top * t * t);
  }
  return hills + ridge * (1 + 0.08 * Math.cos(x * 0.026 + z * 0.016));
}

export const extent = 3500,
  segments = 350;
const stride = segments + 1,
  spacing = (2 * extent) / segments;
const grids = new Map<number, Float32Array>();
export function terrainHeight(map: number, x: number, z: number) {
  let grid = grids.get(map);
  if (!grid) {
    grid = new Float32Array(stride * stride);
    for (let j = 0; j < grid.length; j++)
      grid[j] = sample(
        map,
        (j % stride) * spacing - extent,
        Math.floor(j / stride) * spacing - extent,
      );
    grids.set(map, grid);
  }
  const u = (x + extent) / spacing,
    v = (z + extent) / spacing;
  if (u < 0 || v < 0 || u > segments || v > segments) return 0;
  // PlaneGeometry splits each cell from lower left to upper right.
  const col = Math.min(segments - 1, Math.floor(u)),
    row = Math.min(segments - 1, Math.floor(v));
  const i = row * stride + col,
    a = u - col,
    b = v - row;
  return a + b <= 1
    ? grid[i] * (1 - a - b) + grid[i + 1] * a + grid[i + stride] * b
    : grid[i + stride + 1] * (a + b - 1) +
        grid[i + 1] * (1 - b) +
        grid[i + stride] * (1 - a);
}
