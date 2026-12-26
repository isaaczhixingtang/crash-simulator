import * as T from "three";
import { V, type model, type Plane } from "./fleet";
import { dispose } from "./dispose";
import { height } from "./world";
type Part = ReturnType<typeof model>[number];
type Person = {
  part: Part;
  seat: T.Vector3;
  pos: T.Vector3;
  velocity: T.Vector3;
  pilot: boolean;
  released: boolean;
  outside: boolean;
  scale: number;
  flight: number;
};
type Piece = {
  offset: T.Vector3;
  size: T.Vector3;
  color: number;
  person?: Person;
};

// All furniture and people share two draw calls per section.
export class Cabin {
  root = new T.Group();
  people: Person[] = [];
  batches: { mesh: T.InstancedMesh; pieces: Piece[]; part: Part }[] = [];
  constructor(p: Plane, parts: Part[]) {
    const { r, l } = p;
    const scale = Math.min(1, r * 0.78);
    const light = p.id === 17 || p.id === 18;
    const decks = p.id === 3 ? [-1.6, 0.85] : [-0.66 * scale];
    for (const [index, a, b] of [
      [1, -0.414, -0.33],
      [2, -0.317, -0.133],
      [0, -0.127, 0.137],
      [3, 0.143, 0.28],
    ]) {
      const part = parts[index],
        pilot = index === 1;
      if (!pilot && (p.type === "Military" || (light && index !== 2))) continue;
      const boxes: Piece[] = [],
        heads: Piece[] = [];
      const box = (
        offset: T.Vector3,
        x: number,
        y: number,
        z: number,
        color: number,
        person?: Person,
      ) => boxes.push({ offset, size: new V(x, y, z), color, person });
      for (const floor of pilot ? [p.id === 2 ? 1.1 : decks[0]] : decks) {
        const half = r * (pilot ? 0.55 : floor > 0 ? 0.69 : 0.84);
        const center = new V(0, floor, ((a + b) * l) / 2).sub(part.home);
        box(center, half * 2, 0.07 * scale, (b - a) * l, 0x4d6172);
        if (!pilot && p.type === "Cargo") {
          box(
            center.clone().add(new V(0, 0.42 * r, 0)),
            half * 1.5,
            0.8 * r,
            (b - a) * l * 0.86,
            0x96866a,
          );
          continue;
        }
        const pairs =
          pilot || p.type === "Private"
            ? 1
            : Math.max(1, Math.floor((half / scale - 0.19) / 0.56));
        const rows =
          pilot || light
            ? 1
            : Math.max(
                1,
                Math.floor(
                  ((b - a) * l) / (p.type === "Private" ? 1.7 : scale * 1.02),
                ),
              );
        for (let row = 0; row < rows; row++)
          for (let col = 0; col < 2 * pairs; col++) {
            if (p.type === "Military" && col) continue;
            const x =
              p.type === "Military"
                ? 0
                : (col < pairs ? -1 : 1) *
                  (0.42 + 0.56 * (col % pairs)) *
                  scale;
            const seat = new V(
              x,
              floor + 0.44 * scale,
              l * (a + ((b - a) * (row + 0.5)) / rows),
            ).sub(part.home);
            const at = (y: number, z: number) =>
              seat.clone().add(new V(0, y * scale, z * scale));
            box(
              at(-0.12, 0),
              0.49 * scale,
              0.19 * scale,
              0.5 * scale,
              0x284568,
            );
            box(
              at(0.29, 0.22),
              0.49 * scale,
              0.92 * scale,
              0.12 * scale,
              0x193457,
            );
            box(
              at(0.68, 0.15),
              0.41 * scale,
              0.14 * scale,
              0.055 * scale,
              0xb0cbd6,
            );
            if (pilot)
              box(
                at(0.08, -0.39),
                0.57 * scale,
                0.39 * scale,
                0.19 * scale,
                0x263340,
              );
            const i = this.people.length;
            const person = {
              part,
              seat,
              pos: seat.clone(),
              velocity: new V(),
              pilot: pilot && (!light || col === 0),
              released: false,
              outside: false,
              flight: 0,
              scale,
            };
            this.people.push(person);
            const skin = [0xb57249, 0xf2bf8c, 0x834c35, 0xe1a478][i % 4];
            const shirt = pilot
              ? 0xffffff
              : [0xe57940, 0x36a69b, 0xf7c653, 0x709ddd, 0xc55267][i % 5];
            box(new V(0, 0.3, 0), 0.32, 0.53, 0.23, shirt, person);
            for (const side of [-1, 1]) {
              box(
                new V(0.19 * side, 0.26, -0.04),
                0.09,
                0.37,
                0.13,
                shirt,
                person,
              );
              box(
                new V(0.17 * side, 0.1, -0.17),
                0.09,
                0.1,
                0.27,
                skin,
                person,
              );
              box(
                new V(0.095 * side, 0.015, -0.14),
                0.15,
                0.15,
                0.43,
                0x30374a,
                person,
              );
              box(
                new V(0.095 * side, -0.19, -0.29),
                0.14,
                0.36,
                0.14,
                0x30374a,
                person,
              );
            }
            heads.push(
              {
                offset: new V(0, 0.71, 0),
                size: new V(0.138, 0.17, 0.145),
                color: skin,
                person,
              },
              {
                offset: new V(0, 0.799, 0.023),
                size: new V(0.146, 0.104, 0.153),
                color: pilot ? 0x162643 : 0x412d26,
                person,
              },
            );
          }
      }
      for (const pieces of [boxes, heads]) {
        if (!pieces.length) continue;
        const mesh = new T.InstancedMesh(
          pieces === boxes
            ? new T.BoxGeometry()
            : new T.SphereGeometry(1, 10, 7),
          new T.MeshLambertMaterial(),
          pieces.length,
        );
        mesh.frustumCulled = false;
        pieces.forEach((piece, i) =>
          mesh.setColorAt(i, new T.Color(piece.color)),
        );
        this.batches.push({ mesh, pieces, part });
        this.root.add(mesh);
      }
    }
  }
  impulse(
    part: Part,
    point: T.Vector3,
    normal: T.Vector3,
    radius: number,
    power: number,
  ) {
    part.mesh.updateMatrixWorld();
    let released = 0;
    const seats = this.people
      .slice()
      .sort(
        (a, b) =>
          a.seat.distanceToSquared(point) - b.seat.distanceToSquared(point),
      );
    for (const human of seats) {
      const distance = human.seat
        .clone()
        .add(human.part.home)
        .distanceTo(point.clone().add(part.home));
      human.velocity
        .copy(normal)
        .multiplyScalar((power * 0.07) / (1 + distance));
      // Keep the lower deck beneath its ceiling during a roof breach.
      if (human.seat.y + part.home.y < -0.9 && point.y + part.home.y > 1)
        continue;
      if (
        part !== human.part ||
        distance > radius * 1.72 ||
        human.pilot ||
        released >= Math.ceil(power / 14)
      )
        continue;
      const lateral = human.seat.clone().sub(point).projectOnPlane(normal);
      if (lateral.length() < radius * 0.39 || lateral.length() > radius * 0.92)
        continue;
      const exit = point
        .clone()
        .addScaledVector(normal, 0.45)
        .addScaledVector(lateral.normalize(), radius * 0.74);
      // Check the actual cut from outside in. Intact shell and bulkheads block escape.
      const path = human.seat.clone().sub(exit);
      const ray = new T.Raycaster(
        part.mesh.localToWorld(exit.clone()),
        path.clone().normalize().applyQuaternion(part.mesh.quaternion),
        0,
        path.length(),
      );
      if (ray.intersectObject(part.mesh, false).length) continue;
      released++;
      human.released = true;
      human.velocity.copy(path).multiplyScalar(-6);
      human.velocity.y += 0.82;
    }
  }
  step(dt: number, velocity: T.Vector3, map: number) {
    for (const h of this.people) {
      if (h.released) h.flight += dt;
      if (h.outside) {
        h.velocity.y -= 9.81 * dt;
        h.velocity.multiplyScalar(1 / (1 + 0.18 * dt));
        h.pos.addScaledVector(h.velocity, dt);
        const ground = height(map, h.pos.x, h.pos.z) + 0.25;
        if (h.pos.y < ground) {
          h.pos.y = ground;
          h.velocity.setScalar(0);
        }
      } else if (h.released) {
        h.velocity.addScaledVector(
          new V(0, -9.81, 0).applyQuaternion(
            h.part.mesh.quaternion.clone().invert(),
          ),
          dt,
        );
        h.pos.addScaledVector(h.velocity, dt);
        // Transfer to world space once the body reaches the outside of the skin.
        if (h.flight >= 1 / 6) {
          h.outside = true;
          h.pos
            .applyQuaternion(h.part.mesh.quaternion)
            .add(h.part.mesh.position);
          h.velocity.applyQuaternion(h.part.mesh.quaternion).add(velocity);
        }
      } else {
        if (!h.velocity.lengthSq() && h.pos.equals(h.seat)) continue;
        h.velocity
          .addScaledVector(h.seat.clone().sub(h.pos), 95 * dt)
          .multiplyScalar(1 - 7 * dt);
        h.pos.addScaledVector(h.velocity, dt);
      }
    }
  }
  draw() {
    const obj = new T.Object3D(),
      matrix = new T.Matrix4();
    for (const { mesh, pieces, part } of this.batches) {
      matrix.compose(part.mesh.position, part.mesh.quaternion, part.mesh.scale);
      pieces.forEach(({ person: h, size, offset }, i) => {
        obj.position.copy(offset);
        obj.scale.copy(size);
        obj.rotation.set(0, 0, 0);
        if (h) {
          obj.rotation.x = h.released ? h.flight * 4 : (h.pos.z - h.seat.z) * 2;
          obj.rotation.z = h.released
            ? Math.min(1.15, h.flight * 5)
            : (h.seat.x - h.pos.x) * 2;
          obj.position
            .multiplyScalar(h.scale)
            .applyQuaternion(obj.quaternion)
            .add(h.pos);
          obj.scale.multiplyScalar(h.scale);
        }
        if (!part.mesh.visible && !h?.outside) obj.scale.setScalar(0);
        obj.updateMatrix();
        mesh.setMatrixAt(
          i,
          h?.outside ? obj.matrix : obj.matrix.premultiply(matrix),
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  dispose() {
    this.root.removeFromParent();
    dispose(this.root);
  }
}
