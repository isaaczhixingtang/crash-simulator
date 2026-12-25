import * as T from "three";
import type { model } from "./fleet";

type Part = ReturnType<typeof model>[number];
const surface = (q: Part) => ["wing", "stabilizer", "fin"].includes(q.kind);

// Split the painted triangles at a crooked crease. Both sides remain on
// one rigid body, with a recessed strip of exposed metal between them.
export function buckle(q: Part, damage: number) {
  const span = surface(q) ? (q.kind === "fin" ? 1 : 0) : 2;
  const depth = span === 1 ? 0 : 1;
  const width = q.size.getComponent(span);
  const { position, color, normal, surfaceFinish } = q.intact.attributes;
  const positions: number[] = [],
    colors: number[] = [],
    finishes: number[] = [],
    normals: number[] = [];
  const lip = width * (0.012 + damage * 0.018);
  const axis = new T.Vector3().setComponent(3 - span - depth, 1);
  function vertex(i: number) {
    const p = new T.Vector3().fromBufferAttribute(position, i);
    const across = p.dot(axis) / q.size.getComponent(3 - span - depth);
    const d =
      p.getComponent(span) +
      width *
        (0.19 * across + 0.054 * Math.sin(16 * across + p.getComponent(depth)));
    return {
      p,
      d,
      finish: new T.Vector2(surfaceFinish.getX(i), surfaceFinish.getY(i)),
      n: new T.Vector3().fromBufferAttribute(normal, i),
      c: new T.Vector3().fromBufferAttribute(color, i),
    };
  }
  type Vertex = ReturnType<typeof vertex>;
  function clip(poly: Vertex[], edge: number, side: number) {
    const out: Vertex[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length];
      if ((a.d - edge) * side >= 0) out.push(a);
      if ((a.d - edge) * (b.d - edge) < 0) {
        const t = (edge - a.d) / (b.d - a.d);
        out.push({
          d: edge,
          finish: a.finish.clone().lerp(b.finish, t),
          p: a.p.clone().lerp(b.p, t),
          n: a.n.clone().lerp(b.n, t).normalize(),
          c: a.c.clone().lerp(b.c, t),
        });
      }
    }
    return out;
  }
  function emit(poly: Vertex[], torn: boolean) {
    for (let j = 2; j < poly.length; j++) {
      for (const { p, n, c, d, finish } of [poly[0], poly[j - 1], poly[j]]) {
        const angle = (0.13 + damage * 0.25) * (q.side || 1);
        const v = p.clone();
        v.setComponent(
          depth,
          v.getComponent(depth) +
            angle * Math.max(0, d - lip) -
            Math.sign(p.getComponent(depth)) *
              Math.min(q.size.getComponent(depth) * 0.16, lip) *
              Math.max(0, 1 - Math.abs(d) / lip),
        );
        positions.push(v.x, v.y, v.z);
        const dir =
          d > lip
            ? n.clone().applyAxisAngle(axis, span === 0 ? angle : -angle)
            : n;
        normals.push(dir.x, dir.y, dir.z);
        finishes.push(finish.x, finish.y);
        if (torn) colors.push(0.033, 0.041, 0.055);
        else colors.push(c.x, c.y, c.z);
      }
    }
  }
  const index = q.intact.index;
  const vertices = Array.from({ length: position.count }, (_, i) => vertex(i));
  const corner = (i: number) => vertices[index ? index.getX(i) : i];
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const tri = [corner(i), corner(i + 1), corner(i + 2)];
    if (tri.every((v) => v.d > lip) || tri.every((v) => v.d < -lip)) {
      emit(tri, false);
      continue;
    }
    for (const side of [-1, 1]) {
      emit(clip(tri, side * lip, side), false);
      emit(clip(clip(tri, 0, side), side * lip, -side), true);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setAttribute("surfaceFinish", new T.Float32BufferAttribute(finishes, 2));
  q.intact.dispose();
  q.mesh.geometry = g;
  q.mesh.material.color.setScalar(0.83 - 0.28 * damage);
}

// Normal pressure on a plate gives both lift and drag. A fuselage
// section resists crossflow on both transverse axes. Coefficients fold
// air density and typical mass per area into game-scale accelerations.
export function airflow(q: Part, dt: number) {
  const rot = q.mesh.quaternion;
  const local = q.vel.clone().applyQuaternion(rot.clone().invert());
  const speed = local.length();
  const plate = surface(q);
  const flow = plate
    ? new T.Vector3().setComponent(
        q.kind === "fin" ? 0 : 1,
        q.kind === "fin" ? local.x : local.y,
      )
    : new T.Vector3(local.x, local.y, 0);
  const load = speed * flow.length();
  const k = dt * speed * (plate ? 0.018 : 0.005);
  local
    .addScaledVector(flow, -k / (1 + k))
    .multiplyScalar(1 / (1 + dt * speed * 0.00085));
  q.vel.copy(local.applyQuaternion(rot));
  q.spin.multiplyScalar(1 / (1 + dt * speed * (plate ? 0.012 : 0.006)));
  q.cohesion -= dt * Math.max(0, load / (plate ? 9000 : 19000) - 0.65);
}
