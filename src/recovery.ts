import type { Sim } from "./sim";
import type { Case } from "./history";

export function configure(s: Sim, c: Case) {
  const { hazard: h, water } = c;
  s.gear = !water;
  s.gearProgress = Number(s.gear);
  s.flaps = true;
  const fast = h === "fast" || h === "tailwind",
    slow = h === "slow" || h === "sensor";
  const speed = s.p.stall * (fast ? 1.49 : slow ? 0.96 : 1.22);
  s.throttle = slow || h === "idle" || fast ? 0 : 0.22;
  s.pos.set(0, (h === "low" ? 15 : 26) + s.p.r * (water ? 1.4 : 2.7), 490);
  s.pitch = h === "nose" ? -0.078 : h === "low" ? -0.023 : -0.039;
  s.roll = h === "upset" ? -0.26 : 0;
  s.vel.set(0, s.pitch * speed, -speed);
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
export function recoveryResult(s: Sim, c: Case, vy: number) {
  if (s.impact || s.parts[0].loose) return "Structural failure";
  if (Math.abs(s.pos.x) > 15000 || Math.abs(s.pos.z) > 15000 || s.time > 200)
    return "Outside the recovery area";
  const within =
    Math.abs(s.pos.x) < (c.water ? (c.hazard === "rain" ? 44 : 360) : 28) &&
    s.pos.z <= 0 &&
    s.pos.z >= -c.length;
  if (c.water && s.pos.y <= 1.55 * s.p.r) {
    if (!within) return "Missed the ditching zone";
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
