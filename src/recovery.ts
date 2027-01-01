import type { Sim } from "./sim";
import type { Case } from "./history";

export function configure(s: Sim, c: Case) {
  s.emergencyActive = false;
  s.gear = c.groundStart;
  s.gearProgress = Number(s.gear);
  s.flaps = true;
  s.ground = c.groundStart;
  s.throttle = c.groundStart ? 0 : 0.32;
  s.pitch = c.groundStart ? 0 : 0.055;
  const speed = c.groundStart ? 0 : s.p.stall * 1.32;
  s.vel.set(0, Math.sin(s.pitch) * speed, -speed);
  s.pos.set(
    0,
    c.groundStart ? s.p.r * 2.7 : 38 + s.p.r * 2.7,
    c.groundStart ? -60 : c.departureZ,
  );
}
export function activate(s: Sim, c: Case) {
  if (s.emergencyActive) return;
  s.emergencyActive = true;
  const h = c.hazard;
  if (h === "upset") s.roll = -0.24;
  if (h === "nose") s.pitch -= 0.058;
  if (h === "low") s.vel.y -= 5;
  if (h === "idle" || h === "sensor" || h === "slow") s.throttle = 0;
  if (h === "fast" || h === "tailwind") s.throttle = 0.72;
  if (h === "fatigue" || h === "tank") {
    const q = s.parts[h === "fatigue" ? 4 : 0];
    q.hp = 0.55;
    q.mesh.material.color.setScalar(0.46);
    if (h === "tank") q.heat = 2;
  }
  if (["glide", "rain", "shutdown"].includes(h))
    s.trigger("Total engine failure");
  if (["cargo", "pylons", "fire", "fan"].includes(h)) {
    s.throttle = 0;
    const side = h === "fire" || h === "fan" ? -1 : 1;
    for (const q of s.parts.filter(
      (q) => q.kind === "engine" && q.side === side,
    )) {
      s.failed.add(q);
      q.hp = 0.46;
      q.mesh.material.color.setScalar(0.28);
      if (h === "fire") q.heat = 2;
    }
  }
  if (
    [
      "breach",
      "cargo",
      "fan",
      "smoke",
      "shift",
      "hydraulics",
      "pylons",
      "fire",
    ].includes(h)
  ) {
    const part =
      s.parts[
        h === "hydraulics" || h === "shift"
          ? 4
          : h === "pylons" || h === "fire"
            ? s.parts.findIndex(
                (q) => q.kind === "wing" && q.side === (h === "fire" ? -1 : 1),
              )
            : 2
      ];
    part.hp = 0.48;
    part.mesh.material.color.setScalar(0.53);
    if (h === "smoke") part.heat = 2;
  }
}
export function ditchingResult(s: Sim, vy: number) {
  if (s.gearProgress > 0.05) return "Retract the gear before ditching";
  if (s.pitch < -0.03) return "Nose too low · tap ↓ to flare near 25 ft";
  if (
    vy < -4.8 ||
    Math.abs(s.roll) > 0.12 ||
    Math.abs(s.pitch) > 0.1 ||
    s.vel.length() > s.p.stall * 1.37
  )
    return "Hard water impact";
  return "Safe ditching";
}

export function recoveryResult(s: Sim, c: Case, vy: number) {
  if (s.impact || s.parts[0].loose) return "Structural failure";
  if (Math.abs(s.pos.x) > 15000 || Math.abs(s.pos.z) > 15000 || s.time > 200)
    return "Outside the recovery area";
  const within =
    Math.abs(s.pos.x) < (c.water ? (c.hazard === "rain" ? 44 : 360) : 28) &&
    s.pos.z <= 0 &&
    s.pos.z >= -c.length;
  if (c.groundStart) {
    if (!within) return "Left the runway";
    if (c.hazard !== "fire" && !s.emergencyActive && s.holdTime >= 2)
      return "Safe hold";
    if (!s.ground) return "Unsafe departure · reject the takeoff";
    if (-s.pos.z + s.p.l / 2 >= c.dangerAt) return "Runway hazard reached";
    if (s.emergencyActive && s.brake && s.vel.length() < 1 && s.throttle < 0.05)
      return "Safe stop";
    return "";
  }
  if (!s.emergencyActive && s.ground) return "Climb after liftoff";
  if (c.water && s.pos.y <= 1.55 * s.p.r) {
    if (!within) return "Missed the ditching zone";
    return ditchingResult(s, vy);
  }
  if (s.ground) {
    if (!within) return "Outside the runway";
    if (
      s.gearProgress < 0.99 ||
      vy < -5 ||
      s.pitch < -0.065 ||
      Math.abs(s.roll) > 0.105
    )
      return "Hard touchdown";
    if (s.vel.length() < 8 && s.brake) return "Safe landing";
  }
  return "";
}
