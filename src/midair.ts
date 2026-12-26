import * as T from "three";
import { V, type model, type Plane } from "./fleet";
type Part = ReturnType<typeof model>[number];

// Work in airframe coordinates so the intercept follows the player's manoeuvres.
export function intercept(parts: Part[], p: Plane, seed: number) {
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mode = Math.floor(random() * 4),
    side = random() < 0.5 ? -1 : 1;
  const aim = new V(0, 0, p.l * (random() * 0.51 - 0.255));
  const direction = new V((random() - 0.5) * 0.72, 1, random() * 0.8 - 0.4);
  if (mode === 1) direction.set(side, random() * 0.45 - 0.12, direction.z);
  if (mode === 2) {
    const wing = parts.filter(
      (q) => q.kind === "wing" && q.side === side && !q.loose,
    );
    const section = wing[Math.floor(random() * wing.length)];
    if (section) {
      aim.copy(section.home);
      direction.x = side * (0.15 + random() * 0.6);
    }
  }
  if (mode === 3) {
    aim.set(0, p.r * 0.22, p.l * (0.35 + 0.076 * random()));
    direction.set(side, random() * 0.85, random() * 0.8);
  }
  direction.normalize();
  const rotation = parts[0].mesh.quaternion;
  const origin = parts[0].mesh.position
    .clone()
    .sub(parts[0].home.clone().applyQuaternion(rotation));
  const outward = direction.clone().applyQuaternion(rotation);
  const ray = new T.Raycaster(new V(), outward.clone().negate());
  const targets = parts.filter((q) => !q.loose && q.mesh.visible);
  for (const q of targets) q.mesh.updateMatrixWorld();
  for (const point of [aim, new V()]) {
    ray.ray.origin
      .copy(point)
      .applyQuaternion(rotation)
      .add(origin)
      .addScaledVector(outward, p.w + p.l);
    const hit = ray.intersectObjects(
      targets.map((q) => q.mesh),
      false,
    )[0];
    if (!hit) continue;
    const part = targets.find((q) => q.mesh === hit.object)!;
    const inverse = part.mesh.quaternion.clone().invert();
    const normal = hit.face!.normal.clone();
    const axis = outward.clone().applyQuaternion(inverse);
    if (normal.dot(axis) < 0) normal.negate();
    return {
      part,
      axis,
      normal,
      pos: part.mesh.worldToLocal(hit.point),
      direction: outward,
    };
  }
}
