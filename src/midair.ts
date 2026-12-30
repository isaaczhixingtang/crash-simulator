import type { Sim } from "./sim";
import * as T from "three";
import { V, type model, type Plane } from "./fleet";
type Part = ReturnType<typeof model>[number];

// Work in airframe coordinates so the intercept follows the player's manoeuvres.
export function intercept(parts: Part[], p: Plane, seed: number) {
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mode = Math.floor(random() * 4),
    side = random() < 0.5 ? -1 : 1;
  const aim = new V(0, 0, p.l * (random() * 0.51 - 0.255));
  const direction = new V((random() - 0.5) * 0.72, 1, random() * 0.8 - 0.4);
  if (mode === 1) direction.set(side, random() * 0.45 - 0.12, direction.z);
  if (mode === 2) {
    const wing = parts.filter(
      (q) => q.kind === "wing" && q.side === side && !q.loose,
    );
    const section = wing[Math.floor(random() * wing.length)];
    if (section) {
      aim.copy(section.home);
      direction.x = side * (0.15 + random() * 0.6);
    }
  }
  if (mode === 3) {
    aim.set(0, p.r * 0.22, p.l * (0.35 + 0.076 * random()));
    direction.set(side, random() * 0.85, random() * 0.8);
  }
  direction.normalize();
  const rotation = parts[0].mesh.quaternion;
  const origin = parts[0].mesh.position
    .clone()
    .sub(parts[0].home.clone().applyQuaternion(rotation));
  const outward = direction.clone().applyQuaternion(rotation);
  const ray = new T.Raycaster(new V(), outward.clone().negate());
  const targets = parts.filter((q) => !q.loose && q.mesh.visible);
  for (const q of targets) q.mesh.updateMatrixWorld();
  for (const point of [aim, new V()]) {
    ray.ray.origin
      .copy(point)
      .applyQuaternion(rotation)
      .add(origin)
      .addScaledVector(outward, p.w + p.l);
    const hit = ray.intersectObjects(
      targets.map((q) => q.mesh),
      false,
    )[0];
    if (!hit) continue;
    const part = targets.find((q) => q.mesh === hit.object)!;
    const inverse = part.mesh.quaternion.clone().invert();
    const normal = hit.face!.normal.clone();
    const axis = outward.clone().applyQuaternion(inverse);
    if (normal.dot(axis) < 0) normal.negate();
    return {
      part,
      axis,
      normal,
      pos: part.mesh.worldToLocal(hit.point),
      direction: outward,
    };
  }
}

// Relative loaded mass proxy from cabin volume and wing area.
export const airMass = (p: Plane) => p.l * (p.r ** 2 + 0.025 * p.w);
const weight = (q: Part) =>
  q.kind === "core"
    ? 0.28
    : q.kind === "hull"
      ? 0.14
      : q.kind === "nose" || q.kind === "tail"
        ? 0.07
        : 0.032;

function collider(sim: Sim, q: Part) {
  const box = q.intact.boundingBox!;
  const center = box.getCenter(new V());
  const axis =
    q.kind === "fin" ? 1 : ["wing", "stabilizer"].includes(q.kind) ? 0 : 2;
  const span = q.size.getComponent(axis);
  const radius = Math.max(q.radius * 0.78, span / 14);
  const count = Math.min(9, Math.ceil(span / (radius * 1.45)));
  const samples = Array.from({ length: count }, (_, i) => {
    const local = center.clone();
    local.setComponent(
      axis,
      local.getComponent(axis) +
        ((i - (count - 1) / 2) * Math.max(0, span - 2 * radius)) /
          Math.max(1, count - 1),
    );
    const now = local
      .clone()
      .applyQuaternion(q.mesh.quaternion)
      .add(q.mesh.position);
    return { local, now, prev: now.clone() };
  });
  return {
    sim,
    q,
    radius,
    samples,
    reach: center.length() + span / 2 + radius,
  };
}
type Body = ReturnType<typeof collider>;
function mass({ sim, q }: Body) {
  return (
    airMass(sim.p) *
    (q.loose
      ? weight(q)
      : Math.max(
          0.28,
          1 -
            sim.parts.reduce(
              (lost, p) =>
                lost + (p.loose && p.kind !== "gear" ? weight(p) : 0),
              0,
            ),
        ))
  );
}

function apply(body: Body, point: T.Vector3, dv: T.Vector3, damage: number) {
  const { sim, q } = body;
  const center = q.loose ? q.mesh.position : sim.pos;
  const arm = point.clone().sub(center);
  const length = q.loose ? q.size.length() : Math.max(sim.p.l, sim.p.w);
  const spin = arm
    .cross(dv)
    .applyQuaternion(q.mesh.quaternion.clone().invert())
    .multiplyScalar(6 / (length * length))
    .clampLength(0, q.loose ? 6 : 2.4);
  if (q.loose) {
    q.vel.add(dv);
    q.spin.add(spin);
    q.cohesion -= damage * 0.4;
  } else {
    sim.vel.add(dv);
    sim.impactSpin.add(spin);
    sim.drift = 1;
    sim.crush(q, point, dv, damage);
  }
}

// Only structural pieces participate. The much larger cosmetic chip pool
// never enters the pair loop. A continuous overlap delivers one impulse.
export class AirContact {
  bodies: Body[];
  touching = new Set<number>();
  secondary = 0;
  constructor(a: Sim, b: Sim, part: Part, point: T.Vector3, normal: T.Vector3) {
    this.bodies = [a, b].flatMap((s) =>
      s.parts.filter((q) => q.kind !== "gear").map((q) => collider(s, q)),
    );
    const i = this.bodies.findIndex((c) => c.q === part),
      j = this.bodies.findIndex((c) => c.q === b.parts[1]);
    // Neighbouring parts start in contact. Require separation before
    // counting an impact between sections of the same aircraft.
    for (let x = 0; x < this.bodies.length; x++)
      for (let y = x + 1; y < this.bodies.length; y++)
        if (this.bodies[x].sim === this.bodies[y].sim)
          this.touching.add(x * this.bodies.length + y);
    this.touching.add(i * this.bodies.length + j);
    this.resolve(this.bodies[i], this.bodies[j], point, normal, true);
  }
  private resolve(
    a: Body,
    b: Body,
    point: T.Vector3,
    n: T.Vector3,
    first = false,
  ) {
    const rel = (a.q.loose ? a.q.vel : a.sim.vel)
      .clone()
      .sub(b.q.loose ? b.q.vel : b.sim.vel);
    const closing = rel.dot(n);
    if (closing <= 1 && !first) return;
    const loose = a.q.loose || b.q.loose;
    if (loose) this.secondary++;
    const ma = mass(a),
      mb = mass(b);
    // Sliding contact shears skin but transfers less momentum than a normal hit.
    const tangent = Math.sqrt(Math.max(0, rel.lengthSq() - closing ** 2));
    const speed = Math.hypot(1.1 * Math.max(0, closing), 0.28 * tangent);
    const strength = loose ? 0.87 : 0.19;
    const impulse = n
      .clone()
      .multiplyScalar(Math.max(0, closing) * strength)
      .addScaledVector(rel, 0.035 * Math.min(1, speed / 40));
    const energy = (speed / 50) ** 2;
    const damage = (share: number) =>
      energy * (loose ? 0.55 : 1.55) * Math.sqrt(share);
    apply(
      a,
      point,
      impulse.clone().multiplyScalar(-mb / (ma + mb)),
      Math.min(first ? 1.65 : Infinity, damage(mb / (ma + mb))),
    );
    apply(
      b,
      point,
      impulse.multiplyScalar(ma / (ma + mb)),
      Math.max(first ? energy * 1.1 : 0, damage(ma / (ma + mb))),
    );
  }
  step() {
    const bodies = this.bodies;
    for (const { samples, q } of bodies)
      for (const s of samples) {
        s.prev.copy(s.now);
        s.now
          .copy(s.local)
          .applyQuaternion(q.mesh.quaternion)
          .add(q.mesh.position);
      }
    const d = new V(),
      travel = new V(),
      offset = new V();
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (!a.q.mesh.visible || a.sim.carried.has(a.q)) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j],
          key = i * bodies.length + j;
        if (!b.q.mesh.visible || b.sim.carried.has(b.q)) continue;
        const same = a.sim === b.sim;
        if (same && !a.q.loose && !b.q.loose) {
          this.touching.add(key);
          continue;
        }
        if (
          a.q.mesh.position.distanceToSquared(b.q.mesh.position) >
          (a.reach + b.reach + 10) ** 2
        ) {
          this.touching.delete(key);
          continue;
        }
        let hit = false;
        outer: for (const x of a.samples)
          for (const y of b.samples) {
            d.subVectors(y.prev, x.prev);
            travel.subVectors(y.now, x.now).sub(d);
            const t = Math.max(
              0,
              Math.min(1, -d.dot(travel) / (travel.lengthSq() || 1)),
            );
            offset.copy(d).addScaledVector(travel, t);
            if (offset.lengthSq() > (a.radius + b.radius) ** 2) continue;
            hit = true;
            if (!this.touching.has(key)) {
              const n = d.normalize();
              const point = x.prev
                .clone()
                .lerp(x.now, t)
                .addScaledVector(n, a.radius);
              this.resolve(a, b, point, n);
              this.touching.add(key);
            }
            break outer;
          }
        if (!hit) this.touching.delete(key);
      }
    }
  }
}
