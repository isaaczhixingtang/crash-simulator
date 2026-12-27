import * as T from "three";

const wallColor = 0xdacdb6;
const roofWidth = 17 / Math.SQRT2;
const roofDepth = 13 / Math.SQRT2;
const panelBreakLoad = 12;
const collapseLoad = 145;
const rotation = new T.Quaternion();
const hidden = new T.Matrix4().makeScale(0, 0, 0);

type Instance = {
  matrix: T.Matrix4;
  color: number;
  index: number;
};

type Panel = {
  shape: T.Box3 | T.Triangle;
  center: T.Vector3;
  surface: Instance;
  trim: Instance[];
  stress: number;
  broken: boolean;
};

function box(center: T.Vector3, size: T.Vector3, color: number): Instance {
  return {
    matrix: new T.Matrix4().compose(center, rotation, size),
    color,
    index: 0,
  };
}

function panel(
  shape: Panel["shape"],
  center: T.Vector3,
  surface: Instance,
): Panel {
  return { shape, center, surface, trim: [], stress: 0, broken: false };
}

function write(
  mesh: T.InstancedMesh,
  instance: Instance,
  matrix = instance.matrix,
) {
  mesh.setMatrixAt(instance.index, matrix);
  mesh.instanceMatrix.addUpdateRange(instance.index * 16, 16);
  mesh.instanceMatrix.needsUpdate = true;
}

export class VillageHouse {
  readonly center: T.Vector3;
  readonly size: T.Vector3;
  readonly bounds: T.Box3;
  readonly panels: Panel[] = [];
  broken = false;
  private debris?: T.InstancedMesh;
  private roofs!: T.InstancedMesh;
  private boxes!: T.InstancedMesh;
  private changed = false;

  constructor(
    x: number,
    z: number,
    height: number,
    doorSide: number,
    roofColor: number,
  ) {
    this.center = new T.Vector3(x, (height + 6) / 2, z);
    this.size = new T.Vector3(roofWidth * 2, height + 6, roofDepth * 2);
    this.bounds = new T.Box3().setFromCenterAndSize(this.center, this.size);

    for (const side of [-1, 1]) {
      for (const alongX of [false, true]) {
        const span = alongX ? 21 : 14;
        const edge = side * (alongX ? 7.5 : 10);
        for (let bay = -1; bay <= 1; bay++) {
          const offset = (bay * span) / 3;
          const center = new T.Vector3(
            x + (alongX ? offset : edge),
            height / 2,
            z + (alongX ? edge : offset),
          );
          const size = new T.Vector3(
            alongX ? span / 3 : 1,
            height,
            alongX ? 1 : span / 3,
          );
          const wall = panel(
            new T.Box3().setFromCenterAndSize(center, size),
            center,
            box(center, size, wallColor),
          );
          if (!alongX && bay !== 0) {
            wall.trim.push(
              box(
                new T.Vector3(center.x + side * 0.51, height * 0.55, center.z),
                new T.Vector3(0.08, 2.4, 3),
                0x34556d,
              ),
            );
          }
          if (!alongX && bay === 0 && side === doorSide) {
            wall.trim.push(
              box(
                new T.Vector3(center.x + side * 0.53, 2, z),
                new T.Vector3(0.1, 4, 2),
                0x69452d,
              ),
            );
          }
          this.panels.push(wall);
        }
      }
    }
    const eaves = [
      new T.Vector3(x - roofWidth, height, z - roofDepth),
      new T.Vector3(x + roofWidth, height, z - roofDepth),
      new T.Vector3(x + roofWidth, height, z + roofDepth),
      new T.Vector3(x - roofWidth, height, z + roofDepth),
    ];
    const peak = new T.Vector3(x, height + 6, z);
    for (const [index, eave] of eaves.entries()) {
      const triangle = new T.Triangle(eave, peak, eaves[(index + 1) % 4]);
      const matrix = new T.Matrix4()
        .makeBasis(
          peak.clone().sub(eave),
          triangle.c.clone().sub(eave),
          triangle.getNormal(new T.Vector3()),
        )
        .setPosition(eave);
      this.panels.push(
        panel(triangle, triangle.getMidpoint(new T.Vector3()), {
          matrix,
          color: roofColor,
          index: 0,
        }),
      );
    }
  }

  static render(root: T.Group, houses: VillageHouse[]) {
    const boxes = houses.flatMap((house) =>
      house.panels
        .filter((part) => part.shape instanceof T.Box3)
        .flatMap((part) => [part.surface, ...part.trim]),
    );
    const roofs = houses.flatMap((house) =>
      house.panels
        .filter((part) => part.shape instanceof T.Triangle)
        .map((part) => part.surface),
    );
    const triangle = new T.BufferGeometry();
    triangle.setAttribute(
      "position",
      new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3),
    );
    triangle.computeVertexNormals();
    function batch(
      geometry: T.BufferGeometry,
      instances: Instance[],
      side: T.Side = T.FrontSide,
    ) {
      const mesh = new T.InstancedMesh(
        geometry,
        new T.MeshStandardMaterial({ side, roughness: 0.8 }),
        instances.length,
      );
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      instances.forEach((instance, index) => {
        instance.index = index;
        mesh.setMatrixAt(index, instance.matrix);
        mesh.setColorAt(index, new T.Color(instance.color));
      });
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      root.add(mesh);
      return mesh;
    }
    const walls = batch(new T.BoxGeometry(), boxes);
    const tiles = batch(triangle, roofs, T.DoubleSide);
    for (const house of houses) {
      house.boxes = walls;
      house.roofs = tiles;
    }
  }

  private remove(part: Panel) {
    const roof = part.shape instanceof T.Triangle;
    part.broken = true;
    write(roof ? this.roofs : this.boxes, part.surface, hidden);
    for (const trim of part.trim) write(this.boxes, trim, hidden);
    if (!this.debris) {
      this.debris = new T.InstancedMesh(
        new T.DodecahedronGeometry(1),
        new T.MeshStandardMaterial({ roughness: 0.97, flatShading: true }),
        this.panels.length * 5,
      );
      this.debris.count = 0;
      this.debris.castShadow = this.debris.receiveShadow = true;
      this.boxes.parent!.add(this.debris);
    }
    // The pile is generated from the panel index, independent of the aircraft RNG.
    this.debris.visible = true;
    const index = this.panels.indexOf(part);
    const position = part.center.clone().lerp(this.center, roof ? 0.33 : 0.12);
    for (let j = 0; j < 5; j++) {
      const angle = index * 2.39 + j * 2.4;
      const rock = new T.Object3D();
      rock.position.set(
        position.x + Math.cos(angle) * (1 + j * 0.92),
        0.32 + (j % 2) * 0.33,
        position.z + Math.sin(angle) * (1 + j * 0.92),
      );
      rock.rotation.set(angle * 0.31, angle, j * 0.78);
      rock.scale.set(
        0.7 + (j % 3) * 0.57,
        roof ? 0.27 : 0.53,
        0.71 + (j % 2) * 0.62,
      );
      rock.updateMatrix();
      this.debris.setMatrixAt(this.debris.count, rock.matrix);
      this.debris.setColorAt(
        this.debris.count++,
        new T.Color(j % 3 ? part.surface.color : 0x736659),
      );
    }
    this.debris.instanceMatrix.needsUpdate = true;
    this.debris.instanceColor!.needsUpdate = true;
    this.debris.computeBoundingSphere();
  }

  strike(contact: HouseContact) {
    const { part, load, point } = contact;
    const removed: Panel[] = [];
    this.changed = true;
    part.stress += load;
    if (part.stress < panelBreakLoad) return removed;

    const neighbors = this.panels.filter(
      (panel) => !panel.broken && panel !== part,
    );
    neighbors.sort(
      (a, b) =>
        a.center.distanceToSquared(point) - b.center.distanceToSquared(point),
    );
    const count =
      load >= collapseLoad
        ? neighbors.length
        : Math.max(0, Math.floor((load - panelBreakLoad) / 22));
    removed.push(part, ...neighbors.slice(0, count));
    const remaining = neighbors.slice(count);
    const wallsLeft = remaining.filter(
      (panel) => panel.shape instanceof T.Box3,
    ).length;
    if (wallsLeft <= 2) {
      removed.push(...remaining);
      this.broken = true;
    }
    for (const panel of removed) this.remove(panel);
    return removed;
  }

  reset() {
    if (!this.changed) return;
    for (const part of this.panels) {
      part.stress = 0;
      if (!part.broken) continue;
      part.broken = false;
      write(
        part.shape instanceof T.Triangle ? this.roofs : this.boxes,
        part.surface,
      );
      for (const trim of part.trim) write(this.boxes, trim);
    }
    if (this.debris) {
      this.debris.count = 0;
      this.debris.visible = false;
    }
    this.broken = this.changed = false;
  }
}

export type HouseContact = {
  part: Panel;
  fraction: number;
  point: T.Vector3;
  normal: T.Vector3;
  load: number;
  closing: number;
};

const closest = new T.Vector3();
const point = new T.Vector3();
const delta = new T.Vector3();
const normal = new T.Vector3();

// Advance by the distance to the supporting plane of the convex surface.
// This finds face and edge contacts without inflating the corners of the roof.
export function houseContact(
  house: VillageHouse,
  from: T.Vector3,
  to: T.Vector3,
  radius: number,
  velocity: T.Vector3,
  handled?: ReadonlySet<Panel>,
) {
  delta.subVectors(to, from);
  let hit: HouseContact | undefined;
  for (const part of house.panels) {
    if (part.broken || handled?.has(part)) continue;
    let fraction = 0;
    for (let iteration = 0; iteration < 18; iteration++) {
      if (fraction > (hit?.fraction ?? 1)) break;
      point.copy(from).addScaledVector(delta, fraction);
      if (part.shape instanceof T.Box3) part.shape.clampPoint(point, closest);
      else part.shape.closestPointToPoint(point, closest);
      normal.subVectors(point, closest);
      const distance = normal.length();
      if (distance < 1e-7) {
        if (part.shape instanceof T.Triangle) {
          part.shape.getNormal(normal);
          if (normal.dot(delta) > 0) normal.negate();
        } else {
          // A part starting inside a wall still needs a surface normal.
          const { min, max } = part.shape;
          const depths = [
            point.x - min.x,
            max.x - point.x,
            point.y - min.y,
            max.y - point.y,
            point.z - min.z,
            max.z - point.z,
          ];
          const side = depths.indexOf(Math.min(...depths));
          normal
            .setScalar(0)
            .setComponent(Math.floor(side / 2), side % 2 ? 1 : -1);
        }
      } else normal.divideScalar(distance);
      if (distance <= radius + 0.0001) {
        const closing = Math.max(0, -velocity.dot(normal));
        if (
          closing > 0 &&
          (!hit || fraction < hit.fraction || closing > hit.closing)
        ) {
          const horizontal = Math.hypot(velocity.x, velocity.z);
          const descent = Math.max(0, -velocity.y);
          const face = horizontal
            ? Math.max(
                0,
                -(velocity.x * normal.x + velocity.z * normal.z) / horizontal,
              )
            : 0;
          const roof = descent ? Math.max(0, normal.y) : 0;
          // Side strikes transfer mostly forward motion. Downward motion
          // couples most strongly into the roof and can also load a struck wall.
          const load =
            0.9 * horizontal * Math.max(face, roof * 0.35) +
            1.85 * descent * Math.max(roof, face * 0.55);
          hit = {
            part,
            fraction,
            point: closest.clone(),
            normal: normal.clone(),
            load,
            closing,
          };
        }
        break;
      }
      const approach = -delta.dot(normal);
      if (approach <= 0) break;
      fraction += (distance - radius) / approach;
    }
  }
  return hit;
}
