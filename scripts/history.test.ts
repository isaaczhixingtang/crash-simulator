import { direct, impactAt } from "../src/reconstruction";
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
        for (const time of [
          0,
          3,
          5.9,
          6,
          9,
          11.9,
          12,
          15,
          impactAt + 0.3,
          17.9,
        ]) {
          const camera = direct(s, c, time);
          if (time === 15)
            assert.ok(!s.parts[0].loose, "Approach must precede impact");
          if (time > impactAt && [7, 11, 32, 33, 34, 35, 36].includes(c.id)) {
            assert.ok(
              s.parts[0].loose && s.fragments.pieces.length > 0,
              "Show breakup before takeover",
            );
          }
          assert.ok(
            Number.isFinite(
              s.pos.length() + camera.angle + camera.tilt + camera.distance,
            ),
          );
        }
        const intact = [0, 1, 5, 6, 9, 14, 15, 16, 17, 23].includes(c.id);
        assert.equal(s.parts[0].loose, !intact, c.flight + " outcome");
        if (c.water || c.id === 9 || c.id === 24) assert.ok(s.water);
        if (!intact) assert.ok(s.impact && s.parts.some((q) => q.loose));
        s.reset();
        assert.equal(s.filmFrame, -1);
        assert.ok(!s.impact && !s.water && s.parts.every((q) => !q.loose));
        assert.equal(s.ground, c.groundStart);
        assert.equal(s.emergencyActive, false);
        assert.equal(s.failed.size, 0);
        assert.ok(
          c.groundStart ? s.vel.length() === 0 : s.vel.y > 0 && s.pos.z > 2000,
        );
        let result = "",
          activated = false;
        for (let i = 0; i < 90 / dt && !result; i++) {
          const keys: string[] = [];
          if (c.groundStart)
            keys.push(...(s.emergencyActive ? ["b", "s"] : ["w"]));
          else if (s.ground) keys.push("b", "s");
          else {
            const target = s.p.stall * (s.emergencyActive ? 1.15 : 1.45);
            if (s.runningEngines === s.p.n) {
              if (-s.vel.z > target + 1) keys.push("s");
              if (-s.vel.z < target - 1) keys.push("w");
            }
            if (s.pos.z < 480 && !c.water && !s.gear) keys.push("g");
            const height = s.pos.y - s.p.r * (c.water ? 1.55 : 2.7);
            const slope =
              i * dt < 5
                ? 0.055
                : Math.max(-0.075, -height / Math.max(100, s.pos.z + 320));
            const pitch =
              i * dt < 5
                ? 0.055
                : c.water && height < 6
                  ? -0.019
                  : Math.min(-0.012, slope);
            if (s.pitch < pitch - 0.002) keys.push("arrowdown");
            if (s.pitch > pitch + 0.002) keys.push("arrowup");
            if (s.roll < -0.008) keys.push("arrowleft");
            if (s.roll > 0.008) keys.push("arrowright");
            if (s.yaw < -0.003) keys.push("q");
            if (s.yaw > 0.003) keys.push("e");
          }
          const v = s.vel.y;
          s.step(keys);
          if (!activated && s.emergencyActive) {
            activated = true;
            if (!c.groundStart) assert.ok(s.time >= c.onset);
            else assert.equal(s.failed.size, 0);
            if (["glide", "rain", "shutdown"].includes(c.hazard))
              assert.equal(s.runningEngines, 0);
            if (["fan", "cargo", "pylons"].includes(c.hazard))
              assert.equal(s.runningEngines, s.p.n / 2);
          }
          result = recoveryResult(s, c, v);
        }
        assert.ok(activated);
        assert.match(
          result,
          /^Safe/,
          JSON.stringify({ result, pos: s.pos, v: s.vel, t: s.time }),
        );
        s.reset();
        if (c.groundStart) {
          assert.equal(recoveryResult(s, c, 0), "");
          s.pos.z = -c.dangerAt;
          assert.match(recoveryResult(s, c, 0), /hazard/);
        } else if (c.water) {
          s.pitch = -0.052;
          s.pos.set(0, 1.5 * s.p.r, -100);
          assert.match(recoveryResult(s, c, -3), /Nose too low/);
          s.pitch = 0;
          s.gearProgress = 1;
          assert.match(recoveryResult(s, c, -2), /gear/);
        } else {
          s.emergencyActive = true;
          s.gearProgress = 1;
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
