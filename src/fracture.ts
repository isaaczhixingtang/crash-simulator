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
export function fractureGeometry(skin: T.BufferGeometry, mask: number, open = false) {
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
  if (open) {
    const index = geometry.index;
    const kept: number[] = [];
    const start = mask & 1 ? skin.getAttribute(fractureAttributes[0]) : undefined;
    const end = mask & 2 ? skin.getAttribute(fractureAttributes[1]) : undefined;
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const a = index ? index.getX(i) : i;
      const b = index ? index.getX(i + 1) : i + 1;
      const c = index ? index.getX(i + 2) : i + 2;
      // The shell has no lining weight. Remove the torn bulkhead triangles
      // so the flooded cross-section and cabin contents are visible.
      if (start && start.getW(a) && start.getW(b) && start.getW(c)) continue;
      if (end && end.getW(a) && end.getW(b) && end.getW(c)) continue;
      kept.push(a, b, c);
    }
    geometry.setIndex(kept);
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

// Sample each loft at its actual joint. Keep the frame behind the torn lip,
// with interrupted longerons reaching back out toward the matching section.
export function jointFrame(rim: T.Vector3[], inward: T.Vector3, foil: boolean) {
  const center = rim
    .reduce((sum, p) => sum.add(p), new T.Vector3())
    .divideScalar(rim.length);
  const scale = inward.length();
  const width = scale * (foil ? 0.044 : 0.067);
  const ring = rim.map((p) =>
    p
      .clone()
      .lerp(center, foil ? 0.35 : 0.23)
      .addScaledVector(inward, 0.62),
  );
  const bars: [T.Vector3, T.Vector3, number, number][] = [];
  ring.forEach((point, i) => {
    bars.push([point, ring[(i + 1) % ring.length], width, 0x89969b]);
    if (i % 3) return;
    const tip = point
      .clone()
      .addScaledVector(inward, -0.38 - 0.25 * fractureProfile(i, 1));
    bars.push([point, tip, width, 0xb9c3c4]);
    bars.push([
      tip,
      tip.clone().addScaledVector(inward, 0.1),
      width * 1.65,
      0x596263,
    ]);
  });
  for (const i of foil ? [4, 7, 10] : [5, 8]) {
    bars.push([ring[i], ring[24 - i], width * 1.2, 0x718088]);
  }
  const frame = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    bars.length,
  );
  const bar = new T.Object3D();
  bars.forEach(([a, b, w, color], i) => {
    bar.position.copy(a).lerp(b, 0.5);
    bar.quaternion.setFromUnitVectors(
      new T.Vector3(0, 0, 1),
      b.clone().sub(a).normalize(),
    );
    bar.scale.set(w, w, a.distanceTo(b) + w * 0.25);
    bar.updateMatrix();
    frame.setMatrixAt(i, bar.matrix);
    frame.setColorAt(i, new T.Color(color));
  });
  return frame;
}
