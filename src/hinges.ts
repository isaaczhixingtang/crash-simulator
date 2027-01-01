import * as T from "three";
import type { model } from "./fleet";
import { groundCorrection } from "./ground-contact";
import type { Fragments } from "./fragments";

type Part = ReturnType<typeof model>[number];
const V = T.Vector3;

export class Hinges {
  joints: {
    owner: Part;
    part?: Part;
    mesh: T.Mesh;
    anchor: T.Vector3;
    pivot: T.Vector3;
    axis: T.Vector3;
    arm: T.Vector3;
    radius: number;
    angle: number;
    rate: number;
    strength: number;
    touching: boolean;
  }[] = [];

  clear() {
    for (const joint of this.joints)
      if (!joint.part) this.removePanel(joint.mesh);
    this.joints.length = 0;
  }
  private removePanel(mesh: T.Mesh) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    (mesh.material as T.Material).dispose();
  }
  panel(
    owner: Part,
    vertices: number[],
    center: T.Vector3,
    normal: T.Vector3,
    radius: number,
    load: number,
  ) {
    if (vertices.length < 9 || this.joints.length >= 12) return;
    const geometry = new T.BufferGeometry();
    const points = new T.Float32BufferAttribute(vertices, 3);
    geometry.setAttribute("position", points);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(
      geometry,
      new T.MeshLambertMaterial({ color: 0x909ca6, side: T.DoubleSide }),
    );
    owner.mesh.parent!.add(mesh);
    const along = new V(0, 0, 1).projectOnPlane(normal);
    if (along.lengthSq() < 0.1) along.set(1, 0, 0).projectOnPlane(normal);
    along.normalize();
    const anchor = new V(),
      v = new V();
    let front = Infinity;
    for (let i = 0; i < points.count; i++) {
      v.fromBufferAttribute(points, i);
      if (v.dot(along) < front) {
        front = v.dot(along);
        anchor.copy(v);
      }
    }
    this.joints.push({
      owner,
      mesh,
      anchor,
      pivot: anchor,
      axis: along.cross(normal).normalize(),
      arm: center.clone().sub(anchor),
      radius,
      angle: 0,
      rate: 3 + load * 0.08,
      strength: Math.max(5, 26 - load * 0.4),
      touching: false,
    });
  }
  tip(owner: Part, part: Part, load = 24) {
    // The collision origin is offset from the root of a swept wing.
    const vertices = part.intact.attributes.position;
    const bounds = part.intact.boundingBox!;
    const edge = part.side > 0 ? bounds.min.x : bounds.max.x;
    const seam = new T.Box3(),
      point = new V();
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i);
      if (Math.abs(point.x - edge) < part.size.x * 0.03)
        seam.expandByPoint(point);
    }
    const pivot = seam.getCenter(new V());
    this.joints.push({
      owner,
      part,
      mesh: part.mesh,
      anchor: part.home.clone().sub(owner.home).add(pivot),
      pivot,
      axis: new V(0, 0, part.side),
      arm: pivot.clone().negate(),
      radius: pivot.length(),
      angle: 0,
      rate: Math.min(5, load / 8),
      strength: Math.max(5, 23 - load * 0.25),
      touching: true,
    });
  }
  impact(owner: Part, closing: number) {
    for (const joint of this.joints)
      if (joint.owner === owner) joint.strength -= Math.max(0, closing - 3);
  }
  step(
    map: number,
    dt: number,
    velocity: T.Vector3,
    fragments: Fragments,
    rand: () => number,
  ) {
    for (let i = this.joints.length - 1; i >= 0; i--) {
      const j = this.joints[i],
        { owner, mesh, part, axis, pivot } = j;
      const parent = owner.mesh,
        vel = owner.loose ? owner.vel : velocity;
      const anchor = j.anchor
        .clone()
        .applyQuaternion(parent.quaternion)
        .add(parent.position);
      const pose = () => {
        mesh.quaternion
          .copy(parent.quaternion)
          .multiply(new T.Quaternion().setFromAxisAngle(axis, j.angle));
        mesh.position
          .copy(anchor)
          .sub(pivot.clone().applyQuaternion(mesh.quaternion));
      };
      pose();
      const tangent = axis
        .clone()
        .cross(j.arm)
        .applyQuaternion(mesh.quaternion);
      const speed = vel.length();
      const torque =
        (-9.81 * tangent.y - 0.004 * speed * tangent.dot(vel)) /
        Math.max(0.1, j.arm.lengthSq());
      j.rate = T.MathUtils.clamp(
        j.rate + (torque - 2.8 * j.rate - 2 * j.angle) * dt,
        -8,
        8,
      );
      j.angle = T.MathUtils.clamp(j.angle + j.rate * dt, -1.45, 1.45);
      pose();
      const depth = groundCorrection(
        map,
        mesh.geometry,
        mesh.position,
        mesh.quaternion,
      );
      if (depth > 0) {
        if (!j.touching) j.strength -= Math.max(0, -vel.y - tangent.y * j.rate);
        j.strength -= dt * speed * (part ? 0.35 : 0.14);
        if (Math.abs(tangent.y) > 0.05) {
          j.angle = T.MathUtils.clamp(
            j.angle + T.MathUtils.clamp(depth / (2 * tangent.y), -0.22, 0.22),
            -1.45,
            1.45,
          );
          j.rate *= 0.45;
          pose();
        }
      }
      j.touching = depth >= -0.02;
      if (part) part.vel.copy(vel).addScaledVector(tangent, j.rate);
      // Past the elastic range each flex cycle consumes remaining ligament.
      if (part)
        j.strength -=
          Math.max(0, Math.abs(j.angle) - 0.58) * dt * (5 + Math.abs(j.rate));
      if (parent.visible && j.strength > 0) continue;

      if (part) {
        part.spin.copy(axis).multiplyScalar(j.rate).add(owner.spin);
      } else {
        fragments.scatter(
          mesh,
          vel.clone().addScaledVector(tangent, j.rate),
          new V(0, 1, 0),
          12,
          j.radius,
          rand,
          1,
          [
            {
              pos: pivot.clone().add(j.arm),
              normal: new V(0, -1, 0),
              color: new T.Color(0x909ca6),
              radius: j.radius,
            },
          ],
        );
        this.removePanel(mesh);
      }
      this.joints.splice(i, 1);
    }
  }
}
