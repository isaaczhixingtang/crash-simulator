import * as T from "three";
import { height } from "./world";

// Return the vertical correction needed for the lowest visible vertex to
// touch the terrain. Sampling at each vertex also accounts for slopes and
// off-centre or deformed geometry.
export function groundCorrection(
  map: number,
  geometry: T.BufferGeometry,
  position: T.Vector3,
  rotation: T.Quaternion,
  scale = new T.Vector3(1, 1, 1),
  stride = 1,
) {
  const vertices = geometry.attributes.position;
  const point = new T.Vector3();
  let correction = -Infinity;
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
