import * as T from "three";
import { fleet, model, V } from "./fleet";
import type { BaseDebris } from "./base-debris";
import type { Sim } from "./sim";
import {
  structureContact,
  type SurfaceContact,
  type ContactSurface,
} from "./structure-contact";

const strength = {
  tank: 58,
  launcher: 44,
  cannon: 46,
  parked: 36,
  hangar: 180,
  patrol: 42,
};
export type Kind = keyof typeof strength;

// Keep separate solids so a wing can pass through the gaps around a turret.
export function emplacement(
  group: T.Group,
  mesh: T.Object3D,
  kind: Kind,
  debris: BaseDebris,
) {
  const bounds = new T.Box3();
  const panels = group.children.map((child) => {
    const shape = new T.Box3().setFromObject(child);
    bounds.union(shape);
    return { shape, local: shape.clone(), broken: false };
  });
  const hull = bounds.clone();
  const barrel = { shape: new T.Box3(), local: new T.Box3(), broken: false };
  if (kind === "tank") panels.push(barrel);
  return {
    gun: undefined as T.Object3D | undefined,
    aimGun(point?: T.Vector3) {
      if (!this.gun) return;
      if (point) this.gun.lookAt(point);
      else this.gun.rotation.set(0, 0, 0);
      barrel.shape.setFromObject(this.gun);
      bounds.copy(hull).union(barrel.shape);
    },
    kind,
    bounds,
    panels,
    mesh,
    velocity: new V(),
    hp: strength[kind],
    broken: false,
    strike({
      load,
      point,
    }: Pick<SurfaceContact<ContactSurface>, "load" | "point">) {
      if (this.broken) return [];
      this.hp = Math.max(0, this.hp - load);
      this.broken = this.hp === 0;
      mesh.visible = !this.broken;
      if (this.broken) {
        const center = bounds.getCenter(new V());
        debris.scatter(group, center, this.velocity);
        if (this.gun) debris.scatter(this.gun, center, this.velocity);
      }
      return [{ position: point, color: 0x484c39 }];
    },
  };
}

type Vehicle = ReturnType<typeof emplacement>;

// Sweep in the aircraft's moving frame against the visible skin.
export function aircraftHit(
  sim: Sim,
  from: T.Vector3,
  to: T.Vector3,
  dt: number,
) {
  if (to.distanceTo(sim.pos) > Math.max(sim.p.l, sim.p.w) + 12) return;
  const origin = from.clone().addScaledVector(sim.vel, dt);
  const delta = to.clone().sub(origin);
  const ray = new T.Raycaster(
    origin,
    delta.clone().normalize(),
    0,
    delta.length(),
  );
  const parts = sim.parts.filter((q) => !q.loose && q.mesh.visible);
  for (const q of parts) q.mesh.updateMatrixWorld();
  const hit = ray.intersectObjects(
    parts.map((q) => q.mesh),
    false,
  )[0];
  if (hit)
    return {
      part: parts.find((q) => q.mesh === hit.object)!,
      point: hit.point,
      normal: delta.normalize(),
    };
}

function patrolPosition(index: number, time: number) {
  const angle = (index * Math.PI * 2) / 3 + time * 0.24;
  return new V(
    345 * Math.sin(angle),
    99 + 31 * Math.sin(2 * angle),
    680 * Math.cos(angle),
  );
}

function groundTargets(sim: Sim, vehicles: Vehicle[]): Target[][] {
  return [
    vehicles.filter((v) => v.kind === "tank"),
    sim.env.houses,
    vehicles.filter((v) => v.kind === "parked"),
    sim.env.objects,
    vehicles.filter((v) => v.kind === "cannon"),
    sim.env.towers,
    vehicles.filter((v) => v.kind === "launcher"),
  ];
}
type Target =
  | Vehicle
  | import("./village").VillageHouse
  | import("./control-tower").ControlTower
  | { tree?: import("./trees").Tree; center: T.Vector3; broken: boolean };

function aim(target: Target) {
  if (!("bounds" in target)) return target.center;
  const center = target.bounds.getCenter(new V());
  if ("shaftHeight" in target) center.y = 12;
  return center;
}

function targetHit(
  sim: Sim,
  target: Target,
  from: T.Vector3,
  to: T.Vector3,
  velocity: T.Vector3,
) {
  if (target.broken) return;
  if (!("bounds" in target)) {
    const tree = target.tree;
    if (
      !tree ||
      target.center.distanceToSquared(to) > 144 ||
      new T.Line3(from, to)
        .closestPointToPoint(target.center, true, new V())
        .distanceTo(target.center) > 1
    )
      return;
    sim.env.forest?.strike(tree, true, velocity, 85);
    target.broken = tree.snapped;
    return target.center;
  }
  if (target.bounds.distanceToPoint(to) > from.distanceTo(to) + 1) return;
  // Explosive rounds can take out the supporting shaft or collapse a house.
  function impact<P extends ContactSurface>(
    structure: {
      panels: readonly P[];
      strike(contact: SurfaceContact<P>): unknown;
    },
    load: number,
  ) {
    const hit = structureContact<P>(structure, from, to, 0.35, velocity);
    if (!hit) return;
    structure.strike({ ...hit, load });
    return hit.point;
  }
  if ("kind" in target) return impact(target, 80);
  if ("shaftHeight" in target) return impact(target, 340);
  return impact(target, 240);
}

export function combat(root: T.Group, vehicles: Vehicle[], debris: BaseDebris) {
  const patrols = Array.from({ length: 3 }, () => {
    const jet = new T.Group();
    for (const part of model(fleet[8]))
      if (part.kind !== "gear") jet.add(part.mesh);
    root.add(jet);
    return emplacement(jet, jet, "patrol", debris);
  });
  vehicles.push(...patrols);
  const tanks = vehicles.filter((v) => v.kind === "tank");
  const geometry = new T.BoxGeometry(0.65, 0.65, 18);
  const shots = Array.from({ length: 16 }, () => {
    const mesh = new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({ toneMapped: false }),
    );
    root.add(mesh);
    return {
      mesh,
      velocity: new V(),
      age: 0,
      target: undefined as Target | undefined,
      tank: false,
      player: false,
    };
  });
  let nextPlayer = 0,
    nextTank = 0,
    nextJet = 0,
    sortie = 0,
    ground = 0,
    salvo = 0;

  function movePatrols(time: number, dt: number) {
    patrols.forEach((jet, i) => {
      if (jet.broken) return;
      const position = patrolPosition(i, time);
      jet.velocity
        .subVectors(position, patrolPosition(i, time - dt))
        .divideScalar(dt);
      const mesh = jet.mesh;
      mesh.position.copy(position);
      mesh.lookAt(position.clone().sub(jet.velocity));
      mesh.rotateZ(-0.45);
      mesh.updateMatrixWorld();
      jet.bounds.makeEmpty();
      for (const panel of jet.panels)
        jet.bounds.union(
          panel.shape.copy(panel.local).applyMatrix4(mesh.matrixWorld),
        );
    });
  }

  const muzzleSpeed = 920;
  function targets(sim: Sim): Target[][] {
    return [vehicles, sim.env.houses, sim.env.towers, sim.env.objects];
  }

  // Assist only within four degrees of the nose. The sight marks the target,
  // while the cannon leads moving aircraft by the round's travel time.
  function sight(sim: Sim) {
    const forward = new V(0, 0, -1).applyQuaternion(
      sim.parts[0].mesh.quaternion,
    );
    const point = sim.pos.clone().addScaledVector(forward, 500);
    let target: Target | undefined;
    let best = Math.cos((4 * Math.PI) / 180);
    const offset = new V();
    for (const group of targets(sim)) {
      for (const candidate of group) {
        if (candidate.broken) continue;
        const center = aim(candidate);
        offset.subVectors(center, sim.pos);
        if (offset.lengthSq() > 1000 ** 2) continue;
        const alignment = offset.normalize().dot(forward);
        if (alignment > best) {
          best = alignment;
          point.copy(center);
          target = candidate;
        }
      }
    }
    return { point, target, forward };
  }

  function shoot(sim: Sim) {
    if (sim.time < nextPlayer) return;
    const shot = shots.find((s) => !s.mesh.visible);
    if (!shot) return;
    nextPlayer = sim.time + 0.125;
    const { point, target, forward } = sight(sim);
    const origin = shot.mesh.position
      .copy(sim.pos)
      .addScaledVector(forward, sim.p.l / 2);
    if (target && "kind" in target && target.kind === "patrol") {
      const index = patrols.indexOf(target);
      for (let i = 0; i < 3; i++)
        point.copy(
          patrolPosition(
            index,
            sim.time + origin.distanceTo(point) / muzzleSpeed,
          ),
        );
    }
    shot.player = true;
    shot.tank = false;
    shot.target = undefined;
    shot.age = 0;
    shot.velocity
      .subVectors(point, origin)
      .normalize()
      .multiplyScalar(muzzleSpeed);
    shot.mesh.lookAt(point);
    shot.mesh.material.color.setHex(0x72ffde);
    shot.mesh.visible = true;
    sim.emit(origin, "spark", 4, 5);
  }

  function launch(sim: Sim, source: Vehicle, target?: Target) {
    const shot = shots.find((s) => !s.mesh.visible);
    if (!shot) return;
    shot.player = false;
    shot.tank = source.kind === "tank";
    const origin = source.bounds.getCenter(shot.mesh.position);
    if (source.gun) origin.copy(source.gun.position);
    const speed = shot.tank ? 365 : 535;
    const dest = target ? aim(target) : sim.pos.clone();
    if (!target) {
      for (let i = 0; i < 5; i++) {
        const travel = origin.distanceTo(dest) / speed;
        dest.copy(sim.pos).addScaledVector(sim.vel, travel);
      }
    }
    shot.velocity.subVectors(dest, origin).normalize().multiplyScalar(speed);
    if (source.gun) {
      source.aimGun(dest);
      origin.addScaledVector(shot.velocity, 6.7 / speed);
    }
    shot.mesh.lookAt(dest);
    shot.mesh.material.color.setHex(shot.tank ? 0xff7020 : 0xffef68);
    shot.mesh.visible = true;
    shot.age = 0;
    shot.target = target;
    sim.emit(origin, "fire", 8, 6);
  }

  function resetCombat() {
    nextPlayer = 0;
    nextTank = 1;
    nextJet = 0.55;
    sortie = ground = salvo = 0;
    for (const v of vehicles) {
      v.broken = false;
      v.hp = strength[v.kind];
      v.mesh.visible = true;
      v.aimGun();
    }
    for (const s of shots) {
      s.mesh.visible = false;
      s.target = undefined;
      s.age = 0;
    }
    movePatrols(0, 1 / 90);
  }
  resetCombat();

  function fire(sim: Sim, dt: number) {
    if (sim.time >= nextTank && !sim.terminalCrash) {
      const nearby = tanks.filter(
        (t) => !t.broken && t.bounds.distanceToPoint(sim.pos) < 490,
      );
      if (nearby.length) {
        launch(sim, nearby[salvo++ % nearby.length]);
        nextTank = sim.time + 1.65;
      }
    }
    if (sim.time >= nextJet) {
      const live = patrols.filter((p) => !p.broken);
      const jet = live[sortie % live.length];
      if (jet) {
        const player =
          sortie % 2 === 0 &&
          !sim.terminalCrash &&
          jet.mesh.position.distanceTo(sim.pos) < 860;
        if (player) launch(sim, jet);
        else {
          const groups = groundTargets(sim, vehicles);
          for (let i = 0; i < groups.length; i++) {
            const candidates = groups[ground++ % groups.length].filter(
              (t) => !t.broken,
            );
            if (!candidates.length) continue;
            const distance = (t: Target) =>
              aim(t).distanceToSquared(jet.mesh.position);
            launch(
              sim,
              jet,
              candidates.reduce((a, b) => (distance(a) < distance(b) ? a : b)),
            );
            break;
          }
        }
      }
      sortie++;
      nextJet = sim.time + 0.95;
    }
    for (const shot of shots) {
      if (!shot.mesh.visible) continue;
      const to = shot.mesh.position,
        from = to.clone();
      to.addScaledVector(shot.velocity, dt);
      shot.age += dt;
      const hit = !shot.player && aircraftHit(sim, from, to, dt);
      if (hit) {
        sim.hit(
          hit.part,
          shot.tank ? 21 : 16,
          false,
          hit.normal,
          sim.vel.length(),
          hit.point,
        );
        sim.emit(hit.point, "spark", 25, 22);
        sim.emit(hit.point, "fire", 12, 12);
      } else {
        const groups = shot.player
          ? targets(sim)
          : shot.target
            ? [[shot.target]]
            : [];
        let impact = false;
        for (const group of groups) {
          for (const target of group) {
            const point = targetHit(sim, target, from, to, shot.velocity);
            if (!point) continue;
            if (target.broken) sim.destroyed++;
            sim.emit(point, "fire", 65, 30);
            sim.emit(point, "smoke", 44, 15);
            sim.emit(point, "masonry", 24, 22, 0x494635);
            impact = true;
            break;
          }
          if (impact) break;
        }
        if (!impact && to.y > 0 && shot.age < (shot.player ? 1.2 : 3)) continue;
      }
      shot.mesh.visible = false;
    }
  }
  return { patrols, shots, movePatrols, resetCombat, fire, shoot, sight };
}
