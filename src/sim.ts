import { loadLivery, type Livery } from "./livery";
import { Reactions } from "./reactions";
import { updateFaces } from "./occupants";
import { Cabin } from "./cabin";
import { AirContact, intercept } from "./midair";
import { mission } from "./history";
import { activate, configure, ditchingResult } from "./recovery";
import { fractureGeometry } from "./fracture";
import { airflow, buckle, tear } from "./wreckage";
import { plume } from "./effects";
import * as T from "three";
import { fleet, model, V, type Plane } from "./fleet";
import { height, world } from "./world";
import { Fragments } from "./fragments";
import { WreckContacts } from "./wreck-contact";
import { Hinges } from "./hinges";
import {
  damageZone,
  firstContact,
  skinContact,
  groundCorrection,
  includeGroundContacts,
} from "./ground-contact";
import {
  structureContact,
  type ContactSurface,
  type SurfaceContact,
} from "./structure-contact";
import { cabinWater, floodRate, floodSurface, seabed, waterDamageScale } from "./water";
import { dispose } from "./dispose";
export const emergencies = [
  "Wing break",
  "Engine failure",
  "Engine fire",
  "Cabin fire",
  "Cargo explosion",
  "Midair Collision",
  "Cockpit separation",
  "Tail separation",
  "Hard-over aileron",
  "Rudder jam",
  "Elevator jam",
  "Flap asymmetry",
  "Landing gear jam",
  "Fuel leak",
  "Total engine failure",
  "Severe turbulence",
  "Windshear",
  "Trim runaway",
  "Hydraulic pressure loss",
  "Wing icing",
  "Crosswind gust",
  "Brake failure",
  "Main tire blowout",
  "Throttle stuck",
  "Flaps jammed",
  "Airspeed indicator failure",
  "Compressor surge",
] as const;
export type Emergency = (typeof emergencies)[number];
export type EmergencyAction =
  | Exclude<Emergency, "Midair Collision">
  | { event: "Midair Collision"; aircraftId: number; seed?: number };
type Encounter = {
  aircraft: Sim;
  direction: T.Vector3;
  strike: NonNullable<ReturnType<typeof intercept>>;
  embedded: boolean;
  nose: T.Vector3;
  attitude: T.Quaternion;
  penetration: number;
  started: number;
  range: number;
  contactTime?: number;
  contacts?: AirContact;
};
// Each encounter owns another aircraft, cabin, and effects pool.
const maxEncounters = 4;
const repeatableEmergencies = new Set<Emergency>([
  "Engine fire",
  "Engine failure",
  "Wing break",
  "Midair Collision",
]);
const up = new V(0, 1, 0);
export const dt = 1 / 90;
type Structure = { bounds: T.Box3; broken: boolean };
type Part = ReturnType<typeof model>[number];
function toughness(q: Part) {
  return q.kind === "gear"
    ? 10
    : q.kind === "core"
      ? 49
      : q.kind === "wing"
        ? 19
        : 26;
}
type Obstacle = ReturnType<typeof world>["objects"][number];
export const clamp = (v: number, a = -1, b = 1) => Math.min(b, Math.max(a, v));
export class Sim {
  p: Plane;
  map: number;
  parts: Part[];
  readonly livery: Livery | undefined;
  env: ReturnType<typeof world>;
  root = new T.Group();
  pos = new V();
  vel = new V();
  pitch = 0;
  roll = 0;
  yaw = 0;
  throttle = 0.66;
  gear = false;
  // A single reversible timeline: doors open first, then the struts extend.
  gearProgress = 0;
  gearDoors: { part: Part; hinge: T.Group; side: number }[] = [];
  flaps = false;
  brake = false;
  stall = false;
  ground = false;
  fuel = 1;
  time = 0;
  impact = 0;
  water = false;
  ditched = false;
  private waterBreakup?: "unlimited" | "heavy" | "limited" | "spent";
  flooding = new Map<Part, { level: number; fill: ReturnType<typeof cabinWater> }>();
  private wetParts = new Set<Part>();
  private openWaterSections = new Set<Part>();
  destroyed = 0;
  burst = 0;
  seed = 1;
  fx = plume();
  fragments = new Fragments();
  crashStart = 0;
  // Connected pieces use the lead part's local frame until the next failure.
  assemblies = new Map<Part, Part[]>();
  carried = new Set<Part>();
  private fractureDirty = false;
  private wreckContacts = new WreckContacts();
  private frames = new Map<Part, T.InstancedMesh[]>();
  private clearFrames(q: Part) {
    for (const frame of this.frames.get(q) ?? []) {
      frame.removeFromParent();
      dispose(frame);
    }
    this.frames.delete(q);
  }
  events = new Set<Emergency>();
  failed = new Set<Part>();
  windshearStarted = 0;
  private icingStarted = 0;
  private gustUntil = 0;
  private surgeUntil = 0;
  private surgeEngine?: Part;
  private blownTire?: Part;

  active(event: Emergency) {
    if (event === "Crosswind gust") return this.time < this.gustUntil;
    if (event === "Compressor surge")
      return (
        this.time < this.surgeUntil &&
        !!this.surgeEngine &&
        !this.surgeEngine.loose &&
        !this.failed.has(this.surgeEngine) &&
        this.fuel > 0
      );
    return this.events.has(event);
  }

  private cockpitLossAge = 0;
  private tailSpin = 0;
  private tailOnSurface = false;
  private encounters: Encounter[] = [];
  private punctured = new Set<Part>();
  private structureContacts = new Map<Structure, Set<ContactSurface>>();
  private scrapeLoads = new Map<Structure | Obstacle, number>();
  private splitRoof?: Obstacle;
  get encounter() {
    return this.encounters.at(-1);
  }
  impactSpin = new V();
  drift = 0;
  cabin?: Cabin;
  private addCabin() {
    if (this.cabin) return;
    this.cabin = new Cabin(this.p, this.parts);
    this.root.add(this.cabin.root);
  }
  // The captain can still be thrown from the nose independently of a walker.
  inCabin = false;
  cabinCrash = false;
  get player() {
    if (this.inCabin) return;
    return mission(this.map) ? undefined : this.cabin?.people[0].body;
  }
  reactions = new Reactions();
  get terminalCrash() {
    return this.parts[0].loose || this.cabinCrash || this.player?.grounded === true;
  }
  get waterWreck() {
    return this.map === 3 && this.water && this.parts[0].loose;
  }
  get controlsLost() {
    return this.parts[1].loose;
  }
  get canFire() {
    return !!this.env.base && this.p.type === "Military" &&
      !this.controlsLost && !this.terminalCrash && !this.player;
  }
  get runningEngines() {
    return this.parts.filter(
      (q) => q.kind === "engine" && !q.loose && !this.failed.has(q),
    ).length;
  }
  target(event: Emergency) {
    if (
      this.controlsLost ||
      this.parts[0].loose ||
      (this.events.has(event) && !repeatableEmergencies.has(event))
    )
      return;
    const attached = (part: Part) => (part.loose ? undefined : part);
    switch (event) {
      case "Wing break":
        return this.parts.find((q) => q.kind === "wing" && !q.loose);
      case "Engine failure":
      case "Engine fire":
        if (event === "Engine fire" && this.fuel <= 0) return;
        return (
          this.parts.find(
            (q) =>
              q.kind === "engine" &&
              !q.loose &&
              q.heat < 2 &&
              !this.failed.has(q),
          ) ??
          (event === "Engine fire"
            ? this.parts.find(
                (q) => q.kind === "engine" && !q.loose && q.heat < 2,
              )
            : undefined)
        );
      case "Cabin fire":
        return !this.parts[2].loose ? this.parts[2] : undefined;
      case "Cargo explosion":
        return attached(this.parts[3]);
      case "Cockpit separation":
        return this.parts[1];
      case "Tail separation":
        return attached(this.parts[4]);
      case "Hard-over aileron":
        return this.parts.find(
          (q) => q.kind === "wing" && q.side === 1 && !q.loose,
        );
      case "Rudder jam":
        return this.parts.find((q) => q.kind === "fin" && !q.loose);
      case "Trim runaway":
        if (this.ground || this.events.has("Elevator jam")) return;
        return this.parts.find((q) => q.kind === "stabilizer" && !q.loose);
      case "Elevator jam":
        if (this.events.has("Trim runaway")) return;
        return this.parts.find((q) => q.kind === "stabilizer" && !q.loose);
      case "Hydraulic pressure loss":
        return this.parts.find(
          (q) => !q.loose && ["wing", "fin", "stabilizer"].includes(q.kind),
        );
      case "Brake failure":
      case "Main tire blowout":
        if (this.belly || !this.supportingGear || !this.ground) return;
        if (event === "Main tire blowout" && this.vel.length() < 1) return;
        return this.parts.find((q) => q.kind === "gear" && q.side && !q.loose);
      case "Throttle stuck":
      case "Compressor surge":
        if (
          this.belly ||
          this.fuel <= 0 ||
          (event === "Compressor surge" && !this.throttle)
        )
          return;
        return this.parts.find(
          (q) => q.kind === "engine" && !q.loose && !this.failed.has(q),
        );
      case "Airspeed indicator failure":
        return this.parts[1];
      case "Wing icing":
      case "Flaps jammed":
      case "Flap asymmetry":
        if (event === "Wing icing" && this.ground) return;
        if (event === "Flaps jammed" && this.events.has("Flap asymmetry"))
          return;
        if (event === "Flap asymmetry" && this.events.has("Flaps jammed"))
          return;
        return [-1, 1].every((side) =>
          this.parts.some(
            (q) => q.kind === "wing" && q.side === side && !q.loose,
          ),
        )
          ? this.parts[0]
          : undefined;
      case "Landing gear jam":
        return this.parts.find((q) => q.kind === "gear" && !q.loose);
      case "Fuel leak":
        return this.fuel > 0 ? attached(this.parts[3]) : undefined;
      case "Total engine failure":
        return this.fuel > 0
          ? this.parts.find(
              (q) => q.kind === "engine" && !q.loose && !this.failed.has(q),
            )
          : undefined;
      case "Crosswind gust":
      case "Severe turbulence":
      case "Windshear":
        return this.ground ? undefined : this.parts[0];
      case "Midair Collision":
        return !this.ground &&
          (!this.encounter || this.encounter.contactTime !== undefined)
          ? this.parts[0]
          : undefined;
    }
  }
  trigger(action: EmergencyAction) {
    const event = typeof action === "string" ? action : action.event;
    const q = this.target(event);
    if (!q) return;
    if (typeof action !== "string") {
      const plane = fleet[action.aircraftId];
      if (!plane) return;
      const strike = intercept(this.parts, this.p, action.seed ?? 1);
      if (!strike) return;
      const aircraft = new Sim(plane, this.map, {
        ...this.env,
        base: undefined,
        objects: [],
        forest: undefined,
        houses: [],
        towers: [],
      });
      // Encounter aircraft arrive in flight regardless of the player's spawn.
      aircraft.ground = false;
      aircraft.gear = false;
      aircraft.gearProgress = 0;
      aircraft.throttle = 0.66;
      this.addCabin();
      aircraft.addCabin();
      for (const { hinge } of aircraft.gearDoors) hinge.visible = false;
      const { direction } = strike;
      const attitude = new T.Quaternion().setFromEuler(
        new T.Euler(
          -Math.asin(direction.y),
          Math.atan2(direction.x, direction.z),
          0,
          "YXZ",
        ),
      );
      attitude.premultiply(strike.part.mesh.quaternion.clone().invert());
      const front = aircraft.parts[1];
      // Use the foremost skin vertex, including drooped or off-axis noses.
      const vertices = front.skin.attributes.position;
      let tip = 0;
      for (let i = 1; i < vertices.count; i++)
        if (vertices.getZ(i) < vertices.getZ(tip)) tip = i;
      const nose = new V().fromBufferAttribute(vertices, tip).add(front.home);
      this.encounters.push({
        aircraft,
        direction,
        strike,
        nose,
        attitude,
        embedded: false,
        penetration: 0,
        started: this.time,
        range: 48 + Math.max(this.p.l, this.p.w, plane.l, plane.w) * 1.7,
      });
      if (this.encounters.length > maxEncounters)
        this.removeEncounter(this.encounters[0]);
      this.root.add(aircraft.root);
    }
    this.events.add(event);
    switch (event) {
      case "Wing icing":
        this.icingStarted = this.time;
        break;
      case "Crosswind gust":
        this.gustUntil = this.time + 3;
        break;
      case "Main tire blowout":
        this.blownTire = q;
        this.shredTire(q);
        q.hp *= 0.55;
        break;
      case "Compressor surge":
        this.surgeEngine = q;
        this.surgeUntil = this.time + 2;
        this.scorchEngine(q);
        q.hp *= 0.8;
        break;
      case "Wing break":
        this.detach(q, 42, new V(q.side, 0, 0));
        break;
      case "Cockpit separation":
        this.detach(q, 48, new V(0, 0, 0));
        break;
      case "Tail separation":
        this.detach(q, 44, new V(0, 0, 0));
        this.pitch -= 0.08;
        break;
      case "Cargo explosion":
        this.emit(q.mesh.position, "fire", 60, 48);
        this.explosionCloud(q.mesh.position);
        this.burst = 0.85;
        this.detach(q, 98, new V(0, 0, 0));
        this.pitch -= 0.14;
        break;
      case "Total engine failure":
        for (const engine of this.parts)
          if (engine.kind === "engine" && !engine.loose)
            this.disableEngine(engine);
        break;
      case "Engine failure":
      case "Engine fire":
        this.disableEngine(q);
        if (event === "Engine fire") q.heat = 2;
        break;
      case "Cabin fire":
        q.hp = Math.min(q.hp, 0.55);
        q.mesh.material.color.setScalar(0.25);
        q.heat = 2;
        break;
      case "Windshear":
        this.windshearStarted = this.time;
        break;
    }
  }
  private stepEncounter(e: Encounter) {
    const { aircraft, strike, direction, contactTime } = e;
    const { part, pos, axis, normal } = strike;
    if (e.embedded && !part.mesh.visible) {
      e.embedded = false;
      aircraft.hit(aircraft.parts[1], 80, false, direction);
    }
    if (contactTime !== undefined && !e.embedded) {
      aircraft.step([]);
      if (this.time - contactTime < 5) e.contacts?.step();
      return;
    }
    if (
      contactTime === undefined &&
      (this.parts[0].loose || this.ground || part.loose)
    ) {
      this.removeEncounter(e);
      if (!this.encounter && !this.cabin?.missing.size) {
        this.cabin?.dispose();
        this.cabin = undefined;
      }
      return;
    }
    const rotation = part.mesh.quaternion.clone().multiply(e.attitude);
    direction.copy(axis).applyQuaternion(part.mesh.quaternion);
    const speed = e.range / 2.8;
    const gap = e.range - (this.time - e.started) * speed;
    const contact = pos
      .clone()
      .applyQuaternion(part.mesh.quaternion)
      .add(part.mesh.position);
    const depth =
      contactTime === undefined
        ? Math.max(0, gap)
        : -e.penetration * Math.min(1, (this.time - contactTime) * 9);
    aircraft.pos
      .copy(contact)
      .addScaledVector(direction, depth)
      .sub(e.nose.clone().applyQuaternion(rotation));
    aircraft.vel.copy(part.loose ? part.vel : this.vel);
    if (contactTime === undefined)
      aircraft.vel.addScaledVector(direction, -speed);
    for (const q of aircraft.parts) {
      q.mesh.position.copy(q.home).applyQuaternion(rotation).add(aircraft.pos);
      q.mesh.quaternion.copy(rotation);
    }
    aircraft.cabin?.step(dt, aircraft.vel, this.map);
    if (contactTime !== undefined || gap > 0) return;
    e.contactTime = this.time;
    const size = aircraft.p.l / this.p.l;
    const power = clamp(speed * (0.7 + size), 38, 98);
    const plate = ["wing", "stabilizer", "fin"].includes(part.kind);
    const radius = Math.min(
      this.p.r * (plate ? 0.42 : 0.85),
      aircraft.p.r * 2.45 + speed * 0.017,
    );
    const outward = normal.clone().applyQuaternion(part.mesh.quaternion);
    e.embedded =
      size < 0.59 && aircraft.p.w < this.p.w * 0.7 && axis.dot(normal) > 0.48;
    e.penetration = Math.min(radius * 0.8, aircraft.p.l * 0.22);
    // Remove only the skin at contact. The existing structural failure model
    // still handles a heavy strike on a lifting surface or an engine.
    this.prepareTear(part);
    const holes = tear(part, 0, () => this.rand(), 0, { pos, normal, radius });
    this.punctured.add(part);
    this.impact = this.time;
    const dynamic = aircraft.p.l >= 35 || aircraft.p.w >= 35;
    if (!dynamic)
      part.hp = Math.max(
        0.08,
        part.hp - power * (plate && e.embedded ? 0.001 : 0.006),
      );
    const chips = Array.from({ length: 32 }, (_, i) => {
      const hole = holes[i % holes.length];
      return { ...hole, radius: radius * (0.045 + this.rand() * 0.19) };
    });
    this.fragments.scatter(
      part.mesh,
      this.vel,
      outward,
      power,
      radius,
      () => this.rand(),
      1,
      chips,
    );
    this.emit(contact, "spark", 24, 18);
    this.emit(contact, "fire", 9, 8);
    this.cabin?.impulse(part, pos, normal, radius, power);
    if (dynamic) {
      e.embedded = false;
      const angles = new T.Euler().setFromQuaternion(rotation, "YXZ");
      aircraft.pitch = angles.x;
      aircraft.yaw = angles.y;
      aircraft.roll = angles.z;
      e.contacts = new AirContact(this, aircraft, part, contact, outward);
      return;
    }
    this.vel.addScaledVector(direction, -power * Math.min(0.16, size * 0.14));
    if (!e.embedded && this.parts.indexOf(part) > 4)
      this.hit(part, power, false, outward);
    const nose = aircraft.parts[1];
    aircraft.cabin?.impulse(
      nose,
      e.nose.clone().sub(nose.home),
      new V(0, 0, -1),
      0,
      power,
    );
    if (e.embedded) {
      nose.hp = 0.35;
      aircraft.vel.copy(this.vel);
    } else {
      const angles = new T.Euler().setFromQuaternion(rotation, "YXZ");
      aircraft.pitch = angles.x;
      aircraft.yaw = angles.y;
      aircraft.roll = angles.z;
      aircraft.hit(nose, Math.max(70, power), false, direction);
    }
  }
  private editSkin(q: Part) {
    if (q.mesh.geometry !== q.skin) q.mesh.geometry.dispose();
    if (q.skin === q.intact) q.skin = q.intact.clone();
    q.mesh.geometry = q.skin;
    q.fractureMask = 0;
    this.fractureDirty = true;
  }
  private shredTire(q: Part) {
    if (!q.outerTire) return;
    const { center, radius, start, end } = q.outerTire;
    this.editSkin(q);
    const vertices = q.skin.attributes.position;
    const v = new V();
    // Select the outer tread on the first axle in the original mesh, so
    // earlier dents survive and the hub and neighboring tires stay intact.
    for (let i = start; i < end; i++) {
      v.fromBufferAttribute(q.intact.attributes.position, i).sub(center);
      const radial = Math.hypot(v.y, v.z);
      if (radial < radius * 0.7) continue;
      const angle = Math.atan2(v.y, v.z);
      const strip =
        Math.max(
          0,
          Math.sin(6 * angle + 1.7 * Math.sin(3 * angle) + v.x / radius),
        ) ** 4;
      const scale = (0.57 * radius) / radial + strip * 0.55;
      vertices.setXYZ(
        i,
        vertices.getX(i) + q.side * strip * radius * 0.55,
        vertices.getY(i) + v.y * (scale - 1),
        vertices.getZ(i) + v.z * (scale - 1),
      );
    }
    vertices.needsUpdate = true;
    q.skin.computeVertexNormals();
    q.skin.computeBoundingBox();
    q.skin.computeBoundingSphere();
    this.emit(
      center.clone().applyQuaternion(q.mesh.quaternion).add(q.mesh.position),
      "spark",
      12,
      6,
    );
  }
  private scorchEngine(q: Part) {
    this.editSkin(q);
    const { position, color } = q.skin.attributes;
    const bounds = q.intact.boundingBox!;
    for (let i = 0; i < position.count; i++) {
      const aft = (position.getZ(i) - bounds.min.z) / q.size.z;
      const angle = Math.atan2(position.getY(i), position.getX(i));
      const soot = clamp(2 * aft + 0.28 * Math.sin(9 * angle) + 0.22, 0, 1);
      color.setXYZ(
        i,
        color.getX(i) * (1 - 0.98 * soot),
        color.getY(i) * (1 - 0.992 * soot),
        color.getZ(i) * (1 - 0.996 * soot),
      );
    }
    color.needsUpdate = true;
    this.emit(q.mesh.position, "smoke", 12, 5);
  }
  // Local plastic fold around the strike. Keep torn triangles, paint and
  // fracture attributes, and never edit the reset geometry in place.
  private dent(
    q: Part,
    point: T.Vector3,
    dv: T.Vector3,
    damage: number,
    localOnly = false,
  ) {
    const inverse = q.mesh.quaternion.clone().invert();
    const local = point.clone().sub(q.mesh.position).applyQuaternion(inverse);
    const inward = dv.clone().normalize().applyQuaternion(inverse);
    const radius = localOnly
      ? this.p.r * 1.1
      : Math.max(q.radius * 2.6, this.p.r);
    const depth = Math.min(1, damage) * radius * 0.38;
    if (damage < 0.025) return;
    this.editSkin(q);
    const vertices = q.skin.attributes.position;
    const v = new V();
    const fuselage = ["core", "hull", "nose", "tail"].includes(q.kind);
    const bounds = q.intact.boundingBox!;
    for (let i = 0; i < vertices.count; i++) {
      v.fromBufferAttribute(vertices, i);
      const d = v.distanceTo(local) / radius;
      // Bend the cross-section around the strike, tapering to zero at
      // both seams so an intact joint never opens a visible gap.
      const u = (v.z - bounds.min.z) / q.size.z;
      const bend =
        fuselage && !localOnly
          ? (0.42 * Math.sin(Math.PI * u)) /
            (1 + ((v.z - local.z) / radius) ** 2)
          : 0;
      const fold =
        bend + Math.max(0, 1 - d / 1.6) ** 2 * (1 + 0.22 * Math.sin(19 * d));
      v.addScaledVector(inward, depth * fold);
      vertices.setXYZ(i, v.x, v.y, v.z);
    }
    vertices.needsUpdate = true;
    q.skin.computeBoundingSphere();
    q.skin.computeBoundingBox();
    this.cabin?.impulse(
      q,
      local,
      inward.clone().negate(),
      radius * 0.4,
      Math.min(95, damage * 66),
    );
  }
  crush(
    q: Part,
    point: T.Vector3,
    dv: T.Vector3,
    damage: number,
    wood = false,
  ) {
    if (damage < 0.025) return;
    this.dent(q, point, dv, damage);
    const inverse = q.mesh.quaternion.clone().invert();
    if (!wood)
      this.emit(point, "spark", Math.min(16, Math.ceil(damage * 12)), 14);
    q.hp -=
      damage / (q.kind === "core" ? 2.15 : q.kind === "hull" ? 1.15 : 0.85);
    if (q.hp > 0) return;
    this.impact ||= this.time || dt;
    // A severed load path releases its dependents with inherited velocity.
    // Avoid the runway detach response, which brakes pieces against the ground.
    const release = (part: Part, fraction: number) => {
      if (part.loose) return;
      part.loose = true;
      part.hp = 0;
      part.cohesion = 0.86;
      if (part.kind === "core") this.crashStart = this.fragments.pieces.length;
      if (part.kind === "nose") this.brake = false;
      const arm = part.mesh.position.clone().sub(this.pos);
      const omega = this.impactSpin
        .clone()
        .applyQuaternion(part.mesh.quaternion);
      part.vel
        .copy(this.vel)
        .add(omega.cross(arm))
        .addScaledVector(dv, fraction);
      part.spin.copy(this.impactSpin).add(
        point
          .clone()
          .sub(part.mesh.position)
          .cross(dv)
          .applyQuaternion(inverse)
          .multiplyScalar((4 * fraction) / part.size.lengthSq())
          .clampLength(0, 5),
      );
      for (const child of this.parts)
        if (this.parts[child.parent] === part) release(child, fraction * 0.42);
      if (part.kind === "engine" && part.heat === 2) this.engineBlast(part);
    };
    release(q, 0.85);
    if (q.kind === "engine" || q.kind === "core") q.heat = 2;
  }
  private removeEncounter(e: Encounter) {
    this.encounters.splice(this.encounters.indexOf(e), 1);
    this.root.remove(e.aircraft.root);
    e.aircraft.dispose();
  }
  private clearEncounters() {
    while (this.encounter) this.removeEncounter(this.encounter);
    this.cabin?.dispose();
    this.cabin = undefined;
  }
  dispose() {
    this.hinges.clear();
    this.clearEncounters();
    for (const part of this.parts) {
      if (part.skin !== part.mesh.geometry) part.skin.dispose();
      if (part.intact !== part.skin && part.intact !== part.mesh.geometry)
        part.intact.dispose();
    }
    dispose(this.root);
  }
  private disableEngine(q: Part) {
    this.failed.add(q);
    q.hp = Math.min(q.hp, 0.55);
    q.mesh.material.color.setScalar(0.25);
  }
  rubble = new T.InstancedMesh(
    new T.BoxGeometry(2, 2, 2),
    new T.MeshLambertMaterial(),
    650,
  );
  particles: {
    pos: T.Vector3;
    v: T.Vector3;
    age: number;
    life: number;
    size: number;
    type: string;
    tint?: number;
  }[] = [];
  constructor(
    p: Plane,
    map: number,
    env = world(map),
    livery: Livery | null | undefined = mission(map) ? undefined : loadLivery(p.id),
  ) {
    this.p = p;
    this.map = map;
    this.livery = mission(map) ? undefined : livery ?? undefined;
    this.parts = model(p, mission(map), this.livery);
    for (const q of this.parts.slice(0, 5)) {
      q.intact.computeBoundingBox();
      this.hullBounds.union(q.intact.boundingBox!.clone().translate(q.home));
    }
    this.env = env;
    for (const part of this.parts.filter((q) => q.kind === "gear")) {
      for (const side of [-1, 1]) {
        const hinge = new T.Group();
        const door = new T.Mesh(
          new T.BoxGeometry(p.r * 0.46, p.r * 0.065, p.r * 1.15),
          new T.MeshStandardMaterial({
            color: 0xcbd1d4,
            roughness: 0.55,
            metalness: 0.2,
          }),
        );
        door.position.x = -side * p.r * 0.23;
        hinge.add(door);
        this.gearDoors.push({ part, hinge, side });
        this.root.add(hinge);
      }
    }
    this.root.add(
      ...this.parts.map((q) => q.mesh),
      this.fx,
      this.rubble,
      this.fragments.mesh,
    );
    this.rubble.frustumCulled = false;
    this.rubble.setColorAt(0, new T.Color());
    this.reset();
  }
  filmFrame = -1;
  holdTime = 0;
  emergencyActive = false;
  touchdown = 0;
  belly = false;
  readonly hinges = new Hinges();
  private readonly hullBounds = new T.Box3();
  firstImpact?: ReturnType<typeof damageZone> & { part: Part; local: T.Vector3 };
  private groundTears = new Set<Part>();
  private wear = 0;
  private sink = 0;
  private cuts = 0;

  get supportingGear() {
    return (
      this.gearProgress >= 0.99 &&
      this.parts.filter((q) => q.kind === "gear" && q.side && !q.loose)
        .length === 2
    );
  }

  private prepareTear(q: Part) {
    if (q.mesh.geometry === q.skin) return;
    q.mesh.geometry.dispose();
    q.mesh.geometry = q.skin;
    q.fractureMask = 0;
    this.fractureDirty = true;
  }
  private groundTear(
    q: Part,
    point: T.Vector3,
    normal: T.Vector3,
    load: number,
    radius: number,
  ) {
    this.prepareTear(q);
    const inverse = q.mesh.quaternion.clone().invert();
    const pos = point.clone().sub(q.mesh.position).applyQuaternion(inverse);
    const outward = normal.clone().negate().applyQuaternion(inverse);
    const panel: number[] = [];
    const holes = tear(q, 0, () => this.rand(), 0, {
      pos,
      normal: outward,
      radius,
      panel,
    });
    this.groundTears.add(q);
    const hanging =
      load < 49 &&
      radius > this.p.r * 0.36 &&
      panel.length >= 9 &&
      this.hinges.joints.length < 10;
    if (hanging) this.hinges.panel(q, panel, pos, outward, radius, load);
    const chips = holes
      .slice(1, 3)
      .map((h) => ({ ...h, radius: radius * 0.15 }));
    if (!hanging) chips.push(holes[0]);
    this.fragments.scatter(
      q.mesh,
      q.loose ? q.vel : this.vel,
      normal,
      load,
      this.p.r,
      () => this.rand(),
      1,
      chips,
    );
  }
  private initialContacts(
    start: T.Vector3,
    attitude: T.Quaternion,
    end: T.Vector3,
    rot: T.Quaternion,
    velocity: T.Vector3,
    speed: number,
    controlled: boolean,
    floor: number,
    contacts: Map<Part, ReturnType<typeof skinContact>>,
  ) {
    const inverse = rot.clone().invert();
    const hits = [];
    for (const [index, part] of this.parts.entries()) {
      if (part.loose || !part.mesh.visible || part.kind === "gear") continue;
      const x = part.mesh.position;
      const h = height(this.map, x.x, x.z);
      if ((this.map === 3 && h === 0) || x.y - h >= part.size.length() * 1.5)
        continue;
      const skid = controlled && index < 5 && h <= floor + 0.04;
      const engine = controlled && part.kind === "engine";
      if (skid && (!this.belly || speed < 1)) continue;
      if (
        controlled &&
        !skid &&
        !engine &&
        part.kind !== "wing" &&
        h <= floor + 0.04
      )
        continue;
      const contact = skinContact(this.map, part.mesh);
      contacts.set(part, contact);
      const { point, gap } = contact;
      const local = point.clone().sub(this.pos).applyQuaternion(inverse);
      const previous = local.clone().applyQuaternion(attitude).add(start);
      // Undo the skid support correction for crossing time and closing speed.
      const depth = gap + end.y - this.pos.y;
      if (!skid && depth > 0.04) continue;
      if (depth <= 0.04 && gap > 0.04) contact.gap = depth;
      const before = previous.y - height(this.map, previous.x, previous.z);
      const fraction =
        before <= 0.04
          ? 0
          : depth >= before
            ? 1
            : Math.min(1, (before - 0.04) / (before - depth));
      const normal = this.surfaceNormal(point);
      const closing = Math.max(0, -velocity.dot(normal));
      const slide = Math.sqrt(Math.max(0, speed ** 2 - closing ** 2));
      const load = engine
        ? 14 + speed * 0.14
        : closing +
          slide * (part.kind === "wing" || part.kind === "engine" ? 0.3 : 0.24);
      if (load > 2 || skid)
        hits.push({
          part,
          index,
          point,
          gap,
          local,
          fraction,
          load,
          skid,
          ...damageZone(this.hullBounds, local),
        });
    }
    const primary = firstContact(hits);
    if (!primary) return;
    const { part, local, length, height: band } = primary;
    this.firstImpact = { part, local, length, height: band };
    const loads = new Map<Part, number>();
    for (const hit of hits) {
      const same = hit.length === length && hit.height === band;
      const proximity = 1 / (1 + hit.local.distanceTo(local) / this.p.r);
      // Limit secondary loads even on fragile tips, for this tick only.
      loads.set(
        hit.part,
        hit === primary
          ? hit.load
          : Math.min(
              hit.load,
              primary.load,
              (primary.load * toughness(hit.part)) / toughness(part),
            ) *
              ((same ? 0.21 : 0.1) + 0.28 * proximity),
      );
    }
    return { primary, loads };
  }
  private surfaceNormal(point: T.Vector3) {
    const { x, z } = point;
    return this.map === 2 || this.map === 3
      ? new V(
          height(this.map, x - 1, z) - height(this.map, x + 1, z),
          2,
          height(this.map, x, z - 1) - height(this.map, x, z + 1),
        ).normalize()
      : up;
  }
  private scrape(speed: number, first?: { part: Part; point: T.Vector3 }) {
    if (speed < 1) return;
    const r = this.p.r;
    const contact = this.pos.clone();
    contact.y -= r * 0.94;
    contact.add(new V(0, 0, this.p.l * 0.17).applyAxisAngle(up, this.yaw));
    if (this.rand() < Math.min(0.9, speed / 115))
      this.emit(contact, "spark", 3, Math.min(18, speed * 0.22));
    if (this.rand() < speed / 500) this.emit(contact, "smoke", 1, 3);
    // Accumulate abrasion by distance, with extra load from speed and touchdown.
    this.wear += speed * dt * (0.45 + speed / 115 + this.sink / 12);
    if (this.wear < 38 || this.cuts >= 24) return;
    this.wear -= 38;
    if (!mission(this.map)) {
      const cut = this.cuts++;
      // Shift the load along the runway-facing strip as more skin wears away.
      const contacts = this.parts
        .slice(0, 5)
        .filter((q) => !q.loose)
        .map((q) => ({
          q,
          ...skinContact(
            this.map,
            q.mesh,
            q.size.z * (((cut * 0.382) % 1) - 0.5),
            0.045,
          ),
        }));
      const lowest = Math.min(...contacts.map((a) => a.gap));
      const strip = contacts.filter((a) => a.gap <= lowest + r * 0.16);
      if (!strip.length) return;
      const { q, point } = first ? { q: first.part, point: first.point } : strip[cut % strip.length];
      const chunk = cut % 4 === 0;
      const radius =
        r * (chunk ? 0.72 + this.sink * 0.012 : 0.23 + this.rand() * 0.15);
      this.groundTear(q, point, up, speed * 0.15 + this.sink * 2, radius);
      q.hp = Math.max(0.1, q.hp - (chunk ? 0.15 : 0.034));
      return;
    }
    const q = this.parts[[0, 2, 3][this.cuts++ % 3]];
    if (q.loose) return;
    const chunk = this.rand() < Math.min(0.36, speed / 1100 + this.sink / 42);
    const radius =
      r * (chunk ? 0.7 + this.rand() * 0.23 : 0.18 + this.rand() * 0.2);
    this.prepareTear(q);
    const holes = tear(q, 0, () => this.rand(), radius);
    if (!holes.length) return;
    q.hp = Math.max(0.1, q.hp - (chunk ? 0.15 : 0.034));
    this.fragments.scatter(
      q.mesh,
      this.vel,
      up,
      Math.min(85, speed * 0.52 + this.sink * 3),
      r,
      () => this.rand(),
      1,
      holes,
    );
  }
  rand() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }
  reset() {
    for (const { fill } of this.flooding.values()) {
      fill.removeFromParent();
      dispose(fill);
    }
    this.flooding.clear();
    this.wetParts.clear();
    this.openWaterSections.clear();
    this.reactions = new Reactions();
    this.ditched = false;
    this.waterBreakup = undefined;
    this.filmFrame = -1;
    this.holdTime = 0;
    this.touchdown = 0;
    this.belly = false;
    this.wear = this.sink = this.cuts = 0;
    this.clearEncounters();
    this.punctured.clear();
    this.firstImpact = undefined;
    this.groundTears.clear();
    this.hinges.clear();
    Object.assign(this, {
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: 0.66,
      gear: false,
      gearProgress: 0,
      flaps: false,
      brake: false,
      stall: false,
      ground: false,
      fuel: 1,
      windshearStarted: 0,
      cockpitLossAge: 0,
      tailSpin: 0,
      tailOnSurface: false,
      inCabin: false,
      cabinCrash: false,
      time: 0,
      impact: 0,
      water: false,
      destroyed: 0,
      burst: 0,
      seed: 1,
    });
    this.pos.set(0, this.map === 1 ? 115 : 90, 0);
    if (this.env.base) {
      this.env.base.reset();
      this.pos.z = 1170;
    }
    this.vel.set(0, 0, -this.p.stall * 1.72);
    if (this.map === 0 && !mission(this.map)) {
      this.pos.set(0, this.p.groundHeight, 1900);
      this.vel.set(0, 0, 0);
      this.throttle = 0;
      this.gear = true;
      this.gearProgress = 1;
      this.ground = true;
    }
    this.icingStarted = this.gustUntil = this.surgeUntil = 0;
    this.surgeEngine = this.blownTire = undefined;
    this.events.clear();
    this.failed.clear();
    this.impactSpin.setScalar(0);
    this.drift = 0;
    this.assemblies.clear();
    this.carried.clear();
    for (const q of this.frames.keys()) this.clearFrames(q);
    this.fractureDirty = false;
    this.fragments.clear();
    this.crashStart = 0;
    this.rubble.count = 0;
    this.particles = [];
    this.fx.count = 0;
    this.structureContacts.clear();
    this.scrapeLoads.clear();
    this.splitRoof = undefined;
    for (const house of this.env.houses) house.reset();
    this.env.forest?.reset();
    for (const tower of this.env.towers) tower.reset();
    for (const o of this.env.objects) {
      o.broken = false;
      if (o.mesh) o.mesh.visible = true;
    }
    for (const { part, hinge, side } of this.gearDoors) {
      hinge.visible = true;
      hinge.position
        .copy(part.home)
        .add(
          new V(
            side * this.p.r * 0.46,
            this.p.r * (this.p.id === 27 ? 0.3 : 0.95),
            0,
          ),
        )
        .add(this.pos);
      hinge.rotation.set(0, 0, 0);
    }
    for (const q of this.parts) {
      if (q.mesh.geometry !== q.skin) q.mesh.geometry.dispose();
      if (q.skin !== q.intact) q.skin.dispose();
      q.mesh.geometry = q.skin = q.intact;
      q.fractureMask = 0;
      q.cohesion = 0;
      q.loose = false;
      q.heat = 0;
      q.hp = 1;
      q.mesh.material.color.set(0xffffff);
      if (q.mesh.material.side === T.DoubleSide) {
        q.mesh.material.side = T.FrontSide;
        q.mesh.material.needsUpdate = true;
      }
      q.mesh.visible = q.kind !== "gear" || this.gearProgress === 1;
      if (q.rotor) q.rotor.rotation.z = 0;
      q.mesh.position.copy(q.home).add(this.pos);
      q.mesh.rotation.set(0, 0, 0);
      q.mesh.scale.set(1, 1, 1);
    }
    const c = mission(this.map);
    if (c) configure(this, c);
  }
  emit(pos: T.Vector3, type: string, count: number, power = 1, tint?: number) {
    for (let j = 0; j < count; j++) {
      const v = new V(
        this.rand() - 0.5,
        this.rand() * 0.85,
        this.rand() - 0.5,
      ).multiplyScalar(power);
      if (type === "smoke" || type === "fire") v.y += 6;
      this.particles.push({
        pos: pos.clone(),
        v,
        type,
        tint,
        life:
          type === "spark"
            ? 0.38
            : (0.48 + this.rand()) *
              (type === "smoke" ? 3 : type === "fire" ? 0.68 : 1.6),
        age: 0,
        size:
          type === "spark"
            ? 0.17
            : (0.45 + this.rand()) *
              (type === "fire"
                ? this.p.r * 0.54
                : type === "smoke"
                  ? this.p.r * 0.57
                  : type === "water"
                    ? 0.93
                    : type === "leak"
                      ? 0.14
                      : type === "masonry" || type === "wood"
                        ? 0.18
                        : 1),
      });
    }
    if (this.particles.length > 650)
      this.particles.splice(0, this.particles.length - 650);
  }
  private effectTransform = new T.Object3D();
  private effectColor = new T.Color();
  drawFx() {
    for (const [part, { fill, level }] of this.flooding) {
      fill.visible = part.mesh.visible && level > 0.02;
      if (!fill.visible) continue;
      part.mesh.updateMatrixWorld();
      fill.material.uniforms.worldToHull.value.copy(part.mesh.matrixWorld).invert();
      fill.material.uniforms.time.value = this.time;
      fill.material.uniforms.breaches.value.set(
        part.fractureMask & 1,
        (part.fractureMask >> 1) & 1,
      );
      fill.position.copy(part.mesh.position);
      fill.position.y = floodSurface(fill.position.y, Math.min(this.p.r, part.radius), level);
    }
    if (this.cabin) {
      this.cabin.draw();
      updateFaces(this.cabin.root, this.reactions);
    }
    for (const { aircraft } of this.encounters) aircraft.drawFx();
    this.fragments.draw();
    const obj = this.effectTransform,
      color = this.effectColor;
    this.fx.count = this.rubble.count = 0;
    if (!this.particles.length) return;
    this.particles.forEach(({ age, life, type, pos, size, tint }, j) => {
      const t = age / life;
      const radius =
        size *
        (this.parts[0].loose && (type === "fire" || type === "smoke")
          ? 0.48
          : 1) *
        (type === "blast"
          ? 0.3 + 1.6 * (1 - Math.exp(-6 * t))
          : type === "smoke"
            ? 1 + 1.9 * t
            : type === "fire"
              ? 1 + Math.sin(t * 3)
              : 1) *
        Math.min(1, (1 - t) * 4);
      const mesh =
        type === "rubble" || type === "masonry" || type === "wood"
          ? this.rubble
          : this.fx;
      if (mesh === this.rubble) {
        obj.position.copy(pos);
        obj.rotation.set(j + t * 3, j * 7, t * 6);
        const scale =
          type === "masonry" ? size * Math.min(1, (1 - t) * 4) : size;
        if (type === "wood")
          obj.scale.set(radius * 5, radius * 0.62, radius * 0.85);
        else obj.scale.set(4 * scale, 2 * scale, 3 * scale);
        obj.updateMatrix();
      } else {
        // Plume billboards only read translation and uniform size.
        obj.matrix.makeScale(radius, radius, radius).setPosition(pos);
      }
      mesh.setMatrixAt(mesh.count, obj.matrix);
      color.set(
        type === "spark"
          ? 0xffbb31
          : type === "water"
            ? j % 2
              ? 0xdffaff
              : 0x95dcee
            : type === "fire"
              ? t < 0.25
                ? 0xffd96a
                : t < 0.57
                  ? 0xff7807
                  : 0xf44308
              : type === "smoke"
                ? j % 2
                  ? 0x333842
                  : 0x4a4b4c
                : type === "leak"
                  ? 0x889294
                  : j % 2
                    ? 0x73828a
                    : 0x364554,
      );
      if (type === "blast") {
        // The outer lobes cool first, leaving a hot core inside the smoke.
        const cooling = t + (2.3 - life) * 0.26;
        color.setHex(cooling < 0.17 ? 0xffe996 : 0xff670a);
        color.lerp(this.ash, T.MathUtils.smoothstep(cooling, 0.2, 0.43));
        color.multiplyScalar(0.72 + (j % 5) * 0.14);
      } else if (tint !== undefined)
        color.setHex(tint).multiplyScalar(0.66 + (j % 3) * 0.14);
      mesh.setColorAt(mesh.count++, color);
    });
    for (const m of [this.fx, this.rubble]) {
      if (!m.count) continue;
      for (const attribute of [m.instanceMatrix, m.instanceColor!]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, m.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }
  shatter(q: Part, power: number, normal: T.Vector3, velocity: T.Vector3) {
    if (!q.mesh.visible) return;
    this.fractureDirty = true;
    if (!mission(this.map) && this.parts.indexOf(q) < 4) {
      this.addCabin();
      this.cabin!.breakup(q, velocity, normal, power, dt);
    }
    this.fragments.scatter(q.mesh, velocity, normal, power, this.p.r, () =>
      this.rand(),
    );
    for (const member of this.assemblies.get(q) ?? []) {
      this.carried.delete(member);
      member.vel.copy(q.vel);
      member.spin.copy(q.spin);
    }
    this.assemblies.delete(q);
    q.mesh.visible = false;
    q.cohesion = 0;
  }
  private ash = new T.Color(0x393535);
  private explosionCloud(origin: T.Vector3) {
    const r = this.p.r;
    this.emit(origin, "blast", 42);
    for (const puff of this.particles.slice(-42)) {
      puff.v.y -= 0.425;
      const speed = this.rand();
      puff.v.normalize().multiplyScalar(r * (7 + 10 * speed));
      puff.v.addScaledVector(this.vel, 0.38);
      puff.size *= r * 0.76;
      puff.life = 2.3 - speed * 1.1;
    }
  }
  private breachHull(engine: Part) {
    const r = this.p.r;
    const side = engine.side || 1;
    // Keep the opening above the wing root and clear of the bulkheads.
    // Sample the actual skin to follow tapered tails and existing dents.
    const target = new V(side * r, 0.16 * r, engine.home.z);
    const vertex = new V();
    const pos = new V();
    let best = Infinity;
    let hull: Part | undefined;
    for (const part of this.parts.slice(0, 5)) {
      if (part.loose || !part.mesh.visible) continue;
      const { min, max } = part.intact.boundingBox!;
      const { position } = part.skin.attributes;
      for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        if (vertex.z < min.z + r || vertex.z > max.z - r) continue;
        const distance = vertex.add(part.home).distanceToSquared(target);
        if (distance < best) {
          best = distance;
          hull = part;
          pos.copy(vertex).sub(part.home);
        }
      }
    }
    if (!hull) return;
    this.prepareTear(hull);
    const normal = new V(side, 0.16, 0).normalize();
    const radius = r * 0.66;
    const holes = tear(hull, 0, () => this.rand(), 0, {
      pos,
      normal,
      radius,
      blast: true,
    });
    this.punctured.add(hull);
    // A view through the breach can cross into the adjacent cabin section.
    for (const part of this.parts.slice(0, 5)) {
      part.mesh.material.side = T.DoubleSide;
      part.mesh.material.needsUpdate = true;
    }
    if (!mission(this.map)) {
      this.addCabin();
      this.cabin!.expose(hull);
    }
    this.fragments.scatter(
      hull.mesh,
      this.vel,
      normal.clone().applyQuaternion(hull.mesh.quaternion),
      34,
      radius,
      () => this.rand(),
      1,
      holes,
    );
  }
  // Called only on the attached-to-loose transition, including mount failure.
  private engineBlast(engine: Part) {
    const origin = engine.mesh.position;
    const r = this.p.r;
    this.shatter(engine, 52, new V(engine.side, 0, 0), this.vel);
    this.emit(origin, "fire", 76, 34);
    this.emit(origin, "spark", 32, 48);
    this.explosionCloud(origin);
    this.burst = Math.max(this.burst, 0.85);

    // Measure from the nacelle to the skin, not the pivot of a long wing.
    const vertex = new V();
    const reach = 3.4 * r;
    for (const part of this.parts) {
      if (part.loose || !part.mesh.visible || part.kind === "gear") continue;
      // The fuselage shields the opposite wing root and nacelles.
      if (engine.side * part.side < 0) continue;
      const local = engine.home.clone().sub(part.home);
      if (part.intact.boundingBox!.distanceToPoint(local) >= reach) continue;
      const vertices = part.skin.attributes.position;
      const nearest = new V();
      let distance = reach;
      for (let i = 0; i < vertices.count; i++) {
        const d = vertex.fromBufferAttribute(vertices, i).distanceTo(local);
        if (d < distance) {
          distance = d;
          nearest.copy(vertex);
        }
      }
      const load = 0.68 * (1 - distance / reach);
      if (load < 0.025) continue;
      const point = nearest
        .applyQuaternion(part.mesh.quaternion)
        .add(part.mesh.position);
      this.dent(part, point, point.clone().sub(origin), load, true);
      const { position, color } = part.skin.attributes;
      for (let i = 0; i < position.count; i++) {
        const d = vertex.fromBufferAttribute(position, i).distanceTo(local);
        const shade = 1 - 0.97 * clamp((reach - d) / (2 * r), 0, 1);
        color.setXYZ(
          i,
          color.getX(i) * shade,
          color.getY(i) * shade,
          color.getZ(i) * shade,
        );
      }
      color.needsUpdate = true;
      if (["wing", "fin", "stabilizer"].includes(part.kind)) {
        // A local skin failure transmits only part of the load to the spar.
        part.hp -= load * 0.28;
        if (part.hp <= 0) this.detach(part, 32, new V());
      }
    }

    this.breachHull(engine);
    // Both sides support the seam. Store cumulative stress on the outer
    // section so damage at one end of the core doesn't weaken the other.
    const joint = this.closestJoint(engine.home.z);
    if (!joint || this.parts[0].loose) return;
    const gap = Math.hypot(
      Math.max(0, Math.hypot(engine.home.x, engine.home.y) - r),
      engine.home.z - this.seam(joint),
    );
    const stress = 0.78 * Math.max(0, 1 - gap / (8 * r));
    if (!stress) return;
    joint.hp = Math.min(joint.hp, this.parts[joint.parent].hp) - stress;
    if (joint.hp <= 0) this.splitHull(joint);
  }
  detach(
    q: Part,
    power: number,
    normal = up,
    burnedThrough = false,
    transmission = 1,
    leader?: Part,
    waterImpact = false,
    hardDitch = waterImpact && this.waterBreakup === "heavy" && power >= 45,
  ) {
    if (q.loose) return;
    q.loose = true;
    this.fractureDirty = true;
    if (q.mesh.geometry !== q.skin) {
      q.mesh.geometry.dispose();
      q.mesh.geometry = q.skin;
      q.fractureMask = 0;
    }
    if (q.kind === "nose") this.brake = false;
    q.hp = 0;
    q.vel
      .copy(this.vel)
      .multiplyScalar(0.68 + this.rand() * 0.32)
      .add(
        new V(
          q.side * 0.22 + this.rand() * 0.4 - 0.2,
          this.rand() * 0.27,
          this.rand() * 0.34 - 0.17,
        ).multiplyScalar(Math.min(power, 100)),
      );
    q.spin
      .set(this.rand() - 0.5, this.rand() - 0.5, this.rand() - 0.5)
      .multiplyScalar(Math.min(9, power * 0.14));
    if (q.kind === "core") this.crashStart = this.fragments.pieces.length;
    // A failed joint can release a section before its skin tears apart.
    // Shock dissipates through successive joints, sparing remote panels.
    const closing = Math.max(0, -this.vel.dot(normal));
    // Low-hanging nacelles can strike the runway in the same step as the gear.
    const pos = q.mesh.position;
    const groundStrike =
      normal.y > 0.9 &&
      pos.y - q.radius <= height(this.map, pos.x, pos.z) + closing * dt;
    const stress =
      Math.max(power, closing * (groundStrike ? 1 : transmission)) +
      this.vel.length() * 0.045;
    const strength =
      q.kind === "core"
        ? 82
        : q.kind === "wing"
          ? 72
          : q.kind === "engine"
            ? 54
            : 76;
    const parent = this.parts[q.parent];
    // A hard strike strips wing and tail joints. Keep the forward cabin
    // with the core when the shock reaches it indirectly below its strength.
    const connected =
      leader &&
      (hardDitch
        ? stress < strength && (q === this.parts[this.parts[1].parent] || q.kind === "nose")
        : stress < strength * 0.88 &&
          ((parent.kind === "wing" && q.kind === "wing") ||
            (parent.kind === "hull" && (q.kind === "tail" || q.kind === "nose")) ||
            (parent.kind === "tail" &&
              (q.kind === "fin" || q.kind === "stabilizer"))));
    const floatingHull = waterImpact && this.parts.indexOf(q) < 5;
    if (q.kind === "engine" && q.heat === 2) this.engineBlast(q);
    else if (
      !burnedThrough &&
      q.mesh.visible &&
      q.kind !== "gear" &&
      (stress < strength || floatingHull)
    ) {
      const damage = Math.min(1, stress / strength);
      q.cohesion = 1 - 0.52 * damage;
      if (connected && leader) {
        const members = this.assemblies.get(leader) ?? [];
        members.push(q);
        this.assemblies.set(leader, members);
        this.carried.add(q);
        q.mesh.material.color.setScalar(0.91);
        this.poseMember(leader, q);
      } else {
        if (!this.groundTears.has(q)) {
          // Buckling rebuilds from the original mesh, which would seal a puncture.
          if (!this.punctured.has(q)) buckle(q, damage);
          const origins = tear(q, damage, () => this.rand());
          this.fragments.scatter(
            q.mesh,
            this.vel,
            normal,
            power,
            this.p.r,
            () => this.rand(),
            0.16,
            origins,
          );
        }
        q.spin.multiplyScalar(0.38);
        if (closing > 0) {
          // Plastic deformation and ground friction absorb forward momentum.
          q.vel.addScaledVector(normal, -1.12 * Math.min(0, q.vel.dot(normal)));
          q.vel.multiplyScalar(1 / (1 + closing * 0.045));
        }
      }
    } else this.shatter(q, power, normal, this.vel);
    for (const child of this.parts)
      if (this.parts[child.parent] === q)
        this.detach(
          child,
          power * 0.68,
          normal,
          false,
          transmission * 0.65,
          q.mesh.visible ? (connected ? leader : q) : undefined,
          waterImpact,
          hardDitch,
        );
  }
  private secondaryHit(
    q: Part,
    point: T.Vector3,
    normal: T.Vector3,
    load: number,
    terrain = false,
    struck = q,
  ) {
    this.hinges.impact(q, load);
    if (load < 6) return;
    const dirt = terrain && (this.map === 2 || Math.abs(point.x) > 35);
    if (this.particles.length < 600) {
      if (dirt) this.emit(point, "dust", 4, 5, 0xae9371);
      else this.emit(point, "spark", Math.min(8, Math.ceil(load / 3)), 12);
      if (struck.heat && load > 12) this.emit(point, "smoke", 2, 3);
    }
    q.cohesion -= (load - 5) * 0.012;
    const members = this.assemblies.get(q);
    if (members && this.hinges.joints.length < 12) {
      const tip = members.findLast((part) => part.kind === "wing");
      if (tip && load > 15 * tip.cohesion) {
        const owner = this.parts[tip.parent];
        members.splice(members.indexOf(tip), 1);
        if (!members.length) this.assemblies.delete(q);
        this.carried.delete(tip);
        this.hinges.tip(owner, tip, load);
        this.fractureDirty = true;
      }
    }
    if (load > 32 * q.cohesion) this.shatter(q, load, normal, q.vel);
    else if (load > 9 && !this.groundTears.has(struck))
      this.groundTear(
        struck,
        point,
        normal,
        load,
        Math.min(struck.radius, this.p.r) * 0.52,
      );
  }
  private updateFractures() {
    if (!this.fractureDirty) return;
    this.fractureDirty = false;
    const carriedBy = new Map<Part, Part>();
    for (const [leader, members] of this.assemblies)
      for (const member of members) carriedBy.set(member, leader);
    const body = (part: Part) =>
      part.loose ? (carriedBy.get(part) ?? part) : this.parts[0];
    for (const q of this.parts) {
      if (!q.mesh.visible) continue;
      let mask = 0;
      for (const [end, index] of q.fractureNeighbors.entries()) {
        if (index < 0) continue;
        const neighbor = this.parts[index];
        if (!neighbor.mesh.visible || body(q) !== body(neighbor))
          mask |= 1 << end;
      }
      const open = this.ditched && mask !== 0 && this.parts.indexOf(q) < 5;
      if (mask === q.fractureMask && open === this.openWaterSections.has(q)) continue;
      if (q.mesh.geometry !== q.skin) q.mesh.geometry.dispose();
      q.mesh.geometry = fractureGeometry(q.skin, mask, open);
      this.clearFrames(q);
      if (mask) {
        const frames: T.InstancedMesh[] = [];
        q.frames.forEach((make, end) => {
          if (!(mask & (1 << end))) return;
          const frame = make();
          frame.position.copy(q.home).negate();
          q.mesh.add(frame);
          frames.push(frame);
        });
        this.frames.set(q, frames);
      }
      q.fractureMask = mask;
      if (open) this.openWaterSections.add(q);
      else this.openWaterSections.delete(q);
    }
  }
  poseMember(leader: Part, member: Part) {
    member.mesh.quaternion.copy(leader.mesh.quaternion);
    member.mesh.position
      .copy(member.home)
      .sub(leader.home)
      .applyQuaternion(leader.mesh.quaternion)
      .add(leader.mesh.position);
    member.vel.copy(leader.vel);
    member.spin.copy(leader.spin);
  }
  private hitTree(q: Part, o: Obstacle) {
    const forest = this.env.forest,
      tree = o.tree;
    if (!forest || !tree || tree.snapped || this.vel.lengthSq() < 4) return;
    const { base, height: h } = tree;
    const x = q.mesh.position;
    const span = q.kind === "wing" || q.kind === "stabilizer" ? q.size.x : 0;
    const reach = span / 2 + q.radius + o.size.x / 2 + this.vel.length() * dt;
    if (
      Math.abs(x.x - base.x) > reach ||
      Math.abs(x.z - base.z) > reach ||
      x.y > base.y + h + reach ||
      x.y < base.y - reach
    )
      return;
    // Sweep along the last tick's travel, sampling across long wing panels.
    const samples = Math.ceil(span / (q.radius * 1.4));
    let foliage: T.Vector3 | undefined, stem: T.Vector3 | undefined;
    for (let i = 0; i <= samples; i++) {
      const point = new V(span * (i / (samples || 1) - 0.5), 0, 0)
        .applyQuaternion(q.mesh.quaternion)
        .add(x);
      const dx = point.x - base.x,
        dz = point.z - base.z;
      const t = clamp(
        (dx * this.vel.x + dz * this.vel.z) /
          (this.vel.x ** 2 + this.vel.z ** 2 || 1),
        0,
        dt,
      );
      point.addScaledVector(this.vel, -t);
      const y = (point.y - base.y) / h;
      const distance = Math.hypot(point.x - base.x, point.z - base.z);
      if (y < -q.radius / h || y > 1 + q.radius / h) continue;
      const trunk =
        y <= 0.63 + q.radius / h && distance <= 0.031 * h + q.radius;
      const crown = forest.pine
        ? 0.22 * h * clamp((1 - y) / 0.7, 0, 1)
        : Math.sqrt(Math.max(0, (0.36 * h) ** 2 - ((y - 0.65) * h) ** 2));
      if (
        !tree.canopy &&
        y >= 0.29 - q.radius / h &&
        distance <= crown + q.radius
      )
        foliage = point;
      if (trunk && !tree.trunk) {
        stem = point;
        break;
      }
    }
    const contact = stem ?? foliage;
    if (!contact) return;
    const trunk = !!stem;
    const speed = this.vel.length();
    const load = speed * (trunk ? 1 : 0.48);
    forest.strike(tree, trunk, this.vel, load);
    if (trunk) tree.trunk = true;
    else tree.canopy = true;
    o.broken = tree.snapped;
    const kick = this.vel
      .clone()
      .normalize()
      .multiplyScalar(-load * (trunk ? 0.065 : 0.009));
    this.vel.add(kick);
    this.drift = Math.max(this.drift, trunk ? 0.65 : 0.12);
    this.impactSpin.add(
      contact
        .clone()
        .sub(this.pos)
        .cross(kick)
        .applyQuaternion(q.mesh.quaternion.clone().invert())
        .multiplyScalar(4 / this.p.w ** 2)
        .clampLength(0, 0.65),
    );
    const damage = trunk
      ? (speed / 72) ** 1.45 * clamp(h / 16, 0.5, 1.35)
      : Math.min(0.22, speed * 0.0012);
    this.crush(q, contact, kick, damage, true);
    this.emit(
      contact,
      trunk ? "wood" : "masonry",
      trunk ? 24 : 10,
      Math.min(24, load * 0.36),
      trunk ? 0xd9a468 : tree.color,
    );
    if (trunk || tree.stripped) {
      this.emit(contact, "wood", 6, 12, 0xb07843);
      for (const chip of this.particles.slice(-6)) {
        chip.v.addScaledVector(this.vel, 0.18);
        chip.size *= 1.8;
      }
    }
    if (q.loose || damage > 0.35)
      this.fragments.scatter(
        q.mesh,
        this.vel,
        kick.clone().normalize(),
        load,
        this.p.r,
        () => this.rand(),
        1,
        undefined,
        6,
      );
  }
  hit(
    q: Part,
    power: number,
    wet = false,
    normal = up,
    speed = this.vel.length(),
    point?: T.Vector3,
    dryContact = false,
  ) {
    if (q.loose) return;
    const tough = toughness(q) * (1 + this.p.r * 0.05);
    const freeWater = wet && this.map === 3;
    const limited =
      freeWater &&
      (this.waterBreakup === "limited" || this.waterBreakup === "spent");
    if (limited && q.hp <= 0) return;
    const damage = Math.pow(power / tough, 1.45);
    if (dryContact) this.hinges.impact(q, -this.vel.dot(normal));
    if (dryContact && point && power > 8 && !this.groundTears.has(q)) {
      this.groundTear(
        q,
        point,
        normal,
        power,
        Math.min(this.p.r, Math.max(q.radius, 0.55 * this.p.r)) *
          clamp((power / 52) * (this.firstImpact?.part === q ? 1.18 : 1), 0.32, 0.94),
      );
    }
    if (point && q.hp === 1 && power > 12 && !mission(this.map)) {
      const impulse = normal
        .clone()
        .addScaledVector(this.vel, -(wet ? 0.45 : 0.2) / (speed || 1));
      this.dent(
        q,
        point,
        impulse,
        Math.min(wet ? 0.42 : 0.75, damage * 0.46),
        dryContact,
      );
    }
    let debrisHeat = q.heat;
    q.hp -= freeWater ? damage * waterDamageScale(speed, power) : damage;
    if (!dryContact) q.mesh.material.color.setScalar(Math.max(0.22, q.hp));
    if (wet) {
      this.water = true;
      this.emit(
        point ?? q.mesh.position,
        "water",
        45,
        point ? clamp(power * 0.65, 8, 52) : 45,
      );
    } else if (
      (q.kind === "engine" || q.kind === "wing" || power > 42) &&
      this.fuel > 0
    ) {
      // Newly ignited debris wasn't burning before the joint failed.
      debrisHeat = q.heat === 2 || power > 26 ? 2 : 1;
      const brokenEngine = q.kind === "engine" && q.hp <= 0;
      if (!brokenEngine) q.heat = debrisHeat;
      if (debrisHeat === 2 && !(brokenEngine && q.heat === 2)) {
        this.emit(q.mesh.position, "fire", 24, 32);
        this.burst = Math.max(this.burst, 0.48);
      }
    }
    if (q.hp <= 0) {
      if (q.kind === "core" || !this.impact) this.impact = this.time || dt;
      if (limited) {
        // Keep failed joints attached for finishDitch. Only the first failure sheds skin.
        q.hp = 0;
        if (this.waterBreakup === "limited") {
          this.waterBreakup = "spent";
          this.fragments.scatter(
            q.mesh,
            this.vel,
            normal,
            power,
            this.p.r,
            () => this.rand(),
            1,
            undefined,
            3,
          );
        }
      } else {
        if (
          dryContact &&
          q.kind === "wing" &&
          power < 39 &&
          !this.parts[q.parent].loose &&
          !this.parts.some((child) => this.parts[child.parent] === q) &&
          this.hinges.joints.length < 12
        ) {
          q.loose = true;
          q.hp = 0;
          this.fractureDirty = true;
          q.cohesion = 0.72;
          this.hinges.tip(this.parts[q.parent], q, power);
          return;
        }
        this.detach(q, power, normal, false, 1, undefined, freeWater);
        q.heat = debrisHeat;
        if (point && !mission(this.map)) {
          const kick = normal
            .clone()
            .multiplyScalar(
              Math.min(power, Math.max(0, -this.vel.dot(normal))) *
                (wet ? 0.12 : 0.24),
            );
          q.vel.add(kick);
          q.spin.add(
            point
              .clone()
              .sub(q.mesh.position)
              .cross(kick)
              .applyQuaternion(q.mesh.quaternion.clone().invert())
              .multiplyScalar(4 / q.size.lengthSq())
              .clampLength(0, 3),
          );
        }
      }
      if (power > 33 && q.parent >= 0) {
        const parent = this.parts[q.parent];
        if (!parent.loose) this.hit(parent, power * 0.59, wet, normal, speed);
      }
    }
  }
  private finishDitch() {
    const core = this.parts[0];
    this.water = this.ditched = true;
    this.impact = this.time || dt;
    this.fractureDirty = true;
    // The remaining aircraft becomes one drifting body. Only the impact
    // damage above determines which joints have already failed.
    if (core.loose) return;
    core.loose = true;
    core.vel.copy(this.vel);
    core.spin.setScalar(0);
    core.cohesion = 1;
    this.prepareTear(core);
    // A ditch can open a seam on the belly while the main joints hold.
    tear(core, 0, () => this.rand(), Math.min(this.p.r, core.radius) * 0.67);
    const members = this.parts.slice(1).filter((part) => !part.loose && part.mesh.visible);
    this.assemblies.set(core, members);
    for (const part of members) {
      part.loose = true;
      part.heat = 0;
      this.carried.add(part);
    }
    for (const part of this.parts)
      if (!part.mesh.visible && !part.loose) part.loose = true;
  }

  private floodSection(part: Part, center: T.Vector3) {
    const radius = Math.min(this.p.r, part.radius);
    let section = this.flooding.get(part);
    if (center.y >= radius) return section?.level ?? 0;
    if (!section) {
      this.addCabin();
      this.cabin!.expose(part);
      const fill = cabinWater(radius * 0.87, part.size.z * 0.91);
      section = { level: 0, fill };
      this.flooding.set(part, section);
      this.root.add(fill);
    }
    const openEnds = (part.fractureMask & 1) + ((part.fractureMask >> 1) & 1);
    const damage = Math.max(0.10, 1 - part.hp);
    const submerged = clamp((radius - center.y) / (2 * radius), 0.16, 1);
    section.level = Math.min(1, section.level + dt * submerged * floodRate(damage, openEnds));
    return section.level;
  }

  private stepWaterWreck(q: Part, members: readonly Part[]) {
    const { mesh: { position, quaternion }, vel, spin } = q;
    const hull = this.parts.indexOf(q) < 5;
    const radius = Math.min(this.p.r, q.radius);
    if (position.y >= radius) return;
    if (q === this.parts[0] && !this.ditched) this.finishDitch();
    if (!this.wetParts.has(q)) {
      this.wetParts.add(q);
      this.emit(position, "water", hull ? 34 : 12, Math.min(26, vel.length() * 0.5));
      vel.y = Math.max(vel.y, -radius * 2.2);
    }
    q.heat = 0;
    const drag = Math.exp(-dt * 3.8);
    vel.x *= drag;
    vel.z *= drag;
    spin.multiplyScalar(drag);
    if (hull && q.mesh.visible) {
      let level = this.floodSection(q, position);
      let weight = 1;
      for (const part of members) {
        if (this.parts.indexOf(part) >= 5) continue;
        const center = part.home.clone().sub(q.home).applyQuaternion(quaternion).add(position);
        level += this.floodSection(part, center);
        weight++;
      }
      level /= weight;
      const target = radius * (0.42 - 2.15 * level);
      const sinking = clamp((level - 0.53) / 0.30, 0, 1);
      const buoyancy = (target - position.y) * 12 * (1 - sinking);
      vel.y += dt * (buoyancy - sinking * 8.2 - 6.2 * vel.y);
      const righting = new V(0, 1, 0).applyQuaternion(quaternion).cross(up)
        .applyQuaternion(quaternion.clone().invert());
      spin.addScaledVector(righting, dt * 5 * (1 - sinking));
    } else {
      vel.y += dt * (-7.2 - 5 * vel.y);
    }
    if (position.y < seabed + radius) {
      position.y = seabed + radius;
      vel.y = Math.max(0, vel.y);
      spin.setScalar(0);
    }
  }

  private rockWreckage(q: Part, members: readonly Part[]) {
    const { position, quaternion } = q.mesh;
    const footprint = new T.Box2();
    const center = new V();
    let total = 0;
    for (const part of [q, ...members]) {
      const { geometry } = part.mesh;
      const offset = part.home
        .clone()
        .sub(q.home)
        .applyQuaternion(quaternion)
        .add(position);
      includeGroundContacts(footprint, this.map, geometry, offset, quaternion);
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const sphere = geometry.boundingSphere!;
      const weight = sphere.radius * sphere.radius;
      center.addScaledVector(
        sphere.center.clone().applyQuaternion(quaternion).add(offset),
        weight,
      );
      total += weight;
    }
    if (footprint.isEmpty() || !total) return;
    center.divideScalar(total);
    const support = footprint.clampPoint(
      new T.Vector2(center.x, center.z),
      new T.Vector2(),
    );
    const torque = new V(support.x - center.x, 0, support.y - center.z)
      .cross(up)
      .clampLength(0, 0.75)
      .applyQuaternion(quaternion.clone().invert());
    q.spin.addScaledVector(torque, 5 * dt);
  }

  // A roof can pass under several pivots in one encounter. Only a higher
  // peak load can remove more support before the aircraft clears it.
  private roofScrape(
    building: Structure | Obstacle,
    q: Part,
    point: T.Vector3,
    velocity: T.Vector3,
  ) {
    const local = point
      .clone()
      .sub(q.mesh.position)
      .applyQuaternion(q.mesh.quaternion.clone().invert());
    const distance = local.length();
    if (local.y >= -0.12 * q.radius || local.y > -0.3 * distance) return false;

    const depth = Math.max(0, 1 + local.y / q.radius);
    const speed = Math.hypot(velocity.x, velocity.z);
    const descent = Math.max(0, -velocity.y);
    // Forward speed couples more strongly as the roof digs in. Ignore
    // low-energy brushes and measure penetration in local hull radii.
    const load = (speed * (0.18 + depth) + descent * 1.6 - 12) / 48;
    const previous = this.scrapeLoads.get(building) ?? 0;
    if (load < 0.16 || load <= previous) return true;
    this.scrapeLoads.set(building, load);
    q.hp = Math.max(0, q.hp - (load - previous));
    const damage = 1 - q.hp;
    if (!previous || damage >= 1) {
      const normal = local.clone().normalize();
      const pos = normal.clone().multiplyScalar(q.radius);
      const radius = q.radius * Math.min(1.22, 0.48 + damage * 0.81);
      this.prepareTear(q);
      const holes = tear(q, 0, () => this.rand(), 0, { pos, normal, radius });
      this.fragments.scatter(
        q.mesh,
        this.vel,
        up,
        Math.min(95, speed + descent),
        radius,
        () => this.rand(),
        1,
        holes,
      );
      this.emit(point, "spark", 18, 14);
    }
    if (damage >= 1) {
      if (!("bounds" in building)) this.splitRoof = building;
      this.splitHull(this.closestJoint(q.home.z + local.z));
    }
    return true;
  }

  private seam(part: Part) {
    const bounds = part.intact.boundingBox!;
    return part.home.z + (part.home.z < 0 ? bounds.max.z : bounds.min.z);
  }
  private closestJoint(z: number) {
    const joints = this.parts.slice(1, 5).filter((part) => !part.loose);
    return joints.sort(
      (a, b) => Math.abs(this.seam(a) - z) - Math.abs(this.seam(b) - z),
    )[0];
  }
  private splitHull(outer: Part | undefined) {
    // Children stay with their parent so each side has its own ground contacts.
    const core = this.parts[0];
    if (!outer || core.loose) return;
    this.impact = this.time || dt;
    this.brake = false;
    this.crashStart = this.fragments.pieces.length;
    this.fractureDirty = true;
    const attached = this.parts.filter((part) => !part.loose);
    for (const leader of [core, outer]) {
      const members: Part[] = [];
      this.assemblies.set(leader, members);
      const side = Math.sign(outer.home.z) * (leader === outer ? 1 : -1);
      leader.vel
        .copy(this.vel)
        .add(
          new V(0, 2 + side, side * (4 + this.p.l * 0.13)).applyQuaternion(
            leader.mesh.quaternion,
          ),
        );
      leader.spin.set(side * 0.65, side * 0.18, -side * 0.25);
      for (const part of attached) {
        let root = part;
        while (root !== core && root !== outer) root = this.parts[root.parent];
        if (root !== leader) continue;
        part.loose = true;
        part.hp = 0;
        part.cohesion = 1;
        if (part !== leader && part.mesh.visible) {
          members.push(part);
          this.carried.add(part);
          this.poseMember(leader, part);
        }
      }
    }
  }

  private hitStructures(
    start: T.Vector3,
    end: T.Vector3,
    before: T.Quaternion,
    after: T.Quaternion,
  ) {
    const reach = Math.max(this.p.w, this.p.l) / 2 + 5;
    const area = new T.Box3().setFromPoints([start, end]).expandByScalar(reach);
    const inRange = (structure: Structure) =>
      !structure.broken && area.intersectsBox(structure.bounds);
    const houses = this.env.houses.filter(inRange);
    const towers = this.env.towers.filter(inRange);
    for (const structure of this.structureContacts.keys()) {
      if (!inRange(structure)) {
        this.structureContacts.delete(structure);
        this.scrapeLoads.delete(structure);
      }
    }
    const vehicles = this.env.base?.vehicles.filter(inRange) ?? [];
    if (!houses.length && !towers.length && !vehicles.length) return;

    // Include rotation at each part and use the position before ground correction.
    const inverse = after.clone().invert();
    const sweeps = this.parts
      .filter((q) => !q.loose && q.mesh.visible)
      .map((q) => {
        const offset = q.mesh.position.clone().sub(this.pos);
        const to = offset.clone().add(end);
        const from = offset
          .applyQuaternion(inverse)
          .applyQuaternion(before)
          .add(start);
        return {
          q,
          from,
          to,
          velocity: to.clone().sub(from).divideScalar(dt),
          bounds: new T.Box3()
            .setFromPoints([from, to])
            .expandByScalar(q.radius),
        };
      });
    const sphere = new T.Sphere();
    const collide = <Panel extends ContactSurface>(
      structure: {
        bounds: T.Box3;
        panels: readonly Panel[];
        velocity?: T.Vector3;
        broken: boolean;
        strike(
          contact: SurfaceContact<Panel>,
        ): { position: T.Vector3; color: number }[];
      },
      house = false,
    ) => {
      const handled = this.structureContacts.get(structure);
      let touching = false;
      let first: { q: Part; contact: SurfaceContact<Panel> } | undefined;
      // Sweep against the patrol's current pose in its moving frame.
      const motion = structure.velocity;
      const moving = motion && motion.lengthSq() > 0;
      for (const { q, from, to, velocity, bounds } of sweeps) {
        if (q.loose || (!moving && !bounds.intersectsBox(structure.bounds)))
          continue;
        sphere.center.copy(to);
        sphere.radius = q.radius;
        touching ||= structure.bounds.intersectsSphere(sphere);
        const contact = structureContact<Panel>(
          structure,
          moving ? from.clone().addScaledVector(motion, dt) : from,
          to,
          q.radius,
          moving ? velocity.clone().sub(motion) : velocity,
          handled,
        );
        if (!contact) continue;
        if (
          !first ||
          contact.fraction < first.contact.fraction ||
          (contact.fraction === first.contact.fraction &&
            contact.load > first.contact.load)
        )
          first = { q, contact };
      }
      if (first) {
        const { q, contact } = first;
        // Keep the strike latched against the original footprint even when
        // the first contact opens a gap. Standing panels can still hit the plane.
        if (!handled) {
          const removed = structure.strike(contact);
          if (structure.broken) {
            this.destroyed++;
            if (structure.velocity) {
              this.emit(contact.point, "fire", 60, 32);
              this.emit(contact.point, "smoke", 38, 16);
            }
          }
          for (const panel of removed) {
            this.emit(
              panel.position,
              "masonry",
              5,
              Math.min(24, 5 + contact.load * 0.14),
              panel.color,
            );
          }
        }
        if (touching) {
          const panels = handled ?? new Set<ContactSurface>();
          panels.add(contact.part);
          this.structureContacts.set(structure, panels);
        }
        const scrape =
          house &&
          contact.part.shape instanceof T.Triangle &&
          this.parts.indexOf(q) < 5 &&
          this.roofScrape(structure, q, contact.point, this.vel);
        if (!scrape)
          this.hit(
            q,
            contact.closing * 0.82,
            false,
            contact.normal,
            this.vel.length(),
            contact.point,
          );
        if (!q.loose) this.vel.multiplyScalar(0.94);
        else if (!scrape) {
          const closing = Math.max(0, -q.vel.dot(contact.normal));
          q.vel.addScaledVector(contact.normal, closing * 0.78);
        }
      }
      if (!touching) {
        this.structureContacts.delete(structure);
        this.scrapeLoads.delete(structure);
      }
    };
    for (const house of houses) collide(house, true);
    for (const tower of towers) collide(tower);
    for (const vehicle of vehicles) collide(vehicle);
  }
  step(keys: string[], mx = 0, my = 0, event?: EmergencyAction, section = 1) {
    const hadCockpit = !this.controlsLost && !this.player;
    const c = mission(this.map);
    const seeking = !this.firstImpact && !c && this.filmFrame < 0;
    const structures = this.env.houses.length || this.env.towers.length || this.env.base;
    const flightStart =
      seeking || structures
        ? this.pos.clone()
        : undefined;
    const attitudeStart = flightStart
      ? new T.Quaternion().setFromEuler(
          new T.Euler(this.pitch, this.yaw, this.roll, "YXZ"),
        )
      : undefined;
    if (
      c &&
      !this.emergencyActive &&
      (c.groundStart ? -this.pos.z >= 320 : this.time >= c.onset)
    )
      // On the runway this cue is the warning, before contact with the hazard.
      if (c.groundStart) this.emergencyActive = true;
      else activate(this, c);
    const hazard = this.emergencyActive ? c?.hazard : undefined;
    if (c && !this.ground) {
      if (
        hazard === "trim" &&
        c &&
        this.time - c.onset < 13 &&
        (this.time - c.onset) % 5 < 1.2
      )
        this.pitch -= 0.035 * dt;
      if (hazard === "shift") this.pitch += dt * 0.012;
      if (hazard === "pylons") this.roll -= 0.012 * dt;
    }
    if (event) this.trigger(event);
    for (const q of this.parts)
      if (q.rotor && !q.loose && !this.failed.has(q) && this.fuel > 0 && this.throttle > 0)
        q.rotor.rotation.z += dt * (8 + 25 * this.throttle);
    this.updateFractures();
    const pilot = !this.controlsLost,
      down = (k: string) => Number(pilot && keys.includes(k)),
      p = this.p;
    if (!pilot) this.cockpitLossAge += dt;
    if (!this.belly && down("g") && !this.events.has("Landing gear jam"))
      this.gear = !this.gear;
    if (!this.belly && !this.events.has("Landing gear jam")) {
      this.gearProgress = clamp(
        this.gearProgress + ((this.gear ? 1 : -1) * dt) / 3,
        0,
        1,
      );
    }
    const flapAsymmetry = this.events.has("Flap asymmetry");
    if (down("f") && !flapAsymmetry && !this.events.has("Flaps jammed"))
      this.flaps = !this.flaps;
    const flapOn = (side: number) => (flapAsymmetry ? side === 1 : this.flaps);
    this.time += dt;
    this.env.forest?.step(dt);
    for (const tower of this.env.towers) tower.step(dt);
    this.burst = Math.max(0, this.burst - dt);
    if (!this.events.has("Throttle stuck"))
      this.throttle = clamp(
        this.throttle + (down("w") - down("s")) * dt * 0.46,
        0,
        1,
      );
    this.brake = !!down("b");
    if (c?.groundStart)
      this.holdTime =
        this.brake && this.throttle === 0 && this.vel.length() < 0.1
          ? this.holdTime + dt
          : 0;
    const live = (k: string) =>
      this.parts.filter((q) => q.kind === k && !q.loose);
    const wings = live("wing"),
      asym = wings.reduce((a, q) => a + q.side, 0);
    const rate =
      (this.events.has("Hydraulic pressure loss") ? 0.35 : 1) *
      (hazard === "hydraulics" || hazard === "fatigue"
        ? 0.28
        : hazard === "smoke" || hazard === "shift"
          ? 0.62
          : 1) *
      clamp(28 / p.l, 0.53, 1.7) *
      (p.type === "Military" ? 1.48 : 1);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const flapFraction = (Number(flapOn(-1)) + Number(flapOn(1))) / 2;
    const ice = this.events.has("Wing icing")
      ? clamp((this.time - this.icingStarted) / 12, 0, 1)
      : 0;
    const vs = p.stall * (1 - 0.19 * flapFraction) * (1 + ice * 0.35);
    let enginePower = 0;
    let imbalance = 0;
    for (const q of live("engine")) {
      if (this.failed.has(q)) continue;
      const power =
        q !== this.surgeEngine ? 1 : this.time < this.surgeUntil ? 0 : 0.65;
      enginePower += power;
      imbalance += q.side * power;
    }
    const tire =
      this.blownTire &&
      !this.blownTire.loose &&
      this.ground &&
      this.supportingGear
        ? this.blownTire.side * clamp(speed / 15, 0, 1)
        : 0;
    const turbulence = this.events.has("Severe turbulence");
    const shearAge = this.time - this.windshearStarted;
    const shear =
      this.events.has("Windshear") && shearAge < 5
        ? Math.sin((Math.PI * shearAge) / 5)
        : 0;
    const jammedAileron =
      this.events.has("Hard-over aileron") && wings.some((q) => q.side === 1);
    this.stall = speed < vs && !this.ground;
    // Concorde's stabilizer slots represent wing elevons. A collision can
    // release a conventional tail without recording a Tail separation event.
    if (this.parts[4].loose && this.ground) this.tailOnSurface = true;
    const tailless =
      p.id !== 7 && this.parts[4].loose && !this.parts[0].loose &&
      !this.tailOnSurface && !this.water && this.filmFrame < 0;
    if (tailless) {
      if (!this.tailSpin) {
        // Retain the initial turn direction even as the pilot banks against it.
        const slip = this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw);
        const turn = this.impactSpin.y + Math.sin(this.roll) + slip / Math.max(speed, 1);
        this.tailSpin = (turn < 0 ? -1 : 1) * (0.1 + 0.2 * Math.min(1, Math.abs(turn)));
      }
      this.tailSpin += (Math.sign(this.tailSpin) * 0.8 - this.tailSpin) * dt *
        clamp(speed / vs, 0.5, 2);
    }
    const elevator = this.events.has("Elevator jam")
      ? 0.31
      : clamp(down("arrowdown") - down("arrowup") + (pilot ? my : 0));
    const aileron = jammedAileron
      ? -0.77 +
        0.25 * (down("arrowleft") - down("arrowright") - (pilot ? mx : 0))
      : down("arrowleft") - down("arrowright") - (pilot ? mx : 0);
    const rudder = this.events.has("Rudder jam") ? 0.62 : down("q") - down("e");
    this.pitch = clamp(
      this.pitch +
        dt *
          ((rate *
            (c?.water ? 0.16 : c && !c.groundStart ? 0.24 : 0.52) *
            elevator *
            (tailless ? 0 : live("stabilizer").length)) /
            2 -
            (tailless ? 0.18 + 0.65 * Math.abs(this.tailSpin) : 0) -
            (this.events.has("Trim runaway") && !this.ground ? 0.085 : 0) -
            (this.stall ? 0.28 : 0) +
            (turbulence ? 0.44 * Math.sin(this.time * 8.3) : 0) -
            // The exposed fuselage first dips, then settles into a steeper dive.
            (pilot
              ? 0
              : (this.pitch + 0.08 + 0.1 * clamp((this.cockpitLossAge - 2) / 6, 0, 1)) * 0.4) -
            (this.ground && !elevator ? this.pitch * 6 : 0)),
      -1.4,
      1.4,
    );
    this.roll +=
      dt *
      (aileron * rate * 1.08 +
        asym * 0.42 +
        (Number(flapOn(1)) - Number(flapOn(-1))) * 0.33 +
        (turbulence ? 1.28 * Math.sin(this.time * 5.7) : 0) -
        this.roll * (this.ground ? 4 : 0.32));
    this.yaw +=
      dt *
      ((tailless ? this.tailSpin : rudder * 0.37 * rate * live("fin").length) -
        tire * 0.13 +
        (p.n > 1 ? (imbalance * this.throttle * 0.22) / p.n : 0) +
        Math.sin(this.roll) * (tailless ? 0.1 : 0.52));
    if (this.belly) {
      this.pitch *= 0.85;
      this.roll *= 0.85;
      this.throttle = 0;
    }
    const rot = new T.Quaternion().setFromEuler(
      new T.Euler(this.pitch, this.yaw, this.roll, "YXZ"),
    );
    if (this.drift > 0) {
      rot.multiply(
        new T.Quaternion().setFromAxisAngle(
          this.impactSpin.clone().normalize(),
          this.impactSpin.length() * dt,
        ),
      );
      const angles = new T.Euler().setFromQuaternion(rot, "YXZ");
      this.pitch = angles.x;
      this.roll = angles.z;
      this.yaw = angles.y;
      this.impactSpin.multiplyScalar(1 - 1.6 * dt);
    }
    // A full tank gives one simulated hour at full power with all engines running.
    const burn = (this.throttle * enginePower * dt) / (p.n * 3600);
    this.fuel = Math.max(0, this.fuel - burn);
    if (this.events.has("Fuel leak") && this.fuel > 0) {
      this.fuel = Math.max(0, this.fuel - 0.075 * dt);
      if (this.rand() < 0.4)
        this.emit(this.parts[3].mesh.position, "leak", 2, 4);
    }
    const thrust =
      (hazard === "ice" || hazard === "tank"
        ? 0.24
        : hazard === "spool" && c && this.time < c.onset + 4
          ? 0.1
          : 1) *
      ((this.throttle * enginePower) / p.n) *
      (this.fuel > 0 ? 1 : 0);
    const drag =
      (speed / p.max) ** 2 * (1 + (this.gear ? 0.7 : 0) + 0.9 * flapFraction) +
      (hazard === "breach" || hazard === "cargo" ? 0.085 : 0) +
      Math.abs(tire) * 0.22 +
      (this.brake
        ? this.ground
          ? !c
            ? this.events.has("Brake failure")
              ? 0.15
              : 2.9
            : c.groundStart
              ? 0.62
              : hazard === "delay" && this.time - this.touchdown < 3
                ? 0
                : hazard === "snow"
                  ? 0.24
                  : hazard === "reverse"
                    ? 0.31
                    : c.weather
                      ? 0.45
                      : 0.85
          : 1
        : 0) +
      (this.parts[2].loose ? 0.6 : 0);
    const next = Math.max(
      0,
      speed +
        dt *
          ((thrust - drag) * (p.type === "Military" ? 26 : 10) -
            9.81 * Math.sin(this.pitch) -
            shear * 9 -
            (this.belly ? 6.8 + speed * 0.038 : this.ground ? 1.2 : 0)),
    );
    if (this.drift > 0) {
      const align = dt * (1 + 5 * (1 - this.drift));
      this.vel.x += (-Math.sin(this.yaw) * next - this.vel.x) * align;
      this.vel.z += (-Math.cos(this.yaw) * next - this.vel.z) * align;
      this.drift = Math.max(0, this.drift - dt / 2);
    } else {
      this.vel.x = -Math.sin(this.yaw) * next;
      this.vel.z = -Math.cos(this.yaw) * next;
    }
    const lift =
      (clamp((speed / vs) ** 2, 0, 1) *
        Math.cos(this.roll) *
        wings.length *
        (this.controlsLost ? 0.85 : 1) *
        (1 - ice * 0.28)) /
      6;
    this.vel.y +=
      dt *
      ((Math.sin(this.pitch) * speed - this.vel.y) * 1.95 * Math.max(0, lift) -
        9.81 * (1 - lift) -
        shear * 12 +
        (turbulence ? 9 * Math.cos(this.time * 4.2) : 0));
    this.pos.addScaledVector(this.vel, dt);
    if (!this.ground) {
      if (this.active("Crosswind gust")) {
        const offset =
          dt * 18 * Math.sin((Math.PI * (this.gustUntil - this.time)) / 3);
        this.pos.x += offset * Math.cos(this.yaw);
        this.pos.z -= offset * Math.sin(this.yaw);
      }
      if (hazard === "storm")
        this.pos.x += dt * (1 + Math.sin(this.time * 2) * 3);
      if (hazard === "tailwind" || hazard === "wet" || hazard === "snow")
        this.pos.z -= dt * 9;
    }
    const flightEnd = flightStart ? this.pos.clone() : undefined;
    const floor = height(this.map, this.pos.x, this.pos.z);
    this.ground = false;
    const near = this.env.objects.filter(
      (o) =>
        !o.broken &&
        Math.abs(o.center.x - this.pos.x) < o.size.x / 2 + p.w + 170 &&
        Math.abs(o.center.z - this.pos.z) < o.size.z / 2 + p.l + 170,
    );
    const touchingBuildings = new Set<Obstacle>();
    const wet = this.map === 3 && floor === 0;
    const supported = this.supportingGear;
    const clearance =
      p.r *
      (p.type === "Military" && p.id !== 12
        ? 0.74
        : p.id === 7
          ? 0.86
          : p.id === 17 || p.id === 18
            ? 0.91
            : 1);
    const controlled =
      !wet &&
      !this.controlsLost &&
      !this.parts[0].loose &&
      (!supported || this.belly) &&
      this.vel.y >= -12 &&
      this.vel.y <= 0.5 &&
      Math.abs(this.roll) < 0.18 &&
      Math.abs(this.pitch) < 0.16 &&
      speed < p.stall * 2.1;
    // Longitudinal contact moves toward the centre as the fuselage settles flat.
    const contactHeight =
      clearance + 0.3 * p.l * Math.abs(Math.sin(this.pitch));
    const skid =
      controlled &&
      this.pos.y <= floor + contactHeight + (this.belly ? p.r * 0.3 : 0.04);
    const approach = seeking && skid ? this.vel.clone() : this.vel;
    if (skid) {
      if (!this.belly) {
        this.sink = Math.max(0, -this.vel.y);
        this.wear = 38 + this.sink * 9;
        this.touchdown = this.time;
      }
      this.pos.y = floor + contactHeight;
      this.vel.y = 0;
      this.ground = true;
    }
    this.belly = skid;
    if (
      !wet &&
      !skid &&
      !this.controlsLost &&
      supported &&
      this.pos.y <= floor + p.groundHeight &&
      this.vel.y >= -12 &&
      this.vel.y <= 0.05 &&
      Math.abs(this.roll) < 0.13 &&
      this.pitch > -0.09
    ) {
      // A hard, level touchdown can collapse the nose strut while the mains carry the load.
      const noseGear = live("gear").find((q) => q.side === 0);
      if (this.vel.y < -5 && noseGear) {
        noseGear.mesh.position
          .copy(noseGear.home)
          .applyQuaternion(rot)
          .add(this.pos);
        noseGear.mesh.quaternion.copy(rot);
        noseGear.mesh.visible = true;
        this.hit(noseGear, -this.vel.y * 1.8 + speed * 0.07);
      }
      this.pos.y = floor + p.groundHeight;
      this.vel.y = 0;
      this.ground = true;
      if (!this.touchdown) this.touchdown = this.time;
    }
    const gearExtension = clamp((this.gearProgress - 0.25) / 0.75, 0, 1);
    const doorOpening = clamp(this.gearProgress / 0.25, 0, 1);
    for (const { part, hinge, side } of this.gearDoors) {
      hinge.visible = !part.loose && !this.parts[part.parent].loose;
      hinge.position
        .copy(part.home)
        .add(new V(side * p.r * 0.46, p.r * (p.id === 27 ? 0.3 : 0.95), 0))
        .applyQuaternion(rot)
        .add(this.pos);
      hinge.quaternion.copy(rot);
      hinge.rotateZ(side * doorOpening * Math.PI * 0.46);
    }
    for (const q of this.parts) {
      if (q.loose) continue;
      q.mesh.visible = q.kind !== "gear" || gearExtension > 0;
      q.mesh.position.copy(q.home).applyQuaternion(rot).add(this.pos);
      q.mesh.quaternion.copy(rot);
      if (q.kind === "gear") {
        // Rotate around the strut mount, keeping the wheels round as they swing out.
        const pivot = new V(
          0,
          -p.r * (q.side ? 0.56 : 0.63) - q.home.y,
          p.r * 0.12,
        );
        const fold = new T.Quaternion().setFromAxisAngle(
          new V(1, 0, 0),
          ((1 - gearExtension) * Math.PI) / 2,
        );
        q.mesh.position.add(
          pivot
            .clone()
            .sub(pivot.clone().applyQuaternion(fold))
            .applyQuaternion(rot),
        );
        q.mesh.quaternion.multiply(fold);
      }
      if (q.kind === "wing") {
        const bend =
          q.side *
          ((1 - q.hp) * 0.72 +
            (flapOn(q.side) ? 0.048 : 0) +
            0.024 * clamp(speed / p.max, 0, 1));
        const arm = new V((q.side * p.w) / 12, 0, 0);
        q.mesh.position.add(
          arm
            .clone()
            .applyAxisAngle(new V(0, 0, 1), bend)
            .sub(arm)
            .applyQuaternion(rot),
        );
        q.mesh.rotateZ(bend);
      }
    }
    this.env.base?.movePatrols(this.time, dt);
    if (structures && flightStart && flightEnd && attitudeStart)
      this.hitStructures(flightStart, flightEnd, attitudeStart, rot);
    if (this.canFire && down("j")) this.env.base?.shoot(this);
    const strike = this.env.base?.step(this, dt);
    if (strike)
      this.hit(strike.part, 78, false, strike.normal, speed, strike.point);
    const contacts =
      seeking && (!this.ground || skid)
        ? new Map<Part, ReturnType<typeof skinContact>>()
        : undefined;
    const initial =
      contacts && flightStart && flightEnd && attitudeStart
        ? this.initialContacts(
            flightStart,
            attitudeStart,
            flightEnd,
            rot,
            approach,
            speed,
            controlled,
            floor,
            contacts,
          )
        : undefined;
    const primary = initial?.primary;
    const ordered = primary
      ? [primary.part, ...this.parts.filter((q) => q !== primary.part)]
      : this.parts;
    if (controlled) {
      for (const q of ordered) {
        if (q.loose || !q.mesh.visible) continue;
        if (
          (q.kind === "engine" || q.kind === "gear") &&
          (q.mesh.position.y - q.radius <= floor + 0.04 || initial?.loads.has(q))
        ) {
          if (!c && q.kind === "engine") {
            const contact = contacts?.get(q) ?? skinContact(this.map, q.mesh);
            if (contact.gap > 0.04) continue;
            if (initial && q !== primary?.part) {
              const load = initial.loads.get(q);
              if (load) this.hit(q, load, false, up, speed, contact.point, true);
              continue;
            }
            this.groundTear(
              q,
              contact.point,
              up,
              14 + speed * 0.14,
              q.radius * 0.48,
            );
          }
          this.detach(q, 14 + speed * 0.14);
        }
      }
    }
    if (this.belly && (!primary || primary.skid)) this.scrape(speed, primary);

    let surfaceContact = false;
    let coreContact = false;
    let waterContact = false;
    for (const q of ordered) {
      const m = q.mesh,
        x = m.position;
      if (this.carried.has(q) || this.hinges.joints.some((j) => j.part === q))
        continue;
      // Keep a ballistic reference for the camera and burning fuel after breakup.
      if (!m.visible && !(q.loose && (q.kind === "core" || q.heat))) continue;
      const h = height(this.map, x.x, x.z),
        water =
          (this.map === 3 && h === 0) || (this.filmFrame >= 0 && this.water);
      const dry =
        !c &&
        !water &&
        !q.loose &&
        q.kind !== "gear" &&
        (!controlled || q.kind === "wing" || h > floor + 0.04) &&
        (!this.ground || this.belly);
      const contact =
        dry && x.y - h < q.size.length() * 1.5
          ? contacts?.get(q) ?? skinContact(this.map, m)
          : undefined;
      if (q.loose) {
        const inWater =
          this.map === 3 && h === 0 && x.y < Math.min(p.r, q.radius);
        if (m.visible && !(inWater && this.parts.indexOf(q) < 5)) {
          airflow(q, dt);
          if (q.cohesion <= 0) this.shatter(q, q.vel.length(), new V(), q.vel);
        }
        if (!inWater) q.vel.y -= dt * 9.81;
        const { x: previousX, z: previousZ } = x;
        x.addScaledVector(q.vel, dt);
        m.rotateX(q.spin.x * dt);
        m.rotateY(q.spin.y * dt);
        m.rotateZ(q.spin.z * dt);
        // Test the rendered geometry, including every carried section. A box
        // centered on the collision origin can sit well below the actual skin.
        let contactHeight = height(this.map, x.x, x.z);
        if (inWater && x.y < 0 && contactHeight > 0) {
          x.x = previousX;
          x.z = previousZ;
          q.vel.x = q.vel.z = 0;
          contactHeight = 0;
        }
        let struck = q;
        let correction = contactHeight + q.radius - x.y;
        const members = this.assemblies.get(q) ?? [];
        if (this.map === 3 && contactHeight === 0) {
          this.stepWaterWreck(q, members);
          correction = -Infinity;
        } else if (m.visible) {
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          const reach = Math.max(
            m.geometry.boundingSphere!.radius +
              m.geometry.boundingSphere!.center.length(),
            ...members.map(
              (member) => member.home.distanceTo(q.home) + member.size.length(),
            ),
          );
          correction = -Infinity;
          if (x.y < contactHeight + reach * 2 + 5) {
            // A film can advance many physics ticks per render on a wide shot.
            const stride =
              q.vel.lengthSq() < 4
                ? 1
                : this.filmFrame >= 0
                  ? 32
                  : this.belly
                    ? 16
                    : 1;
            correction = groundCorrection(
              this.map,
              m.geometry,
              x,
              m.quaternion,
              undefined,
              stride,
            );
            for (const member of members) {
              const memberPosition = member.home
                .clone()
                .sub(q.home)
                .applyQuaternion(m.quaternion)
                .add(x);
              const depth = groundCorrection(
                this.map,
                member.mesh.geometry,
                memberPosition,
                m.quaternion,
                undefined,
                stride,
              );
              if (depth > correction) {
                correction = depth;
                struck = member;
              }
            }
          }
        }
        // The two assemblies can slide off a surviving roof at different
        // times. Support each hull pivot only while above its footprint.
        const roof = this.splitRoof;
        if (
          roof &&
          !roof.broken &&
          this.assemblies.has(q) &&
          this.parts.indexOf(q) < 5
        ) {
          const top = roof.center.y + roof.size.y / 2;
          for (const part of [q, ...members]) {
            if (this.parts.indexOf(part) >= 5) continue;
            const pivot = part.home
              .clone()
              .sub(q.home)
              .applyQuaternion(m.quaternion)
              .add(x);
            if (
              Math.abs(pivot.x - roof.center.x) <= roof.size.x / 2 &&
              Math.abs(pivot.z - roof.center.z) <= roof.size.z / 2 &&
              pivot.y >= top - part.radius
            )
              correction = Math.max(correction, top + part.radius - pivot.y);
          }
        }
        if (correction > 0) {
          if (!water && m.visible && !c && !this.ditched && -q.vel.y >= 6) {
            if (struck !== q) this.poseMember(q, struck);
            const strike = skinContact(this.map, struck.mesh).point;
            this.secondaryHit(
              q,
              strike,
              this.surfaceNormal(strike),
              -q.vel.y,
              true,
              struck,
            );
          } else if (!water) this.hinges.impact(q, -q.vel.y);
          if (m.visible && -q.vel.y > (water ? 45 : 32) * q.cohesion)
            this.shatter(q, -q.vel.y, up, q.vel);
          if (water) {
            q.heat = 0;
            q.vel.multiplyScalar(0.94);
            if (x.y < -2 * p.r && m.visible) {
              m.visible = false;
              this.fractureDirty = true;
            }
          } else {
            x.y += correction;
            // Small contacts settle instead of injecting another bounce each tick.
            if (q.vel.y < 0) q.vel.y = q.vel.y < -1.4 ? -q.vel.y * 0.28 : 0;
            q.vel.multiplyScalar(0.983);
            q.spin.multiplyScalar(0.954);
            if (q.vel.lengthSq() < 0.01) q.vel.setScalar(0);
            if (q.spin.lengthSq() < 0.0001) q.spin.setScalar(0);
            if (m.visible && q.vel.lengthSq() < 4)
              this.rockWreckage(q, members);
          }
        }
      } else if (
        (dry ? contact && contact.gap <= 0.04 : x.y - q.radius <= h + 0.04) &&
        !(this.ground && q.kind === "gear") &&
        !(controlled && !dry && !water && h <= floor + 0.04)
      ) {
        surfaceContact = true;
        const strike = contact?.point ?? x;
        const normal = water ? up : this.surfaceNormal(strike);
        const closing = Math.max(0, -this.vel.dot(normal));
        // Sliding loads are weaker than direct compression. Exposed tips and
        // nacelles catch before a smooth belly does.
        const slide = Math.sqrt(Math.max(0, speed ** 2 - closing ** 2));
        const exposed = q.kind === "wing" || q.kind === "engine";
        const force =
          (dry ? initial?.loads.get(q) : undefined) ??
          closing +
            (c
              ? speed * (water ? 0.52 : q.kind === "gear" ? 0.07 : 0.27)
              : slide *
                (water
                  ? exposed
                    ? 0.55
                    : 0.51
                  : q.kind === "gear"
                    ? 0.07
                    : exposed
                      ? 0.3
                      : 0.24));
        if (
          water &&
          this.map === 3 &&
          this.filmFrame < 0 &&
          !this.waterBreakup
        ) {
          // Capture approach conditions before the first water impulse slows the hull.
          this.reactions.safeDitch = ditchingResult(this, this.vel.y) === "Safe ditching";
          this.waterBreakup =
            this.throttle < 0.2
              ? "limited"
              : this.throttle <= 0.4
                ? "heavy"
                : "unlimited";
        }
        if (force > 2) {
          const point =
            contact?.point ??
            (c
              ? undefined
              : x
                  .clone()
                  .addScaledVector(normal, -q.radius)
                  .addScaledVector(
                    this.vel,
                    Math.min(dt, q.radius / (speed || 1)),
                  ));
          this.hit(q, force, water, normal, this.vel.length(), point, dry);
        }
        if (q.kind === "core") {
          coreContact = true;
          if (this.map === 3 && water) waterContact = true;
          else {
            this.pos.y = contact ? this.pos.y - contact.gap : h + q.radius;
            if (c) this.vel.y *= -0.21;
            else this.vel.addScaledVector(normal, closing * 1.21);
            this.vel.multiplyScalar(0.82);
          }
        }
      }
      if (!q.loose)
        for (const o of near) {
          if (o.tree) {
            this.hitTree(q, o);
            if (q.loose) break;
            continue;
          }
          if (
            o.broken ||
            x.y > o.center.y + o.size.y / 2 + q.radius ||
            x.y < o.center.y - o.size.y / 2 - q.radius ||
            Math.abs(x.z - o.center.z) > o.size.z / 2 + q.radius ||
            Math.abs(x.x - o.center.x) > o.size.x / 2 + q.radius
          )
            continue;
          touchingBuildings.add(o);
          const v = this.vel;
          const depths = [
            o.size.x / 2 + q.radius - Math.abs(x.x - o.center.x),
            o.size.y / 2 + q.radius - Math.abs(x.y - o.center.y),
            o.size.z / 2 + q.radius - Math.abs(x.z - o.center.z),
          ];
          const axis = depths.indexOf(Math.min(...depths));
          const normal = new V().setComponent(
            axis,
            Math.sign(x.getComponent(axis) - o.center.getComponent(axis)) || 1,
          );
          const closing = c
            ? Math.abs(v.getComponent(axis))
            : Math.max(0, -v.dot(normal));
          const force = closing + 0.085 * v.length();
          if (force < 3) continue;
          const roof = o.center.y + o.size.y / 2;
          let scrape = false;
          const overlapping = this.scrapeLoads.has(o);
          if (o.mesh && x.y > roof && this.parts.indexOf(q) < 5) {
            const point = new T.Box3()
              .setFromCenterAndSize(o.center, o.size)
              .clampPoint(x, new V());
            // The expanded box also includes empty space outside roof corners.
            if (point.distanceToSquared(x) > q.radius ** 2) continue;
            scrape = this.roofScrape(o, q, point, v);
          }
          if (!scrape)
            this.hit(
              q,
              force * (o.mesh ? 0.91 : 0.19),
              false,
              normal,
              v.length(),
              c ? undefined : x.clone().addScaledVector(normal, -q.radius),
            );
          if (o.mesh && force > 26 && this.map !== 0) {
            o.broken = true;
            o.mesh.visible = false;
            this.destroyed++;
            for (let j = 0; j < 95; j++) {
              const local = !c && j < 42;
              this.emit(
                new V(
                  o.center.x + (this.rand() - 0.5) * o.size.x,
                  this.rand() * o.size.y,
                  o.center.z + (this.rand() - 0.5) * o.size.z,
                ),
                "rubble",
                1,
                37,
              );
              if (local) {
                const shard = this.particles.at(-1)!;
                shard.pos.lerp(x, 0.88);
                shard.v
                  .addScaledVector(v, 0.18)
                  .addScaledVector(normal, closing * 0.3);
              }
            }
          }
          if (q.loose) {
            if (scrape) break;
            if (c) q.vel.multiplyScalar(0.6);
            else
              q.vel.addScaledVector(
                normal,
                -Math.min(0, q.vel.dot(normal)) * 0.78,
              );
            if (!q.mesh.visible)
              q.vel.setComponent(axis, q.vel.getComponent(axis) * -0.55);
            break;
          } else if (!scrape || !overlapping) this.vel.multiplyScalar(0.94);
        }
      if (!q.loose && this.failed.has(q) && !q.heat && this.rand() < 0.22)
        this.emit(x, "smoke", 1, 2);
      if (q.heat && this.fuel > 0) {
        if (!q.loose && q.heat === 2) {
          q.hp -= (c ? 0.15 : 1) * dt * (q.kind === "engine" ? 0.12 : 0.075);
          if (q.hp <= 0) this.detach(q, 36, new V(), true);
        }
        this.fuel -= dt * 0.004 * q.heat;
        if (this.rand() < 0.34)
          this.emit(x, q.heat === 1 ? "leak" : "smoke", 1, 4);
        if (q.heat === 2 && this.rand() < 0.46) this.emit(x, "fire", 1, 6);
      }
    }
    for (const building of this.scrapeLoads.keys())
      if (!("bounds" in building) && !touchingBuildings.has(building))
        this.scrapeLoads.delete(building);
    if (surfaceContact && this.parts[4].loose) this.tailOnSurface = true;
    if (waterContact) this.finishDitch();
    if (!c && !this.ditched && this.impact) {
      this.wreckContacts.begin();
      for (const q of this.parts)
        if (
          q.loose &&
          q.mesh.visible &&
          !this.carried.has(q) &&
          !this.wetParts.has(q) &&
          !this.hinges.joints.some((j) => j.part === q)
        )
          this.wreckContacts.add(q);
      this.wreckContacts.solve((q, point, normal, load) =>
        this.secondaryHit(q, point, normal, load),
      );
    }
    for (const [leader, members] of this.assemblies) {
      for (const member of members) {
        this.poseMember(leader, member);
        member.mesh.visible = leader.mesh.visible;
      }
    }
    this.updateFractures();
    for (const encounter of this.encounters) this.stepEncounter(encounter);
    if (!c && hadCockpit && this.controlsLost && !this.parts[section].loose)
      this.inCabin = true;
    // An isolated wing strike can set impact while the plane is still flying.
    if (this.inCabin && coreContact && this.impact) this.cabinCrash = true;
    if (
      !c &&
      !this.ditched &&
      !this.inCabin &&
      !this.player &&
      (this.controlsLost || this.parts[0].loose || (coreContact && this.impact))
    ) {
      this.addCabin();
      this.cabin!.releasePlayer(this.vel, dt);
    }
    this.cabin?.step(dt, this.vel, this.map);
    this.reactions.step(this, dt);
    if (this.waterWreck && !this.reactions.safeDitch)
      this.cabin?.checkImmersion(this.reactions, dt, this.flooding, this.p.r);
    this.hinges.step(this.map, dt, this.vel, this.fragments, () => this.rand());
    this.fragments.step(this.map, dt);
    if (this.parts[0].loose) {
      this.pos.copy(this.parts[0].mesh.position);
      this.vel.copy(this.parts[0].vel);
    }
    let survivors = 0;
    for (const a of this.particles) {
      a.age += dt;
      a.pos.addScaledVector(a.v, dt);
      if (a.type === "blast") {
        a.v.multiplyScalar(Math.exp(-3.4 * dt));
        a.v.y += 12 * dt;
      }
      if (
        a.type === "water" ||
        a.type === "rubble" ||
        a.type === "wood" ||
        a.type === "masonry" ||
        a.type === "spark"
      )
        a.v.y -= dt * 24;
      if (a.age < a.life) this.particles[survivors++] = a;
    }
    this.particles.length = survivors;
  }
}
