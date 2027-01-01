import { AirContact, airMass } from "../src/midair";
import { test } from "node:test";
import * as T from "three";
import assert from "node:assert/strict";
import { Sim as FlightSim, emergencies, type EmergencyAction } from "../src/sim";
import { terrainWarning } from "../src/terrain-warning";
import { layout, Walker } from "../src/interior";
import { dt } from "../src/sim";
import { fleet } from "../src/fleet";
import { world, height } from "../src/world";
import { structureContact } from "../src/structure-contact";
import { houseContact } from "../src/village";
import { moveSwimmer, seabed, swimEye } from "../src/water";
import { firstContact, groundCorrection } from "../src/ground-contact";
// Existing flight and crash scenarios start in the air deliberately.
class Sim extends FlightSim {
  override reset() {
    super.reset();
    if (this.map === 0) {
      this.pos.set(0, 90, 0);
      this.vel.set(0, 0, -this.p.stall * 1.72);
      this.throttle = 0.66;
      this.gear = false;
      this.gearProgress = 0;
      this.ground = false;
      for (const part of this.parts) {
        part.mesh.position.copy(part.home).add(this.pos);
        if (part.kind === "gear") part.mesh.visible = false;
      }
    }
  }
}
const airport = world(0);
test("airport starts and resets stationary with gear down; powered rotors stop on failure", () => {
  for (const id of [0, 2, 13, 17, 21, 26, 27]) {
    const s = new FlightSim(fleet[id], 0, airport);
    assert.equal(s.pos.z, 1900);
    assert.equal(s.vel.length(), 0);
    assert.equal(s.throttle, 0);
    assert(s.ground && s.supportingGear);
    for (let i = 0; i < 60; i++) s.step([]);
    assert(s.vel.length() < 0.001, fleet[id].name);
    const rotors = s.parts.filter(q => q.rotor);
    assert.equal(rotors.length, fleet[id].n);
    s.step(["w"]);
    s.step([]);
    assert(rotors.every(q => q.rotor!.rotation.z > 0));
    s.trigger("Engine failure");
    const failed = rotors.find(q => s.failed.has(q))!;
    const angle = failed.rotor!.rotation.z;
    s.step([]);
    assert.equal(failed.rotor!.rotation.z, angle);
    s.reset();
    assert.equal(s.vel.length(), 0);
    assert.equal(s.pos.z, 1900);
    assert(s.supportingGear && s.throttle === 0);
    s.dispose();
  }
});
const fresh = () => new Sim(fleet[0], 0, airport);
function advance(s: Sim, n: number, keys: string[] = []) {
  for (let i = 0; i < n; i++) s.step(keys);
}
test("airborne tail loss diverges despite recovery input and replays after reset", (t) => {
  const s = fresh();
  const fly = () => {
    const tail = s.parts[4];
    const input = ["arrowdown", "e"];
    s.step(input, 0, 1, "Tail separation");
    const start = tail.mesh.position.clone();
    advance(s, 44, input);
    const early = [s.pitch, s.yaw, s.pos.y, s.vel.y];
    advance(s, 90, input);
    const late = [s.pitch, s.yaw, s.pos.y, s.vel.y];
    t.diagnostic("pitch rad, yaw rad, altitude m, vertical m/s " +
      JSON.stringify({ "0.5s": early, "1.5s": late }));
    assert(tail.loose && tail.mesh.visible && tail.mesh.position.distanceTo(start) > 10);
    assert(!s.impact && !s.ground && s.pos.y > 20);
    assert(early[0] < -0.12 && early[1] > 0.04);
    assert(s.pitch < -0.6 && s.yaw > 0.25 && s.vel.y < -30);
    return [early, late, tail.mesh.position.toArray()];
  };
  const first = fly();
  s.reset();
  assert.deepEqual(fly(), first);
  s.reset();
  advance(s, 90);
  assert.equal(s.pos.y, 90);
  assert.equal(s.yaw, 0);
  s.dispose();
});
test("tail damage follows the detached assembly and initial bank", () => {
  for (const bank of [-0.1, 0.1]) {
    const s = fresh();
    s.roll = bank;
    s.crush(s.parts[4], s.parts[4].mesh.position, new T.Vector3(0, 1, 0), 2);
    advance(s, 90, ["arrowdown", bank > 0 ? "e" : "q"]);
    assert(s.parts[4].loose && !s.parts[0].loose);
    assert(s.pitch < -0.3 && s.yaw * Math.sign(bank) > 0.15);
    s.dispose();
  }
});
test("partial tail damage and Concorde avoid conventional tail instability", () => {
  for (const id of [0, 7]) {
    const s = new Sim(fleet[id], 0, airport);
    if (id === 7) s.trigger("Tail separation");
    else s.detach(s.parts.find((q) => q.kind === "stabilizer")!, 20);
    const pitch = s.pitch;
    advance(s, 90);
    assert.equal(s.pitch, pitch);
    assert.equal(s.yaw, 0);
    s.dispose();
  }
});
test("28 unique aircraft launch level with correct engine and gear counts, then climb", () => {
  assert.equal(new Set(fleet.map((a) => a.name)).size, 28);
  for (const p of fleet) {
    const s = new Sim(p, 0, airport);
    assert.equal(
      s.parts.filter((q) => q.kind === "engine").length,
      p.n,
      p.name,
    );
    assert.equal(s.parts.filter((q) => q.kind === "gear").length, 3);
    advance(s, 90);
    assert.equal(s.pos.y, 90);
    assert(s.pos.z < -30);
    advance(s, 30, ["arrowdown", "w"]);
    assert(s.pos.y > 90 && s.throttle > 0.66, p.name);
  }
});
test("stall, flaps, yaw, roll, mouse steering, throttle and brakes", () => {
  const s = fresh();
  s.vel.z = -60;
  advance(s, 1);
  assert(s.stall);
  s.flaps = true;
  advance(s, 1);
  assert(!s.stall);
  advance(s, 10, ["q", "arrowleft", "s", "b"]);
  assert(
    s.roll > 0 &&
      s.yaw > 0 &&
      s.brake &&
      s.throttle < 0.66 &&
      s.vel.length() < 60,
  );
  s.reset();
  s.step([], 1, -1);
  assert(s.roll < 0 && s.pitch < 0);
});
test("gear absorbs gentle touchdown and allows rotation", () => {
  const s = fresh();
  s.gear = true;
  s.gearProgress = 1;
  s.pos.y = s.p.r * 2.7 + 0.04;
  s.vel.y = -2;
  advance(s, 45);
  assert(s.ground);
  assert.equal(s.firstImpact, undefined);
  assert(s.parts.every((q) => q.hp === 1));
  advance(s, 60, ["arrowdown"]);
  assert(!s.ground && s.pos.y > 6);
});
test("glance bends one wing and leaks fuel, stronger strike severs the joint and rolls aircraft", () => {
  const s = fresh(),
    q = s.parts.find((q) => q.kind === "wing")!;
  s.hit(q, 9);
  advance(s, 9);
  assert(q.hp < 1 && q.hp > 0 && q.mesh.rotation.z !== 0 && s.fuel < 1);
  assert(s.parts.filter((a) => a !== q).every((a) => a.hp === 1));
  s.hit(q, 25);
  advance(s, 10);
  assert(q.loose && q.vel.z < 0 && s.roll !== 0);
  assert(s.parts.filter((a) => a.side === 1).every((a) => !a.loose));
  assert(s.parts.some((a) => a.kind === "engine" && a.loose));
});
test("high energy dive fragments hull, ignites fuel and reproduces trajectories after reset", () => {
  const s = fresh();
  function dive() {
    advance(s, 110, ["arrowup"]);
    advance(s, 180);
    return s.parts.map((a) => a.mesh.position.toArray());
  }
  const result = dive();
  assert(
    s.impact && s.parts[0].loose && s.particles.some((a) => a.type === "fire"),
  );
  assert(s.parts.some((a) => a.spin.length() > 0));
  s.reset();
  assert(
    !s.impact &&
      !s.particles.length &&
      s.parts.every((a) => !a.loose && a.hp === 1),
  );
  assert.deepEqual(dive(), result);
});
test("city breaks into rubble, reset restores buildings", () => {
  const s = new Sim(fleet[0], 1);
  advance(s, 460);
  assert(s.destroyed > 0 && s.particles.some((a) => a.type === "rubble"));
  s.reset();
  assert(s.env.objects.every((o) => !o.broken));
});
test("forest valley terrain and water impact without ignition", () => {
  const valley = world(2);
  assert(valley.objects.length > 100 && height(2, 450, 30) > height(2, 0, 30));
  const s = new Sim(fleet[0], 3);
  advance(s, 110, ["arrowup"]);
  advance(s, 151);
  assert.equal(s.firstImpact, undefined);
  assert(
    s.water &&
      s.particles.some((a) => a.type === "water") &&
      !s.particles.some((a) => a.type === "fire"),
  );
});
test("water impact HP loss depends on approach speed and contact force", () => {
  const sim = new FlightSim(fleet[0], 3);
  try {
    const core = sim.parts[0];
    const loss = (force: number, speed: number, wet: boolean) => {
      sim.reset();
      core.hp = 5; // Isolate the applied damage before component failure clamps HP.
      sim.hit(core, force, wet, new T.Vector3(0, 1, 0), speed);
      return 5 - core.hp;
    };
    const scale = (force: number, speed: number) =>
      loss(force, speed, true) / loss(force, speed, false);
    assert(Math.abs(scale(10, 20) - 0.7) < 1e-10);
    assert(Math.abs(scale(85, 110) - 0.8) < 1e-10);
    assert(scale(45, 70) > scale(45, 30));
    assert(scale(60, 70) > scale(35, 70));
  } finally {
    sim.dispose();
  }
});

test("water breakup uses throttle at first contact through the entire ditch", (t) => {
  const sim = new FlightSim(fleet[0], 3);
  const run = (throttle: number, speed = 120, sink = 35, altitude = 8, pitch = 0) => {
    sim.reset();
    sim.pos.set(0, altitude, 0);
    sim.vel.set(0, -sink, -speed);
    sim.throttle = throttle;
    sim.pitch = pitch;
    let peak = 0;
    let independent: string[] = [];
    let earlyContact = false;
    const core = sim.parts[0];
    for (let tick = 0; tick < 180; tick++) {
      sim.step([]);
      if (sim.water && !sim.ditched) {
        earlyContact = true;
        sim.throttle = throttle < 0.2 ? 0.8 : 0;
      }
      const sections = sim.parts.filter(
        (q) => q !== core && q.loose && q.mesh.visible && !sim.carried.has(q),
      );
      const count = sections.length + sim.fragments.pieces.length;
      if (count > peak) {
        peak = count;
        independent = sections.map((q) => q.kind);
      }
    }
    assert(sim.ditched && core.mesh.visible);
    t.diagnostic(
      `${(throttle * 100).toFixed(1)}% throttle, ${speed} m/s forward, ${sink} m/s down, pitch ${pitch} rad, peak ${peak} pieces including ${independent.length} independent sections`,
    );
    return {
      peak, earlyContact, independent,
      noseOnCore: sim.assemblies.get(core)?.includes(sim.parts[1]) ?? false,
      positions: sim.parts.map((q) => q.mesh.position.toArray()),
    };
  };
  try {
    const hard = run(0.199);
    assert(hard.earlyContact);
    assert(hard.peak > 0 && hard.peak <= 3, `Hard landing shed ${hard.peak} pieces`);
    assert(sim.parts[0].hp < 1);
    const attached = sim.assemblies.get(sim.parts[0]) ?? [];
    assert(sim.parts.slice(1, 5).every((q) => attached.includes(q)));
    const above = run(0.401);
    for (const throttle of [0.2, 0.4]) {
      const level = run(throttle);
      assert(level.earlyContact && level.noseOnCore);
      assert(level.peak > 100 && level.independent.length > above.independent.length);
      assert(level.independent.includes("tail") && level.independent.includes("fin"));
    }
    const noseFirst = () => run(0.3, 120, 35, 8, -0.18);
    const pitched = noseFirst();
    assert(pitched.peak > 100 && pitched.independent.includes("nose"));
    assert.deepEqual(noseFirst(), pitched);
    assert.equal(run(0.3, 1, 5, 2).peak, 0);
    assert(run(0.7).peak > 3);
    assert.equal(run(0, 1, 5, 2).peak, 0);
  } finally {
    sim.dispose();
  }
});

test("a ditch floats, breached sections flood faster, and replay reproduces the sinking", () => {
  const sim = new FlightSim(fleet[0], 3);
  const run = (speed: number, sink: number, altitude: number) => {
    sim.reset();
    assert.equal(sim.flooding.size, 0);
    assert.equal(sim.ditched, false);
    sim.pos.set(0, altitude, 0);
    sim.vel.set(0, -sink, -speed);
    sim.throttle = 0;
    for (let tick = 0; tick < 180; tick++) sim.step([]);
    assert(sim.ditched && sim.water);
    const core = sim.parts[0];
    const level = () => sim.flooding.get(core)!.level;
    const floating = [core.mesh.position.y, level()];
    assert(floating[0] > 0 && floating[1] > 0 && floating[1] < 0.3);
    for (let tick = 0; tick < 2650; tick++) sim.step([]);
    assert(core.mesh.visible && core.mesh.position.y < -5 && level() > floating[1]);
    return { floating, level: level(), position: core.mesh.position.toArray() };
  };
  try {
    const gentle = run(1, 5, 2);
    const hard = run(120, 35, 8);
    assert(hard.floating[1] > gentle.floating[1]);
    assert.deepEqual(run(120, 35, 8), hard);
  } finally {
    sim.dispose();
  }
});

test("swimmers can reach a shoreline from the surface and cannot cut through terrain", () => {
  const shore = (x: number, z: number) => height(3, x, z);
  const x = 480;
  let z = 0;
  while (z > -550 && !shore(x, z)) z -= 0.25;
  assert(z > -550 && shore(x, z) > 0 && shore(x, z) < 0.35);

  const eye = new T.Vector3(x, -2, z + 0.25);
  const forward = new T.Vector3(0, 0, -1);
  assert(moveSwimmer(eye, forward, 0, 0.05, 3500, shore));
  assert.equal(eye.z, z + 0.25);
  const idle = new T.Vector3();
  assert(moveSwimmer(eye, idle, 1, 1, 3500, shore));
  assert.equal(eye.y, swimEye);
  assert(!moveSwimmer(eye, forward, 0, 0.05, 3500, shore));
  assert(eye.y > 1.2 && shore(eye.x, eye.z) > 0);

  eye.set(0, seabed + 0.86, 0);
  assert(moveSwimmer(eye, idle, -1, 0.05, 3500, shore));
  assert.equal(eye.y, seabed + 0.85);
});

test("touchdown loads distinguish safe landing, nose gear collapse and full breakup", () => {
  const s = fresh();
  const land = (sink: number) => {
    s.reset();
    s.gear = true;
    s.gearProgress = 1;
    s.pos.y = s.p.r * 2.7 + 0.01;
    s.vel.y = -sink;
    advance(s, 65);
    return s.fragments.pieces.length;
  };
  assert.equal(land(3), 0);
  assert(s.ground);
  const moderate = land(9);
  assert(moderate > 0 && moderate < 100 && s.ground);
  assert.deepEqual(
    s.parts.filter((q) => q.loose).map((q) => q.kind),
    ["gear"],
  );
  assert(land(80) > moderate * 10);
  assert(s.parts.every((q) => q.loose) && s.assemblies.size > 0);
  assert(s.fragments.pieces.every((q) => q.size.x < s.p.r));
});

test("speed, force and contact direction affect debris trajectories", () => {
  const s = fresh();
  function scatter(speed: number, power: number, axis: "x" | "z") {
    s.reset();
    s.vel.z = -speed;
    const normal = s.pos.clone().set(0, 0, 0);
    normal[axis] = 1;
    s.hit(s.parts[1], power, false, normal);
    return s.fragments.pieces.map((q) => q.vel.z);
  }
  const slow = scatter(30, 35, "x"),
    fast = scatter(140, 35, "x");
  assert(fast.length > slow.length);
  assert(scatter(140, 90, "x").length > fast.length);
  assert(fast.every((z) => z < 0));
  assert(scatter(140, 35, "z").reduce((a, b) => a + b) > 0);
});

test("five emergency inputs are deterministic and reset across engine layouts", () => {
  for (const id of [0, 8, 13, 15, 17, 19]) {
    const s = new Sim(fleet[id], 0, airport);
    for (const event of [
      "Wing break",
      "Engine failure",
      "Engine fire",
      "Cabin fire",
      "Cargo explosion",
    ] as const) {
      function fly() {
        s.step([], 0, 0, event);
        advance(s, 60);
        return [
          s.pos.toArray(),
          s.fuel,
          s.fragments.pieces.map((q) => q.pos.toArray()),
        ];
      }
      const result = fly();
      assert(s.events.has(event));
      switch (event) {
        case "Wing break":
          assert(s.roll > 0 && s.fragments.pieces.length > 0);
          break;
        case "Engine failure":
          assert.equal(s.runningEngines, s.p.n - 1);
          const expected = 1 - (61 * dt * s.throttle * (s.p.n - 1)) / (3600 * s.p.n);
          assert(Math.abs(s.fuel - expected) < 1e-10);
          assert(s.particles.some((a) => a.type === "smoke"));
          break;
        case "Engine fire":
          assert.equal(s.runningEngines, s.p.n - 1);
          assert(s.fuel < 1 && s.particles.some((a) => a.type === "fire"));
          break;
        case "Cabin fire":
          assert(
            s.parts[2].hp < 0.55 && s.runningEngines === s.p.n && s.fuel < 1,
          );
          break;
        case "Cargo explosion":
          assert(
            s.parts[4].loose && s.pitch < 0 && s.fragments.pieces.length > 0,
          );
          break;
      }
      s.reset();
      assert(!s.events.size && !s.fragments.pieces.length && !s.failed.size);
      assert.equal(s.runningEngines, s.p.n);
      assert.deepEqual(fly(), result);
      s.reset();
    }
  }
});

test("fleet breakup stays within the instance budget and settles", () => {
  for (const p of fleet) {
    const s = new Sim(p, 0, airport);
    s.pos.y = p.r;
    s.vel.y = -150;
    s.step([]);
    assert(
      s.fragments.pieces.length > 600 && s.fragments.pieces.length <= 1800,
      p.name,
    );
    s.drawFx();
    assert.equal(s.fragments.mesh.count, s.fragments.pieces.length);
    if (p.id === 0) {
      advance(s, 900);
      assert(s.fragments.pieces.some((q) => q.asleep));
      assert(s.fragments.pieces.every((q) => q.pos.y >= 0));
    }
  }
});

test("fires burn through their target and leave the other systems intact", () => {
  const s = fresh();
  for (const event of ["Engine fire", "Cabin fire"] as const) {
    s.reset();
    const target = s.target(event)!;
    s.step([], 0, 0, event);
    advance(s, 690);
    assert(target.loose && !target.mesh.visible);
    assert(s.fragments.pieces.length > 0 && !s.parts[0].loose);
    assert.equal(s.runningEngines, event === "Engine fire" ? 1 : 2);
  }
});

test("the blast cloud clears but the engine-side opening persists until reset", () => {
  const s = fresh();
  const engine = s.target("Engine fire")!;
  const hull = s.parts[0];
  const r = s.p.r;
  const blocked = (side: number) => {
    hull.mesh.updateMatrixWorld();
    const origin = new T.Vector3(side * 2 * r, 0.16 * r, engine.home.z)
      .sub(hull.home)
      .applyMatrix4(hull.mesh.matrixWorld);
    const direction = new T.Vector3(-side, 0, 0).applyQuaternion(hull.mesh.quaternion);
    return new T.Raycaster(origin, direction, 0, 1.6 * r)
      .intersectObject(hull.mesh, false).length > 0;
  };
  const cloud = () => s.particles.filter((p) => p.type === "blast");
  s.trigger("Engine fire");
  assert(blocked(engine.side) && !cloud().length);
  s.detach(engine, 36);
  assert(!blocked(engine.side) && blocked(-engine.side));
  assert(cloud().length > 0);
  advance(s, 30);
  assert(cloud().some((p) => p.pos.distanceTo(cloud()[0].pos) > r));
  advance(s, 200);
  assert(!cloud().length && !blocked(engine.side));
  s.reset();
  assert(blocked(engine.side) && hull.skin === hull.intact);
  s.dispose();
});

test("only a burning engine blasts on release and repeat blasts exhaust the seam", () => {
  const s = fresh();
  const first = s.target("Engine fire")!;
  const mount = s.parts[first.parent];
  s.trigger("Engine failure");
  s.detach(first, 36);
  assert.equal(s.burst, 0);
  assert.equal(mount.hp, 1);
  s.reset();
  s.trigger("Engine fire");
  assert.equal(s.burst, 0);
  assert.equal(mount.skin, mount.intact);
  advance(s, 420);
  assert(first.loose && !first.mesh.visible && s.burst > 0);
  assert(mount.hp < 1 && mount.skin !== mount.intact);
  const second = s.target("Engine fire")!;
  assert.equal(s.parts[second.parent].hp, 1);
  const remaining = s.parts[2].hp;
  assert(remaining > 0 && remaining < 1 && !s.parts[0].loose);
  const count = s.particles.length;
  s.detach(first, 70);
  assert.equal(s.particles.length, count);
  assert.equal(s.parts[2].hp, remaining);
  s.trigger("Engine fire");
  s.hit(second, 45);
  assert.equal(s.assemblies.size, 2);
  assert(s.assemblies.get(s.parts[2])!.includes(s.parts[1]));
  s.dispose();
});

test("a weakened seam separates into two moving bodies and replays after reset", () => {
  const s = fresh();
  const run = () => {
    s.reset();
    assert.equal(s.assemblies.size, 0);
    assert(s.parts.every((q) => q.skin === q.intact && q.hp === 1));
    const joint = s.parts[2];
    s.crush(joint, joint.mesh.position, new T.Vector3(1, 0, 0), 0.75);
    s.step([], 0, 0, "Engine fire");
    advance(s, 470);
    const core = s.parts[0];
    assert.equal(s.assemblies.size, 2);
    assert(core.fractureMask && joint.fractureMask);
    assert(core.vel.distanceTo(joint.vel) > 1);
    assert(
      core.mesh.position.distanceTo(joint.mesh.position) >
        core.home.distanceTo(joint.home),
    );
    return [core, joint].map((q) => q.mesh.position.toArray());
  };
  assert.deepEqual(run(), run());
  s.dispose();
});

test("an aft engine blast damages the tail and leaves the forward cabin intact", () => {
  const s = new Sim(fleet.find((p) => p.name.includes("Il-62"))!, 0, airport);
  const engine = s.target("Engine fire")!;
  s.trigger("Engine fire");
  s.crush(engine, engine.mesh.position, new T.Vector3(0, 1, 0), 1);
  assert(s.burst > 0 && !engine.mesh.visible);
  assert(s.parts[4].hp < 1 && !s.parts[4].loose);
  assert.notEqual(s.parts[3].skin, s.parts[3].intact);
  assert.equal(s.parts[2].hp, 1);
  assert.equal(s.parts[2].skin, s.parts[2].intact);
  s.dispose();
});

test("a severed wing keeps creased skin and sheds chips until a hard second impact", () => {
  const s = fresh();
  const wing = s.target("Wing break")!;
  const original = wing.mesh.geometry;
  s.trigger("Wing break");
  assert(wing.loose && wing.mesh.visible && wing.cohesion > 0);
  assert(wing.mesh.geometry.attributes.position.count > original.index!.count);
  const skin = wing.mesh.geometry.attributes;
  assert.equal(skin.surfaceFinish.count, skin.position.count);
  assert(skin.position.array.every(Number.isFinite));
  const chips = s.fragments.pieces.length;
  assert(chips > 0);
  wing.mesh.position.y = wing.radius;
  wing.vel.set(0, -50, 0);
  s.step([]);
  assert(!wing.mesh.visible && s.fragments.pieces.length > chips);
  s.reset();
  assert.equal(wing.mesh.geometry, original);
  assert(wing.mesh.visible && !wing.loose && !s.fragments.pieces.length);
});

test("exposed structural joints tear on both sides and connected joints stay closed", () => {
  for (const plane of fleet) {
    const s = new Sim(plane, 0, airport);
    const [, nose, forwardHull] = s.parts;
    const show = (part: (typeof s.parts)[number], mask: number) => {
      assert.equal(part.fractureMask, mask, plane.name);
      assert.equal(part.mesh.geometry === part.skin, !mask, plane.name);
      if (!mask) return;
      const positions = part.mesh.geometry.getAttribute("position").array;
      const skin = part.skin.getAttribute("position").array;
      assert(
        positions.some((value, i) => Math.abs(value - skin[i]) > 0.05),
        plane.name,
      );
      assert(positions.every(Number.isFinite), plane.name);
    };
    s.step([], 0, 0, "Cockpit separation");
    show(nose, 2);
    show(forwardHull, 1);
    const positions = forwardHull.mesh.geometry
      .getAttribute("position")
      .array.slice();
    s.reset();
    assert.equal(nose.mesh.geometry, nose.intact);
    assert.equal(forwardHull.mesh.geometry, forwardHull.intact);
    s.step([], 0, 0, "Cockpit separation");
    assert.deepEqual(
      forwardHull.mesh.geometry.getAttribute("position").array,
      positions,
    );

    s.reset();
    const root = s.parts.findIndex((part) => part.kind === "wing");
    const [inner, middle, tip] = s.parts.slice(root, root + 3);
    s.detach(middle, 20, new T.Vector3(middle.side, 0, 0));
    s.step([]);
    assert(s.assemblies.get(middle)?.includes(tip), plane.name);
    show(inner, 2);
    show(middle, 1);
    show(tip, 0);
  }
});

test("broadside pressure brakes a wing and can tear it apart while edge-on flight preserves it", () => {
  const s = fresh();
  function fly(angle: number) {
    s.reset();
    const wing = s.target("Wing break")!;
    s.trigger("Wing break");
    wing.mesh.rotation.set(angle, 0, 0);
    wing.spin.set(0, 0, 0);
    wing.vel.set(0, 0, -260);
    advance(s, 30);
    return { speed: wing.vel.length(), visible: wing.mesh.visible };
  }
  const edge = fly(0),
    broad = fly(Math.PI / 2);
  assert(edge.visible && !broad.visible);
  assert(broad.speed < edge.speed);
  assert.deepEqual(fly(Math.PI / 2), broad);
});

test("a moderate fuselage strike leaves recognizable wreckage while a fast normal impact pulverizes it", () => {
  const s = fresh();
  const hull = s.parts[2];
  s.hit(hull, 40);
  assert(hull.loose && hull.mesh.visible);
  advance(s, 10);
  assert(hull.mesh.visible);
  s.reset();
  s.hit(hull, 40, false, s.vel.clone().normalize().negate());
  assert(hull.loose && !hull.mesh.visible);
});

test("a hard runway crash leaves a mix of fractured sections and scattered debris", () => {
  const s = fresh();
  s.gear = true;
  s.gearProgress = 1;
  s.pos.y = s.p.r * 2.7 + 0.01;
  s.vel.y = -55;
  advance(s, 450);
  const wreckage = s.parts.filter((q) => q.loose && q.kind !== "gear");
  assert(wreckage.some((q) => q.mesh.visible && q.cohesion > 0));
  assert(wreckage.some((q) => !q.mesh.visible));
  assert(s.fragments.pieces.some((piece) => piece.asleep));
});

test("a nose-first dive leaves connected wing and tail assemblies through rollout and replay", () => {
  const s = fresh();
  function crash() {
    advance(s, 108, ["arrowup"]);
    advance(s, 340);
    const groups = [...s.assemblies];
    assert(
      groups.some(
        ([root, parts]) =>
          root.kind === "wing" && parts.some((q) => q.kind === "wing"),
      ),
    );
    assert(groups.some(([, parts]) => parts.some((q) => q.kind === "fin")));
    for (const [root, parts] of groups) {
      assert(root.mesh.visible);
      for (const part of parts) {
        assert(part.mesh.visible && part.loose);
        const separation = part.mesh.position.distanceTo(root.mesh.position);
        assert(Math.abs(separation - part.home.distanceTo(root.home)) < 1e-6);
      }
    }
    return s.parts.map((q) => q.mesh.position.toArray());
  }
  const first = crash();
  s.reset();
  assert(!s.assemblies.size && !s.carried.size);
  assert.deepEqual(crash(), first);
});

test("surviving skin loses area at the origins of its departing chips and resets", async () => {
  const { buckle, tear } = await import("../src/wreckage");
  const T = await import("three");
  const s = fresh();
  const q = s.parts.find((part) => part.kind === "wing")!;
  const intact = q.intact;
  buckle(q, 0.7);
  const area = (geometry: import("three").BufferGeometry) => {
    const p = geometry.attributes.position;
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3();
    let sum = 0;
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      sum += new T.Triangle(a, b, c).getArea();
    }
    return sum;
  };
  const before = area(q.mesh.geometry);
  let seed = 3;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const holes = tear(q, 0.7, rand);
  assert(area(q.mesh.geometry) < before);
  s.fragments.scatter(
    q.mesh,
    new T.Vector3(),
    new T.Vector3(0, 1, 0),
    20,
    s.p.r,
    rand,
    1,
    holes,
  );
  assert.equal(s.fragments.pieces.length, holes.length);
  holes.forEach((hole, i) => {
    const expected = hole.pos
      .clone()
      .applyQuaternion(q.mesh.quaternion)
      .add(q.mesh.position);
    assert(s.fragments.pieces[i].pos.distanceTo(expected) < 1e-8);
  });
  s.reset();
  assert.equal(q.mesh.geometry, intact);
});

test("detached geometry and rotated shards contact the terrain at their visible surfaces", () => {
  const s = fresh();
  const wing = s.parts.find((q) => q.kind === "wing")!;
  s.detach(wing, 10, new T.Vector3(0, 1, 0));
  wing.mesh.position.set(0, 0, 0);
  wing.mesh.rotation.set(0.2, 0.1, 0.35);
  wing.vel.set(0, 0, 0);
  wing.spin.set(0, 0, 0);
  const shard = {
    pos: wing.home.clone().set(100, 0, 0),
    vel: wing.home.clone().set(1, 0, 0),
    spin: wing.home.clone().set(0, 0, 0),
    rotation: wing.mesh.rotation.clone().set(0, 0, Math.PI / 2),
    size: wing.home.clone().set(4, 0.2, 2),
    asleep: false,
  };
  s.fragments.pieces.push(shard);
  s.step([]);
  const v = wing.home.clone();
  let min = Infinity;
  for (const part of [wing, ...(s.assemblies.get(wing) ?? [])]) {
    const geometry = part.mesh.geometry.attributes.position;
    for (let i = 0; i < geometry.count; i++) {
      v.fromBufferAttribute(geometry, i)
        .applyQuaternion(part.mesh.quaternion)
        .add(part.mesh.position);
      min = Math.min(min, v.y);
    }
  }
  assert(Math.abs(min) < 0.001, `wing surface gap: ${min}`);
  let shardMin = Infinity;
  const vertices = s.fragments.mesh.geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    v.fromBufferAttribute(vertices, i)
      .multiply(shard.size)
      .applyEuler(shard.rotation)
      .add(shard.pos);
    shardMin = Math.min(shardMin, v.y);
  }
  assert(Math.abs(shardMin) < 0.001, `shard surface gap: ${shardMin}`);

  wing.mesh.position.set(0, 8, 0);
  wing.vel.set(4, -3, 0);
  wing.spin.set(0.3, 0.2, 0.4);
  advance(s, 830);
  assert(wing.mesh.visible && shard.asleep);
  assert(new T.Box3().setFromObject(wing.mesh, true).min.y < 0.7);
  const rest = wing.mesh.position.clone();
  advance(s, 60);
  assert(wing.mesh.position.distanceTo(rest) < 1e-6);
  const lowest = Math.min(
    ...[wing, ...(s.assemblies.get(wing) ?? [])].map(
      ({ mesh }) => new T.Box3().setFromObject(mesh, true).min.y,
    ),
  );
  assert(Math.abs(lowest) < 0.001);
  assert(
    Math.abs(
      groundCorrection(
        s.map,
        s.fragments.mesh.geometry,
        shard.pos,
        new T.Quaternion().setFromEuler(shard.rotation),
        shard.size,
      ),
    ) < 0.001,
  );
});

test("wreckage follows sloping terrain across aircraft and shards still sink in water", () => {
  for (const plane of [fleet[0], fleet[5], fleet[15]]) {
    const s = new Sim(plane, 2);
    const part = s.parts.find((q) => q.kind === "engine")!;
    s.detach(part, 5, new T.Vector3(0, 1, 0));
    part.mesh.position.set(400, height(2, 400, 30) - 20, 30);
    part.mesh.rotation.set(0.2, 0.4, -0.3);
    part.vel.set(0, 0, 0);
    part.spin.set(0, 0, 0);
    s.step([]);
    let min = Infinity;
    const point = new T.Vector3();
    for (const member of [part, ...(s.assemblies.get(part) ?? [])]) {
      const vertices = member.mesh.geometry.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        point
          .fromBufferAttribute(vertices, i)
          .applyQuaternion(member.mesh.quaternion)
          .add(member.mesh.position);
        min = Math.min(min, point.y - height(2, point.x, point.z));
      }
    }
    assert(Math.abs(min) < 0.001, `${plane.name}: terrain gap ${min}`);
  }
  const s = new Sim(fleet[0], 3);
  const piece = {
    pos: new T.Vector3(0, -0.5, 0),
    vel: new T.Vector3(0, -1, 0),
    spin: new T.Vector3(),
    rotation: new T.Euler(),
    size: new T.Vector3(1, 0.2, 1),
    asleep: false,
  };
  s.fragments.pieces.push(piece);
  s.fragments.step(3, 1 / 90);
  assert(piece.pos.y < -0.5 && !piece.asleep);
});

test("eleven new emergencies affect flight and replay across fleet layouts", () => {
  assert.equal(emergencies.length, 27);
  for (const id of [0, 8, 13, 15, 17, 19]) {
    const s = new Sim(fleet[id], 0, airport);
    for (const event of emergencies.slice(5, 17)) {
      if (event === "Midair Collision") continue;
      function fly() {
        s.step([], 0, 0, event);
        assert(s.events.has(event) && !s.target(event), event);
        advance(s, 45);
        switch (event) {
          case "Cockpit separation":
            assert(s.controlsLost && !s.parts[0].loose);
            assert.equal(
              s.runningEngines,
              s.parts.filter((q) => q.kind === "engine" && q.parent !== 1)
                .length,
            );
            break;
          case "Tail separation":
            assert(
              s.parts
                .filter((q) => ["tail", "fin", "stabilizer"].includes(q.kind))
                .every((q) => q.loose),
            );
            assert(
              !s.target("Rudder jam") &&
                !s.target("Elevator jam") &&
                !s.controlsLost,
            );
            break;
          case "Hard-over aileron":
            assert(s.roll < -0.15);
            break;
          case "Rudder jam":
            assert(s.yaw > 0.05);
            break;
          case "Elevator jam":
            assert(s.pitch > 0.025);
            break;
          case "Flap asymmetry":
            assert(s.roll > 0.1);
            break;
          case "Landing gear jam":
            s.step(["g"]);
            assert(!s.gear);
            break;
          case "Fuel leak":
            assert(s.fuel < 0.97 && s.particles.some((q) => q.type === "leak"));
            break;
          case "Total engine failure":
            assert.equal(s.runningEngines, 0);
            assert(!s.target("Engine failure"));
            break;
          case "Severe turbulence":
            assert(s.pos.y > 90.25);
            break;
          case "Windshear":
            assert(s.pos.y < 89.9);
            break;
        }
        return [
          s.pos.toArray(),
          s.vel.toArray(),
          s.pitch,
          s.roll,
          s.yaw,
          s.fuel,
          s.seed,
        ];
      }
      assert(s.target(event), `${s.p.name}: ${event}`);
      const result = fly();
      s.reset();
      assert(!s.controlsLost && !s.events.size && s.fuel === 1);
      assert.deepEqual(fly(), result, `${s.p.name}: ${event}`);
      s.reset();
    }
  }
});

for (const event of emergencies.slice(17)) {
  test(`${event} affects gameplay, replays exactly and resets`, () => {
    const runway = event === "Brake failure" || event === "Main tire blowout";
    for (const id of [0, 8, 17]) {
      const s = runway
        ? new FlightSim(fleet[id], 0, airport)
        : new Sim(fleet[id], 0, airport);
      function fly(fault: boolean) {
        s.reset();
        assert(!s.events.size && !s.active(event));
        if (runway) {
          assert(!s.target("Main tire blowout"));
          s.vel.z = -32;
        }
        if (event === "Flaps jammed") s.step(["f"]);
        assert(s.target(event), event);
        const keys = runway
          ? event === "Brake failure"
            ? ["b"]
            : []
          : event === "Hydraulic pressure loss"
            ? ["arrowdown", "arrowleft", "q"]
            : event === "Throttle stuck"
              ? ["s"]
              : [];
        s.step(
          event === "Flaps jammed" ? ["f"] : keys,
          0,
          0,
          fault ? event : undefined,
        );
        advance(s, 44, keys);
        assert.equal(s.active(event), fault);
        if (fault) assert(!s.target(event));
        return {
          pos: s.pos.toArray(),
          vel: s.vel.toArray(),
          speed: s.vel.length(),
          pitch: s.pitch,
          roll: s.roll,
          yaw: s.yaw,
          throttle: s.throttle,
          flaps: s.flaps,
        };
      }
      const normal = fly(false);
      const result = fly(true);
      assert.deepEqual(fly(true), result);
      switch (event) {
        case "Trim runaway":
          assert(s.pitch < -0.03);
          advance(s, 45, ["arrowdown"]);
          assert(s.pitch > 0);
          break;
        case "Hydraulic pressure loss":
          for (const axis of ["pitch", "roll", "yaw"] as const)
            assert(s[axis] > 0 && s[axis] < normal[axis]);
          break;
        case "Wing icing":
          assert(s.pos.y < normal.pos[1]);
          s.vel.set(0, 0, -s.p.stall * 1.1);
          s.step([]);
          assert(!s.stall);
          advance(s, 400);
          s.vel.set(0, 0, -s.p.stall * 1.1);
          s.step([]);
          assert(s.stall);
          break;
        case "Crosswind gust": {
          assert(s.pos.x > 1);
          advance(s, 230);
          const x = s.pos.x;
          advance(s, 45);
          assert(!s.active(event) && Math.abs(s.pos.x - x) < 0.001);
          break;
        }
        case "Brake failure":
          assert(result.speed > normal.speed + 5);
          break;
        case "Main tire blowout":
          assert(result.speed < normal.speed && Math.abs(s.pos.x) > 0.1);
          break;
        case "Throttle stuck":
          assert(s.throttle === 0.66 && normal.throttle < s.throttle);
          break;
        case "Flaps jammed":
          assert(s.flaps && !normal.flaps && !s.target("Flap asymmetry"));
          break;
        case "Airspeed indicator failure":
          assert.deepEqual(result, normal);
          break;
        case "Compressor surge":
          assert(result.speed < normal.speed);
          advance(s, 140);
          assert(!s.active(event) && s.runningEngines === s.p.n);
          const speed = s.vel.length();
          advance(s, 30);
          assert(s.vel.length() > speed);
          break;
      }
      s.reset();
      assert.deepEqual(fly(false), normal);
      s.dispose();
    }
  });
}

test("a blowout shreds one tire and lowers the remaining gear impact margin", () => {
  for (const id of [0, 3, 17]) {
    const s = new FlightSim(fleet[id], 0, airport);
    s.vel.z = -20;
    const gear = s.target("Main tire blowout")!;
    const { start, end } = gear.outerTire!;
    const original = gear.intact.attributes.position.array;
    const power = 8 * (1 + s.p.r * 0.05);
    s.hit(gear, power);
    assert(!gear.loose);
    function roll() {
      s.reset();
      assert.equal(gear.mesh.geometry, gear.intact);
      assert.equal(gear.hp, 1);
      s.vel.z = -20;
      gear.hp = 0.9;
      s.step([], 0, 0, "Main tire blowout");
      advance(s, 60);
      assert(!gear.loose && gear.hp > 0 && gear.hp < 0.9);
      const damaged = gear.skin.attributes.position.array;
      assert.deepEqual(damaged.slice(0, start * 3), original.slice(0, start * 3));
      assert.deepEqual(damaged.slice(end * 3), original.slice(end * 3));
      assert.notDeepEqual(damaged, original);
      s.hit(gear, power);
      assert(gear.loose);
      return damaged.slice();
    }
    assert.deepEqual(roll(), roll());
    s.dispose();
  }
});

test("surge leaves repeatable scorch, partial power and asymmetric yaw", () => {
  for (const id of [0, 3, 17, 22]) {
    const s = new FlightSim(fleet[id], 0, airport);
    s.throttle = 1;
    const engine = s.target("Compressor surge")!;
    advance(s, 30);
    const normal = s.vel.length();
    function run() {
      s.reset();
      assert.equal(engine.mesh.geometry, engine.intact);
      assert.equal(engine.hp, 1);
      s.throttle = 1;
      s.trigger("Compressor surge");
      // Wait at idle, then compare acceleration from the same standing start.
      s.throttle = 0;
      advance(s, 200);
      assert(!s.active("Compressor surge") && !engine.loose);
      assert.equal(s.runningEngines, s.p.n);
      s.throttle = 1;
      advance(s, 30);
      assert(s.vel.length() > 0 && s.vel.length() < normal);
      if (s.p.n > 1) assert(s.yaw * engine.side < 0);
      else assert.equal(s.yaw, 0);
      const colors = engine.skin.attributes.color.array;
      assert.notDeepEqual(colors, engine.intact.attributes.color.array);
      return [colors.slice(), s.yaw, s.vel.length()];
    }
    assert.deepEqual(run(), run());
    s.trigger("Total engine failure");
    assert.equal(s.runningEngines, 0);
    const yaw = s.yaw;
    advance(s, 10);
    assert.equal(s.yaw, yaw);
    if (s.p.n > 1) {
      s.reset();
      s.throttle = 1;
      s.trigger("Engine failure");
      assert(s.failed.has(engine));
      assert.notEqual(s.target("Compressor surge"), engine);
    }
    s.dispose();
  }
});

test("new emergencies require the right flight phase and working components", () => {
  const s = new FlightSim(fleet[0], 0, airport);
  assert(
    !s.target("Crosswind gust") &&
      !s.target("Wing icing") &&
      !s.target("Trim runaway"),
  );
  assert(!s.target("Compressor surge"));
  s.trigger("Flap asymmetry");
  assert(!s.target("Flaps jammed"));
  s.trigger("Total engine failure");
  assert(!s.target("Throttle stuck"));
  s.ground = false;
  assert(!s.target("Main tire blowout") && !s.target("Brake failure"));
  s.trigger("Elevator jam");
  assert(!s.target("Trim runaway"));
  s.dispose();
});

test("emergencies are unavailable after losing their required components or fuel", () => {
  const s = fresh();
  s.step(["g"]);
  s.step(["g"], 0, 0, "Landing gear jam");
  assert(s.gear, "the jam freezes gear before same-tick commands");
  s.reset();
  s.trigger("Wing break");
  assert(!s.target("Flap asymmetry"));
  s.detach(s.target("Hard-over aileron")!, 42);
  assert(!s.target("Hard-over aileron"));
  s.reset();
  s.ground = true;
  assert(!s.target("Severe turbulence") && !s.target("Windshear"));
  s.fuel = 0;
  assert(!s.target("Fuel leak") && !s.target("Total engine failure"));
});

test("cockpit loss causes gradual descent and impact while rejecting pilot commands", () => {
  const s = fresh();
  for (const source of ["menu", "damage"] as const) {
    function fly(commands: boolean) {
      s.reset();
      s.step(["g", "b"]);
      if (source === "damage") {
        s.hit(s.parts[1], 30);
        assert(s.controlsLost && !s.brake && !s.parts[0].loose);
      }
      const keys = commands
        ? ["w", "b", "arrowdown", "arrowright", "q", "g", "f"]
        : [];
      const trace = [];
      const startHeight = s.pos.y;
      for (let i = 0; i < 5400 && !s.parts[0].loose; i++) {
        s.step(
          keys,
          commands ? 0.9 : 0,
          commands ? -0.9 : 0,
          i === 0 && source === "menu" ? "Cockpit separation" : undefined,
        );
        assert(s.controlsLost && !s.brake && s.gear && !s.flaps);
        assert.equal(s.throttle, 0.66);
        if (i === 89) {
          assert(s.pos.y < startHeight, `${source}: descending after one second`);
          assert(s.pos.y > startHeight - 10, `${source}: descent is gradual`);
        }
        trace.push([
          s.pos.toArray(),
          s.vel.toArray(),
          s.pitch,
          s.roll,
          s.yaw,
          s.parts[0].loose,
        ]);
      }
      assert(s.pos.z < -100 && s.parts[0].loose && s.pos.y < 15, `${source}: ground impact`);
      assert(s.time > 5 && s.time < 60, `${source}: eventual impact`);
      return trace;
    }
    assert.deepEqual(fly(true), fly(false));
  }
  s.reset();
  s.step(["w", "b", "g", "f", "arrowdown", "arrowleft", "q"], 0, 0);
  assert(!s.controlsLost && s.brake && s.gear && s.flaps && s.throttle > 0.66);
  assert(s.pitch > 0 && s.roll > 0 && s.yaw > 0);
});

test("cockpit loss progressively pitches the aircraft farther down", () => {
  const s = fresh();
  for (const source of ["menu", "damage"] as const) {
    s.reset();
    s.pos.y = 500;
    for (const part of s.parts) part.mesh.position.copy(part.home).add(s.pos);
    if (source === "menu") s.trigger("Cockpit separation");
    else s.hit(s.parts[1], 30);
    advance(s, 180);
    const initialPitch = s.pitch;
    const initialHeight = s.pos.y;
    advance(s, 540);
    assert(initialPitch < -0.035, `${source}: initial nose drop`);
    assert(s.pitch < initialPitch - 0.05, `${source}: steeper later pitch`);
    assert(s.pos.y < initialHeight && !s.parts[0].loose, `${source}: still descending`);
  }
  s.dispose();
});

test("terrain lookahead warns before flat impact and suppresses post-impact alerts", () => {
  const s = fresh();
  s.trigger("Cockpit separation");
  let sink = 0;
  let terrain = 0;
  while (!s.impact && s.time < 60) {
    s.step([]);
    const warning = terrainWarning(s);
    if (warning === "sink" && !sink) sink = s.time;
    if (warning === "terrain" && !terrain) terrain = s.time;
  }
  assert(sink > 0 && terrain > sink);
  assert(s.impact - terrain > 2.8 && s.impact - terrain < 4);
  assert.equal(terrainWarning(s), undefined);
});

test("level flight toward rising terrain warns while retreating and normal landings stay quiet", () => {
  const mountains = new Sim(fleet[0], 2);
  mountains.gear = true;
  mountains.gearProgress = 1;
  mountains.pos.set(0, 70, 0);
  mountains.vel.set(115, 0, 0);
  assert.equal(terrainWarning(mountains), "terrain");
  mountains.vel.set(0, 0, -115);
  assert.equal(terrainWarning(mountains), undefined);
  const s = fresh();
  s.step(["g", "arrowup"]);
  advance(s, 7, ["arrowup"]);
  for (let i = 0; i < 2000 && !s.ground; i++) {
    s.step([]);
    assert.equal(terrainWarning(s), undefined);
  }
  assert(s.ground && !s.impact);
});

test("midair collision supports every fleet aircraft, including a matching player model", () => {
  const s = fresh();
  try {
    for (const aircraft of fleet) {
      assert(s.target("Midair Collision"));
      s.step([], 0, 0, { event: "Midair Collision", aircraftId: aircraft.id });
      const encounter = s.encounter!;
      assert.equal(encounter.aircraft.p, aircraft);
      assert.equal(encounter.contactTime, undefined);
      assert(encounter.aircraft.pos.distanceTo(s.pos) > 50);
      assert(s.parts.every((part) => part.hp === 1));
      assert(!s.target("Midair Collision"));
      for (let i = 0; i < 270 && encounter.contactTime === undefined; i++)
        s.step([]);
      assert(encounter.contactTime && encounter.contactTime > 1, aircraft.name);
      assert(
        s.impact && encounter.strike.part.skin !== encounter.strike.part.intact,
        aircraft.name,
      );
      assert(
        s.fragments.pieces.length && s.particles.some((p) => p.type === "fire"),
        aircraft.name,
      );
      assert(
        encounter.embedded ||
          encounter.aircraft.parts.some((part) => part.loose),
        aircraft.name,
      );
      assert(s.pos.y > 50);
      s.reset();
      assert.equal(s.encounter, undefined);
      assert.equal(encounter.aircraft.root.parent, null);
      assert(!s.events.size && !s.impact && !s.fragments.pieces.length);
    }
  } finally {
    s.dispose();
  }
});

test("repeatable emergencies use a fresh engine or wing target", () => {
  const s = fresh();
  try {
    for (const event of ["Engine fire", "Engine failure"] as const) {
      const first = s.target(event)!;
      s.step([], 0, 0, event);
      const second = s.target(event)!;
      assert(second && first !== second);
      s.step([], 0, 0, event);
      assert.equal(s.runningEngines, 0);
      assert(!s.target(event));
      if (event === "Engine fire")
        assert(first.heat === 2 && second.heat === 2);
      s.reset();
    }
    const first = s.target("Wing break")!;
    s.step([], 0, 0, "Wing break");
    const second = s.target("Wing break")!;
    assert(second && first !== second);
    s.step([], 0, 0, "Wing break");
    assert(first.loose && second.loose);
    assert(!s.target("Wing break"));
  } finally {
    s.dispose();
  }
});

test("a second collision preserves the first aircraft, cabin and damage, and replays after reset", () => {
  const s = fresh();
  function fly() {
    const event = {
      event: "Midair Collision",
      aircraftId: 17,
      seed: 6,
    } as const;
    s.step([], 0, 0, event);
    const first = s.encounter!;
    assert(!s.target(event.event));
    advance(s, 255);
    assert(first.contactTime && s.target(event.event));
    const cabin = s.cabin;
    const damaged = first.strike.part.skin;
    const firstPosition = first.aircraft.pos.clone();

    s.step([], 0, 0, { ...event, seed: 110000 });
    const second = s.encounter!;
    assert(second !== first && !second.contactTime);
    assert.equal(s.cabin, cabin);
    assert.equal(first.strike.part.skin, damaged);
    advance(s, 255);
    assert(second.contactTime && second.contactTime > first.contactTime);
    assert.equal(first.aircraft.root.parent, s.root);
    assert(first.aircraft.pos.distanceTo(firstPosition) > 1);
    const result = [
      s.pos.toArray(),
      s.parts.map((q) => q.hp),
      first.aircraft.pos.toArray(),
      second.aircraft.pos.toArray(),
    ];
    s.reset();
    assert(!s.cabin && !s.encounter);
    assert(!first.aircraft.root.parent && !second.aircraft.root.parent);
    return result;
  }
  try {
    assert.deepEqual(fly(), fly());
  } finally {
    s.dispose();
  }
});

test("recorded collision input reproduces approach, contact and wreckage after reset", () => {
  const s = new Sim(fleet[18], 0, airport);
  const event: EmergencyAction = { event: "Midair Collision", aircraftId: 18 };
  function fly() {
    advance(s, 60);
    s.step(["arrowright"], 0, 0, event);
    advance(s, 80, ["arrowright", "arrowdown"]);
    const incomingPosition = s.encounter?.aircraft.pos.toArray();
    advance(s, 200);
    assert(s.encounter?.contactTime && s.impact);
    return {
      aircraft: s.encounter.aircraft.p.id,
      incomingPosition,
      contact: s.encounter.contactTime,
      damage: s.parts.map((part) => part.hp),
      debris: s.fragments.pieces.map((piece) => piece.pos.toArray()),
      incomingDebris: s.encounter.aircraft.fragments.pieces.map((piece) =>
        piece.pos.toArray(),
      ),
    };
  }
  const original = fly();
  s.reset();
  assert.deepEqual(fly(), original);
  s.dispose();
});

test("landing gear doors, extension, reversal, jam and reset", () => {
  for (const plane of [fleet[0], fleet[8], fleet[17]]) {
    const s = new Sim(plane, 0, world(0));
    s.step(["g"]);
    for (let i = 0; i < 35; i++) s.step([]);
    assert(s.gearProgress > 0 && s.gearProgress < 0.25);
    assert(
      s.parts
        .filter((part) => part.kind === "gear")
        .every((part) => !part.mesh.visible),
    );
    assert(s.gearDoors.some(({ hinge }) => Math.abs(hinge.rotation.z) > 0.1));
    for (let i = 0; i < 80; i++) s.step([]);
    const midway = s.gearProgress;
    assert(midway > 0.25 && midway < 1);
    assert(
      s.parts
        .filter((part) => part.kind === "gear")
        .every((part) => part.mesh.visible),
    );
    s.step(["g"]);
    assert(s.gearProgress < midway);
    s.step(["g"]);
    assert(s.gearProgress > midway - 1 / 270 - 1e-8);
    s.trigger("Landing gear jam");
    const frozen = s.gearProgress;
    for (let i = 0; i < 20; i++) s.step([]);
    assert.equal(s.gearProgress, frozen);
    s.reset();
    assert.equal(s.gearProgress, 0);
    for (let i = 0; i < 300; i++) s.step(i === 0 ? ["g"] : []);
    assert.equal(s.gearProgress, 1);
    s.dispose();
  }
});

test("Il-76 cargo gear contacts the runway and each turbofan detaches independently", () => {
  const p = fleet[27];
  assert.equal(p.name, "Ilyushin Il-76");
  assert.equal(p.type, "Cargo");
  const deck = layout(p);
  assert(deck.cargo && deck.rows.length > 0);
  const s = new FlightSim(p, 0, airport);
  for (const gear of s.parts.filter((q) => q.kind === "gear")) {
    const gap = groundCorrection(
      0,
      gear.mesh.geometry,
      gear.mesh.position,
      gear.mesh.quaternion,
    );
    assert(Math.abs(gap) < 0.01);
  }
  const engines = s.parts.filter((q) => q.kind === "engine");
  assert.equal(new Set(engines.map((q) => q.home.x)).size, 4);
  for (const engine of engines) {
    const wing = s.parts[engine.parent];
    assert(wing.kind === "wing" && wing.side === engine.side);
    assert(engine.home.y < wing.home.y && engine.rotor);
    s.hit(engine, 31);
    assert(engine.loose && s.runningEngines === 3);
    assert(engines.every((other) => other === engine || other.hp === 1));
    s.reset();
  }
  for (let i = 0; i < 1100; i++) s.step(["w"]);
  assert(s.ground && -s.vel.z > p.stall);
  for (let i = 0; i < 50; i++) s.step(["w", "arrowdown"]);
  s.step(["g"]);
  for (let i = 0; i < 350; i++) s.step([]);
  assert(!s.ground && s.pos.y > 50 && s.gearProgress === 0);
  s.dispose();
});

test("Il-62 rotates from the runway, retracts gear and loses each aft engine independently", () => {
  const p = fleet[26];
  assert.equal(p.name, "Ilyushin Il-62");
  assert.equal(p.type, "Commercial");
  const s = new FlightSim(p, 0, airport);
  const engines = s.parts.filter((part) => part.kind === "engine");
  assert.deepEqual(engines.map((part) => part.side), [-1, -1, 1, 1]);
  assert.equal(new Set(engines.map((part) => part.home.x)).size, 4);
  for (const engine of engines) {
    assert(engine.home.z > p.l / 4 && engine.parent === 3 && engine.rotor);
    s.hit(engine, 31);
    assert(engine.loose && s.runningEngines === 3);
    assert(engines.every((part) => part === engine || part.hp === 1));
    s.reset();
  }
  const takeoff = () => {
    for (let i = 0; i < 1100; i++) s.step(["w"]);
    assert(s.ground && -s.vel.z > p.stall);
    for (let i = 0; i < 50; i++) s.step(["w", "arrowdown"]);
    assert(!s.ground);
    s.step(["g"]);
    for (let i = 0; i < 350; i++) s.step([]);
    assert(s.pos.y > 50 && s.gearProgress === 0);
    s.trigger("Engine failure");
    assert.equal(s.runningEngines, 3);
    return s.pos.toArray();
  };
  const position = takeoff();
  s.reset();
  assert.deepEqual(takeoff(), position);
  s.dispose();
});

test("four trijets have independent wing or aft engines and a centre engine attached to the tail", () => {
  for (const p of fleet.slice(22, 26)) {
    const s = new Sim(p, 0, airport);
    const engines = s.parts.filter((q) => q.kind === "engine");
    assert.deepEqual(
      engines.map((q) => q.side),
      [-1, 1, 0],
    );
    assert.equal(engines[2].home.x, 0);
    assert(engines[2].home.y > p.r);
    assert.equal(s.parts[engines[2].parent].kind, "tail");
    assert.equal(engines[0].home.z > 0, p.name === "Boeing 727");
    s.trigger("Engine failure");
    assert.equal(s.runningEngines, 2);
    s.trigger("Total engine failure");
    assert.equal(s.runningEngines, 0);
    s.reset();
    s.trigger("Tail separation");
    assert(engines[2].loose && s.runningEngines === 2);
    s.dispose();
  }
});
test("727 wheels-up approach sheds panels and chunks progressively, stops, and replays identically", () => {
  const s = new Sim(fleet[25], 0, airport);
  const fly = () => {
    advance(s, 17, ["arrowup", "s"]);
    advance(s, 1333, ["s"]);
    assert(s.belly && s.ground && !s.parts[0].loose);
    const initial = s.fragments.pieces.length;
    assert(initial > 0 && s.parts[0].skin !== s.parts[0].intact);
    assert(s.vel.length() > 75);
    advance(s, 1050);
    assert.equal(s.vel.length(), 0);
    assert(s.fragments.pieces.length > initial);
    assert(s.fragments.pieces.some((q) => q.size.x > s.p.r));
    assert(s.fragments.pieces.some((q) => q.asleep));
    const count = s.fragments.pieces.length;
    advance(s, 90);
    assert.equal(s.fragments.pieces.length, count);
    return [s.pos.toArray(), ...s.fragments.pieces.map((q) => q.pos.toArray())];
  };
  const expected = fly();
  s.reset();
  assert(!s.belly && s.parts.every((q) => q.skin === q.intact));
  assert.deepEqual(fly(), expected);
  s.dispose();
});
test("missing main gear and partial extension allow a skid while a severe wheels-up strike breaks the core", () => {
  const s = new Sim(fleet[25], 0, airport);
  for (const extension of [0.35, 1]) {
    s.reset();
    s.gear = true;
    s.gearProgress = extension;
    if (extension === 1)
      s.detach(
        s.parts.find((q) => q.kind === "gear" && q.side === 1)!,
        15,
      );
    s.pos.y = s.p.r + 0.01;
    s.vel.set(0, -2, -70);
    advance(s, 10);
    assert(
      s.belly && !s.parts[0].loose && s.parts[0].skin !== s.parts[0].intact,
    );
  }
  s.reset();
  s.pos.y = s.p.r + 0.01;
  s.vel.set(0, -76, -90);
  advance(s, 3);
  assert(!s.belly && s.parts[0].loose);
  s.dispose();
});
test("higher sink rate and speed accelerate underside damage", () => {
  const s = new Sim(fleet[25], 0, airport);
  const land = (sink: number, speed: number) => {
    s.reset();
    s.pos.y = s.p.r + 0.01;
    s.vel.set(0, -sink, -speed);
    advance(s, 90);
    assert(s.belly && !s.parts[0].loose);
    return s.fragments.pieces.length;
  };
  const gentle = land(1, 70);
  assert(gentle > 0);
  assert(land(10, 70) > gentle);
  assert(land(1, 120) > gentle);
  s.dispose();
});

test("Cessna roof strike opens only the struck skin and carries the aircraft through a bank", () => {
  const s = new Sim(fleet[3], 0, airport);
  try {
    s.trigger({ event: "Midair Collision", aircraftId: 17, seed: 6 });
    const e = s.encounter!;
    const { part, pos, normal } = e.strike;
    const probe = (offset: T.Vector3) => {
      part.mesh.updateMatrixWorld();
      const axis = normal.clone().applyQuaternion(part.mesh.quaternion);
      const ray = new T.Raycaster(
        part.mesh
          .localToWorld(pos.clone().add(offset))
          .addScaledVector(axis, 2),
        axis.negate(),
        0,
        3,
      );
      return ray.intersectObject(part.mesh, false).length;
    };
    assert(normal.y > 0.9 && probe(new T.Vector3()));
    advance(s, 280);
    assert(e.embedded);
    assert.equal(probe(new T.Vector3()), 0);
    assert(probe(new T.Vector3(0, 0, 6)));
    assert(
      s.parts.every(
        (q) => !q.loose && (q === part || (q.skin === q.intact && q.hp === 1)),
      ),
    );
    assert(s.fragments.pieces.length > 10);
    const relative = () => part.mesh.worldToLocal(e.aircraft.pos.clone());
    const before = relative();
    const occupants = s.cabin!.people;
    const escaped = occupants.find((h) => h.outside)!;
    assert(escaped && occupants.some((h) => h.pilot && !h.released));
    assert(occupants.every((h) => h.part === part || !h.released));
    const vy = escaped.velocity.y;
    const seatRotation = escaped.body!.seatRotation.clone();
    advance(s, 90, ["arrowright"]);
    assert(Math.abs(s.roll) > 0.1);
    part.mesh.updateMatrixWorld();
    assert(before.distanceTo(relative()) < 1e-5);
    assert(escaped.velocity.y < vy);
    assert(escaped.body!.seatPosition.distanceTo(escaped.pos) > 1);
    assert(escaped.body!.seatRotation.angleTo(seatRotation) > 0.1);
    s.reset();
    assert(!s.cabin && !s.encounter && part.skin === part.intact);
  } finally {
    s.dispose();
  }
});

test("recorded seeds vary approach and actual roof, side, wing and tail contacts", () => {
  const s = new Sim(fleet[3], 0, airport);
  try {
    const locations = new Set<string>();
    for (const seed of [6, 37000, 69000, 110000]) {
      s.reset();
      s.trigger({ event: "Midair Collision", aircraftId: 18, seed });
      const e = s.encounter!;
      const { normal, part } = e.strike;
      locations.add(
        part.kind === "core" ? (normal.y > 0.8 ? "roof" : "side") : part.kind,
      );
      advance(s, 265);
      assert(e.contactTime && part.skin !== part.intact);
      assert(s.parts.every((q) => q === part || q.hp === 1));
    }
    assert.deepEqual(
      locations,
      new Set(["roof", "side", "wing", "stabilizer"]),
    );
  } finally {
    s.dispose();
  }
});

test("a lodged light aircraft follows a detached wing until the wing disintegrates", () => {
  const s = new Sim(fleet[3], 0, airport);
  try {
    s.trigger({ event: "Midair Collision", aircraftId: 17, seed: 69000 });
    advance(s, 275);
    const e = s.encounter!;
    const wing = e.strike.part;
    assert(e.embedded && wing.kind === "wing");
    assert.equal(e.aircraft.cabin!.people.length, 4);
    assert.equal(e.aircraft.cabin!.people.filter((h) => h.pilot).length, 1);
    assert(s.cabin!.people.every((h) => !h.released));
    const relative = () =>
      e.aircraft.pos
        .clone()
        .sub(wing.mesh.position)
        .applyQuaternion(wing.mesh.quaternion.clone().invert());
    const initial = relative();
    s.detach(wing, 21);
    advance(s, 12);
    assert(wing.loose && wing.mesh.visible && e.embedded);
    assert(relative().distanceTo(initial) < 1e-5);
    s.shatter(wing, 90, new T.Vector3(0, 1, 0), wing.vel);
    s.step([]);
    assert(!e.embedded);
  } finally {
    s.dispose();
  }
});

test("an intact roof retains occupants even under an outward impulse", () => {
  const s = new Sim(fleet[3], 0, airport);
  try {
    s.trigger({ event: "Midair Collision", aircraftId: 17, seed: 6 });
    const { part, pos, normal } = s.encounter!.strike;
    s.cabin!.impulse(part, pos, normal, 2.5, 60);
    advance(s, 20);
    assert(s.cabin!.people.every((h) => !h.released));
    assert(
      s.cabin!.people.some((h) => h.pilot && h.pos.distanceTo(h.seat) > 0),
    );
  } finally {
    s.dispose();
  }
});

test("flat ground correction matches transformed vertices at every sampling stride", () => {
  const geometry = new T.BoxGeometry(2, 1, 5, 4, 3, 2).translate(-2, 1, 3);
  const vertices = geometry.attributes.position;
  const position = new T.Vector3(14, 3, -23);
  const rotation = new T.Quaternion().setFromEuler(new T.Euler(0.4, -1, 2));
  const scale = new T.Vector3(2, 0.5, 3);
  for (const stride of [1, 16, 32]) {
    let expected = -Infinity;
    for (let i = 0; i < vertices.count; i += stride) {
      const point = new T.Vector3()
        .fromBufferAttribute(vertices, i)
        .multiply(scale)
        .applyQuaternion(rotation)
        .add(position);
      expected = Math.max(expected, -point.y);
    }
    for (const map of [0, 1]) {
      assert.equal(
        groundCorrection(map, geometry, position, rotation, scale, stride),
        expected,
      );
    }
  }
});

test("effect uploads follow active particles and stop on reset", () => {
  const s = fresh();
  const buffers = [
    s.fx.instanceMatrix,
    s.rubble.instanceMatrix,
    s.fragments.mesh.instanceMatrix,
  ];
  const versions = () => buffers.map((b) => b.version);
  const empty = versions();
  s.drawFx();
  assert.deepEqual(versions(), empty);
  s.emit(s.pos, "spark", 3);
  s.emit(s.pos, "rubble", 2);
  s.drawFx();
  assert.deepEqual([s.fx.count, s.rubble.count], [3, 2]);
  assert.deepEqual(
    buffers.map((b) => b.updateRanges[0]?.count),
    [48, 32, undefined],
  );
  advance(s, 36);
  s.drawFx();
  assert.equal(s.fx.count, 0);
  assert.equal(s.rubble.count, 2);
  const previous = versions();
  s.reset();
  s.drawFx();
  assert.deepEqual(versions(), previous);
  assert.equal(s.rubble.count, 0);
});

test("A380 side strike folds the 737 before separating sections, with repeatable secondary impacts", () => {
  const s = fresh();
  function run() {
    s.step([], 0, 0, { event: "Midair Collision", aircraftId: 3, seed: 37000 });
    const e = s.encounter!;
    advance(s, 252);
    const core = s.parts[0];
    assert(e.contacts && !e.embedded && !core.loose);
    assert(core.hp < 1 && core.skin !== core.intact);
    assert(e.aircraft.parts[1].loose);
    const first = s.vel.clone();
    advance(s, 17);
    assert(s.parts.some((q) => q.loose) && !core.loose);
    advance(s, 31);
    assert(core.loose && e.aircraft.parts.filter((q) => q.loose).length > 1);
    assert(e.contacts.secondary > 0);
    const pieces = s.parts.filter((q) => q.loose && q.mesh.visible);
    assert(
      pieces.length > 1 &&
        pieces.some((q) => q.spin.distanceTo(pieces[0].spin) > 0.1),
    );
    return [
      first.toArray(),
      e.contacts.secondary,
      ...pieces.map((q) => q.mesh.position.toArray()),
    ];
  }
  try {
    const state = run();
    s.reset();
    assert(s.parts.every((q) => q.skin === q.intact));
    assert.deepEqual(run(), state);
  } finally {
    s.dispose();
  }
});

test("747 wingtip strike leaves A380 controllable with localized damage", () => {
  const s = new Sim(fleet[3], 0, airport);
  try {
    s.step([], 0, 0, { event: "Midair Collision", aircraftId: 2, seed: 81000 });
    advance(s, 300);
    assert.equal(s.encounter?.strike.part.kind, "wing");
    assert(s.parts.filter((q) => q.loose).length === 1);
    assert(s.parts.slice(0, 5).every((q) => !q.loose));
    assert(!s.controlsLost && s.pos.y > 50 && s.impactSpin.length() > 0);
    const pitch = s.pitch;
    advance(s, 20, ["arrowdown"]);
    assert(s.pitch > pitch);
  } finally {
    s.dispose();
  }
});

test("opposing impulses conserve momentum, with less damage at shallow angles and low speeds", () => {
  const a = fresh(),
    b = new Sim(fleet[3], 0, airport);
  function strike(speed: number, angle: number) {
    a.reset();
    b.reset();
    a.vel.setScalar(0);
    b.vel.set(-speed * Math.cos(angle), 0, speed * Math.sin(angle));
    const before = b.vel.clone();
    new AirContact(
      a,
      b,
      a.parts[0],
      a.pos.clone().add(new T.Vector3(2, 0, 3)),
      new T.Vector3(1, 0, 0),
    );
    const recoil = b.vel.clone().sub(before);
    assert(a.vel.length() > recoil.length());
    assert(
      a.vel
        .clone()
        .multiplyScalar(airMass(a.p))
        .addScaledVector(recoil, airMass(b.p))
        .length() < 1e-8,
    );
    assert(a.impactSpin.length() > 0);
    return 1 - a.parts[0].hp;
  }
  try {
    const direct = strike(50, 0);
    assert(direct > strike(20, 0));
    assert(direct > strike(50, 1.3));
  } finally {
    a.dispose();
    b.dispose();
  }
});

test("airport approaches remain clear and the city runway supports rollout", () => {
  const city = world(1);
  for (const [env, runway] of [
    [airport, 0],
    [city, 1260],
  ] as const) {
    assert(
      [...env.objects, ...env.houses].every(
        (o) => Math.abs(o.center.x - runway) - o.size.x / 2 > 60,
      ),
    );
  }
  const s = new Sim(fleet[0], 1, city);
  s.gear = true;
  s.gearProgress = 1;
  s.pos.set(1260, s.p.r * 2.7 + 0.01, 1700);
  s.vel.y = -3;
  advance(s, 200);
  assert(s.ground && !s.impact && s.pos.z < 1500);
  assert.equal(s.fragments.pieces.length, 0);
});

const villageHouse = airport.houses.find(
  (house) => house.center.x > 0 && Math.abs(house.center.z) < 30,
)!;
const villageFlight = () =>
  new Sim(fleet[22], 0, {
    ...airport,
    houses: [villageHouse],
    objects: [],
  });
const houseState = () =>
  villageHouse.panels.map(({ broken, stress, fracture }) => [
    broken,
    stress,
    fracture?.remainingArea,
  ]);
const damagedPanels = () =>
  villageHouse.panels.filter((panel) => panel.broken || panel.fracture);

function villageStrike(s: Sim, forward: number, descent: number, roof = false) {
  s.reset();
  const { center, size } = villageHouse;
  s.pos.set(
    center.x + (roof ? 2 : 0),
    roof ? size.y + 2.1 : size.y - 7.8,
    center.z + (roof ? 2 : 12.65),
  );
  s.vel.set(0, -descent, -forward);
  s.step([]);
  return villageHouse.damageArea;
}

test("Airport village damage increases independently with forward speed and descent rate", () => {
  const s = villageFlight();
  try {
    assert.equal(villageStrike(s, 20, 0), 0);
    const light = villageStrike(s, 27, 0);
    assert(light > 0);
    assert(damagedPanels()[0].shape instanceof T.Box3);
    assert(damagedPanels().every((panel) => !panel.broken));
    assert(villageStrike(s, 58, 0) > light);
    const shallow = villageStrike(s, 28, 0);
    assert(villageStrike(s, 28, 55) > shallow);
    assert(villageStrike(s, 28, 20, true) > 0);
    assert(damagedPanels().every((panel) => panel.shape instanceof T.Triangle));
    assert(villageStrike(s, 28, 102, true) > 0 && !villageHouse.broken);
    assert(villageStrike(s, 28, 158, true) > 0);
    assert(villageHouse.broken);
    assert.equal(s.destroyed, 1);
  } finally {
    s.reset();
    s.dispose();
  }
});

test("Airport village near misses leave the house intact and grazing transfers less load", () => {
  const s = villageFlight();
  try {
    const { center, size } = villageHouse;
    s.pos.set(center.x, size.y + 12, center.z + 35);
    s.vel.set(0, 0, -90);
    advance(s, 68);
    assert(
      damagedPanels().length === 0 &&
        villageHouse.panels.every((panel) => panel.stress === 0),
    );
    const from = new T.Vector3(center.x, size.y / 3, center.z + 10);
    const direct = houseContact(
      villageHouse,
      from,
      from.clone().add(new T.Vector3(0, 0, -5)),
      0.5,
      new T.Vector3(0, 0, -80),
    );
    const grazing = houseContact(
      villageHouse,
      from,
      from.clone().add(new T.Vector3(5, 0, -2)),
      0.5,
      new T.Vector3(74, 0, -30),
    );
    assert(direct && grazing && grazing.load < direct.load / 2);
    // This path is inside the roof's broad-phase box, but above the sloped eaves.
    const aboveEave = new T.Vector3(center.x + 10, size.y - 1, center.z + 8);
    assert.equal(
      houseContact(
        villageHouse,
        aboveEave,
        aboveEave.clone().add(new T.Vector3(0, 0, -3)),
        0.25,
        new T.Vector3(0, 0, -80),
      ),
      undefined,
    );
  } finally {
    s.reset();
    s.dispose();
  }
});

test("Airport village clears openings, debounces overlaps and restores damage on reset", () => {
  const s = villageFlight();
  try {
    villageStrike(s, 27, 0);
    const firstState = houseState();
    advance(s, 24);
    assert.deepEqual(houseState(), firstState);
    s.reset();
    assert(
      villageHouse.panels.every(
        (part) => !part.broken && !part.stress && !part.fracture,
      ),
    );
    villageStrike(s, 27, 0);
    assert.deepEqual(houseState(), firstState);
    s.reset();
    const { x, z } = villageHouse.center;
    const from = new T.Vector3(x, 4, z + 9);
    const to = from.clone().add(new T.Vector3(0, 0, -3));
    const velocity = new T.Vector3(0, 0, -42);
    const before = houseContact(villageHouse, from, to, 0.25, velocity);
    assert(before);
    villageHouse.strike(before);
    assert.equal(
      houseContact(villageHouse, from, to, 0.25, velocity),
      undefined,
    );
    const edge = new T.Vector3(2.7, 0, 0);
    assert(
      houseContact(
        villageHouse,
        from.clone().add(edge),
        to.clone().add(edge),
        0.25,
        velocity,
      ),
    );
    s.reset();
    assert(houseContact(villageHouse, from, to, 0.25, velocity));
    assert.equal(s.destroyed, 0);
    assert.equal(world(1).houses.length, 0);
  } finally {
    s.reset();
    s.dispose();
  }
});

for (const [map, index, label] of [
  [0, 0, "Airport north"],
  [0, 1, "Airport south"],
  [1, 0, "City"],
] as const) {
  test(`${label} control tower takes shaft and cabin damage, then topples and resets`, () => {
    const env = world(map);
    assert.equal(env.towers.length, map === 0 ? 2 : 1);
    const tower = env.towers[index];
    const light = new Sim(fleet[17], map, env);
    const heavy = new Sim(fleet[10], map, env);
    const stage = (
      sim: Sim,
      speed: number,
      y: number,
      lead: number,
      offset = 0,
    ) => {
      sim.reset();
      sim.pos.copy(tower.center).add(new T.Vector3(offset, y, lead));
      sim.vel.set(0, 0, -speed);
      sim.fuel = 0;
    };
    const untilDamage = (sim: Sim, limit: number) => {
      for (let step = 0; step < limit && !tower.damageArea; step++)
        sim.step([]);
      assert(tower.damageArea > 0);
    };
    try {
      stage(light, 47, tower.bounds.max.y + 8, 32);
      advance(light, 85);
      assert.equal(tower.damageArea, 0);

      stage(light, 40, 22, 30);
      untilDamage(light, 85);
      const shaftDamage = tower.damageArea;
      assert(shaftDamage < 30 && !tower.broken);
      advance(light, 12);
      assert.equal(tower.damageArea, shaftDamage);
      assert(tower.root.getObjectByName("Tower rubble")?.visible);

      stage(light, 47, tower.shaftHeight + 6, 30, 3);
      untilDamage(light, 40);
      assert(!tower.broken);
      assert(
        tower.panels.some(
          (panel) =>
            panel.bounds.min.y >= tower.shaftHeight &&
            panel.fracture.remainingArea < panel.area,
        ),
      );
      assert(
        tower.panels
          .filter((panel) => panel.bounds.min.y === 0)
          .every((panel) => panel.fracture.remainingArea === panel.area),
      );

      stage(heavy, 260, 18, 95);
      untilDamage(heavy, 45);
      assert(tower.broken);
      assert.equal(heavy.destroyed, 1);
      const wreck = tower.root.getObjectByName("Toppling tower")!;
      const initialHeight = wreck.position.y;
      assert.equal(wreck.quaternion.angleTo(new T.Quaternion()), 0);
      advance(heavy, 80);
      assert(
        wreck.position.y < initialHeight &&
          wreck.quaternion.angleTo(new T.Quaternion()) > 0.1,
      );
      const box = new T.Box3();
      let contactPose: T.Quaternion | undefined;
      let rocking = 0;
      for (let ticks = 0; ticks < 520; ticks += 5) {
        advance(heavy, 5);
        const ground = box.setFromObject(wreck, true).min.y;
        assert(ground >= -1e-4, `tower ground penetration: ${ground}`);
        if (contactPose) {
          rocking += contactPose.angleTo(wreck.quaternion);
          contactPose.copy(wreck.quaternion);
        } else if (ground <= 1e-4) contactPose = wreck.quaternion.clone();
      }
      assert(rocking > 0.02, `tower rotation after ground contact: ${rocking}`);
      const restingOrientation = wreck.quaternion.clone();
      const restingPosition = wreck.position.clone();
      advance(heavy, 90);
      assert(wreck.position.distanceTo(restingPosition) < 1e-6);
      assert(wreck.quaternion.angleTo(restingOrientation) < 1e-6);
      assert(Math.abs(box.setFromObject(wreck, true).min.y) < 1e-4);
      // The shaft and cabin both support the wreck after it rocks to rest.
      const lowest = new T.Box3();
      const point = new T.Vector3();
      wreck.traverse((mesh) => {
        if (!(mesh instanceof T.Mesh)) return;
        const vertices = mesh.geometry.attributes.position;
        for (let i = 0; i < vertices.count; i++) {
          point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld);
          if (point.y < 0.1) lowest.expandByPoint(point);
        }
      });
      assert(lowest.max.z - lowest.min.z > 12);
      assert.equal(heavy.destroyed, 1);
      assert(
        env.towers.every((other) => other === tower || other.damageArea === 0),
      );

      heavy.reset();
      assert.equal(heavy.destroyed, 0);
      assert.equal(tower.damageArea, 0);
      assert(!tower.broken && !tower.root.getObjectByName("Toppling tower"));
      assert.equal(tower.root.getObjectByName("Tower rubble")?.visible, false);
      assert(
        tower.panels.every(
          (panel) => panel.mesh.visible && panel.mesh.parent === tower.root,
        ),
      );
    } finally {
      heavy.reset();
      heavy.dispose();
      light.dispose();
    }
  });

  test(`${label} control tower survives a glancing hit and collapses after cumulative shaft loss`, () => {
    const env = world(map);
    const tower = env.towers[index];
    const front = tower.center
      .clone()
      .add(new T.Vector3(-3, 16, tower.shaftWidth / 2));
    const glance = structureContact(
      tower,
      front.clone().add(new T.Vector3(0, 0, 0.65)),
      front.clone().add(new T.Vector3(4, 0, 0.1)),
      0.25,
      new T.Vector3(80, 0, -10),
    );
    assert(glance && glance.load < 12);
    tower.strike(glance);
    assert.equal(tower.damageArea, 0);

    const strikeFrom = (side: number) => {
      const from = tower.center.clone().add(new T.Vector3(0, 16, 18 * side));
      const target = tower.center.clone().setY(16);
      const hit = structureContact(
        tower,
        from,
        target,
        0.25,
        new T.Vector3(0, 0, -150 * side),
      );
      assert(hit);
      tower.strike(hit);
    };
    try {
      strikeFrom(1);
      assert(tower.damageArea > 0 && !tower.broken);
      strikeFrom(-1);
      assert(tower.broken);
    } finally {
      tower.reset();
    }
  });
}

test("terrain contact heights agree with rendered triangles on hills and shorelines", () => {
  for (const map of [2, 3]) {
    const env = world(map);
    const land = env.root.children.find(
      (m) => m instanceof T.Mesh &&
        m.geometry instanceof T.PlaneGeometry && m.geometry.parameters.widthSegments > 1,
    )!;
    env.root.updateMatrixWorld(true);
    const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
    for (const [x, z] of [
      [313, -212],
      [425, -538],
      [-323, -347],
      [3, -115],
      [681, 94],
    ]) {
      ray.ray.origin.set(x, 1000, z);
      const expected = height(map, x, z);
      const [hit] = ray.intersectObject(map === 3 && !expected ? env.ocean! : land);
      assert(Math.abs(hit.point.y - expected) < 1e-5);
    }
  }
});

test("roof scrapes shed skin, retain support through overlap and split on a deeper strike", () => {
  const building = airport.objects.find((o) => o.mesh)!;
  for (const id of [0, 22]) {
    for (const roof of [building, villageHouse]) {
      const s = new Sim(fleet[id], 0, {
        ...airport,
        objects: roof === building ? [building] : [],
        houses: roof === villageHouse ? [villageHouse] : [],
        towers: [],
      });
      const core = s.parts[0];
      const strike = (depth: number, speed: number, sink: number) => {
        s.pos.set(
          roof.center.x,
          roof.center.y + roof.size.y / 2 + s.p.r * (1 - depth),
          roof.center.z - core.home.z + speed / 90,
        );
        s.vel.set(0, -sink, -speed);
        s.step([]);
      };
      try {
        strike(-0.25, 80, 1);
        assert.equal(core.skin, core.intact);
        assert.equal(s.fragments.pieces.length, 0);
        s.reset();
        strike(0.04, 15, 1);
        assert.equal(core.hp, 1);
        assert.equal(core.skin, core.intact);
        s.reset();
        strike(0.35, 70, 5);
        assert.notEqual(core.skin, core.intact);
        assert(core.hp > 0 && core.hp < 1);
        const chips = s.fragments.pieces.length;
        assert(chips > 0);
        advance(s, 8);
        assert.equal(s.fragments.pieces.length, chips);
        assert(s.parts.slice(0, 5).every((part) => !part.loose));
        if (roof === building) {
          s.pos.y += 50;
          s.step([]);
          strike(0.35, 70, 5);
          assert.equal(s.assemblies.size, 2);
        }
        s.reset();
        strike(0.65, 92, 9);
        assert.equal(s.assemblies.size, 2);
        const [front, rear] = [...s.assemblies.keys()];
        const gap = front.mesh.position.distanceTo(rear.mesh.position);
        advance(s, 12);
        if (roof === building) {
          const top = roof.center.y + roof.size.y / 2;
          assert(front.mesh.position.y >= top && rear.mesh.position.y >= top);
        }
        assert(front.mesh.position.distanceTo(rear.mesh.position) > gap);
        assert(front.mesh.quaternion.angleTo(rear.mesh.quaternion) > 0.05);
        assert(s.parts.slice(0, 5).every((q) => q.loose && q.mesh.visible));
        s.reset();
        assert.equal(s.assemblies.size, 0);
        assert.equal(s.carried.size, 0);
        assert.equal(s.fragments.pieces.length, 0);
        assert(
          s.parts.every((q) => !q.loose && q.skin === q.intact && q.hp === 1),
        );
      } finally {
        s.reset();
        s.dispose();
      }
    }
  }
});

test("both stairways support round trips and block crossing the rails", () => {
  for (const plane of fleet) {
    const deck = layout(plane);
    if (![2, 3].includes(plane.id)) {
      assert(!deck.other && !deck.stairs);
      continue;
    }
    const stairs = deck.stairs!;
    const walker = new Walker(deck);
    walker.z = stairs.start - 0.5;
    for (const key of ["s", "w"]) {
      const z = walker.z;
      for (let i = 0; i < 253; i++) {
        const before = walker.elevation;
        walker.step(new Set([key]), dt);
        assert(Math.abs(walker.elevation - before) < 0.012);
        if (i === 120) {
          walker.step(new Set(["d"]), 0.8);
          assert(walker.x > 0.3 && walker.x < stairs.half - 0.15);
          walker.x = 0;
        }
      }
      assert(Math.abs(walker.z - z) > stairs.run + 0.9);
      assert.equal(walker.progress, key === "s" ? 1 : 0);
      if (key === "s") {
        assert(!walker.near);
        assert(walker.breachAft(plane));
        assert(deck.other!.breached && deck.stairs);
        for (const row of deck.other!.rows) assert(!walker.allowed(row.x, row.z));
      }
    }
  }
});

test("aft breakup trims only decks that cross the joint and keeps walkers aboard", () => {
  for (const plane of fleet) {
    const deck = layout(plane);
    const walker = new Walker(deck);
    const back = deck.back;
    walker.z = back - 0.16;
    const joint = ((deck.station + 0.14) * plane.l) / deck.scale;
    const longest = Math.max(back, deck.other?.back ?? 0);
    assert.equal(walker.breachAft(plane), joint < longest, plane.name);
    assert.equal(deck.back, Math.min(joint, back));
    assert.equal(walker.breachAft(plane), false);
    if (deck.breached) {
      assert(walker.allowed(walker.x, walker.z), plane.name);
      assert(!walker.allowed(0, joint));
      assert(deck.rows.every((r) => r.z + r.d / 2 < joint));
    }
    assert.equal(layout(plane).back, back);
  }
});

test("each interior has a reachable seat, continuous aisle and bounded movement", () => {
  for (const plane of fleet) {
    const deck = layout(plane);
    const walker = new Walker(deck);
    assert(walker.near && walker.allowed(walker.x, walker.z), plane.name);
    assert(!walker.allowed(deck.width + deck.half, walker.z));
    assert(!walker.allowed(0, deck.back + 1));
    for (const row of deck.rows) assert(!walker.allowed(row.x, row.z));
    const aft = new Set(["s"]);
    if (deck.light || deck.solo) {
      for (let i = 0; i < 90; i++) walker.step(aft, dt);
      assert(walker.z > 0 && walker.z < (deck.solo ? 0.13 : 1.44));
      continue;
    }
    // For twin aisles, move into the port aisle in the entry vestibule.
    const aisle = deck.rows.filter(row => row.z === deck.rows[0].z)
      .find((row, i, seats) => i && row.x - seats[i - 1].x > row.w + 0.3);
    assert(aisle, plane.name);
    for (let i = 0; i < 90 && walker.z < 1.83; i++) walker.step(aft, dt);
    assert(walker.z >= 1.83, plane.name);
    const target = aisle.x - aisle.w / 2 - 0.31;
    const left = new Set(["a"]);
    for (let i = 0; i < 120 && walker.x > target; i++) walker.step(left, dt);
    if (plane.id === 2) {
      // The upper aisle opens into the stair landing. Walk around the guard.
      for (let i = 0; i < 400 && walker.z < 9.3; i++) walker.step(aft, dt);
      for (let i = 0; i < 55; i++) walker.step(left, dt);
    }
    for (let i = 0; i < 4000; i++) walker.step(aft, dt);
    assert(walker.z > deck.back - 0.2 && !walker.near, plane.name);
  }
});

test("released controls retain thrust, roll on the runway and record emergencies deterministically", () => {
  const s = new FlightSim(fleet[0], 0, airport);
  function run() {
    for (let i = 0; i < 130; i++) s.step(["w"]);
    const z = s.pos.z, fuel = s.fuel, throttle = s.throttle;
    for (let i = 0; i < 90; i++) s.step([]);
    assert(s.ground && s.pos.z < z && s.fuel < fuel);
    assert.equal(s.throttle, throttle);
    s.step([], 0, 0, "Fuel leak");
    assert(s.events.has("Fuel leak"));
    s.step([], 0, 0, "Cockpit separation");
    assert(s.controlsLost);
    return [s.pos.toArray(), s.vel.toArray(), s.fuel, s.time];
  }
  const first = run();
  s.reset();
  assert.deepEqual(run(), first);
  s.dispose();
});

test("crew-only and passenger layouts keep every seat secured on a normal landing", () => {
  for (const id of [0, 3, 8, 13, 17]) {
    const s = new Sim(fleet[id], 0, airport);
    try {
      const deck = layout(s.p);
      s.trigger({ event: "Midair Collision", aircraftId: 18, seed: 6 });
      const cabin = s.cabin!;
      assert.equal(
        cabin.people.length,
        (deck.solo ? 1 : 2) + (deck.cargo ? 0 : deck.rows.length + (deck.other?.rows.length ?? 0)),
      );
      if (deck.solo || deck.cargo) assert(cabin.people.every((h) => h.pilot));
      s.gear = true;
      s.gearProgress = 1;
      s.pos.y = s.p.r * 2.7 + 0.01;
      s.vel.y = -3;
      advance(s, 65);
      assert(s.ground, s.p.name);
      assert(!cabin.missing.size && !s.cabin?.missing.size);
    } finally {
      s.dispose();
    }
  }
});

test("ground breakup separates seats, articulates limbs, settles and replays after reset", () => {
  const s = fresh();
  function run() {
    advance(s, 108, ["arrowup"]);
    advance(s, 146);
    const cabin = s.cabin!;
    assert(cabin.missing.size > 0 && cabin.missing.size <= 24);
    const h = cabin.people.find((h) => h.outside)!;
    const body = h.body!;
    const wristToShoulder = () => body.points[3].distanceTo(body.points[5]);
    const initial = wristToShoulder();
    const rotation = body.seatRotation.clone();
    advance(s, 35);
    assert(Math.abs(wristToShoulder() - initial) > 0.001);
    assert(body.seatRotation.angleTo(rotation) > 0.1);
    assert(body.seatPosition.distanceTo(h.pos) > 0.35);
    const snapshot = [
      body.seatPosition.toArray(),
      body.seatRotation.toArray(),
      ...body.points.map((p) => p.toArray()),
    ];
    for (let i = 0; i < 1200 && !body.sleeping; i++) cabin.step(dt, s.vel, 0);
    assert(body.sleeping);
    assert(body.points.every((p) => p.y >= height(0, p.x, p.z)));
    return snapshot;
  }
  try {
    const first = run();
    const old = s.cabin!.root;
    s.reset();
    assert(!old.parent && !s.cabin);
    assert.deepEqual(run(), first);
  } finally {
    s.dispose();
  }
});

test("cockpit loss uses the walker’s section and keeps the remaining aisle walkable", () => {
  const s = fresh();
  try {
    const walker = new Walker(layout(s.p));
    const joint = ((walker.deck.station - 0.32) * s.p.l) / walker.deck.scale;
    walker.z = joint - 0.01;
    s.step([], 0, 0, "Cockpit separation", walker.section(s.p));
    assert(s.player && !s.inCabin);
    s.reset();
    walker.z = joint + 0.01;
    s.step([], 0, 0, "Cockpit separation", walker.section(s.p));
    walker.breachFront(s.p, false);
    walker.step(new Set(["w"]), 1);
    assert(walker.z >= joint && !walker.allowed(0, joint - 0.01));
    walker.step(new Set(["s"]), 1);
    assert(walker.z > joint + 1);
    advance(s, 180, ["arrowdown"]);
    assert(s.controlsLost && s.inCabin && !s.player && s.pos.y < 90);
    s.shatter(s.parts[1], 100, new T.Vector3(0, 1, 0), s.vel);
    s.step([]);
    assert(!s.player && s.inCabin);
    s.reset();
    assert(!s.inCabin && !s.controlsLost);
  } finally {
    s.dispose();
  }
});

test("cockpit separation releases one captain who dies only on ground contact", () => {
  const s = fresh();
  try {
    s.step([], 0, 0, "Cockpit separation");
    const body = s.player;
    assert(body && !body.grounded && s.controlsLost);
    assert.equal(body, s.cabin!.people[0].body);
    const start = body.points[2].y;
    advance(s, 180);
    assert(body.points[2].y < start && !body.grounded);
    for (let i = 0; i < 900 && !body.grounded; i++) s.step([]);
    assert(body.grounded && body.points.some((point) => point.y < 0.2));
    s.hit(s.parts[0], 100);
    s.step([]);
    assert.equal(s.player, body);
    s.reset();
    assert(!s.player && !s.controlsLost);
  } finally {
    s.dispose();
  }
});

test("a runway crash releases the player with the cockpit attached, a hard landing does not", () => {
  const s = fresh();
  try {
    s.gear = true;
    s.gearProgress = 1;
    s.pos.y = s.p.r * 2.7 + 0.01;
    s.vel.y = -8;
    advance(s, 30);
    assert(s.ground && !s.player);
    s.reset();
    s.pos.y = 8;
    s.vel.set(0, -32, -72);
    for (let i = 0; i < 45 && !s.player; i++) s.step([]);
    assert(s.impact && s.player && !s.controlsLost && !s.parts[0].loose);
  } finally {
    s.dispose();
  }
});

test("tree grazes, trunk failure and successive strikes reset and replay", () => {
  const s = fresh();
  const forest = airport.forest!;
  function pass(x: number, y: number, z: number, ticks: number) {
    s.reset();
    assert.equal(forest.active.size + forest.touched.size, 0);
    assert.equal(s.fragments.pieces.length + s.particles.length, 0);
    s.pos.set(x, y, z);
    s.vel.set(0, 0, -82);
    s.throttle = 0.56;
    advance(s, ticks);
    return {
      trees: [...forest.touched].map((t) => [
        t.index,
        t.snapped,
        t.stripped,
        t.age,
      ]),
      hp: s.parts.map((q) => q.hp),
      debris: s.fragments.pieces.length,
      position: s.pos.toArray(),
    };
  }
  try {
    const graze = pass(1030.217, 22, 1471.517, 90);
    assert.equal(graze.trees.length, 1);
    assert(!graze.trees[0][1] && graze.trees[0][2]);
    assert(graze.hp.some((h) => h < 1) && graze.hp.every((h) => h > 0));
    assert(!s.controlsLost && !s.impact);
    const direct = pass(1030.217, 5, 1471.517, 36);
    assert(direct.trees[0][1] && direct.debris > 0);
    assert(s.parts.some((q) => q.side === 1 && q.loose));
    assert(s.parts.every((q) => q.side === 1 || q.hp === 1));
    const early = pass(953.296, 5, -1729.81, 36);
    const late = pass(953.296, 5, -1729.81, 90);
    assert(
      late.trees.length > early.trees.length && late.debris > early.debris,
    );
    assert.deepEqual(pass(953.296, 5, -1729.81, 90), late);
  } finally {
    s.reset();
    s.dispose();
  }
});

test("mountain and island pines react at terrain elevation", () => {
  for (const map of [2, 3]) {
    const env = world(map);
    const tree = env.objects.find((o) => o.tree && o.tree.height > 18)!.tree!;
    const s = new FlightSim(fleet[0], map, env);
    try {
      s.pos.copy(tree.base).add(new T.Vector3(0, 8, 17));
      s.vel.set(0, 0, -95);
      for (let i = 0; i < 4; i++) s.step([]);
      assert(tree.snapped);
      assert(env.forest!.active.has(tree));
      s.reset();
      assert(!tree.snapped && !env.forest!.active.size);
    } finally {
      s.dispose();
    }
  }
});

test("crossing time precedes load, with stable ties regardless of collection order", () => {
  const early = { fraction: 0.2, load: 18, gap: -0.1, index: 5 };
  const heavy = { fraction: 0.205, load: 25, gap: -0.2, index: 3 };
  const late = { fraction: 0.6, load: 60, gap: -0.3, index: 0 };
  assert.equal(firstContact([late, early]), early);
  const hits = [early, late, heavy, { ...heavy, index: 4 }];
  assert.equal(firstContact(hits), heavy);
  assert.equal(firstContact(hits.reverse()), heavy);
});

test("first damage follows the aircraft axes and replays after reset", () => {
  for (const id of [0, 17, 25]) {
    const s = new Sim(fleet[id], 0, airport);
    const crash = (pitch: number, roll: number) => {
      s.reset();
      assert.equal(s.firstImpact, undefined);
      s.fuel = 0;
      s.pitch = pitch;
      s.roll = roll;
      s.pos.set(
        0,
        pitch ? s.p.l * 0.31 : roll ? s.p.w * 0.28 : s.p.r * 1.12,
        0,
      );
      s.vel.set(0, pitch ? -30 : -23, -72);
      for (let i = 0; i < 55 && !s.firstImpact; i++) s.step([]);
      const first = s.firstImpact;
      assert(first && first.part.hp < 1, s.p.name);
      return [
        first.length,
        first.height,
        first.part.kind,
        first.local.toArray(),
        s.parts.map((q) => q.hp),
      ];
    };
    const nose = crash(-0.65, 0);
    assert.equal(nose[0], "front");
    assert.equal(crash(0.65, 0)[0], "rear");
    assert.equal(crash(0, Math.PI)[1], "top");
    const belly = crash(0, 0);
    assert.equal(belly[1], "bottom");
    if (id === 0) assert.equal(belly[2], "engine");
    if (id === 25) {
      const core = s.parts[0];
      assert.equal(s.firstImpact?.part, core);
      assert(s.parts.slice(1).every((q) => q.hp > core.hp));
      assert(s.parts.slice(1).some((q) => q.hp < 1));
    }
    assert.deepEqual(crash(-0.65, 0), nose);
    s.dispose();
  }
});

test("belly tears retain underside triangles, spare the crown and clean up on replay", () => {
  const s = new Sim(fleet[25], 0, airport);
  const skid = () => {
    s.pos.set(0, 2, 0);
    s.vel.set(0, -6, -83);
    s.throttle = 0.3;
    advance(s, 4);
    assert.equal(s.firstImpact?.height, "bottom");
    const flap = s.hinges.joints[0];
    assert(flap && !flap.part && flap.owner === s.parts[0]);
    assert(flap.anchor.y < -s.p.r * 0.5);
    const crown = (geometry: T.BufferGeometry) => {
      const vertices = geometry.attributes.position;
      const points = new Set<string>();
      for (let i = 0; i < vertices.count; i++)
        if (vertices.getY(i) > 0)
          points.add(
            new T.Vector3().fromBufferAttribute(vertices, i).toArray().join(),
          );
      return points;
    };
    assert.deepEqual(crown(flap.owner.skin), crown(flap.owner.intact));
    advance(s, 110);
    assert(s.parts.slice(1, 5).some((q) => q.skin !== q.intact));
    assert(s.hinges.joints.length <= 12);
    return flap;
  };
  const first = skid();
  s.reset();
  assert.equal(first.mesh.parent, null);
  assert.equal(s.hinges.joints.length, 0);
  const second = skid();
  assert.deepEqual(first.anchor, second.anchor);
  assert.equal(first.angle, second.angle);
  s.dispose();
  assert.equal(second.mesh.parent, null);
});

test("a rolled wingtip swings with its separated parent then breaks free on the runway", () => {
  const s = new Sim(fleet[25], 0, airport);
  s.pos.set(0, 9, 0);
  s.vel.set(0, -7, -68);
  s.roll = 0.7;
  s.throttle = 0.3;
  s.fuel = 0;
  s.step([]);
  const joint = s.hinges.joints.find((j) => j.part);
  assert(joint?.part && joint.part.side === -1);
  const first = s.firstImpact;
  assert.equal(first?.part, joint.part);
  assert(!joint.owner.loose);
  assert(s.parts.filter((q) => q.side === 1).every((q) => q.hp === 1));
  const angle = joint.angle;
  advance(s, 35);
  assert.equal(s.firstImpact, first);
  assert(joint.owner.loose && s.hinges.joints.includes(joint));
  assert(Math.abs(joint.angle - angle) > 0.1);
  const anchor = joint.owner.mesh.localToWorld(joint.anchor.clone());
  assert(
    anchor.distanceTo(joint.mesh.localToWorld(joint.pivot.clone())) < 1e-5,
  );
  advance(s, 75);
  assert(!s.hinges.joints.includes(joint));
  assert(joint.part.loose && joint.part.vel.length() > 0);
  assert(
    joint.owner.mesh
      .localToWorld(joint.anchor.clone())
      .distanceTo(joint.mesh.localToWorld(joint.pivot.clone())) > 0.1,
  );
  s.dispose();
});

test("nose-first and hard belly impacts tear the first exposed skin", () => {
  const s = new Sim(fleet[25], 0, airport);
  s.pos.set(0, 10, 0);
  s.vel.set(0, -12, -75);
  s.pitch = -0.35;
  advance(s, 13);
  assert(s.hinges.joints.some((j) => j.owner.kind === "nose"));
  assert.equal(s.parts[0].skin, s.parts[0].intact);
  s.reset();
  s.pos.set(0, 3, 0);
  s.vel.set(0, -24, -82);
  advance(s, 5);
  const panel = s.hinges.joints.find((j) => j.owner.kind === "core");
  assert(panel && panel.anchor.y < 0);
  s.hinges.impact(panel.owner, 45);
  s.step([]);
  assert(!s.hinges.joints.includes(panel));
  assert.equal(panel.mesh.parent, null);
  s.dispose();
});

test("faces settle after transient alarms and resist dive threshold chatter", () => {
  const s = new Sim(fleet[0], 0, airport);
  try {
    const sample = (pitch: number, sink: number, ticks = 1) => {
      s.pitch = pitch;
      s.vel.y = -sink;
      for (let i = 0; i < ticks; i++) s.reactions.step(s, dt);
      return s.reactions.current;
    };
    assert.equal(sample(-0.06, 6), "neutral");
    assert.equal(sample(-0.25, 15), "scared");
    assert.equal(sample(-0.22, 15, 90), "scared");
    assert.equal(sample(-0.56, 32), "terrified");
    assert.equal(sample(-0.49, 32, 90), "terrified");
    assert.equal(sample(0, 0, 20), "terrified");
    assert.equal(sample(0, 0, 60), "neutral");
    s.trigger("Crosswind gust");
    assert.equal(sample(0, 0), "scared");
    s.time += 4;
    assert.equal(sample(0, 0, 90), "neutral");
    s.trigger("Engine failure");
    assert.equal(sample(0, 0), "scared");
    assert.equal(sample(-0.3, 17), "terrified");
    s.cabinCrash = true;
    assert.equal(sample(0, 0), "still");
    s.reset();
    assert.equal(s.reactions.face(0), "neutral");
  } finally {
    s.dispose();
  }
});

test("only continuously submerged occupants of a water wreck react", () => {
  const s = new FlightSim(fleet[0], 3);
  try {
    s.pos.y = 2;
    s.vel.set(0, -5, -1);
    s.throttle = 0;
    for (let i = 0; i < 180; i++) s.step([]);
    assert(s.waterWreck);
    const r = s.reactions;
    assert.equal(r.face(1), "still");
    for (let i = 0; i < 90; i++) r.immerse(1, 1, dt);
    r.immerse(1, -0.1, dt);
    for (let i = 0; i < 90; i++) r.immerse(1, 1, dt);
    assert.equal(r.face(1), "still");
    for (let i = 0; i < 50; i++) r.immerse(1, 1, dt);
    assert.equal(r.face(1), "drowning");
    assert.equal(r.face(0), "still");
    r.immerse(1, -0.1, dt);
    assert.equal(r.face(1), "still");
    s.reset();
    s.pos.y = 1.8;
    s.vel.set(0, -1, -10);
    s.throttle = 0;
    for (let i = 0; i < 180; i++) s.step([]);
    assert(s.waterWreck && s.reactions.safeDitch);
    assert.equal(s.reactions.face(1), "neutral");
  } finally {
    s.dispose();
  }
});

test("Military Base vehicles register nose and one-sided wing contact", () => {
  const s = new FlightSim(fleet[10], 4);
  try {
    const approach = (x: number, y: number, z: number) => {
      s.reset();
      s.pos.set(x, y, z);
      for (let i = 0; i < 75 && !s.impact; i++) s.step([]);
    };
    for (const [x, y, z] of [
      [63, 2.5, 500], // tank
      [111, 3, 500], // parked fighter
      [79, 4, 380], // launcher
    ]) {
      approach(x, y, z);
      assert(s.parts.some((q) => q.kind === "nose" && q.hp < 1));
    }
    approach(57, 2, 500);
    const wings = s.parts.filter((q) => q.kind === "wing");
    assert(wings.some((q) => q.side === 1 && q.hp < 1));
    assert(wings.every((q) => q.side !== -1 || q.hp === 1));
    approach(52, 2, 500);
    assert(s.parts.every((q) => q.hp === 1));
  } finally {
    s.dispose();
  }
});

test("Military Base debris follows the source, settles, stays bounded and resets", () => {
  const s = new FlightSim(fleet[8], 4);
  const base = s.env.base!;
  const { pieces, root } = base.debris;
  try {
    for (const kind of ["tank", "launcher", "cannon", "parked", "hangar", "patrol"]) {
      s.reset();
      const target = base.vehicles.find((v) => v.kind === kind)!;
      const point = target.bounds.getCenter(new T.Vector3());
      if (target.gun) target.aimGun(point.clone().add(new T.Vector3(50, 6, 0)));
      target.strike({ point, load: 1 });
      assert.equal(pieces.length, 0);
      target.strike({ point, load: target.hp });
      const count = pieces.length;
      assert(count >= 5 && pieces.every((p) => target.bounds.containsPoint(p.pos)));
      if (target.gun) {
        const muzzle = target.gun.children[1].getWorldPosition(new T.Vector3());
        assert(pieces.some((p) => p.pos.distanceTo(muzzle) < 0.001));
      }
      target.strike({ point, load: 100 });
      assert.equal(pieces.length, count);
      if (kind === "patrol") {
        const forward = target.velocity.clone().normalize();
        assert(pieces.every((p) => p.vel.dot(forward) > 0));
      }
      const start = pieces[0].rotation.clone();
      base.debris.step(4, dt);
      assert(!pieces[0].rotation.equals(start));
      let bounced = false;
      for (let i = 0; i < 1200; i++) {
        const before = pieces.map((p) => p.vel.y);
        base.debris.step(4, dt);
        if (pieces.some((p, j) => before[j] < 0 && p.vel.y > 0)) bounced = true;
      }
      assert(bounced, kind);
      assert(pieces.every((p) => p.asleep && p.vel.lengthSq() === 0), kind);
    }
    for (const v of base.vehicles) v.strike({ load: 200, point: v.bounds.min });
    assert.equal(pieces.length, 256);
    assert.equal(root.children.length, pieces.length);
    assert.equal(s.fragments.pieces.length, 0);
    s.reset();
    assert(!pieces.length && !root.children.length);
    assert(base.vehicles.every((v) => !v.broken && v.mesh.visible));
  } finally {
    s.dispose();
  }
});

test("Military Base launches and hits repeat after reset and misses expire", () => {
  assert.equal(airport.base, undefined);
  const s = new FlightSim(fleet[0], 4);
  const missile = s.env.base!.missile;
  // Isolate the missile's hit and evasion windows from earlier gun hits.
  const missileOnly = () => {
    s.reset();
    for (const v of s.env.base!.vehicles)
      if (v.kind === "tank" || v.kind === "patrol")
        v.strike({ load: 100, point: v.bounds.min });
    s.env.base!.debris.clear();
  };
  try {
    const run = () => {
      missileOnly();
      assert(!s.ground && !missile.visible && s.pos.z > 1000);
      let launch = 0;
      for (let i = 0; i < 650 && !s.impact; i++) {
        s.step([]);
        if (missile.visible && !launch) {
          launch = i;
          assert(s.particles.some((p) => p.type === "smoke"));
        }
      }
      assert(launch > 180 && s.impact && !missile.visible);
      assert.equal(s.env.base!.debris.pieces.length, 6);
      assert(s.parts.some((q) => q.loose));
      return [launch, s.impact, ...s.parts.map((q) => q.hp)];
    };
    assert.deepEqual(run(), run());
    missileOnly();
    s.pos.z = 720;
    for (let i = 0; i < 182; i++) s.step([]);
    assert(missile.visible);
    // Move across the path once the missile has committed to its direction.
    s.pos.x += 90;
    for (let i = 0; i < 190; i++) s.step([]);
    assert(!missile.visible && !s.impact);
    assert.equal(s.env.base!.debris.pieces.length, 0);
    for (let i = 0; i < 245; i++) s.step([]);
    assert(!missile.visible);
    for (let i = 0; i < 25; i++) s.step([]);
    assert(missile.visible);
    s.reset();
    assert(!missile.visible && !s.particles.length);
  } finally {
    s.dispose();
  }
});

test("Military Base patrols hit the player and spare ground assets before and after restart", () => {
  const s = new FlightSim(fleet[0], 4);
  const base = s.env.base!;
  try {
    const run = () => {
      s.reset();
      assert(base.shots.every((shot) => !shot.mesh.visible));
      assert(base.vehicles.every((v) => !v.broken && v.mesh.visible));
      assert(
        [...s.env.objects, ...s.env.houses, ...s.env.towers].every(
          (t) => !t.broken,
        ),
      );
      const start = base.patrols[0].mesh.position.clone();
      const ground = base.vehicles.filter((v) => v.kind !== "patrol");
      const health = ground.map((v) => v.hp);
      let jet = false,
        tank = false;
      for (let i = 0; i < 810; i++) {
        s.step([]);
        for (const shot of base.shots) {
          if (!shot.mesh.visible) continue;
          if (shot.tank) tank = true;
          else jet = true;
        }
        if (i === 150) {
          assert(jet && !tank && !base.missile.visible);
          assert(s.parts.some((q) => q.hp < 1));
        }
      }
      assert(
        jet && tank && start.distanceTo(base.patrols[0].mesh.position) > 100,
      );
      assert.deepEqual(ground.filter((v) => v.broken).map((v) => v.kind), []);
      assert.deepEqual(ground.map((v) => v.hp), health);
      assert(s.env.towers.every((t) => !t.broken));
      assert(s.env.houses.every((h) => !h.broken));
      assert(s.env.objects.every((o) => !o.broken && !o.tree?.snapped));
      assert(s.terminalCrash);
      return [
        s.destroyed,
        ...s.pos.toArray(),
        ...s.parts.map((q) => q.hp),
        ...base.vehicles.map((v) => v.hp),
      ];
    };
    assert.deepEqual(run(), run());
  } finally {
    s.dispose();
  }
});

test("Military Base patrols skip alternate, out-of-range and post-crash passes", () => {
  const s = new FlightSim(fleet[0], 4);
  const base = s.env.base!;
  try {
    const pass = (time: number, index: number, range: number) => {
      s.time = time;
      s.pos.copy(base.patrols[index].mesh.position);
      s.pos.x += range;
      base.fire(s, dt);
      return base.shots.filter((shot) => shot.mesh.visible && !shot.tank).length;
    };
    assert.equal(pass(0.54, 0, 859), 0);
    assert.equal(pass(0.55, 0, 859), 1);
    assert.equal(pass(1.5, 1, 859), 1);
    assert.equal(pass(2.45, 2, 860), 1);
    assert.equal(pass(3.41, 0, 859), 1);
    assert.equal(pass(4.37, 1, 859), 2);
    assert.equal(pass(5.33, 2, 859), 2);
    s.parts[0].loose = true;
    assert.equal(pass(6.29, 0, 859), 2);
  } finally {
    s.dispose();
  }
});

test("Military Base tank fire damages the plane without jets or missiles", () => {
  const s = new FlightSim(fleet[0], 4);
  const base = s.env.base!;
  try {
    for (const v of base.vehicles)
      if (v.kind === "patrol" || v.kind === "launcher")
        v.strike({ load: 100, point: v.bounds.min });
    for (let i = 0; i < 380; i++) {
      s.step([]);
      assert(!base.missile.visible);
      assert(base.shots.every((shot) => !shot.mesh.visible || shot.tank));
    }
    assert(s.parts.some((q) => q.hp < 1));
  } finally {
    s.dispose();
  }
});

test("Military Base collisions damage both aircraft and scale with impact", () => {
  const s = new FlightSim(fleet[10], 4);
  const base = s.env.base!;
  try {
    const tank = base.vehicles.find(
      (v) =>
        v.kind === "tank" && v.bounds.containsPoint(new T.Vector3(63, 1, 414)),
    )!;
    const fullHealth = tank.hp;
    for (const speed of [25, 115]) {
      s.reset();
      s.pos.set(63, 2.5, 432);
      s.vel.z = -speed;
      for (let i = 0; i < 40 && tank.hp === fullHealth; i++) s.step([]);
      assert(tank.hp < fullHealth && s.parts.some((q) => q.hp < 1));
      assert.equal(tank.broken, speed === 115);
      assert.equal(base.debris.pieces.length > 0, tank.broken);
    }
    s.reset();
    s.pos.set(1, 99, 693);
    for (let i = 0; i < 10; i++) s.step([]);
    assert(base.patrols[0].broken && s.parts.some((q) => q.hp < 1));
  } finally {
    s.dispose();
  }
});

test("Military Base player cannon leads patrols, hits tanks and resets", () => {
  const s = new FlightSim(fleet[8], 4);
  const base = s.env.base!;
  const rounds = () => base.shots.filter((q) => q.player && q.mesh.visible);
  try {
    for (let run = 0; run < 2; run++) {
      s.reset();
      assert.equal(rounds().length, 0);
      assert.equal(base.sight(s).target, base.patrols[0]);
      for (let i = 0; i < 24; i++) s.step(["j"]);
      assert.equal(rounds().length, 2);
      for (let i = 0; i < 34; i++) s.step([]);
      assert(base.patrols[0].broken);
      assert.equal(s.destroyed, 1);
      assert(s.parts.every((q) => q.hp === 1));
    }
    s.reset();
    s.pos.set(63, 2, 540);
    s.step(["j"]);
    for (let i = 0; i < 20; i++) s.step([]);
    assert(base.vehicles.some((v) => v.kind === "tank" && v.broken));
    assert.equal(rounds().length, 0);
    s.parts[1].loose = true;
    s.step(["j"]);
    assert.equal(rounds().length, 0);
  } finally {
    s.dispose();
  }
});

test("Player cannon is restricted to military aircraft at the base", () => {
  const civilian = new FlightSim(fleet[0], 4);
  const fighter = new FlightSim(fleet[8], 0, airport);
  try {
    civilian.step(["j"]);
    assert(!civilian.canFire && !fighter.canFire);
    assert(!civilian.env.base!.shots.some((q) => q.player));
  } finally {
    civilian.dispose();
    fighter.dispose();
  }
});

test("major wreckage exchanges momentum only on closing contacts", async () => {
  const { WreckContacts } = await import("../src/wreck-contact");
  const s = fresh();
  const contacts = new WreckContacts();
  const [a, b] = s.parts.filter((q) => q.kind === "engine");
  for (const [i, part] of [a, b].entries()) {
    part.mesh.position
      .copy(part.intact.boundingBox!.getCenter(new T.Vector3()))
      .negate();
    part.mesh.position.x += i * 0.4;
    part.vel.set(i ? -12 : 12, 0, 0);
    contacts.add(part);
  }
  let hits = 0;
  contacts.solve(() => hits++);
  assert.equal(hits, 2);
  assert(a.vel.x < 0 && b.vel.x > 0);
  assert(Math.abs(a.vel.x + b.vel.x) < 1e-5);
  contacts.solve(() => hits++);
  assert.equal(hits, 2);
  s.dispose();
});

test("runway breakup repeats the sequence of secondary failures and clears exposed frames", () => {
  const s = new Sim(fleet[25], 0, airport);
  function crash() {
    s.pos.set(0, 18, 0);
    s.vel.set(0, -36, -78);
    s.roll = 0.32;
    s.pitch = -0.15;
    s.throttle = 0.3;
    s.fuel = 0;
    const order: number[][] = [];
    let secondary = false;
    for (let tick = 0; tick < 450; tick++) {
      const before = s.parts.map((q) => q.loose && q.mesh.visible);
      s.step([]);
      s.parts.forEach((q, i) => {
        if (before[i] && !q.mesh.visible && q.kind !== "gear") secondary = true;
        if (before[i] !== (q.loose && q.mesh.visible)) order.push([tick, i]);
      });
      assert(s.particles.length <= 650);
    }
    assert(secondary);
    return {
      order,
      final: s.parts.map((q) => [
        q.mesh.position.toArray(),
        q.mesh.quaternion.toArray(),
        q.cohesion,
      ]),
    };
  }
  const live = crash();
  const frames = s.parts.flatMap((q) =>
    q.mesh.children.filter((child) => child instanceof T.InstancedMesh),
  );
  assert(frames.length > 0);
  s.reset();
  assert(frames.every((frame) => !frame.parent));
  assert.deepEqual(crash(), live);
  s.dispose();
});
