import * as T from "three";
import type { VillageFracture } from "./village-fracture";

export type ContactSurface = {
  shape?: T.Box3 | T.Triangle;
  fracture?: VillageFracture;
  broken: boolean;
};

export type SurfaceContact<Panel extends ContactSurface> = {
  part: Panel;
  fraction: number;
  point: T.Vector3;
  normal: T.Vector3;
  load: number;
  closing: number;
  direction: T.Vector3;
};

const closest = new T.Vector3();
const point = new T.Vector3();
const delta = new T.Vector3();
const normal = new T.Vector3();

// Advance by the distance to the supporting plane of the convex surface.
// This finds face and edge contacts without inflating the corners of the roof.
export function structureContact<Panel extends ContactSurface>(
  structure: { panels: readonly Panel[] },
  from: T.Vector3,
  to: T.Vector3,
  radius: number,
  velocity: T.Vector3,
  handled?: ReadonlySet<ContactSurface>,
) {
  delta.subVectors(to, from);
  let hit: SurfaceContact<Panel> | undefined;
  let path: T.Box3 | undefined;
  for (const part of structure.panels) {
    if (part.broken || handled?.has(part)) continue;
    if (part.fracture) {
      path ??= new T.Box3().setFromPoints([from, to]).expandByScalar(radius);
      for (const face of part.fracture.faces) {
        if (path.intersectsBox(face.bounds)) sweep(part, face.triangle);
      }
    } else if (part.shape) sweep(part, part.shape);
  }
  return hit;

  function sweep(part: Panel, shape: T.Box3 | T.Triangle) {
    let fraction = 0;
    for (let iteration = 0; iteration < 18; iteration++) {
      if (fraction > (hit?.fraction ?? 1)) break;
      point.copy(from).addScaledVector(delta, fraction);
      if (shape instanceof T.Box3) shape.clampPoint(point, closest);
      else shape.closestPointToPoint(point, closest);
      normal.subVectors(point, closest);
      const distance = normal.length();
      if (distance < 1e-7) {
        if (shape instanceof T.Triangle) {
          shape.getNormal(normal);
          if (normal.dot(delta) > 0) normal.negate();
        } else {
          // A part starting inside a wall still needs a surface normal.
          const { min, max } = shape;
          const depths = [
            point.x - min.x,
            max.x - point.x,
            point.y - min.y,
            max.y - point.y,
            point.z - min.z,
            max.z - point.z,
          ];
          const side = depths.indexOf(Math.min(...depths));
          normal
            .setScalar(0)
            .setComponent(Math.floor(side / 2), side % 2 ? 1 : -1);
        }
      } else normal.divideScalar(distance);
      if (distance <= radius + 0.0001) {
        const closing = Math.max(0, -velocity.dot(normal));
        if (
          closing > 0 &&
          (!hit || fraction < hit.fraction || closing > hit.closing)
        ) {
          const horizontal = Math.hypot(velocity.x, velocity.z);
          const descent = Math.max(0, -velocity.y);
          const face = horizontal
            ? Math.max(
                0,
                -(velocity.x * normal.x + velocity.z * normal.z) / horizontal,
              )
            : 0;
          const roof = descent ? Math.max(0, normal.y) : 0;
          // Side strikes transfer mostly forward motion. Downward motion
          // couples most strongly into the roof and can also load a struck wall.
          const load =
            0.9 * horizontal * Math.max(face, roof * 0.35) +
            1.85 * descent * Math.max(roof, face * 0.55);
          hit = {
            part,
            fraction,
            point: closest.clone(),
            normal: normal.clone(),
            load,
            closing,
            direction: velocity.clone().normalize(),
          };
        }
        break;
      }
      const approach = -delta.dot(normal);
      if (approach <= 0) break;
      fraction += (distance - radius) / approach;
    }
  }
}
