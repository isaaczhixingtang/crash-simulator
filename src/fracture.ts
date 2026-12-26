import * as T from "three";

export const fractureAttributes = ["fractureStart", "fractureEnd"] as const;

// Each periodic profile combines large torn tabs with smaller, irregular teeth.
// Use the same phase on both sides of a joint.
export function fractureProfile(angle: number, phase: number) {
  return (
    0.5 +
    0.22 * Math.sin(5 * angle + phase) +
    0.13 * Math.sin(9 * angle - phase * 2) +
    0.1 * Math.cos(17 * angle + phase) +
    0.05 * Math.sin(23 * angle - phase)
  );
}

export function markFracture(
  geometry: T.BufferGeometry,
  end: number,
  columns: number,
  rows: number,
  sample: (u: number, v: number) => T.Vector4,
) {
  const weights = new Float32Array((columns + 1) * (rows + 1) * 4);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++)
      sample(i / columns, j / rows).toArray(
        weights,
        (j * (columns + 1) + i) * 4,
      );
  geometry.setAttribute(
    fractureAttributes[end],
    new T.BufferAttribute(weights, 4),
  );
}

// Apply the torn lips to the current skin, including vertices interpolated
// by buckling and chipping. The intact geometry stays available for restarts.
export function fractureGeometry(skin: T.BufferGeometry, mask: number) {
  if (!mask) return skin;
  const geometry = skin.clone();
  const { position, color, surfaceFinish } = geometry.attributes;
  const changed = new Uint8Array(position.count);
  const point = new T.Vector3();
  for (const [end, name] of fractureAttributes.entries()) {
    if (!(mask & (1 << end))) continue;
    const weights = skin.getAttribute(name);
    for (let i = 0; i < position.count; i++) {
      const x = weights.getX(i),
        y = weights.getY(i),
        z = weights.getZ(i);
      const lining = weights.getW(i);
      if (!(x || y || z || lining)) continue;
      changed[i] = 1;
      point.fromBufferAttribute(position, i);
      position.setXYZ(i, point.x + x, point.y + y, point.z + z);
      if (lining) {
        color.setXYZ(i, lining * 0.83, lining * 0.93, lining);
        surfaceFinish.setXY(i, 0.72, 0.12);
      }
    }
  }
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal");
  for (let i = 0; i < normals.count; i++) {
    if (changed[i]) continue;
    point.fromBufferAttribute(skin.getAttribute("normal"), i);
    normals.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.boundingBox = null;
  geometry.boundingSphere = null;
  return geometry;
}
