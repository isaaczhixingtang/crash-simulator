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
  // Airport, city and sandbox have a constant terrain height of zero.
  // Keep the Y component of Vector3.applyQuaternion in the same arithmetic
  // order so even grazing contacts and deterministic replays stay identical.
  if (map === 0 || map === 1 || map === 4) {
    const { x, y, z, w } = rotation;
    for (let i = 0; i < vertices.count; i += stride) {
      const vx = vertices.getX(i) * scale.x;
      const vy = vertices.getY(i) * scale.y;
      const vz = vertices.getZ(i) * scale.z;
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
