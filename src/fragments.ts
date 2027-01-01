import * as T from "three";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";
import { height } from "./world";
import { groundCorrection } from "./ground-contact";

const limit = 1800;
function shardGeometry() {
  // A thin chip of skin with torn ends and irregular breaks along its sides.
  const outline = [
    new T.Vector2(-0.47, -0.5),
    new T.Vector2(-0.11, -0.39),
    new T.Vector2(0.12, -0.48),
    new T.Vector2(0.23, -0.32),
    new T.Vector2(0.5, -0.43),
    new T.Vector2(0.4, -0.06),
    new T.Vector2(0.48, 0.22),
    new T.Vector2(0.27, 0.5),
    new T.Vector2(0.08, 0.36),
    new T.Vector2(-0.14, 0.49),
    new T.Vector2(-0.48, 0.29),
    new T.Vector2(-0.35, 0.09),
  ];
  const count = outline.length;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const y of [-0.5, 0.5])
    for (const point of outline) {
      const z = -point.y;
      vertices.push(point.x * (1 + z * 0.63) + z * 0.28, y, z);
    }
  for (const [a, b, c] of T.ShapeUtils.triangulateShape(outline, []))
    indices.push(c, b, a, a + count, b + count, c + count);
  for (let a = 0; a < count; a++) {
    const b = (a + 1) % count;
    indices.push(a, b, b + count, a, b + count, a + count);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
export class Fragments {
  private orientation = new T.Quaternion();
  private transform = new T.Matrix4();
  private drawn = 0;
  private settling: number[] = [];
  mesh = new T.InstancedMesh(
    shardGeometry(),
    new T.MeshLambertMaterial({ flatShading: true }),
    limit,
  );
  pieces: {
    pos: T.Vector3;
    vel: T.Vector3;
    spin: T.Vector3;
    rotation: T.Euler;
    size: T.Vector3;
    asleep: boolean;
  }[] = [];
  constructor() {
    this.mesh.count = 0;
    // Compile the colored instance shader while the aircraft is still intact.
    this.mesh.setColorAt(0, new T.Color());
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  clear() {
    this.pieces.length =
      this.mesh.count =
      this.drawn =
      this.settling.length =
        0;
  }
  scatter(
    mesh: T.Mesh,
    velocity: T.Vector3,
    normal: T.Vector3,
    power: number,
    radius: number,
    rand: () => number,
    fraction = 1,
    origins?: {
      pos: T.Vector3;
      normal: T.Vector3;
      color: T.Color;
      radius: number;
    }[],
    maxPieces = limit,
  ) {
    const energy = Math.min(1, (power + velocity.length() * 0.14) / 115);
    const count = Math.min(
      maxPieces,
      limit - this.pieces.length,
      origins ? origins.length : Math.round((18 + energy * 68) * fraction),
    );
    if (!count) return;
    // Sample painted surfaces by area so fine details don't dominate the debris.
    const sampler = origins ? undefined : new MeshSurfaceSampler(mesh).build();
    if (sampler) Object.assign(sampler, { randomFunction: rand });
    const color = new T.Color(),
      surface = new T.Vector3();
    const impulse = velocity
      .clone()
      .addScaledVector(normal, -1.22 * Math.min(0, velocity.dot(normal)));
    for (let i = 0; i < count; i++) {
      const pos = new T.Vector3();
      if (origins) {
        pos.copy(origins[i].pos);
        surface.copy(origins[i].normal);
        color.copy(origins[i].color);
      } else sampler!.sample(pos, surface, color);
      pos.applyQuaternion(mesh.quaternion).add(mesh.position);
      const vel = impulse
        .clone()
        .multiplyScalar(0.42 + rand() * 0.53)
        .addScaledVector(surface.applyQuaternion(mesh.quaternion), energy * 12)
        .addScaledVector(
          new T.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5),
          energy * 50,
        )
        .addScaledVector(normal, energy * rand() * 12);
      const width = origins
        ? origins[i].radius * 1.5
        : radius * (0.18 + rand() ** 2 * 0.64) * (1.27 - 0.57 * energy);
      const size = new T.Vector3(
        width,
        width * (0.06 + 0.24 * rand()),
        width * (0.28 + rand() * 0.85),
      );
      const spin = new T.Vector3(
        rand() - 0.5,
        rand() - 0.5,
        rand() - 0.5,
      ).multiplyScalar(10 + energy * 25);
      if (rand() < 0.24) color.set(0x435262);
      this.mesh.setColorAt(this.pieces.length, color);
      this.pieces.push({
        pos,
        vel,
        spin,
        size,
        rotation: new T.Euler(rand() * 6, rand() * 6, rand() * 6),
        asleep: false,
      });
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }
  step(map: number, dt: number) {
    for (let i = 0; i < this.pieces.length; i++) {
      const piece = this.pieces[i];
      if (piece.asleep) continue;
      const { pos, vel, spin, rotation, size } = piece;
      vel.y -= 9.81 * dt;
      vel.multiplyScalar(1 / (1 + dt * 0.006 * vel.length()));
      pos.addScaledVector(vel, dt);
      rotation.x += spin.x * dt;
      rotation.y += spin.y * dt;
      rotation.z += spin.z * dt;
      const floor = height(map, pos.x, pos.z);
      const reach = size.length();
      if (pos.y > floor + reach * 2 + 5) continue;
      const orientation = this.orientation.setFromEuler(rotation);
      const correction = groundCorrection(
        map,
        this.mesh.geometry,
        pos,
        orientation,
        size,
      );
      if (correction <= 0) continue;
      if (map === 3 && floor === 0) {
        vel.multiplyScalar(0.93);
        if (pos.y < -size.x * 2) {
          piece.asleep = true;
          this.settling.push(i);
        }
        continue;
      }
      pos.y += correction;
      if (vel.y < 0) vel.y = vel.y < -0.8 ? -vel.y * 0.32 : 0;
      vel.multiplyScalar(0.85);
      spin.multiplyScalar(0.8);
      if (vel.lengthSq() < 0.25) {
        rotation.x = rotation.z = 0;
        pos.y += groundCorrection(
          map,
          this.mesh.geometry,
          pos,
          orientation.setFromEuler(rotation),
          size,
        );
        vel.setScalar(0);
        spin.setScalar(0);
        piece.asleep = true;
        this.settling.push(i);
      }
    }
  }
  draw() {
    const count = (this.mesh.count = this.pieces.length);
    if (!count) return;
    const matrices = this.mesh.instanceMatrix;
    matrices.clearUpdateRanges();
    const write = (i: number) => {
      const { pos, rotation, size } = this.pieces[i];
      this.transform.compose(
        pos,
        this.orientation.setFromEuler(rotation),
        size,
      );
      this.mesh.setMatrixAt(i, this.transform);
    };
    let first = count,
      last = -1;
    for (let i = 0; i < count; i++) {
      if (i < this.drawn && this.pieces[i].asleep) continue;
      write(i);
      first = Math.min(first, i);
      last = i;
    }
    for (const i of this.settling) {
      if (i >= this.drawn) continue;
      write(i);
      first = Math.min(first, i);
      last = Math.max(last, i);
    }
    this.settling.length = 0;
    this.drawn = count;
    if (last >= first) {
      matrices.addUpdateRange(
        first * matrices.itemSize,
        (last - first + 1) * matrices.itemSize,
      );
      matrices.needsUpdate = true;
    }
  }
}
