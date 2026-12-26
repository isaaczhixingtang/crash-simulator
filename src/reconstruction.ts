import { activate } from "./recovery";
import type { Sim } from "./sim";
import type { Case } from "./history";
import { elevation } from "./locations";
import { clamp, dt } from "./sim";
export const shotLength = 6;
// Three edited shots: context, upset, then contact and aftermath.
export function direct(s: Sim, c: Case, t: number) {
  const shot = Math.floor(t / shotLength),
    u = t / shotLength - shot,
    h = c.hazard;
  if (shot > 0) activate(s, c);
  if (shot >= 2) return outcome(s, c, t - 2 * shotLength);
  const departing =
    c.id >= 32 ||
    ([
      "construction",
      "shift",
      "fire",
      "hydraulics",
      "pylons",
      "glide",
      "cargo",
      "smoke",
    ].includes(h) &&
      c.id !== 30);
  const overrun =
    ["wet", "tailwind", "fast", "reverse", "delay", "snow", "storm"].includes(
      h,
    ) && c.id !== 26;
  const speed = s.p.stall * 1.28;
  let y = 210 - 95 * u,
    z = 2350 - u * speed * 6,
    pitch = -0.04,
    roll = 0.02 * Math.sin(t),
    x = 0;
  if (shot === 0 && departing) {
    y = 10 + u * 155;
    z = -430 - u * speed * 6;
    pitch = 0.16;
  }
  if (shot === 1) {
    y = 120 - u * 77;
    z = 920 - u * speed * 6;
    roll =
      (h === "upset"
        ? -0.95
        : h === "hydraulics"
          ? 0.46
          : h === "pylons"
            ? -0.42
            : h === "storm"
              ? 0.18
              : 0.06) * Math.sin(3 * u);
    pitch =
      h === "shift" || h === "upset" ? 0.42 * u : h === "idle" ? 0.13 : -0.055;
    if (overrun) {
      z = 100 - u * c.length * 0.6;
      y = 40 * (1 - u);
    }
    if (h === "construction") {
      x = 0;
      z = -250 - u * 680;
      y = 0;
      pitch = 0;
    }
    if (h === "fire" || h === "shift") {
      z = -1250 - u * 600;
      y = 45 + u * 80;
    }
    if (c.id === 30) {
      y = 0;
      z = -550 - u * 550;
      pitch = 0.02;
    }
  }
  if (c.id === 4 && shot === 0) {
    y = 0;
    roll = 0;
    pitch = 0;
    z = -70 - 1510 * u * u;
  }
  if (c.id === 11 && shot === 0) {
    y = 0;
    roll = 0;
    pitch = 0;
    z = -60 - 190 * u * u;
  }
  if (c.id === 32) {
    x = 0;
    y = 0;
    pitch = 0;
    roll = 0;
    z = -60 - 1060 * (t / (2 * shotLength)) ** 2;
  }
  if (c.id >= 33 && shot > 0) {
    const f = (t - shotLength) / (2 * shotLength);
    x = 0;
    z = 2000 - 1400 * f;
    y = 300 + 100 * Math.sin(f * Math.PI) - 255 * f * f;
    pitch =
      h === "trim" ? 0.04 - 0.24 * f + 0.08 * Math.sin(17 * f) : -0.33 * f * f;
    roll = (h === "upset" ? -1.15 : 0.32) * f;
  }
  s.gear =
    (c.id === 4 && shot === 0) ||
    c.id === 32 ||
    c.id === 11 ||
    (c.id < 32 &&
      !c.water &&
      !((shot === 0 && departing) || (c.id === 30 && shot === 1)));
  s.gearProgress = Number(s.gear);
  s.pos.set(x, Math.max(0, y) + s.p.r * (s.gear ? 2.7 : 1.6) + 0.55, z);
  s.vel.set(0, 0, -speed);
  s.yaw = 0;
  s.pitch = pitch;
  s.roll = roll;
  // The initial shot precedes the failure. Suppress smoke until the upset.
  s.step([]);
  if (shot === 0) s.particles.length = 0;
  if (h === "pylons" && shot > 0)
    for (const q of s.failed) {
      const drop = shot === 1 ? u * 6 : 7;
      q.mesh.position.y -= 4.9 * drop ** 2;
      q.mesh.position.z += drop * 10;
      q.mesh.rotateX(drop);
    }
  if ((h === "breach" || h === "cargo") && shot === 1 && u < 0.36)
    s.emit(s.parts[2].mesh.position, "smoke", 3, 17);

  return {
    angle: shot === 0 ? 2.15 - u * 0.94 : -1.74 + u * 0.86,
    tilt: shot === 0 ? 0.18 : 0.31,
    distance: shot === 0 ? 1.45 : 1.27,
  };
}
export const duration = shotLength * 3;
export const advance = (seconds: number) =>
  Math.min(0.25, Math.max(0, seconds));

// The edited approach finishes at the event site. After a destructive impact,
// stop keyframing the aircraft and let the simulator carry its wreckage.
const contactTime = 3.4;
export const impactAt = shotLength * 2 + contactTime;
function outcome(s: Sim, c: Case, elapsed: number) {
  const { id, hazard: h } = c;
  const ditch = id === 0 || id === 23;
  const wet = c.water || id === 9 || id === 24;
  const landing = [5, 6, 14].includes(id);
  const skid = [1, 15, 16, 17].includes(id);
  const overrun = [9, 15, 17, 18, 19, 20, 22, 27, 31].includes(id);
  const collision = h === "construction" || h === "incursion";
  const breakup = h === "tank" || h === "fatigue";
  const violent = !landing && !ditch && !skid && id !== 9;
  const burns = !wet && ![18, 20, 21, 22, 25, 36].includes(id);
  const speed = s.p.stall * (overrun ? 0.72 : collision ? 1.05 : 1.2);
  const site = collision
    ? -c.dangerAt + s.p.l * 0.46
    : overrun
      ? -c.length - 75
      : id === 28
        ? -c.length - 40
        : id === 3
          ? -1500
          : id === 7
            ? -2440
            : id === 10
              ? -850
              : id === 33
                ? 3100
                : [1, 2, 10, 21, 24, 25, 30].includes(id)
                  ? id === 2
                    ? 15
                    : 180
                  : -180;
  const x =
    id === 7
      ? 4000
      : id === 10
        ? 2600
        : id === 12
          ? 1900
          : [4, 8, 13, 30, 33].includes(id)
            ? 960
            : 0;
  const after = elapsed - contactTime;
  // Fixed simulation ticks, with a short slow-motion hold on the impact.
  const end = Math.floor(
    (Math.min(elapsed, contactTime) +
      Math.max(0, after) * (violent ? 0.48 : 1)) /
      dt,
  );
  const contact = Math.round(contactTime / dt);
  while (s.filmFrame < end) {
    const frame = ++s.filmFrame;
    const age = (frame - contact) * dt;
    const progress = clamp(frame / contact, 0, 1);
    if (frame <= contact || !violent) {
      const runway = collision || overrun;
      const drop = runway
        ? 0
        : landing || skid || ditch
          ? 13
          : id === 28
            ? 9
            : id === 3
              ? 19
              : breakup
                ? 210
                : 90;
      const z =
        site - speed * (age < 0 ? age : (1 - Math.exp(-age * 0.75)) / 0.75);
      const floor = elevation(c, x, z);
      s.gear =
        (!wet && id !== 3 && !breakup && ![7, 8, 12, 13, 33].includes(id)) ||
        id === 9 ||
        id === 24;
      s.gearProgress = Number(s.gear);
      const clearance = s.p.r * (s.gear ? 2.7 : 1.65);
      const height = drop * (1 - progress);
      s.pos.set(x, floor + clearance + height + 0.1, z);
      s.pitch = runway
        ? id === 32
          ? 0.09 * progress ** 6
          : 0
        : ditch
          ? 0.035
          : landing
            ? 0.025
            : id === 16
              ? -0.065
              : id === 2
                ? 0.12
                : skid
                  ? 0
                  : id === 3
                    ? -0.02
                    : id === 28
                      ? 0.04
                      : id === 13
                        ? 0.32 - 0.65 * progress
                        : -0.22 * progress;
      s.roll = [4, 7, 8, 13, 29, 37].includes(id) ? -0.62 * progress : 0;
      s.yaw = 0;
      s.vel.set(
        0,
        -drop / contactTime,
        -speed * Math.exp(-Math.max(age, 0) * 0.75),
      );
      s.throttle = 0;
      if (!burns && (!breakup || frame >= contact)) s.fuel = 0;
      if (breakup && frame === 100) {
        s.trigger("Tail separation");
        if (h === "tank") {
          s.burst = 1;
          s.emit(s.pos, "fire", 110, 32);
        }
      }
    }
    s.step([]);
    if (frame === contact) {
      if (violent) {
        s.vel.y = collision || overrun ? 0 : -24;
        s.vel.z = -speed * 0.72;
        if (collision) s.hit(s.parts[1], 75);
        s.hit(s.parts[0], breakup ? 105 : 68, wet);
        if (burns) {
          s.burst = 1;
          s.emit(s.pos, "fire", 95, 35);
          s.emit(s.pos, "smoke", 55, 24);
        }
      } else if (skid || id === 9) {
        for (const q of s.parts)
          if (q.kind === "gear" && (id !== 16 || q.side === 0)) s.hit(q, 17);
      }
    }
    if (age >= 0) {
      const origin = s.pos.clone();
      origin.y = elevation(c, origin.x, origin.z) + 1;
      if (wet) {
        s.water = true;
        if (age < 1.2)
          s.emit(origin, "water", violent ? 9 : 4, violent ? 48 : 18);
      } else if (violent) {
        if (!breakup && frame % 2 === 0) {
          origin.set(x, elevation(c, x, site) + 3, site);
          if (burns) s.emit(origin, "fire", 4, 21);
          s.emit(origin, "smoke", 3, 22);
        }
      } else if (age < 0.6 || skid) s.emit(origin, "smoke", 1, 6);
    }
  }
  const pullback = clamp(after / 2.6, 0, 1);
  return {
    angle: (collision ? 1.13 : 0.84) + elapsed * 0.065,
    tilt: 0.19 + 0.23 * pullback,
    distance: (collision ? 1.95 : 1.65) + pullback * (violent ? 1.48 : 0.5),
  };
}
