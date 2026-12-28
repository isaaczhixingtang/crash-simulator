import * as T from "three";
import { bones, joints } from "./occupants";
import { height } from "./world";

const V = T.Vector3;
const torso = [0, 1, 3, 6, 9, 12];
const links = [
  ...bones,
  ...torso.flatMap((a, i) => torso.slice(i + 1).map((b) => [a, b])),
].map(([a, b]) => ({ a, b, length: joints[a].distanceTo(joints[b]) }));
// Limit neck flexion and prevent elbows and knees folding back through the body.
const limits = [
  [0, 2, 0.565],
  [3, 5, 0.17],
  [9, 11, 0.17],
  [6, 8, 0.28],
  [12, 14, 0.28],
];
const axes = bones.map(([a, b]) =>
  joints[b].clone().sub(joints[a]).normalize(),
);
const up = new V(0, 1, 0);

export class Ragdoll {
  points: T.Vector3[];
  private previous: T.Vector3[];
  frames = bones.map(() => new T.Matrix4());
  grounded = false;
  sleeping = false;
  private quiet = 0;
  private scale: number;
  private rotation: T.Quaternion;
  seatPosition: T.Vector3;
  seatRotation: T.Quaternion;
  seatVelocity: T.Vector3;
  spin: T.Vector3;
  constructor(
    pos: T.Vector3,
    q: T.Quaternion,
    v: T.Vector3,
    scale: number,
    id: number,
    dt: number,
  ) {
    this.scale = scale;
    this.rotation = q.clone();
    const side = id % 2 ? 1 : -1;
    const angular = new V(2 + Math.sin(id) * 2, side * 2, side * 3);
    this.points = joints.map((j) =>
      j.clone().multiplyScalar(scale).applyQuaternion(q).add(pos),
    );
    this.previous = this.points.map((p, i) =>
      p
        .clone()
        .addScaledVector(v, -dt)
        .addScaledVector(angular.clone().cross(p.clone().sub(pos)), -dt)
        .addScaledVector(
          new V(Math.sin(i + id), 0, Math.cos(i - id)),
          dt * 0.66,
        ),
    );
    this.seatPosition = pos
      .clone()
      .add(new V(0, 0, 0.06 * scale).applyQuaternion(q));
    this.seatRotation = q.clone();
    this.seatVelocity = v
      .clone()
      .add(new V(-side * 2, 1, 2.4).applyQuaternion(q));
    this.spin = new V(-4, side * 3, 2 * Math.cos(id));
    this.pose();
  }
  private pose() {
    const p = this.points,
      x = p[9].clone().sub(p[3]).normalize(),
      y = p[1].clone().sub(p[0]).normalize(),
      z = x.clone().cross(y).normalize();
    this.rotation.setFromRotationMatrix(
      new T.Matrix4().makeBasis(x, y.crossVectors(z, x), z),
    );
    bones.forEach(([a, b], i) => {
      const q = this.rotation.clone();
      if (i)
        q.premultiply(
          new T.Quaternion().setFromUnitVectors(
            axes[i].clone().applyQuaternion(q),
            p[b].clone().sub(p[a]).normalize(),
          ),
        );
      this.frames[i]
        .compose(p[a], q, new V().setScalar(this.scale))
        .multiply(new T.Matrix4().makeTranslation(joints[a].clone().negate()));
    });
  }
  step(dt: number, map: number) {
    if (this.sleeping) return;
    const delta = new V();
    const s = this.scale;
    for (const [i, p] of this.points.entries()) {
      const old = this.previous[i];
      delta.subVectors(p, old).multiplyScalar(1 - 0.19 * dt);
      old.copy(p);
      p.add(delta);
      p.y -= 9.81 * dt * dt;
    }
    const floor = this.points.map(
      (p, i) =>
        height(map, p.x, p.z) +
        s * (i === 2 ? 0.115 : i === 0 || i === 1 ? 0.11 : 0.069),
    );
    // Project fixed bone lengths, then apply ground friction at each contact.
    for (let pass = 0; pass < 6; pass++) {
      for (const { a, b, length } of links) {
        const u = this.points[a],
          v = this.points[b];
        delta.subVectors(v, u);
        delta.multiplyScalar(
          0.5 * (1 - (length * s) / Math.max(delta.length(), 1e-7)),
        );
        u.add(delta);
        v.sub(delta);
      }
      for (const [a, b, min] of limits) {
        const u = this.points[a],
          v = this.points[b];
        delta.subVectors(v, u);
        if (delta.lengthSq() >= (min * s) ** 2) continue;
        delta.multiplyScalar(
          0.5 * (1 - (min * s) / Math.max(delta.length(), 1e-7)),
        );
        u.add(delta);
        v.sub(delta);
      }
      this.points.forEach((p, i) => {
        if (p.y < floor[i]) {
          this.grounded = true;
          p.y = floor[i];
          const old = this.previous[i];
          old.y = p.y;
          old.lerp(p, 0.27);
        }
      });
    }
    this.pose();
    const pos = this.seatPosition,
      v = this.seatVelocity,
      q = this.seatRotation;
    v.y -= 9.81 * dt;
    v.multiplyScalar(1 - 0.28 * dt);
    pos.addScaledVector(v, dt);
    q.premultiply(
      new T.Quaternion().setFromAxisAngle(
        delta.copy(this.spin).normalize(),
        this.spin.length() * dt,
      ),
    ).normalize();
    // Support the tilted seat on its base, cushion or headrest.
    const local = up.clone().applyQuaternion(q.clone().invert());
    const support =
      0.24 * Math.abs(local.x) +
      Math.max(
        0.59 * local.y + 0.17 * Math.abs(local.z),
        -0.59 * local.y - 0.2 * local.z + 0.08 * Math.abs(local.z),
        0.23 * local.y + 0.25 * Math.abs(local.z),
      );
    const ground = height(map, pos.x, pos.z) + support * s;
    if (pos.y <= ground) {
      pos.y = ground;
      if (v.y < 0) v.y *= -0.19;
      v.multiplyScalar(1 - 6 * dt);
      this.spin.multiplyScalar(1 - 5 * dt);
    }
    this.quiet =
      v.lengthSq() + this.spin.lengthSq() < 0.02 &&
      this.points.every(
        (p, i) => p.distanceToSquared(this.previous[i]) < (0.12 * dt) ** 2,
      )
        ? this.quiet + dt
        : 0;
    this.sleeping = this.quiet > 0.45;
  }
}
