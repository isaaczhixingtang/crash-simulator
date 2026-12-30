import * as T from "three";

const up = new T.Vector3(0, 1, 0);
export class Tree {
  base: T.Vector3;
  height: number;
  color: number;
  index: number;
  axis = new T.Vector3(1, 0, 0);
  age = 0;
  stripped = false;
  snapped = false;
  canopy = false;
  trunk = false;
  load = 0;
  constructor(index: number, base: T.Vector3, height: number, color: number) {
    this.index = index;
    this.base = base;
    this.height = height;
    this.color = color;
  }
}

// Five shared draws per forest. Only disturbed trees need new transforms.
export class Forest {
  active = new Set<Tree>();
  touched = new Set<Tree>();
  stem: T.InstancedMesh;
  crown: T.InstancedMesh;
  limb: T.InstancedMesh;
  bough: T.InstancedMesh;
  stump: T.InstancedMesh;
  pine: boolean;
  constructor(root: T.Group, trees: Tree[], pine: boolean) {
    this.pine = pine;
    const mesh = (geometry: T.BufferGeometry, color: number) => {
      const m = new T.InstancedMesh(
        geometry,
        new T.MeshLambertMaterial({ color, flatShading: true }),
        trees.length,
      );
      root.add(m);
      return m;
    };
    this.stem = mesh(new T.CylinderGeometry(0.48, 1, 1, 6), 0x68432c);
    this.stump = mesh(new T.CylinderGeometry(1, 1.18, 1, 6), 0x93613b);
    this.limb = mesh(new T.CylinderGeometry(0.35, 1, 1, 5), 0x805332);
    this.crown = mesh(
      pine ? new T.ConeGeometry(1, 1, 7) : new T.IcosahedronGeometry(1),
      0xffffff,
    );
    this.bough = mesh(new T.IcosahedronGeometry(1), 0xffffff);
    for (const tree of trees) {
      this.bough.setColorAt(
        tree.index,
        new T.Color(tree.color).multiplyScalar(0.78),
      );
      this.crown.setColorAt(tree.index, new T.Color(tree.color));
      this.pose(tree, 0);
    }
  }
  pose(tree: Tree, angle: number) {
    const { index, base, height: h, axis, stripped } = tree;
    const pivot = base.clone().addScaledVector(up, h * 0.09);
    const rotation = new T.Quaternion().setFromAxisAngle(axis, angle);
    const transform = new T.Object3D();
    const place = (
      mesh: T.InstancedMesh,
      x: number,
      y: number,
      w: number,
      length: number,
      tilt = 0,
    ) => {
      transform.position
        .set(x * h, (y - 0.09) * h, 0)
        .applyQuaternion(rotation)
        .add(pivot);
      transform.quaternion.copy(rotation);
      transform.rotateZ(tilt);
      transform.scale.set(w * h, length * h, w * h);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    };
    if (!angle) place(this.stump, 0, 0.045, 0.031, 0.09);
    place(this.stem, 0, 0.36, 0.031, 0.54);
    const lean = (index % 2 ? 1 : -1) * (0.94 + angle * 0.28);
    const length = stripped ? 0.045 : 0.3;
    place(
      this.limb,
      (-length / 2) * Math.sin(lean),
      0.31 + (length / 2) * Math.cos(lean),
      0.014,
      length,
      lean,
    );
    const tuft = stripped ? 0 : this.pine ? 0.082 : 0.158;
    place(
      this.bough,
      -length * Math.sin(lean) * (this.pine ? 0.6 : 0.9),
      0.31 + length * Math.cos(lean),
      tuft,
      tuft * 0.88,
      lean,
    );
    const radius = (this.pine ? 0.22 : 0.36) * (stripped ? 0.83 : 1);
    place(this.crown, 0, 0.65, radius, this.pine ? 0.7 : radius);
  }
  strike(tree: Tree, trunk: boolean, velocity: T.Vector3, load: number) {
    this.touched.add(tree);
    this.active.add(tree);
    tree.age = 0;
    tree.axis.crossVectors(up, velocity).normalize();
    if (!tree.axis.lengthSq()) tree.axis.x = 1;
    tree.load = load;
    if (trunk) tree.snapped = load > 14 + tree.height * 0.65;
    else tree.stripped ||= load > 24;
  }
  step(dt: number) {
    for (const tree of this.active) {
      tree.age += dt;
      const t = tree.age;
      const angle = tree.snapped
        ? Math.min(1.43, t * (0.6 + tree.load * 0.009) + t * t * 1.45)
        : Math.min(0.34, tree.load * 0.006) *
          Math.sin(t * 9) *
          Math.exp(-t * 3);
      this.pose(tree, t > 1.7 && !tree.snapped ? 0 : angle);
      if (angle >= 1.43 || t > 1.7) {
        this.active.delete(tree);
        if (!tree.snapped) tree.canopy = tree.trunk = false;
      }
    }
  }
  reset() {
    for (const tree of this.touched) {
      tree.stripped = tree.snapped = tree.canopy = tree.trunk = false;
      tree.age = tree.load = 0;
      this.pose(tree, 0);
    }
    this.touched.clear();
    this.active.clear();
  }
}
