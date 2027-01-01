import * as T from "three";
import { V, type model, type Plane } from "./fleet";
import { dispose } from "./dispose";
import { cabinSection, layout } from "./interior";
import { batches, figure, stations, type Shape } from "./occupants";
import type { Reactions } from "./reactions";
import { floodSurface } from "./water";
import { Ragdoll } from "./ragdoll";
type Part = ReturnType<typeof model>[number];
type Person = {
  id: number;
  part: Part;
  seat: T.Vector3;
  pos: T.Vector3;
  velocity: T.Vector3;
  pilot: boolean;
  released: boolean;
  outside: boolean;
  width: number;
  body?: Ragdoll;
};

function seats(h: Person, cloth: number) {
  const w = h.width;
  const pieces: Shape[] = [];
  function box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: number,
  ) {
    pieces.push({
      bone: -1,
      color,
      matrix: new T.Matrix4()
        .makeScale(width, height, depth)
        .setPosition(x, y, z),
    });
  }
  box(0, -0.37, 0, w * 0.7, 0.4, 0.34, 0x171c21);
  box(0, -0.15, 0, w * 0.94, 0.15, 0.49, cloth);
  box(0, 0.19, 0.18, w * 0.96, 0.72, 0.13, cloth);
  box(
    0,
    h.pilot ? 0.62 : 0.46,
    0.21,
    w * 0.76,
    0.24,
    0.15,
    h.pilot ? 0x33383d : cloth,
  );
  for (const sign of [-1, 1])
    box(sign * w * 0.46, 0.04, 0, 0.046, 0.055, 0.42, 0x171c21);
  return pieces;
}

function chairMesh(shapes: Shape[]) {
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial(),
    shapes.length,
  );
  shapes.forEach((shape, i) => {
    mesh.setMatrixAt(i, shape.matrix);
    mesh.setColorAt(i, new T.Color(shape.color));
  });
  return mesh;
}

export class Cabin {
  root = new T.Group();
  attached = new T.Group();
  people: Person[] = [];
  missing = new Set<number>();
  private scale: number;
  private cloth: number;
  private groups = new Map<Part, T.Group>();
  private loose: {
    mesh: T.InstancedMesh;
    shapes: Shape[];
    body: Ragdoll;
    chair: boolean;
  }[] = [];
  constructor(p: Plane, parts: Part[]) {
    const d = layout(p);
    this.scale = d.scale;
    this.cloth = d.cloth;
    this.root.add(this.attached);
    stations(d).forEach(({ x, z, pilot, w, id, elevation }) => {
      const along = (z * d.scale) / p.l - d.station;
      const part = parts[cabinSection(along)];
      // The walkable set has straight walls at cockpit height. Place passenger
      // rows below that line so the window seats fit the curved exterior skin.
      const y = d.floor + 0.6 * d.scale;
      const seat = new V(
        x * d.scale,
        d.other
          ? (elevation + (p.id === 2 ? 0.78 : -1.38)) * d.scale
          : z === 0
            ? y
            : Math.min(y, 0.44 * p.r - 0.82 * d.scale),
        along * p.l,
      ).sub(part.home);
      this.people.push({
        id,
        part,
        seat,
        pos: seat.clone(),
        velocity: new V(),
        pilot,
        width: w,
        released: false,
        outside: false,
      });
    });
  }
  expose(part: Part) {
    if (!this.groups.has(part) && this.people.some((h) => h.part === part))
      this.rebuild(part);
  }
  // Only expose the attached rows when there is an opening in their shell.
  private rebuild(part: Part) {
    const old = this.groups.get(part);
    if (old) {
      old.removeFromParent();
      dispose(old);
    }
    const group = new T.Group();
    this.groups.set(part, group);
    this.attached.add(group);
    for (const chair of [false, true]) {
      const shapes = this.people
        .filter((h) => h.part === part && !h.released)
        .flatMap((h) => {
          const transform = new T.Matrix4()
            .makeScale(this.scale, this.scale, this.scale)
            .setPosition(h.seat);
          const pieces = chair
            ? seats(h, this.cloth)
            : figure(h.id, h.pilot, h.width, false);
          for (const shape of pieces) shape.matrix.premultiply(transform);
          return pieces;
        });
      if (!shapes.length) continue;
      if (chair) group.add(chairMesh(shapes));
      else for (const { mesh } of batches(shapes, false)) group.add(mesh);
    }
  }
  private release(h: Person, v: T.Vector3, dt: number) {
    const part = h.part;
    const offset = h.seat.clone().applyQuaternion(part.mesh.quaternion);
    h.pos.copy(offset).add(part.mesh.position);
    h.velocity.copy(v).add(part.spin.clone().cross(offset));
    h.outside = h.released = true;
    this.missing.add(h.id);
    h.body = new Ragdoll(
      h.pos,
      part.mesh.quaternion,
      h.velocity,
      this.scale,
      h.id,
      dt,
    );
    for (const chair of [true, false]) {
      const shapes = chair
        ? seats(h, this.cloth)
        : figure(h.id, h.pilot, h.width, true);
      for (const { mesh, shapes: parts } of chair
        ? [{ mesh: chairMesh(shapes), shapes }]
        : batches(shapes, true)) {
        mesh.frustumCulled = false;
        this.loose.push({ mesh, shapes: parts, body: h.body, chair });
        this.root.add(mesh);
      }
    }
  }
  // Station zero is the captain. A breakup or puncture may already have
  // released that same occupant earlier in this physics step.
  releasePlayer(velocity: T.Vector3, dt: number) {
    const h = this.people[0];
    if (h.released) return;
    const kick = new V(-7, 2, -3).applyQuaternion(h.part.mesh.quaternion);
    this.release(h, kick.add(velocity), dt);
    if (this.groups.has(h.part)) this.rebuild(h.part);
  }
  private get remaining() {
    return 24 - this.missing.size - Number(!this.people[0].released);
  }
  breakup(
    part: Part,
    velocity: T.Vector3,
    normal: T.Vector3,
    power: number,
    dt: number,
  ) {
    const rows = this.people.filter((h) => h.part === part && !h.released);
    // Sample across the section instead of spending the whole budget on one row.
    const count = Math.min(rows.length, 12, this.remaining);
    for (let i = 0; i < count; i++) {
      const h = rows[Math.floor((i * rows.length) / count)];
      const kick = new V(
        Math.sin(h.id * 13 + 1),
        0.5 + Math.cos(h.id * 7) * 0.4,
        Math.cos(h.id * 5),
      ).multiplyScalar(Math.min(13, power * 0.2));
      const closing = Math.max(0, -velocity.dot(normal));
      const v = velocity
        .clone()
        .addScaledVector(normal, closing * 1.14)
        .multiplyScalar(1 / (1 + closing * 0.024))
        .add(kick);
      this.release(h, v, dt);
    }
  }
  impulse(
    part: Part,
    point: T.Vector3,
    normal: T.Vector3,
    radius: number,
    power: number,
  ) {
    part.mesh.updateMatrixWorld();
    let released = 0;
    for (const h of this.people) {
      if (h.released) continue;
      const distance = h.seat
        .clone()
        .add(h.part.home)
        .sub(part.home)
        .distanceTo(point);
      h.velocity.copy(normal).multiplyScalar((power * 0.07) / (1 + distance));
      if (
        h.part !== part ||
        radius <= 0 ||
        distance > radius * 1.72 ||
        released >= Math.ceil(power / 14) ||
        this.remaining <= 0
      )
        continue;
      const lateral = h.seat.clone().sub(point).projectOnPlane(normal);
      if (lateral.length() > radius * 0.92 || lateral.length() < radius * 0.32)
        continue;
      const exit = point
        .clone()
        .addScaledVector(normal, 0.45)
        .addScaledVector(lateral.normalize(), radius * 0.76);
      const path = h.seat.clone().sub(exit);
      const ray = new T.Raycaster(
        part.mesh.localToWorld(exit.clone()),
        path.clone().normalize().applyQuaternion(part.mesh.quaternion),
        0,
        path.length(),
      );
      if (ray.intersectObject(part.mesh, false).length) continue;
      released++;
      h.released = true;
      this.missing.add(h.id);
      h.velocity
        .copy(path)
        .multiplyScalar(-6)
        .applyQuaternion(part.mesh.quaternion);
    }
    if (
      released ||
      (radius > 0 &&
        !this.groups.has(part) &&
        this.people.some((h) => h.part === part))
    )
      this.rebuild(part);
  }
  step(dt: number, velocity: T.Vector3, map: number) {
    for (const h of this.people) {
      if (h.released) {
        if (!h.body)
          this.release(
            h,
            h.velocity.clone().add(h.part.loose ? h.part.vel : velocity),
            dt,
          );
        const body = h.body!;
        if (body.sleeping) continue;
        body.step(dt, map);
        h.velocity.subVectors(body.points[0], h.pos).divideScalar(dt);
        h.pos.copy(body.points[0]);
      } else if (
        h.velocity.lengthSq() > 1e-8 ||
        h.pos.distanceToSquared(h.seat) > 1e-8
      ) {
        h.velocity
          .addScaledVector(h.seat.clone().sub(h.pos), 95 * dt)
          .multiplyScalar(1 - 7 * dt);
        h.pos.addScaledVector(h.velocity, dt);
      }
    }
  }
  checkImmersion(
    reactions: Reactions,
    dt: number,
    flooding: ReadonlyMap<Part, { level: number }>,
    radius: number,
  ) {
    const head = new V();
    for (const h of this.people) {
      const part = h.part;
      if (h.body) {
        reactions.immerse(h.id, -h.body.points[2].y, dt);
        continue;
      }
      const section = flooding.get(part);
      if (!section) continue;
      head
        .set(0, 0.625, -0.032)
        .multiplyScalar(this.scale)
        .add(h.seat)
        .applyQuaternion(part.mesh.quaternion)
        .add(part.mesh.position);
      const surface = floodSurface(
        part.mesh.position.y,
        Math.min(radius, part.radius),
        section.level,
      );
      reactions.immerse(h.id, surface - head.y, dt);
    }
  }
  draw() {
    for (const [part, group] of this.groups) {
      group.visible = part.mesh.visible;
      group.position.copy(part.mesh.position);
      group.quaternion.copy(part.mesh.quaternion);
    }
    const transform = new T.Matrix4(),
      matrix = new T.Matrix4();
    for (const { mesh, shapes, body, chair } of this.loose) {
      if (chair)
        transform.compose(
          body.seatPosition,
          body.seatRotation,
          new V().setScalar(this.scale),
        );
      shapes.forEach(({ bone, matrix: local }, i) =>
        mesh.setMatrixAt(
          i,
          matrix.multiplyMatrices(chair ? transform : body.frames[bone], local),
        ),
      );
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  dispose() {
    this.root.removeFromParent();
    dispose(this.root);
  }
}
