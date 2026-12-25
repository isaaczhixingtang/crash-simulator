import { test } from "node:test";
import assert from "node:assert/strict";
import { Sim } from "../src/sim";
import { fleet } from "../src/fleet";
import { world, height } from "../src/world";
const airport = world(0);
const fresh = () => new Sim(fleet[0], 0, airport);
function advance(s: Sim, n: number, keys: string[] = []) {
  for (let i = 0; i < n; i++) s.step(keys);
}
test("22 unique aircraft launch level with correct engine and gear counts, then climb", () => {
  assert.equal(new Set(fleet.map((a) => a.name)).size, 22);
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
  s.pos.y = s.p.r * 2.7 + 0.04;
  s.vel.y = -2;
  advance(s, 45);
  assert(s.ground);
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
  assert(
    s.water &&
      s.particles.some((a) => a.type === "water") &&
      !s.particles.some((a) => a.type === "fire"),
  );
});
test("ramp launches gear and sandbox barriers break", () => {
  const s = new Sim(fleet[0], 4);
  s.gear = true;
  s.pos.set(0, s.p.r * 2.7, -304);
  s.step([]);
  assert(s.vel.y > 0);
  s.reset();
  s.pos.y = 20;
  s.pos.z = -445;
  advance(s, 50);
  assert(s.destroyed > 0);
});
