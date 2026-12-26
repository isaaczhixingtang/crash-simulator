import { activate } from "./recovery";
import type { Sim } from "./sim";
import type { Case } from "./history";
import { elevation } from "./locations";
import { clamp } from "./sim";
export const shotLength = 6;
// Three edited shots: context, upset and final trajectory. Stop at contact
// rather than inventing a detailed crash sequence or simulating casualties.
export function direct(s: Sim, c: Case, t: number) {
  const shot = Math.floor(t / shotLength),
    u = t / shotLength - shot,
    h = c.hazard;
  if (shot > 0) activate(s, c);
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
  const landed = ["breach", "fan", "cargo", "nose"].includes(h);
  const short = [1, 2, 10, 21, 24, 25, 30].includes(c.id);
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
  if (shot === 2) {
    const f = clamp(u * 1.25, 0, 1);
    y = 48 * (1 - f);
    z = (1 - f) * 530 + (short ? 140 : -140);
    pitch = h === "nose" ? -0.09 : c.water ? 0.04 : landed ? 0.018 : -0.065;
    if (overrun) {
      y = 0;
      z = -c.length + 310 - 460 * f;
      pitch = 0;
    }
    if (landed) z = 200 - 680 * u;
    if (h === "construction") {
      x = 0;
      z = -930 - 340 * f;
      y = 0;
      pitch = 0;
    }
    if (
      ["upset", "pylons", "shift", "hydraulics", "smoke", "fire"].includes(h)
    ) {
      x = h === "smoke" ? 1900 : 960;
      z = 1600 - 430 * f;
      y = 290 - 225 * f;
      roll = -f * 0.85;
      pitch = h === "shift" ? 0.44 - f * 0.7 : -0.18 * f;
    }
    if (h === "hydraulics") {
      x = 4000;
      z = -2000 - 440 * f;
      y = 240 - 185 * f + elevation(c, x, z);
    }
    if (h === "spool") {
      z = -c.length + 350 - 360 * f;
      y = 15 - 4 * f;
    }
    if (h === "idle") {
      y = 18 * (1 - f);
      z = -1050 - 430 * f;
    }
    if (c.id === 26) {
      y = 35 * (1 - f) + 8 * Math.abs(Math.sin(8 * f));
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
    z = -60 - 1320 * (t / duration) ** 2;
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
      !(
        (shot === 0 && departing) ||
        (c.id === 30 && shot === 1) ||
        (h === "idle" && shot === 2)
      ));
  s.gearProgress = Number(s.gear);
  s.pos.set(x, Math.max(0, y) + s.p.r * (s.gear ? 2.7 : 1.6) + 0.55, z);
  s.vel.set(0, 0, -speed);
  s.yaw = 0;
  s.pitch = pitch;
  s.roll = roll;
  // The initial shot precedes the failure. Suppress smoke until the upset.
  s.step([]);
  if (shot === 0) s.particles.length = 0;
  if (
    (h === "tank" || h === "fatigue") &&
    shot === 2 &&
    u > 0.25 &&
    !s.parts[4].loose
  )
    s.trigger("Tail separation");
  if (h === "pylons" && shot > 0)
    for (const q of s.failed) {
      const drop = shot === 1 ? u * 6 : 7;
      q.mesh.position.y -= 4.9 * drop ** 2;
      q.mesh.position.z += drop * 10;
      q.mesh.rotateX(drop);
    }
  if ((h === "breach" || h === "cargo") && shot === 1 && u < 0.36)
    s.emit(s.parts[2].mesh.position, "smoke", 3, 17);
  if (c.water && shot === 2 && u > 0.8) s.emit(s.pos, "water", 5, 13);
  return {
    angle:
      shot === 0
        ? 2.15 - u * 0.94
        : shot === 1
          ? -1.74 + u * 0.86
          : 0.18 + u * 0.66,
    tilt: shot === 0 ? 0.18 : shot === 1 ? 0.31 : 0.15 + u * 0.24,
    distance: shot === 0 ? 1.45 : shot === 1 ? 1.27 : 1.58 + u * 0.72,
  };
}
export const duration = shotLength * 3;
export const advance = (seconds: number) =>
  Math.min(0.25, Math.max(0, seconds));
