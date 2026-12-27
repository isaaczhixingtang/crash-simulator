import * as T from "three";

type Polygon = T.Vector2[];
type CollisionFace = { triangle: T.Triangle; bounds: T.Box3 };
const epsilon = 1e-6;

function clip(polygon: Polygon, a: T.Vector2, b: T.Vector2, side = 1) {
  const result: Polygon = [];
  for (const [index, start] of polygon.entries()) {
    const end = polygon[(index + 1) % polygon.length];
    const d1 =
      side * ((b.x - a.x) * (start.y - a.y) - (b.y - a.y) * (start.x - a.x));
    const d2 =
      side * ((b.x - a.x) * (end.y - a.y) - (b.y - a.y) * (end.x - a.x));
    if (d1 >= 0) result.push(start);
    if ((d1 < 0 && d2 > 0) || (d1 > 0 && d2 < 0))
      result.push(start.clone().lerp(end, d1 / (d1 - d2)));
  }
  return result;
}

const area = (polygon: Polygon) => Math.abs(T.ShapeUtils.area(polygon));

export class VillageFracture {
  readonly origin: T.Vector3;
  readonly u: T.Vector3;
  readonly v: T.Vector3;
  readonly normal: T.Vector3;
  readonly thickness: number;
  readonly initialArea: number;
  remainingArea: number;
  readonly faces: CollisionFace[] = [];
  private pieces: Polygon[];

  constructor(
    origin: T.Vector3,
    u: T.Vector3,
    v: T.Vector3,
    normal: T.Vector3,
    thickness: number,
    corners: T.Vector3[],
  ) {
    this.origin = origin;
    this.u = u;
    this.v = v;
    this.normal = normal;
    this.thickness = thickness;
    this.pieces = [corners.map((corner) => this.project(corner))];
    this.initialArea = this.remainingArea = area(this.pieces[0]);
  }

  private project(point: T.Vector3) {
    const local = point.clone().sub(this.origin);
    return new T.Vector2(local.dot(this.u), local.dot(this.v));
  }

  covers(point: T.Vector3) {
    const local = this.project(point);
    return this.pieces.some((polygon) =>
      polygon.every((a, index) => {
        const b = polygon[(index + 1) % polygon.length];
        return (
          (b.x - a.x) * (local.y - a.y) - (b.y - a.y) * (local.x - a.x) >=
          -epsilon
        );
      }),
    );
  }

  cut(point: T.Vector3, radius: number, direction: T.Vector3, seed: number) {
    const center = this.project(point);
    const angle = Math.atan2(direction.dot(this.v), direction.dot(this.u));
    // An oblique strike drags the break along the surface. The perimeter
    // alternates between chips and deeper breaks without a regular polygon rim.
    const stretch =
      1 +
      Math.min(
        0.35,
        Math.hypot(direction.dot(this.u), direction.dot(this.v)) * 0.35,
      );
    const ring = Array.from({ length: 14 }, (_, index) => {
      const variation = Math.sin(seed * 7.13 + index * 52.91) * 0.15;
      const theta = (index * Math.PI * 2) / 14;
      const reach = radius * (1 + variation + (index % 2 ? -0.15 : 0.12));
      return new T.Vector2(
        Math.cos(theta) * reach * stretch,
        Math.sin(theta) * reach,
      )
        .rotateAround(new T.Vector2(), angle)
        .add(center);
    });
    const bounds = new T.Box2().setFromPoints(ring);
    const pieces: Polygon[] = [];
    for (const polygon of this.pieces) {
      if (!bounds.intersectsBox(new T.Box2().setFromPoints(polygon))) {
        pieces.push(polygon);
        continue;
      }
      // Within each radial sector, keep the portion outside its single cut
      // edge. The sectors are disjoint and also work for concave hole outlines.
      for (const [index, a] of ring.entries()) {
        const b = ring[(index + 1) % ring.length];
        const wedge = clip(clip(polygon, center, a), center, b, -1);
        const remainder = clip(wedge, a, b, -1);
        if (remainder.length >= 3 && area(remainder) > epsilon)
          pieces.push(remainder);
      }
    }
    const remaining = pieces.reduce(
      (total, polygon) => total + area(polygon),
      0,
    );
    if (this.remainingArea - remaining < 0.025) return false;
    this.pieces = pieces;
    this.remainingArea = remaining;
    return true;
  }

  mesh(color: number, masonry: boolean) {
    this.faces.length = 0;
    const vertices: number[] = [];
    const colors: number[] = [];
    const outer = new T.Color(color);
    const inside = outer.clone().multiplyScalar(0.69);
    const material = masonry ? new T.Color(0x976954) : new T.Color(0x94734f);
    const world = (vertex: T.Vector2, depth: number) =>
      this.origin
        .clone()
        .addScaledVector(this.u, vertex.x)
        .addScaledVector(this.v, vertex.y)
        .addScaledVector(this.normal, -depth);
    const triangle = (
      a: T.Vector3,
      b: T.Vector3,
      c: T.Vector3,
      tint: T.Color,
      solid = true,
    ) => {
      vertices.push(...a.toArray(), ...b.toArray(), ...c.toArray());
      for (let index = 0; index < 3; index++)
        colors.push(tint.r, tint.g, tint.b);
      if (solid)
        this.faces.push({
          triangle: new T.Triangle(a, b, c),
          bounds: new T.Box3().setFromPoints([a, b, c]),
        });
    };
    for (const polygon of this.pieces) {
      const front = polygon.map((vertex) => world(vertex, 0));
      const back = polygon.map((vertex) => world(vertex, this.thickness));
      for (let index = 1; index < polygon.length - 1; index++) {
        triangle(front[0], front[index], front[index + 1], outer);
        triangle(back[0], back[index + 1], back[index], inside);
      }
      for (const [index, a] of polygon.entries()) {
        const next = (index + 1) % polygon.length;
        const b = polygon[next];
        if (a.distanceToSquared(b) < epsilon) continue;
        const tint = material
          .clone()
          .multiplyScalar(0.86 + 0.14 * Math.sin(a.x * 4.1 + b.y * 3.2));
        triangle(front[next], front[index], back[index], tint);
        triangle(front[next], back[index], back[next], tint);
        // A thin finish layer stays visible above the exposed brick or timber.
        const lip = this.thickness * (masonry ? 0.14 : 0.28);
        const edge = back[index].clone().lerp(front[index], 0.997);
        const end = back[next].clone().lerp(front[next], 0.997);
        const inner = world(a, lip);
        const innerEnd = world(b, lip);
        const offset = new T.Vector3()
          .subVectors(front[next], front[index])
          .cross(this.normal)
          .normalize()
          .multiplyScalar(0.003);
        for (const point of [edge, end, inner, innerEnd]) point.add(offset);
        triangle(end, edge, inner, outer, false);
        triangle(end, inner, innerEnd, outer, false);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(vertices, 3),
    );
    geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        side: T.DoubleSide,
      }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
