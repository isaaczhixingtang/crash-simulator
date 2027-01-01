import * as T from "three";
import type { model } from "./fleet";

type Part = ReturnType<typeof model>[number];
const V = T.Vector3;

// A short line of spheres follows the long axis without treating a whole
// swept wing as solid out to the corners of its bounding box.
function proxy(part: Part) {
  const center = part.intact.boundingBox!.getCenter(new V());
  const { x, y, z } = part.size;
  const length = Math.max(x, y, z);
  const axis =
    length === x
      ? new V(1, 0, 0)
      : length === y
        ? new V(0, 1, 0)
        : new V(0, 0, 1);
  const radius = Math.min(
    length * 0.45,
    Math.max(Math.min(x, y, z) * 0.48, length * 0.105),
  );
  const offset = length * 0.5 - radius;
  const local = [-1, 0, 1].map((t) =>
    center.clone().addScaledVector(axis, offset * t),
  );
  const points = local.map((p) => p.clone());
  return { local, points, radius, mass: Math.max(0.1, x * y * z) };
}

export class WreckContacts {
  private shapes = new WeakMap<Part, ReturnType<typeof proxy>>();
  private active: Part[] = [];

  begin() {
    this.active.length = 0;
  }
  add(part: Part) {
    if (this.active.length >= 16 || part.kind === "gear") return;
    let shape = this.shapes.get(part);
    if (!shape) {
      shape = proxy(part);
      this.shapes.set(part, shape);
    }
    const { quaternion, position } = part.mesh;
    for (let i = 0; i < 3; i++)
      shape.points[i]
        .copy(shape.local[i])
        .applyQuaternion(quaternion)
        .add(position);
    this.active.push(part);
  }

  solve(
    hit: (
      part: Part,
      point: T.Vector3,
      normal: T.Vector3,
      speed: number,
    ) => void,
  ) {
    const normal = new V(),
      relative = new V();
    let contacts = 0;
    for (const [i, a] of this.active.entries()) {
      const A = this.shapes.get(a)!;
      for (let j = 0; j < i; j++) {
        const b = this.active[j],
          B = this.shapes.get(b)!;
        if (
          !a.mesh.visible ||
          !b.mesh.visible ||
          relative.subVectors(a.vel, b.vel).lengthSq() < 1
        )
          continue;
        const radius = A.radius + B.radius;
        if (
          A.points[1].distanceToSquared(B.points[1]) >
          (radius +
            A.local[0].distanceTo(A.local[1]) +
            B.local[0].distanceTo(B.local[1])) **
            2
        )
          continue;
        let best = radius * radius,
          point: T.Vector3 | undefined;
        for (const p of A.points)
          for (const q of B.points) {
            const d = p.distanceToSquared(q);
            if (d >= best || d < 1e-8) continue;
            best = d;
            normal.subVectors(p, q).normalize();
            point = p;
          }
        if (!point) continue;
        const closing = -relative.dot(normal);
        if (closing < 0.5) continue;
        const contact = point.clone().addScaledVector(normal, -A.radius);
        const impulse = (closing * 1.16) / (1 / A.mass + 1 / B.mass);
        const apply = (part: Part, mass: number) => {
          const delta = impulse / mass;
          part.vel.addScaledVector(normal, delta);
          part.spin.add(
            contact
              .clone()
              .sub(part.mesh.position)
              .cross(normal)
              .applyQuaternion(part.mesh.quaternion.clone().invert())
              .multiplyScalar((4 * delta) / part.size.lengthSq())
              .clampLength(0, 2.5),
          );
          if (delta > 5) hit(part, contact, normal, delta);
        };
        apply(a, A.mass);
        normal.negate();
        apply(b, B.mass);
        if (++contacts >= 6) return;
      }
    }
  }
}
