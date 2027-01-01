import * as T from "three";
import { height } from "./world";

const unitScale = new T.Vector3(1, 1, 1);
const point = new T.Vector3();

// Return the vertical correction needed for the lowest visible vertex to
// touch the terrain. Sampling at each vertex also accounts for slopes and
// off-centre or deformed geometry.
export function groundCorrection(
  map: number,
  geometry: T.BufferGeometry,
  position: T.Vector3,
  rotation: T.Quaternion,
  scale = unitScale,
  stride = 1,
) {
  const vertices = geometry.attributes.position;
  let correction = -Infinity;
  // Airport and city have a constant terrain height of zero.
  // Keep the Y component of Vector3.applyQuaternion in the same arithmetic
  // order so even grazing contacts and deterministic replays stay identical.
  if (
    (map === 0 || map === 1) &&
    vertices instanceof T.BufferAttribute &&
    !vertices.normalized &&
    vertices.itemSize === 3
  ) {
    const { x, y, z, w } = rotation;
    const { array } = vertices;
    const { x: sx, y: sy, z: sz } = scale;
    const step = stride * 3;
    for (let i = 0; i < array.length; i += step) {
      const vx = array[i] * sx;
      const vy = array[i + 1] * sy;
      const vz = array[i + 2] * sz;
      const tx = 2 * (y * vz - z * vy);
      const ty = 2 * (z * vx - x * vz);
      const tz = 2 * (x * vy - y * vx);
      const worldY = vy + w * ty + z * tx - x * tz + position.y;
      correction = Math.max(correction, 0 - worldY);
    }
    return correction;
  }
  for (let i = 0; i < vertices.count; i += stride) {
    point
      .fromBufferAttribute(vertices, i)
      .multiply(scale)
      .applyQuaternion(rotation)
      .add(position);
    correction = Math.max(correction, height(map, point.x, point.z) - point.y);
  }
  return correction;
}

// Collect the near-ground footprint of a part after penetration correction.
export function includeGroundContacts(
  bounds: T.Box2,
  map: number,
  geometry: T.BufferGeometry,
  position: T.Vector3,
  rotation: T.Quaternion,
) {
  const vertices = geometry.attributes.position;
  const flat = map === 0 || map === 1;
  const { x, y, z, w } = rotation;
  const array =
    flat &&
    vertices instanceof T.BufferAttribute &&
    !vertices.normalized &&
    vertices.itemSize === 3
      ? vertices.array
      : undefined;
  for (let i = 0; i < vertices.count; i++) {
    if (array) {
      const vx = array[3 * i],
        vy = array[3 * i + 1],
        vz = array[3 * i + 2];
      const tx = 2 * (y * vz - z * vy);
      const ty = 2 * (z * vx - x * vz);
      const tz = 2 * (x * vy - y * vx);
      if (vy + w * ty + z * tx - x * tz + position.y > 0.07) continue;
    }
    point
      .fromBufferAttribute(vertices, i)
      .applyQuaternion(rotation)
      .add(position);
    if (!array && point.y - (flat ? 0 : height(map, point.x, point.z)) > 0.07)
      continue;
    bounds.min.x = Math.min(bounds.min.x, point.x);
    bounds.max.x = Math.max(bounds.max.x, point.x);
    bounds.min.y = Math.min(bounds.min.y, point.z);
    bounds.max.y = Math.max(bounds.max.y, point.z);
  }
}

// Select an exposed skin vertex, breaking near-ties along the skid path.
export function skinContact(map: number, mesh: T.Mesh, targetZ = 0, band = 0) {
  const { geometry, position, quaternion } = mesh;
  const vertices = geometry.attributes.position;
  const local = new T.Vector3(),
    best = new T.Vector3();
  let gap = Infinity,
    score = Infinity;
  for (let i = 0; i < vertices.count; i++) {
    local.fromBufferAttribute(vertices, i);
    point.copy(local).applyQuaternion(quaternion).add(position);
    const distance =
      map === 0 || map === 1
        ? point.y
        : point.y - height(map, point.x, point.z);
    const rank = distance + band * Math.abs(local.z - targetZ);
    if (rank < score) {
      score = rank;
      gap = distance;
      best.copy(point);
    }
  }
  return { point: best, gap };
}

// The fuselage defines the grid. Tall fins and underslung engines project
// into the outer bands without shifting the cabin's centre line.
export function damageZone(bounds: T.Box3, local: T.Vector3) {
  const { y, z } = bounds.getParameter(local, new T.Vector3());
  return {
    length: z < 1 / 3 ? "front" : z > 2 / 3 ? "rear" : "middle",
    height: y < 1 / 3 ? "bottom" : y > 2 / 3 ? "top" : "middle",
  };
}

export function firstContact<
  T extends { fraction: number; load: number; gap: number; index: number },
>(hits: T[]) {
  // Compare against the earliest crossing, avoiding non-transitive pairwise ties.
  const first = Math.min(...hits.map((h) => h.fraction));
  return hits
    .filter((h) => h.fraction <= first + 0.01)
    .sort((a, b) => b.load - a.load || a.gap - b.gap || a.index - b.index)[0];
}
