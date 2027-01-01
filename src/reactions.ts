import type { Sim } from "./sim";

export const expressions = [
  "neutral",
  "scared",
  "terrified",
  "still",
  "drowning",
] as const;
type Expression = (typeof expressions)[number];

// Advance on simulation ticks so replay speed and camera switches cannot affect faces.
export class Reactions {
  current: Expression = "neutral";
  private easing = 0;
  private underwater = new Map<number, number>();
  safeDitch = false;

  face(id: number): Expression {
    return (this.underwater.get(id) ?? 0) >= 1.5 ? "drowning" : this.current;
  }

  immerse(id: number, depth: number, dt: number) {
    const age = this.underwater.get(id) ?? 0;
    if (depth > (age ? 0 : 0.08)) this.underwater.set(id, age + dt);
    else this.underwater.delete(id);
  }

  step(s: Sim, dt: number) {
    if (s.terminalCrash) {
      this.current = s.waterWreck && this.safeDitch ? "neutral" : "still";
      return;
    }
    let alarms = Number(s.emergencyActive);
    for (const event of s.events) {
      if (event === "Windshear" && s.time - s.windshearStarted >= 5) continue;
      if (event === "Midair Collision" && !s.encounter) continue;
      if (s.active(event)) alarms++;
    }
    const severe = this.current === "terrified";
    const descending = !s.ground && s.vel.y < -5;
    const dive =
      descending &&
      (s.pitch < (this.current === "neutral" ? -0.24 : -0.18) ||
        s.vel.y < (this.current === "neutral" ? -24 : -19));
    const plunge =
      descending &&
      (s.pitch < (severe ? -0.44 : -0.55) || s.vel.y < (severe ? -38 : -46));
    const breakup =
      s.controlsLost ||
      s.parts[4].loose ||
      s.parts.some((p) => p.kind === "wing" && p.loose);
    const next =
      plunge ||
      breakup ||
      alarms > 1 ||
      (alarms && dive) ||
      s.events.has("Total engine failure") ||
      s.events.has("Cabin fire")
        ? "terrified"
        : dive || alarms
          ? "scared"
          : "neutral";
    if (
      expressions.indexOf(next) >= expressions.indexOf(this.current) ||
      (this.easing += dt) >= 0.65
    ) {
      this.current = next;
      this.easing = 0;
    }
  }
}
