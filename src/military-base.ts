import * as T from "three";
import { batch, builder, fleet, model, V } from "./fleet";
import { combat, emplacement, aircraftHit, type Kind } from "./combat";
import { BaseDebris } from "./base-debris";
import type { Sim } from "./sim";

export const militaryMap = 4;

function cannon() {
  const group = new T.Group();
  const { box, tube } = builder(group);
  tube(0x424a3a, 0, 0.7, 0, 4, 4.5, 1.4, 12).rotation.x = 0;
  box(0x73794d, 0, 2.2, 0, 5, 2.4, 4);
  for (const side of [-1, 1]) {
    box(0x363f32, side * 1.7, 3, 0, 1, 3, 4);
    tube(0x242a27, side, 4.7, 3, 0.32, 0.32, 8).rotation.x += 0.42;
  }
  return group;
}

function tank() {
  const group = new T.Group();
  const { box, tube } = builder(group);
  for (const s of [-1, 1]) {
    box(0x252c29, 1.85 * s, 0.7, 0, 1, 1.4, 8);
    for (let j = -3; j <= 3; j++)
      tube(
        0x635f44,
        2.36 * s,
        0.69,
        j * 1.08,
        0.49,
        0.49,
        0.12,
        12,
      ).rotation.y = Math.PI / 2;
    box(0x697044, 1.85 * s, 1.49, 0, 1.2, 0.3, 8.3);
  }
  box(0x485337, 0, 1.27, 0, 3.5, 1.5, 7.9);
  box(0x7d8150, 0, 2.47, 0.3, 3.4, 1.18, 4.3);
  box(0x343c30, 0, 3.15, -0.35, 1.5, 0.23, 1.4);
  const gun = new T.Group();
  gun.name = "Tank gun";
  gun.position.y = 2.6;
  const barrel = builder(gun).tube;
  barrel(0x505836, 0, 0, 3.2, 0.19, 0.19, 6.4);
  barrel(0x292d24, 0, 0, 6.4, 0.27, 0.27, 0.64);
  group.add(gun);
  return group;
}

function launcher() {
  const group = new T.Group();
  const { box, tube } = builder(group);
  const gold = 0xffb220,
    steel = 0x313947;
  tube(steel, 0, 0.65, 0, 4, 3.5, 1.3, 12).rotation.x = 0;
  tube(gold, 0, 1.45, 0, 3.3, 3.3, 0.4, 12).rotation.x = 0;
  for (const s of [-1, 1]) {
    box(steel, s * 2.5, 2.9, 0, 1.15, 3.2, 3);
    box(gold, s * 2.5, 4.6, 0, 1.4, 0.55, 3.4);
    for (const t of [-1, 1]) {
      box(steel, s * 3.6, 0.46, t * 2, 3, 0.92, 1.2);
      box(gold, s * 5, 0.5, t * 2, 0.8, 1, 1.5);
    }
    box(gold, s, 3.7, 0, 1.7, 4.7, 1.7);
    box(steel, s, 6.1, 0, 1.45, 0.2, 1.45);
    box(0xff5822, s, 6.23, 0, 0.9, 0.1, 0.9);
  }
  return group;
}

function rocket() {
  const group = new T.Group();
  const { box, tube } = builder(group);
  tube(0xf4f1df, 0, 0, 0, 0.42, 0.42, 4);
  tube(0xe84025, 0, 0, 2.6, 0.42, 0.02, 1.2);
  for (const s of [-1, 1]) {
    box(0xc93022, s * 0.6, 0, -1.45, 0.8, 0.12, 1.1);
    box(0xc93022, 0, s * 0.6, -1.45, 0.12, 0.8, 1.1);
  }
  const body = new T.Group();
  body.add(...group.children);
  group.add(body);
  const flame = tube(0xff7711, 0, 0, -3.5, 0.05, 0.55, 3);
  flame.material.toneMapped = false;
  tube(0xffed94, 0, 0, -2.65, 0.29, 0.59, 1.4);
  group.visible = false;
  return { missile: group, body };
}

export function militaryBase(root: T.Group, fixed: T.Group) {
  const { box } = builder(fixed);
  const debris = new BaseDebris();
  root.add(debris.root);
  const vehicles: ReturnType<typeof emplacement>[] = [];
  const pads: { point: T.Vector3; launcher: (typeof vehicles)[number] }[] = [];
  function park(group: T.Group, x: number, y: number, z: number, kind: Kind) {
    group.position.set(x, y, z);
    group.updateMatrixWorld();
    const gun = group.getObjectByName("Tank gun");
    gun?.removeFromParent();
    const mesh = kind === "parked" ? group : batch(group);
    const target = emplacement(group, mesh, kind, debris);
    if (gun) {
      gun.position.add(group.position);
      mesh.add(gun);
      target.gun = gun;
      target.aimGun();
    }
    vehicles.push(target);
    root.add(mesh);
    return target;
  }
  const jet = new T.Group();
  for (const part of model(fleet[10])) jet.add(part.mesh);
  const clearance = -new T.Box3().setFromObject(jet).min.y;
  for (const side of [-1, 1]) {
    box(0x85898a, side * 121, -0.08, 0, 160, 0.2, 1160);
    for (let j = -5; j <= 5; j++) {
      const z = j * 100;
      const x = side * 173;
      const hangar = new T.Group();
      const b = builder(hangar).box;
      b(0x606c60, 0, 10, 0, 50, 20, 68);
      b(0x354044, 0, 20, 0, 52, 1.2, 70);
      b(0x293640, -side * 25, 8, 0, 0.5, 16, 57);
      for (let k = -3; k <= 3; k++) {
        b(0x748084, -side * 25.4, 8, k * 8, 0.4, 16, 0.4);
        b(0x88afba, -side * 25.4, 13, k * 8 + 2, 0.4, 2, 3.6);
      }
      b(0xffad26, -side * 25.5, 17, 0, 0.4, 0.7, 58);
      park(hangar, x, 0, z, "hangar");
      for (const dz of [-22, 0, 22]) {
        box(0xffd251, side * 121, 0.044, z + dz, 47, 0.025, 0.34);
        box(0xffd251, side * 98, 0.044, z + dz, 0.34, 0.025, 12);
      }
      if (j % 2 === 0) {
        for (const dz of [-22, 0, 22])
          park(jet.clone(), side * 111, clearance, z + dz, "parked");
        for (const dz of [-14, 14]) park(tank(), side * 63, 0, z + dz, "tank");
      } else if (j === side * 3 || j === -side) {
        box(0x48505a, side * 79, 0.04, z, 24, 0.06, 24);
        const target = park(launcher(), side * 79, 0, z, "launcher");
        pads.push({ point: new V(side * 79, 6.3, z), launcher: target });
      } else {
        park(cannon(), side * 83, 0, z, "cannon");
      }
    }
  }
  const battle = combat(root, vehicles, debris);
  const { missile, body } = rocket();
  root.add(missile);
  let ready = 0,
    age = 0;
  const velocity = new V();
  return {
    ...battle,
    debris,
    vehicles,
    missile,
    reset() {
      debris.clear();
      battle.resetCombat();
      ready = age = 0;
      missile.visible = false;
    },
    step(sim: Sim, dt: number) {
      debris.step(militaryMap, dt);
      battle.fire(sim, dt);
      if (!missile.visible) {
        if (sim.time < ready || sim.terminalCrash || sim.ground) return;
        const pad = pads.find(
          (p) => !p.launcher.broken && p.point.distanceTo(sim.pos) < 475,
        )?.point;
        if (!pad) return;
        missile.visible = true;
        missile.position.copy(pad);
        ready = sim.time + 7;
        age = 0;
        sim.emit(pad, "fire", 22, 12);
        sim.emit(pad, "smoke", 32, 16);
      }
      age += dt;
      // Two seconds of pursuit, then coast so a late turn can evade it.
      if (age < 2)
        velocity
          .subVectors(sim.pos, missile.position)
          .divideScalar(2.55 - age)
          .add(sim.vel);
      const previous = missile.position.clone();
      missile.position.addScaledVector(velocity, dt);
      missile.lookAt(missile.position.clone().add(velocity));
      sim.emit(previous, "smoke", 1, 3);
      sim.emit(previous, "fire", 1, 2);
      if (age > 4 || missile.position.y < 0) {
        missile.visible = false;
        return;
      }
      const hit = aircraftHit(sim, previous, missile.position, dt);
      if (!hit) return;
      missile.visible = false;
      missile.position.copy(hit.point);
      debris.scatter(body, hit.point, velocity);
      sim.emit(hit.point, "fire", 55, 32);
      sim.emit(hit.point, "spark", 48, 44);
      sim.emit(hit.point, "smoke", 24, 16);
      return hit;
    },
  };
}
