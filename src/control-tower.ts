import * as T from "three";
import type { SurfaceContact } from "./structure-contact";
import { VillageFracture } from "./village-fracture";

type Panel = {
  corners: T.Vector3[];
  color: number;
  thickness: number;
  area: number;
  bounds: T.Box3;
  fracture: VillageFracture;
  mesh: ReturnType<VillageFracture["mesh"]>;
  broken: boolean;
};

const concrete = 0xd6dee4;
const up = new T.Vector3(0, 1, 0);
const breakLoad = 22;
const minimumSupport = 0.44;

function surface(corners: T.Vector3[], thickness: number) {
  const [a, b, c] = corners;
  const u = b.clone().sub(a).normalize();
  const normal = u.clone().cross(c.clone().sub(a)).normalize();
  return new VillageFracture(
    a,
    u,
    normal.clone().cross(u),
    normal,
    thickness,
    corners,
  );
}

export class ControlTower {
  readonly root = new T.Group();
  readonly bounds = new T.Box3();
  readonly panels: Panel[] = [];
  readonly center: T.Vector3;
  readonly shaftWidth: number;
  readonly shaftHeight: number;
  private readonly shaft: Panel[] = [];
  private debris?: T.InstancedMesh;
  private fall?: {
    pivot: T.Group;
    axis: T.Vector3;
    direction: T.Vector3;
    points: T.Vector3[];
    height: number;
    age: number;
    duration: number;
  };
  private damaged = new Set<Panel>();

  constructor(x: number, z: number, city = false) {
    this.shaftWidth = city ? 16 : 12;
    this.shaftHeight = city ? 57 : 46;
    this.center = new T.Vector3(x, 0, z);
    this.root.name = "Control tower";

    const boxRing = (y: number, width: number) =>
      [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ].map(
        ([dx, dz]) =>
          new T.Vector3(x + (dx * width) / 2, y, z + (dz * width) / 2),
      );
    const ring = (y: number, radius: number) =>
      Array.from({ length: 8 }, (_, index) => {
        const angle = (index * Math.PI) / 4;
        return new T.Vector3(
          x + radius * Math.sin(angle),
          y,
          z + radius * Math.cos(angle),
        );
      });
    const layer = (
      bottom: number,
      top: number,
      lower: number,
      upper: number,
      color: number,
      thickness: number,
    ) => this.shell(ring(bottom, lower), ring(top, upper), color, thickness);

    this.shaft.push(
      ...this.shell(
        boxRing(0, this.shaftWidth),
        boxRing(this.shaftHeight, this.shaftWidth),
        concrete,
        1.2,
        false,
      ),
    );
    if (city) {
      layer(53.5, 62.5, 19, 14, 0x273b51, 0.7);
      layer(62.52, 65.5, 20, 20, 0xe1e4ec, 0.65);
    } else {
      layer(43.5, 48.5, 13 * 0.81, 13, 0x394b5b, 0.75);
      layer(48.52, 54, 14 * 0.81, 14, 0x1d394e, 0.48);
      layer(54.02, 58.5, 15 * 0.81, 15, 0xe1e4ec, 0.65);
    }
    const roof = city ? 65.5 : 58.5;
    const tip = city ? 79.5 : 69;
    const mastWidth = city ? 1 : 0.7;
    this.shell(
      boxRing(roof, mastWidth),
      boxRing(tip, mastWidth),
      0xffffff,
      0.12,
    );
  }

  private shell(
    bottom: T.Vector3[],
    top: T.Vector3[],
    color: number,
    thickness: number,
    caps = true,
  ) {
    const sides = bottom.map((point, index) => {
      const next = (index + 1) % bottom.length;
      return this.panel(
        [point, bottom[next], top[next], top[index]],
        color,
        thickness,
      );
    });
    if (caps) {
      this.panel([...bottom].reverse(), color, thickness);
      this.panel(top, color, thickness);
    }
    return sides;
  }

  private panel(corners: T.Vector3[], color: number, thickness: number) {
    const fracture = surface(corners, thickness);
    const mesh = fracture.mesh(color, color === concrete, false);
    const bounds = new T.Box3().setFromPoints(corners);
    for (const corner of corners)
      bounds.expandByPoint(
        corner.clone().addScaledVector(fracture.normal, -thickness),
      );
    this.bounds.union(bounds);
    const panel = {
      corners,
      color,
      thickness,
      area: fracture.initialArea,
      fracture,
      mesh,
      bounds,
      broken: false,
    };
    this.panels.push(panel);
    this.root.add(mesh);
    return panel;
  }

  get damageArea() {
    return this.panels.reduce(
      (area, panel) => area + panel.area - panel.fracture.remainingArea,
      0,
    );
  }

  get broken() {
    return !!this.fall;
  }

  private replace(panel: Panel, fracture: VillageFracture) {
    panel.mesh.removeFromParent();
    panel.mesh.geometry.dispose();
    panel.mesh.material.dispose();
    panel.fracture = fracture;
    panel.broken = fracture.remainingArea < 0.025;
    panel.mesh = fracture.mesh(panel.color, panel.color === concrete, false);
    panel.mesh.visible = !panel.broken;
    this.root.add(panel.mesh);
  }

  strike({ point, direction, load }: SurfaceContact<Panel>) {
    const removed: { position: T.Vector3; color: number }[] = [];
    if (this.broken || load < breakLoad) return removed;
    const radius = Math.min(28, 1.3 + (load - breakLoad) * 0.064);
    let shaftHit = false;
    for (const [index, panel] of this.panels.entries()) {
      if (panel.broken || panel.bounds.distanceToPoint(point) > radius)
        continue;
      const { fracture } = panel;
      const depth = Math.abs(
        fracture.normal.dot(point.clone().sub(fracture.origin)),
      );
      const cutRadius = radius - depth * 0.78;
      if (
        cutRadius < 0.35 ||
        !fracture.cut(point, cutRadius, direction, index + this.center.z)
      )
        continue;
      this.replace(panel, fracture);
      this.damaged.add(panel);
      shaftHit ||= this.shaft.includes(panel);
      const position = panel.bounds.clampPoint(point, new T.Vector3());
      removed.push({ position, color: panel.color });
      this.scatter(position, panel.color, cutRadius);
    }
    if (shaftHit) {
      // Test horizontal sections through the damaged band. The support that
      // matters is the concrete left at the weakest level, including old cuts.
      const bottom = Math.max(0.5, point.y - radius * 1.6);
      const top = Math.min(this.shaftHeight - 0.5, point.y + radius * 1.6);
      let weakest = 4 * this.shaftWidth * minimumSupport;
      let failure: number | undefined;
      for (let height = bottom; height <= top; height += 0.45) {
        const width = this.shaft.reduce(
          (sum, panel) => sum + panel.fracture.widthAt(height),
          0,
        );
        if (width < weakest) {
          weakest = width;
          failure = height;
        }
      }
      if (failure !== undefined) this.topple(failure, direction);
    }
    return removed;
  }

  private scatter(position: T.Vector3, color: number, radius: number) {
    if (!this.debris) {
      this.debris = new T.InstancedMesh(
        new T.DodecahedronGeometry(1),
        new T.MeshStandardMaterial({ roughness: 0.95, flatShading: true }),
        384,
      );
      this.debris.name = "Tower rubble";
      this.debris.count = 0;
      this.debris.castShadow = this.debris.receiveShadow = true;
      this.root.add(this.debris);
    }
    const debris = this.debris;
    const rock = new T.Object3D();
    const size = Math.min(1.65, 0.24 + radius * 0.09);
    const count = Math.min(7, debris.instanceMatrix.count - debris.count);
    for (let i = 0; i < count; i++) {
      const angle = debris.count * 2.4;
      const spread = Math.min(12, 1.3 + radius * 0.64) * (0.28 + i * 0.12);
      rock.position.set(
        position.x + Math.cos(angle) * spread,
        size * 0.45,
        position.z + Math.sin(angle) * spread,
      );
      rock.rotation.set(i * 0.44, angle, angle * 0.2);
      rock.scale.set(
        size * (0.75 + (i % 3) * 0.45),
        size * 0.52,
        size * (0.65 + (i % 2) * 0.35),
      );
      rock.updateMatrix();
      debris.setMatrixAt(debris.count, rock.matrix);
      debris.setColorAt(
        debris.count++,
        new T.Color(color).multiplyScalar(i % 2 ? 0.67 : 0.9),
      );
    }
    debris.instanceMatrix.needsUpdate = true;
    debris.instanceColor!.needsUpdate = true;
    debris.computeBoundingSphere();
    debris.visible = true;
  }

  private topple(height: number, direction: T.Vector3) {
    const origin = this.center.clone().setY(height);
    const pivot = new T.Group();
    pivot.name = "Toppling tower";
    pivot.position.copy(origin);
    this.root.add(pivot);

    const points: T.Vector3[] = [];
    const move = (mesh: Panel["mesh"]) => {
      pivot.add(mesh);
      mesh.position.copy(origin).negate();
      const vertices = mesh.geometry.attributes.position;
      for (let i = 0; i < vertices.count; i++)
        points.push(
          new T.Vector3().fromBufferAttribute(vertices, i).sub(origin),
        );
    };
    for (const panel of this.panels) {
      if (this.shaft.includes(panel)) {
        const [base, upper] = panel.fracture.splitAt(height);
        this.replace(panel, base);
        this.damaged.add(panel);
        if (upper.remainingArea > 0.025)
          move(upper.mesh(panel.color, true, false));
      } else if (!panel.broken) move(panel.mesh);
    }

    const horizontal = direction.clone().setY(0);
    if (horizontal.lengthSq() < 0.01) horizontal.set(0, 0, -1);
    horizontal.normalize();
    this.fall = {
      pivot,
      points,
      height,
      direction: horizontal,
      axis: up.clone().cross(horizontal),
      age: 0,
      duration: 1.8 + height * 0.024,
    };
  }

  step(dt: number) {
    const fall = this.fall;
    if (!fall || fall.age >= fall.duration) return;
    fall.age = Math.min(fall.duration, fall.age + dt);
    const progress = fall.age / fall.duration;
    const tilt = progress * progress;
    const { pivot } = fall;
    pivot.quaternion.setFromAxisAngle(fall.axis, (Math.PI / 2) * tilt);
    const vertex = new T.Vector3();
    let bottom = 0;
    for (const point of fall.points)
      bottom = Math.min(
        bottom,
        vertex.copy(point).applyQuaternion(pivot.quaternion).y,
      );
    pivot.position
      .copy(this.center)
      .addScaledVector(fall.direction, this.shaftWidth * 1.05 * tilt);
    pivot.position.y = Math.max(-bottom, fall.height * (1 - tilt));
  }

  reset() {
    if (this.fall) {
      const { pivot } = this.fall;
      for (const panel of this.panels) {
        if (panel.mesh.parent !== pivot) continue;
        panel.mesh.position.setScalar(0);
        this.root.add(panel.mesh);
      }
      for (const mesh of pivot.children as Panel["mesh"][]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      pivot.removeFromParent();
      this.fall = undefined;
    }
    for (const panel of this.damaged)
      this.replace(panel, surface(panel.corners, panel.thickness));
    this.damaged.clear();
    if (this.debris) {
      this.debris.count = 0;
      this.debris.visible = false;
    }
  }
}
