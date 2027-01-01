import type { Plane } from "./fleet";

type Layout = [
  station: number,
  halfWidth: number,
  post: number,
  control: "column" | "side" | "stick" | "horn",
  screens: number,
  panel: number,
  upholstery: number,
  blocks: number[],
  pitch: number,
  end: number,
];
// Station and aft limit are fractions of fuselage length. Width and pitch are in deck units.
const layouts: Layout[] = [
  [0.414, 1.22, 0.33, "column", 6, 0x55616a, 0x28446c, [3, 3], 0.81, 0.27],
  [0.412, 1.29, 0.39, "side", 6, 0x52677d, 0x334564, [3, 3], 0.79, 0.28],
  [0.399, 1.5, 0.31, "column", 6, 0x745d50, 0x492d59, [3, 3], 0.94, -0.17],
  [0.415, 1.61, 0.43, "side", 8, 0x53697c, 0x78554e, [3, 4, 3], 0.85, 0.27],
  [0.413, 1.42, 0.37, "column", 5, 0x393d46, 0x25466a, [3, 3, 3], 0.84, 0.28],
  [0.414, 1.47, 0.46, "side", 6, 0x333f4c, 0x4b475b, [3, 3, 3], 0.86, 0.29],
  [0.41, 1.08, 0.35, "horn", 5, 0x434f5b, 0x314d63, [2, 2], 0.8, 0.26],
  [0.277, 1.01, 0.21, "column", 0, 0x363d46, 0x322f39, [2, 2], 0.98, 0.31],
  [0.36, 0.51, 0.48, "side", 2, 0x343e43, 0x55583f, [], 0, 0],
  [0.354, 0.55, 0.42, "stick", 1, 0x34383d, 0x484c36, [], 0, 0],
  [0.365, 0.58, 0.51, "side", 4, 0x232931, 0x393d34, [], 0, 0],
  [0.358, 0.53, 0.39, "stick", 3, 0x373940, 0x51563f, [], 0, 0],
  [0.367, 0.49, 0.45, "stick", 2, 0x4c5051, 0x656449, [], 0, 0],
  [0.403, 1.39, 0.26, "column", 0, 0x444945, 0x66694d, [], 1.9, 0.21],
  [0.405, 1.59, 0.34, "stick", 4, 0x41494f, 0x545b50, [], 2.7, 0.23],
  [0.413, 1.68, 0.23, "column", 0, 0x398782, 0x545f65, [], 3.3, 0.22],
  [0.415, 1.45, 0.35, "column", 6, 0x735e51, 0x565965, [], 2.4, 0.26],
  [0.346, 0.75, 0.56, "column", 0, 0x484745, 0x94765c, [1, 1], 0.88, -0.08],
  [0.34, 0.77, 0.48, "column", 0, 0x775847, 0x5d382d, [1, 1], 0.85, -0.06],
  [0.413, 1.05, 0.43, "horn", 4, 0x373c40, 0xb7a38e, [1, 1], 1.53, 0.24],
  [0.409, 0.93, 0.38, "column", 3, 0x474443, 0xa59177, [1, 1], 1.22, 0.23],
  [0.344, 0.91, 0.32, "column", 3, 0x474748, 0x87644c, [1, 1], 1.12, 0.22],
  [0.411, 1.46, 0.28, "column", 0, 0x52565b, 0x814134, [2, 5, 2], 0.87, 0.27],
  [0.413, 1.48, 0.32, "column", 6, 0x55535a, 0x33455c, [3, 3, 3], 0.83, 0.26],
  [0.412, 1.44, 0.3, "column", 0, 0x62666c, 0x925634, [2, 5, 2], 0.89, 0.26],
  [0.414, 1.18, 0.27, "column", 0, 0x45494f, 0x674b39, [3, 3], 0.84, 0.26],
  [0.412, 1.23, 0.24, "column", 0, 0x3a8681, 0x476474, [3, 3], 0.86, 0.27],
  [0.414, 1.44, 0.29, "column", 0, 0x397d79, 0x455461, [], 2.5, 0.22],
];

function level(p: Plane, secondary = false) {
  const [
    station,
    width,
    post,
    control,
    screens,
    panel,
    cloth,
    seating,
    spacing,
    limit,
  ] = layouts[p.id];
  const jumbo = p.id === 2;
  const blocks = secondary ? (jumbo ? [3, 4, 3] : [2, 4, 2]) : seating;
  const pitch = secondary ? 0.89 : spacing;
  const end = secondary ? (jumbo ? 0.27 : 0.24) : limit;
  const solo = p.type === "Military",
    light = p.id === 17 || p.id === 18,
    cargo = p.type === "Cargo";
  const scale = Math.min(1, (p.r * 0.94) / width);
  const seat = solo ? 0 : Math.min(0.57, width * 0.46);
  const back = solo ? 0.4 : light ? 1.44 : ((station + end) * p.l) / scale;
  const half =
    solo || light
      ? width
      : secondary
        ? jumbo
          ? 2.84
          : 2.86
        : jumbo
          ? 1.91
          : (p.r * 0.87) / scale;
  const rows: { x: number; z: number; w: number; d: number }[] = [];
  const start = light ? 0.82 : 2.45;
  const gap = blocks.length === 3 ? 0.65 : 0.59;
  const span =
    (half * 2 - 0.1 - gap * (blocks.length - 1)) /
    Math.max(
      1,
      blocks.reduce((a, b) => a + b, 0),
    );
  if (!solo)
    for (let z = start; z < back - pitch * 0.45; z += pitch) {
      if (cargo) {
        const w = half - 0.56;
        for (const sign of [-1, 1])
          rows.push({
            x: sign * (half - w / 2 - 0.1),
            z: z + 0.25,
            w,
            d: pitch * 0.7,
          });
      } else {
        let x = -half + 0.05;
        for (const count of blocks) {
          for (let i = 0; i < count; i++, x += span)
            rows.push({ x: x + span / 2, z, w: span, d: 0.54 });
          x += gap;
        }
      }
    }
  return {
    breached: false,
    floor:
      (p.id === 2 ? 1.04 : solo ? 0.84 : light ? 0.48 : 0.61) * p.r -
      1.18 * scale,
    station,
    width,
    post,
    control,
    screens,
    panel,
    cloth,
    solo,
    light,
    cargo,
    seat,
    back,
    half,
    scale,
    rows,
  };
}
export function layout(p: Plane) {
  const primary = level(p);
  const other = p.id === 2 || p.id === 3 ? level(p, true) : undefined;
  // Positive z points aft. Both flights run away from the cockpit.
  const stairs = other
    ? {
        start: p.id === 2 ? 10 : 3.3,
        run: 4.2,
        rise: p.id === 2 ? -2.16 : 2.16,
        half: 0.64,
      }
    : undefined;
  if (other && stairs) {
    other.floor = primary.floor + stairs.rise * primary.scale;
    for (const cabin of [primary, other])
      cabin.rows = cabin.rows.filter(
        (r) =>
          r.z < stairs.start - 1.35 || r.z > stairs.start + stairs.run + 1.65,
      );
  }
  return { ...primary, other, stairs, otherIndex: primary.rows.length + 2 };
}
export type Deck = ReturnType<typeof layout>;
// Fuselage section indices in the aircraft model, ordered from nose to tail.
export function cabinSection(along: number) {
  return along < -0.32 ? 1 : along < -0.13 ? 2 : along < 0.14 ? 0 : 3;
}

export class Walker {
  front = -Infinity;
  section(p: Plane) {
    return cabinSection((this.z * this.deck.scale) / p.l - this.deck.station);
  }
  breachFront(p: Plane, forwardHullLost: boolean) {
    const joint = forwardHullLost ? -0.13 : -0.32;
    this.front = ((this.deck.station + joint) * p.l) / this.deck.scale;
    this.z = Math.max(this.z, this.front + 0.04);
  }
  x = 0;
  z = 0;
  yaw = 0;
  pitch = -0.215;
  constructor(deck: Deck) {
    this.deck = deck;
    this.z = deck.solo ? 0 : deck.light ? 0.37 : 0.78;
  }
  readonly deck: Deck;
  // Fraction along the stairs, from the cockpit deck to the other landing.
  progress = 0;
  get elevation() {
    return this.progress * (this.deck.stairs?.rise ?? 0);
  }
  breachAft(p: Plane) {
    const d = this.deck;
    // Convert the joint between hull sections 0 and 3 to deck coordinates.
    const joint = ((d.station + 0.14) * p.l) / d.scale;
    let changed = false;
    for (const cabin of [d, d.other]) {
      if (!cabin || joint >= cabin.back) continue;
      changed = cabin.breached = true;
      cabin.back = joint;
      cabin.rows = cabin.rows.filter((r) => r.z + r.d / 2 < joint - 0.4);
    }
    if (!changed) return false;
    if (d.stairs && joint < d.stairs.start + d.stairs.run + 0.4) {
      d.stairs = undefined;
      this.progress = 0;
      this.x = 0;
      this.z = 0.78;
    }
    this.z = Math.min(this.z, joint - 0.2);
    return true;
  }
  get near() {
    return (
      this.progress === 0 && Math.hypot(this.x + this.deck.seat, this.z) < 1.18
    );
  }
  allowed(x: number, z: number) {
    const { stairs, other } = this.deck;
    const secondary = this.progress === 1 && other;
    const { solo, light, seat, back, width, half, rows } =
      secondary || this.deck;
    if (z < this.front + 0.04) return false;
    if (secondary && z < 1.75) return false;
    if (stairs) {
      const end = stairs.start + stairs.run;
      const lateral = Math.abs(x);
      if (z > stairs.start - 0.18 && z < end + 0.18) {
        if (Math.abs(lateral - stairs.half) < 0.18) return false;
        if (
          lateral < stairs.half &&
          (secondary
            ? z < stairs.start + 0.18
            : this.progress === 0 && z > end - 0.18)
        )
          return false;
      }
    }
    if (solo) return Math.abs(x) < 0.105 && Math.abs(z) < 0.12;
    const radius = light ? 0.075 : 0.15;
    if (
      z < (light ? 0.31 : 0.5) ||
      z > back - radius ||
      Math.abs(x) > (z < 1.55 ? width : half) - radius
    )
      return false;
    if (
      !light &&
      Math.abs(z - 1.55) < 0.1 + radius &&
      Math.abs(x) > 0.4 - radius
    )
      return false;
    if (Math.abs(Math.abs(x) - seat) < 0.24 + radius && z < 0.28 + radius)
      return false;
    return !rows.some(
      (r) =>
        Math.abs(x - r.x) < r.w / 2 + radius &&
        Math.abs(z - r.z) < r.d / 2 + radius,
    );
  }
  step(keys: Set<string>, dt: number) {
    const dx = +keys.has("d") - +keys.has("a"),
      dz = +keys.has("s") - +keys.has("w");
    if (!dx && !dz) return;
    // Substep to keep diagonal moves from skipping the rail at low frame rates.
    if (dt > 0.06) {
      const count = Math.ceil(dt / 0.06);
      for (let i = 0; i < count; i++) this.step(keys, dt / count);
      return;
    }
    const speed = (dt * 1.85) / Math.hypot(dx, dz),
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    const x = this.x + (dx * c + dz * s) * speed,
      z = this.z + (dz * c - dx * s) * speed;
    if (this.allowed(x, this.z)) this.x = x;
    if (!this.allowed(this.x, z)) return;
    this.z = z;
    const stairs = this.deck.stairs;
    if (
      stairs &&
      Math.abs(this.x) < stairs.half &&
      z >= stairs.start - 0.15 &&
      z <= stairs.start + stairs.run + 0.15
    )
      this.progress = Math.max(0, Math.min(1, (z - stairs.start) / stairs.run));
  }
}
