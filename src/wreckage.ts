import * as T from "three";
import { fractureAttributes } from "./fracture";
import type { model } from "./fleet";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";

type Part = ReturnType<typeof model>[number];
const surface = (q: Part) => ["wing", "stabilizer", "fin"].includes(q.kind);

function fractureVertices(q: Part, geometry: T.BufferGeometry) {
  const attributes = fractureAttributes.filter(
    (_, end) => q.fractureNeighbors[end] >= 0,
  );
  const data = attributes.map((): number[] => []);
  return {
    read: (i: number) =>
      attributes.map((name) => {
        const attribute = geometry.getAttribute(name);
        return new T.Vector4(
          attribute.getX(i),
          attribute.getY(i),
          attribute.getZ(i),
          attribute.getW(i),
        );
      }),
    emit: (weights: T.Vector4[]) =>
      weights.forEach((weight, i) => weight.toArray(data[i], data[i].length)),
    write: (result: T.BufferGeometry) =>
      attributes.forEach((name, i) =>
        result.setAttribute(name, new T.Float32BufferAttribute(data[i], 4)),
      ),
  };
}

// Split the painted triangles at a crooked crease. Both sides remain on
// one rigid body, with a recessed strip of exposed metal between them.
export function buckle(q: Part, damage: number) {
  const span = surface(q) ? (q.kind === "fin" ? 1 : 0) : 2;
  const depth = span === 1 ? 0 : 1;
  const width = q.size.getComponent(span);
  const { position, color, normal, surfaceFinish } = q.intact.attributes;
  const fracture = fractureVertices(q, q.intact);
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
      fracture: fracture.read(i),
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
          fracture: a.fracture.map((weight, j) =>
            weight.clone().lerp(b.fracture[j], t),
          ),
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
      for (const { p, n, c, d, finish, fracture: weights } of [
        poly[0],
        poly[j - 1],
        poly[j],
      ]) {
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
        // Carry the crease shear through the displaced lip.
        fracture.emit(
          weights.map((weight) => {
            const transformed = weight.clone();
            const along = weight.getComponent(span);
            transformed.setComponent(
              depth,
              weight.getComponent(depth) +
                angle * (Math.max(0, d + along - lip) - Math.max(0, d - lip)),
            );
            return transformed;
          }),
        );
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
  fracture.write(g);
  if (q.skin !== q.intact) q.skin.dispose();
  q.mesh.geometry = q.skin = g;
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

// Cut small polygonal patches out of the buckled skin. Each returned patch
// supplies the position, surface normal and paint for a departing chip.
export function tear(
  q: Part,
  damage: number,
  rand: () => number,
  bellyRadius = 0,
  strike?: {
    pos: T.Vector3;
    normal: T.Vector3;
    radius: number;
    panel?: number[];
    blast?: boolean;
  },
) {
  const geometry = q.mesh.geometry;
  const sampler = new MeshSurfaceSampler(q.mesh).build();
  Object.assign(sampler, { randomFunction: rand });
  const holes: {
    pos: T.Vector3;
    normal: T.Vector3;
    color: T.Color;
    radius: number;
    planes: T.Plane[];
  }[] = [];
  const scale = Math.max(
    0.12,
    Math.min(q.radius * 0.28, Math.max(q.size.x, q.size.y, q.size.z) * 0.055),
  );
  for (
    let i = 0;
    i < (bellyRadius || strike ? 1 : 4 + Math.floor(damage * 4));
    i++
  ) {
    const pos = new T.Vector3(),
      normal = new T.Vector3(),
      color = new T.Color();
    // Sample actual remaining skin so successive cuts follow the airframe contour.
    let attempts = 0;
    if (strike) {
      pos.copy(strike.pos);
      normal.copy(strike.normal);
      color.set(0xc6d2da);
    } else
      do {
        sampler.sample(pos, normal, color);
        if (++attempts > 120) return [];
      } while (
        bellyRadius &&
        (pos.y > -q.radius * (bellyRadius > q.radius * 0.5 ? 0.46 : 0.69) ||
          normal.y > -0.35)
      );
    normal.normalize();
    const u = new T.Vector3()
      .crossVectors(
        normal,
        Math.abs(normal.y) < 0.9
          ? new T.Vector3(0, 1, 0)
          : new T.Vector3(1, 0, 0),
      )
      .normalize();
    const v = new T.Vector3().crossVectors(normal, u).normalize();
    const radius =
      strike?.radius || bellyRadius || scale * (0.7 + rand() * 0.7);
    const planes: T.Plane[] = [];
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3;
      const direction = u
        .clone()
        .multiplyScalar(Math.cos(a))
        .addScaledVector(v, Math.sin(a));
      planes.push(new T.Plane(direction, radius - direction.dot(pos)));
    }
    // Cut through both skins of thin plates, but keep hull damage local.
    const depth =
      surface(q) && !strike?.panel
        ? q.size.length()
        : radius * (strike || bellyRadius ? 0.6 : 0.24);
    planes.push(new T.Plane(normal, depth - normal.dot(pos)));
    planes.push(new T.Plane(normal.clone().negate(), depth + normal.dot(pos)));
    holes.push({ pos, normal, color, radius, planes });
    // Narrow, tapering splits running out from the corners of the puncture.
    if (strike)
      for (let j = 0; j < 6; j++) {
        const a = ((j + 0.5) * Math.PI) / 3;
        const along = u
          .clone()
          .multiplyScalar(Math.cos(a))
          .addScaledVector(v, Math.sin(a));
        const across = normal.clone().cross(along);
        const end =
          radius * (strike.blast ? 1.6 + rand() * 0.55 : 1.27 + rand() * 0.36);
        const tip = pos.clone().addScaledVector(along, end);
        const sides = [-1, 1].map((sign) =>
          new T.Plane().setFromNormalAndCoplanarPoint(
            across
              .clone()
              .multiplyScalar(sign)
              .addScaledVector(along, strike.blast ? -0.14 : -0.095)
              .normalize(),
            tip,
          ),
        );
        holes.push({
          pos: pos.clone().addScaledVector(along, radius),
          normal,
          color,
          radius: radius * 0.15,
          planes: [
            ...sides,
            new T.Plane().setFromNormalAndCoplanarPoint(along, pos),
            ...planes.slice(-2),
          ],
        });
      }
  }
  type Vertex = {
    p: T.Vector3;
    n: T.Vector3;
    c: T.Vector3;
    f: T.Vector2;
    fracture: T.Vector4[];
  };
  const fracture = fractureVertices(q, geometry);
  const attrs = geometry.attributes;
  const read = (i: number): Vertex => ({
    fracture: fracture.read(i),
    p: new T.Vector3().fromBufferAttribute(attrs.position, i),
    n: new T.Vector3().fromBufferAttribute(attrs.normal, i),
    c: new T.Vector3().fromBufferAttribute(attrs.color, i),
    f: new T.Vector2(attrs.surfaceFinish.getX(i), attrs.surfaceFinish.getY(i)),
  });
  const split = (poly: Vertex[], plane: T.Plane, inside: boolean) => {
    const out: Vertex[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length];
      const da = plane.distanceToPoint(a.p) * (inside ? 1 : -1),
        db = plane.distanceToPoint(b.p) * (inside ? 1 : -1);
      if (da >= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        out.push({
          fracture: a.fracture.map((weight, j) =>
            weight.clone().lerp(b.fracture[j], t),
          ),
          p: a.p.clone().lerp(b.p, t),
          n: a.n.clone().lerp(b.n, t).normalize(),
          c: a.c.clone().lerp(b.c, t),
          f: a.f.clone().lerp(b.f, t),
        });
      }
    }
    return out;
  };
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    finishes: number[] = [];
  // Curl the clipped edges into uneven metal lips. Use position-based noise
  // so duplicated vertices on adjacent triangles stay welded.
  function curl(x: Vertex) {
    if (!strike) return;
    const delta = x.p.clone().sub(strike.pos);
    const depth = delta.dot(strike.normal);
    const radius = strike.radius;
    if (Math.abs(depth) > radius * 0.6) return;
    const distance = delta.projectOnPlane(strike.normal).length() / radius;
    const weight = T.MathUtils.clamp((1.31 - distance) * 4, 0, 1);
    if (!weight) return;
    const phase = (delta.x * 15 + delta.y * 8 + delta.z * 17) / radius;
    const fold = Math.sin(phase) * Math.cos(phase * 0.47);
    x.p
      .addScaledVector(strike.normal, weight * radius * (0.045 + 0.105 * fold))
      .addScaledVector(delta, weight * 0.085 * Math.sin(phase * 1.6));
    x.c.multiplyScalar(1 - weight * (0.6 + 0.23 * fold));
    x.f.set(0.65, 0.31);
  }
  const emit = (poly: Vertex[]) => {
    for (let i = 2; i < poly.length; i++)
      for (const x of [poly[0], poly[i - 1], poly[i]]) {
        if (strike) {
          const copy = { ...x, p: x.p.clone(), c: x.c.clone(), f: x.f.clone() };
          curl(copy);
          positions.push(...copy.p.toArray());
          colors.push(...copy.c.toArray());
          finishes.push(...copy.f.toArray());
        } else {
          positions.push(...x.p.toArray());
          colors.push(...x.c.toArray());
          finishes.push(...x.f.toArray());
        }
        fracture.emit(x.fracture);
        normals.push(...x.n.toArray());
      }
  };
  const index = geometry.index;
  for (let i = 0; i < (index?.count ?? attrs.position.count); i += 3) {
    let remaining: Vertex[][] = [
      [0, 1, 2].map((j) => read(index ? index.getX(i + j) : i + j)),
    ];
    for (const hole of holes) {
      const next: Vertex[][] = [];
      for (const polygon of remaining) {
        // A polygon outside any cutting plane cannot intersect the hole.
        // Preserve the original triangle instead of subdividing untouched skin.
        if (hole.planes.some((plane) =>
          polygon.every((v) => plane.distanceToPoint(v.p) < 0),
        )) {
          next.push(polygon);
          continue;
        }
        let inside = polygon;
        for (const plane of hole.planes) {
          if (inside.length < 3) break;
          const outside = split(inside, plane, false);
          if (outside.length >= 3) next.push(outside);
          inside = split(inside, plane, true);
        }
        // Retain the actual clipped triangles for a flap on the surviving seam.
        if (strike?.panel && hole === holes[0])
          for (let j = 2; j < inside.length; j++)
            for (const vertex of [inside[0], inside[j - 1], inside[j]])
              strike.panel.push(vertex.p.x, vertex.p.y, vertex.p.z);
      }
      remaining = next;
    }
    remaining.forEach(emit);
  }
  const result = new T.BufferGeometry();
  result.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  result.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  result.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  result.setAttribute(
    "surfaceFinish",
    new T.Float32BufferAttribute(finishes, 2),
  );
  fracture.write(result);
  if (geometry !== q.intact) geometry.dispose();
  q.mesh.geometry = q.skin = result;
  return holes;
}
