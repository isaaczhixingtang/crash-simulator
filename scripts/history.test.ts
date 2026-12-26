import { direct } from "../src/reconstruction";
import test from "node:test";
import assert from "node:assert/strict";
import { cases } from "../src/history";
import { fleet } from "../src/fleet";
import { Sim, dt } from "../src/sim";
import { recoveryResult } from "../src/recovery";
import { dispose } from "../src/dispose";
import { waterAt } from "../src/locations";
assert.ok(cases.length >= 30);
assert.equal(new Set(cases.map((c) => c.flight)).size, cases.length);
for (const c of cases)
  test(
    c.flight +
      " · " +
      c.variant +
      " → " +
      fleet[c.plane].name +
      " · " +
      c.place,
    () => {
      assert.equal(c.captions.length, 3);
      assert.equal(new URL(c.source).protocol, "https:");
      assert.equal(waterAt(c, 0, -100), c.water);
      assert.equal(c.paint.length, 3);
      const s = new Sim(fleet[c.plane], c.map);
      try {
        assert.ok(s.env.root.children.length >= 2);
        for (const time of [0, 3, 5.9, 6, 9, 11.9, 12, 15, 17.9]) {
          const camera = direct(s, c, time);
          assert.ok(
            Number.isFinite(
              s.pos.length() + camera.angle + camera.tilt + camera.distance,
            ),
          );
        }
        s.reset();
        if (["glide", "rain", "shutdown"].includes(c.hazard))
          assert.equal(s.runningEngines, 0);
        if (["fan", "cargo", "fire", "pylons"].includes(c.hazard))
          assert.equal(s.runningEngines, s.p.n / 2);
        let result = "";
        for (let i = 0; i < 42 / dt && !result; i++) {
          const keys: string[] = [];
          if (s.ground) keys.push("b", "s");
          else {
            if (s.throttle < 0.24 && s.runningEngines === s.p.n) keys.push("w");
            if (s.roll < -0.012) keys.push("arrowleft");
            if (s.pitch < -0.043) keys.push("arrowdown");
            if (c.water && s.pos.y < 8 && s.pitch < -0.026)
              keys.push("arrowdown");
            if (!c.water && s.pitch > -0.036 && c.hazard !== "low")
              keys.push("arrowup");
          }
          const v = s.vel.y;
          s.step(keys);
          result = recoveryResult(s, c, v);
        }
        assert.match(
          result,
          /^Safe/,
          JSON.stringify({ result, pos: s.pos, v: s.vel, t: s.time }),
        );
        s.reset();
        if (c.water) {
          s.pos.set(0, 1.5 * s.p.r, -100);
          assert.match(recoveryResult(s, c, -3), /Nose too low/);
          s.pitch = 0;
          s.gearProgress = 1;
          assert.match(recoveryResult(s, c, -2), /gear/);
        } else {
          s.ground = true;
          s.pos.z = -100;
          assert.equal(recoveryResult(s, c, -7), "Hard touchdown");
          s.pos.z = -c.length - 1;
          assert.equal(recoveryResult(s, c, 0), "Outside the runway");
        }
        s.reset();
        s.pos.x = 16001;
        assert.equal(recoveryResult(s, c, 0), "Outside the recovery area");
      } finally {
        s.dispose();
        dispose(s.env.root);
      }
    },
  );
